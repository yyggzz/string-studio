/**
 * Realistic zero-dependency Web Audio synthesizer for Guitar (warm steel acoustic)
 * and Ukulele (bright nylon) using fractional-delay Karplus-Strong plucked string synthesis,
 * plus sample-accurate metronome clicks and percussive muted strums.
 */

import { getInstrumentTuning, midiToFreq } from '../data/musicData.js';

export class SynthEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.guitarBus = null;
    this.ukuleleBus = null;
    this.bufferCache = new Map();
    this.chuckBuffer = null;
    this.noiseBuffer = null;
    this.volume = 0.75;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.15;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;

      this.masterGain.connect(compressor);
      compressor.connect(this.ctx.destination);

      // Guitar warm wooden body EQ
      this.guitarBus = this.ctx.createBiquadFilter();
      this.guitarBus.type = 'peaking';
      this.guitarBus.frequency.value = 185;
      this.guitarBus.Q.value = 1.2;
      this.guitarBus.gain.value = 3.2;
      this.guitarBus.connect(this.masterGain);

      // Ukulele bright resonant nylon EQ
      this.ukuleleBus = this.ctx.createBiquadFilter();
      this.ukuleleBus.type = 'peaking';
      this.ukuleleBus.frequency.value = 460;
      this.ukuleleBus.Q.value = 1.4;
      this.ukuleleBus.gain.value = 2.8;
      this.ukuleleBus.connect(this.masterGain);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, val));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.015);
    }
  }

  /**
   * Generates a fractional-delay Karplus-Strong plucked string AudioBuffer.
   */
  getPluckedBuffer(freq, instrumentId = 'guitar') {
    const ctx = this.ensureContext();
    const key = `${instrumentId}:${Math.round(freq * 10)}`;
    if (this.bufferCache.has(key)) {
      return this.bufferCache.get(key);
    }

    const sr = ctx.sampleRate;
    const isUke = instrumentId === 'ukulele';
    const duration = isUke ? 2.1 : 2.8;
    const totalSamples = Math.floor(sr * duration);
    const buffer = ctx.createBuffer(1, totalSamples, sr);
    const out = buffer.getChannelData(0);

    // Exact period with phase compensation for 2-point averaging filter (0.5 sample delay)
    const exactPeriod = sr / freq - 0.5;
    const intPeriod = Math.floor(exactPeriod);
    const frac = exactPeriod - intPeriod;
    const bufLen = intPeriod + 2;
    const ring = new Float32Array(bufLen);

    // Filtered noise burst excitation with pick-position comb filtering (warmth!)
    let prevNoise = 0;
    const pickRatio = isUke ? 0.27 : 0.21;
    const pickOffset = Math.max(1, Math.round(intPeriod * pickRatio));
    const rawBurst = new Float32Array(bufLen);

    for (let i = 0; i < bufLen; i++) {
      const white = Math.random() * 2 - 1;
      // Gentle pink/lowpass smoothing for finger/nylon softness
      const smooth = isUke ? 0.62 * prevNoise + 0.38 * white : 0.45 * prevNoise + 0.55 * white;
      prevNoise = smooth;
      rawBurst[i] = smooth;
    }

    // Apply pick-position comb & remove DC offset
    let mean = 0;
    for (let i = 0; i < bufLen; i++) {
      const comb = i >= pickOffset ? rawBurst[i] - 0.55 * rawBurst[i - pickOffset] : rawBurst[i];
      ring[i] = comb;
      mean += comb;
    }
    mean /= bufLen;
    for (let i = 0; i < bufLen; i++) {
      ring[i] = (ring[i] - mean) * 0.9;
    }

    // Decay factor tuned by pitch so high notes don't vanish too fast and bass doesn't drone forever
    const baseDecay = isUke ? 0.9936 : 0.9968;
    const decay = Math.min(0.9987, baseDecay + (freq > 320 ? 0.0015 : 0));
    const blend = isUke ? 0.42 : 0.5; // smoothing weight

    let writeIdx = 0;
    let prevOut = 0;

    for (let i = 0; i < totalSamples; i++) {
      const idx0 = (writeIdx - intPeriod + bufLen) % bufLen;
      const idx1 = (writeIdx - intPeriod - 1 + bufLen) % bufLen;
      // Fractional delay linear interpolation for accurate pitch
      const delayed = ring[idx0] * (1 - frac) + ring[idx1] * frac;
      const nextIdx = (idx0 + 1) % bufLen;
      const avg = delayed * (1 - blend) + ring[nextIdx] * blend;
      const sample = avg * decay;

      ring[writeIdx] = sample;
      writeIdx = (writeIdx + 1) % bufLen;

      // Soft attack ramp (~2.5ms) to avoid harsh click
      const env = i < 110 ? i / 110 : 1;
      // Gentle tail fade in last 80ms
      const tailStart = totalSamples - Math.floor(sr * 0.08);
      const tail = i > tailStart ? (totalSamples - i) / (totalSamples - tailStart) : 1;

      const shaped = isUke ? 0.72 * sample + 0.28 * prevOut : sample;
      prevOut = sample;
      out[i] = shaped * env * tail;
    }

    // Limit cache size safely
    if (this.bufferCache.size > 160) {
      const firstKey = this.bufferCache.keys().next().value;
      this.bufferCache.delete(firstKey);
    }
    this.bufferCache.set(key, buffer);
    return buffer;
  }

  getChuckBuffer() {
    const ctx = this.ensureContext();
    if (this.chuckBuffer) return this.chuckBuffer;
    const len = Math.floor(ctx.sampleRate * 0.095);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / ctx.sampleRate;
      const env = Math.exp(-i / (len * 0.24));
      const white = Math.random() * 2 - 1;
      lp = 0.5 * lp + 0.5 * white;
      // Subtle damped string-slap wood thump around 170 Hz
      const thump = Math.sin(2 * Math.PI * 170 * t) * Math.exp(-i / (len * 0.16)) * 0.22;
      data[i] = Math.max(-1, Math.min(1, lp * env * 0.78 + thump));
    }
    this.chuckBuffer = buf;
    return buf;
  }

  /**
   * Subtle acoustic finger-on-string friction transient heard when sliding across frets.
   */
  getFretZipBuffer() {
    const ctx = this.ensureContext();
    if (this.fretZipBuffer) return this.fretZipBuffer;
    const len = Math.floor(ctx.sampleRate * 0.036);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let prev = 0;
    for (let i = 0; i < len; i++) {
      const env = Math.sin((Math.PI * i) / len);
      const white = Math.random() * 2 - 1;
      const hp = white - 0.6 * prev;
      prev = white;
      data[i] = hp * env * 0.35;
    }
    this.fretZipBuffer = buf;
    return buf;
  }

  playFretZip(instrumentId = 'guitar', when = 0) {
    const ctx = this.ensureContext();
    const startTime = when > 0 ? when : ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.getFretZipBuffer();

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = instrumentId === 'ukulele' ? 2100 : 2850;
    bp.Q.value = 2.4;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(instrumentId === 'ukulele' ? 0.055 : 0.085, startTime);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.masterGain);
    src.start(startTime);
  }

  playNoteMidi(midi, instrumentId = 'guitar', when = 0, velocity = 0.78, brightness = 0) {
    const ctx = this.ensureContext();
    const freq = midiToFreq(midi);
    const buffer = this.getPluckedBuffer(freq, instrumentId);
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const gain = ctx.createGain();
    const startTime = when > 0 ? when : ctx.currentTime;
    gain.gain.setValueAtTime(velocity, startTime);

    const bus = instrumentId === 'ukulele' ? this.ukuleleBus : this.guitarBus;
    if (brightness > 0) {
      // Bright, airy upstroke shaping: trim low-end weight and lift upper pick shimmer
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = instrumentId === 'ukulele' ? 280 : 185;

      const shelf = ctx.createBiquadFilter();
      shelf.type = 'highshelf';
      shelf.frequency.value = 1650;
      shelf.gain.value = 4.5 * brightness;

      src.connect(hp);
      hp.connect(shelf);
      shelf.connect(gain);
    } else {
      src.connect(gain);
    }
    gain.connect(bus);
    src.start(startTime);
  }

  /**
   * Starts a live plucked string handle that supports smooth real-time pitch slides
   * via Web Audio playbackRate exponential ramping + subtle fret friction transients.
   */
  startSlideNote(baseMidi, instrumentId = 'guitar', velocity = 0.88) {
    const ctx = this.ensureContext();
    const freq = midiToFreq(baseMidi);
    const buffer = this.getPluckedBuffer(freq, instrumentId);
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(velocity, now);

    src.connect(gain);
    gain.connect(instrumentId === 'ukulele' ? this.ukuleleBus : this.guitarBus);
    src.start(now);

    let currentMidi = baseMidi;
    let currentRate = 1.0;

    return {
      baseMidi,
      get currentMidi() {
        return currentMidi;
      },
      slideTo(targetMidi, glideSec = 0.058, when = 0) {
        if (targetMidi === currentMidi) return;
        const t0 = when > 0 ? when : ctx.currentTime;
        const targetRate = Math.pow(2, (targetMidi - baseMidi) / 12);
        src.playbackRate.cancelScheduledValues(t0);
        src.playbackRate.setValueAtTime(Math.max(0.25, currentRate), t0);
        src.playbackRate.exponentialRampToValueAtTime(Math.max(0.25, targetRate), t0 + glideSec);
        this.playZip(t0);
        currentMidi = targetMidi;
        currentRate = targetRate;
      },
      playZip: (t0) => this.playFretZip(instrumentId, t0),
      release() {
        // Let the plucked string ring out naturally with a soft sustain tail
      },
    };
  }

  /**
   * Plays an expressive automated slide from startMidi to endMidi (e.g. fret 1 -> fret 4)
   * and invokes onStep(midi, stepIndex, totalSteps) for synchronized fretboard animation.
   */
  playAutoSlide(startMidi, endMidi, instrumentId = 'guitar', stepMs = 88, onStep = null) {
    const handle = this.startSlideNote(startMidi, instrumentId, 0.9);
    const delta = endMidi - startMidi;
    const steps = Math.abs(delta);
    const dir = delta >= 0 ? 1 : -1;

    if (onStep) onStep(startMidi, 0, steps);
    const timers = [];

    for (let i = 1; i <= steps; i++) {
      const targetMidi = startMidi + i * dir;
      const tid = setTimeout(() => {
        handle.slideTo(targetMidi, Math.max(0.045, (stepMs * 0.72) / 1000));
        if (onStep) onStep(targetMidi, i, steps);
      }, i * stepMs);
      timers.push(tid);
    }

    return () => timers.forEach((id) => clearTimeout(id));
  }

  /**
   * Strums a chord object with realistic per-string stagger and directional tone shaping.
   * mode: 'down' | 'up' | 'arpeggio' | 'chuck'
   */
  strumChord(chord, instrumentId = 'guitar', options = {}) {
    const ctx = this.ensureContext();
    const {
      mode = 'down',
      when = 0,
      lowG = false,
      velocity = 0.68,
      onStringTrigger = null,
    } = options;

    const startTime = when > 0 ? when : ctx.currentTime;

    if (mode === 'chuck') {
      const src = ctx.createBufferSource();
      src.buffer = this.getChuckBuffer();
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(velocity * 1.0, startTime);
      src.connect(gain);
      gain.connect(this.masterGain);
      src.start(startTime);
      return;
    }

    const tuning = getInstrumentTuning(instrumentId, lowG);
    let activeNotes = [];
    chord.frets.forEach((fret, idx) => {
      if (fret >= 0 && tuning[idx]) {
        activeNotes.push({
          stringIndex: idx,
          midi: tuning[idx].midi + fret,
        });
      }
    });

    const isUp = mode === 'up';
    if (isUp) {
      // Upstroke sweeps all non-muted strings from highest string back toward bass strings
      activeNotes.reverse();
    }

    const spacing =
      mode === 'arpeggio'
        ? 0.15
        : isUp
          ? instrumentId === 'ukulele'
            ? 0.028
            : 0.032
          : instrumentId === 'ukulele'
            ? 0.032
            : 0.038;

    const perStringGain = (velocity / Math.sqrt(Math.max(1, activeNotes.length))) * 1.15;

    activeNotes.forEach((item, i) => {
      // Downstroke: warm grounded bass decaying slightly across strings
      // Upstroke: bright treble attack that tapers gently toward the bass strings (all non-muted strings ring)
      const velScale = isUp
        ? Math.max(0.62, 0.98 - i * 0.08)
        : mode === 'arpeggio'
          ? 0.95
          : Math.max(0.8, 1.08 - i * 0.045);
      const noteTime = startTime + i * spacing;
      this.playNoteMidi(item.midi, instrumentId, noteTime, perStringGain * velScale, isUp ? 1 : 0);

      if (onStringTrigger) {
        const delayMs = Math.max(0, (noteTime - ctx.currentTime) * 1000);
        setTimeout(() => onStringTrigger(item.stringIndex), delayMs);
      }
    });
  }

  getNoiseBuffer() {
    const ctx = this.ensureContext();
    if (this.noiseBuffer) return this.noiseBuffer;
    const len = Math.floor(ctx.sampleRate * 0.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  /**
   * Precision metronome click scheduled at exact Web Audio time.
   * sound: 'wood' | 'drum' | 'mech' | 'sticks' | 'hihat' | 'bongo' | 'cowbell' | 'digital'
   * sub: true for quieter subdivision sub-beat clicks
   */
  playClick(accent = false, when = 0, options = {}) {
    const ctx = this.ensureContext();
    const startTime = when > 0 ? when : ctx.currentTime;
    const { sound = 'wood', sub = false } = options;

    if (sound === 'bongo') {
      // Authentic acoustic Bongo pair: high Macho on accent, warm low Hembra on weak beats, fingertip tap on sub
      const baseFreq = sub ? 390 : accent ? 320 : 225;
      const startFreq = baseFreq * (sub ? 1.2 : 1.36);
      const bodyDur = sub ? 0.036 : accent ? 0.115 : 0.13;
      const peak = sub ? 0.16 : accent ? 0.48 : 0.38;

      // 1) Warm taut drumhead fundamental with natural slight tension settle
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(startFreq, startTime);
      osc.frequency.exponentialRampToValueAtTime(baseFreq, startTime + 0.022);

      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(peak, startTime + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0008, startTime + bodyDur);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(startTime);
      osc.stop(startTime + bodyDur + 0.008);

      // 2) Circular drum membrane overtone mode (~1.58x fundamental, brief warm ring)
      const mode2 = ctx.createOscillator();
      const m2Gain = ctx.createGain();
      mode2.type = 'sine';
      mode2.frequency.setValueAtTime(startFreq * 1.58, startTime);
      mode2.frequency.exponentialRampToValueAtTime(baseFreq * 1.58, startTime + 0.018);
      const m2Dur = sub ? 0.016 : 0.032;
      m2Gain.gain.setValueAtTime(0.001, startTime);
      m2Gain.gain.linearRampToValueAtTime(peak * 0.22, startTime + 0.0015);
      m2Gain.gain.exponentialRampToValueAtTime(0.0008, startTime + m2Dur);
      mode2.connect(m2Gain);
      m2Gain.connect(this.masterGain);
      mode2.start(startTime);
      mode2.stop(startTime + m2Dur + 0.005);

      // 3) Soft bare-finger skin-slap transient
      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer();
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(sub ? 1800 : accent ? 1480 : 1120, startTime);
      bp.Q.setValueAtTime(1.6, startTime);
      const nGain = ctx.createGain();
      const nDur = sub ? 0.008 : 0.012;
      nGain.gain.setValueAtTime(0.001, startTime);
      nGain.gain.linearRampToValueAtTime(sub ? 0.06 : accent ? 0.18 : 0.12, startTime + 0.001);
      nGain.gain.exponentialRampToValueAtTime(0.0008, startTime + nDur);
      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.masterGain);
      noise.start(startTime);
      noise.stop(startTime + nDur + 0.004);
      return;
    }

    if (sound === 'cowbell') {
      // Classic metallic cowbell: two inharmonic partials (1 : 1.504) through warm bandpass + crisp stick tap
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(sub ? 1350 : accent ? 1160 : 980, startTime);
      bp.Q.setValueAtTime(1.85, startTime);

      const toneGain = ctx.createGain();
      const dur = sub ? 0.032 : accent ? 0.115 : 0.082;
      const peak = sub ? 0.12 : accent ? 0.34 : 0.23;
      toneGain.gain.setValueAtTime(0.001, startTime);
      toneGain.gain.linearRampToValueAtTime(peak, startTime + 0.0015);
      toneGain.gain.exponentialRampToValueAtTime(0.0008, startTime + dur);

      bp.connect(toneGain);
      toneGain.connect(this.masterGain);

      const f1 = sub ? 760 : accent ? 630 : 540;
      const f2 = f1 * 1.504;
      for (const freq of [f1, f2]) {
        const osc = ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.setValueAtTime(freq, startTime);
        osc.connect(bp);
        osc.start(startTime);
        osc.stop(startTime + dur + 0.008);
      }

      // Subtle stick attack transient
      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer();
      const nBp = ctx.createBiquadFilter();
      nBp.type = 'bandpass';
      nBp.frequency.setValueAtTime(2800, startTime);
      nBp.Q.setValueAtTime(2.0, startTime);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, startTime);
      nGain.gain.linearRampToValueAtTime(sub ? 0.07 : accent ? 0.22 : 0.15, startTime + 0.001);
      nGain.gain.exponentialRampToValueAtTime(0.0008, startTime + 0.011);
      noise.connect(nBp);
      nBp.connect(nGain);
      nGain.connect(this.masterGain);
      noise.start(startTime);
      noise.stop(startTime + 0.015);
      return;
    }

    if (sound === 'sticks') {
      // Hickory drumstick click: crisp dual-wood tone + short woody transient
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'triangle';
      const baseFreq = sub ? 1480 : accent ? 2320 : 1860;
      osc.frequency.setValueAtTime(baseFreq, startTime);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.68, startTime + 0.022);

      const tonePeak = sub ? 0.14 : accent ? 0.36 : 0.25;
      oscGain.gain.setValueAtTime(0.001, startTime);
      oscGain.gain.linearRampToValueAtTime(tonePeak, startTime + 0.0012);
      oscGain.gain.exponentialRampToValueAtTime(0.0008, startTime + 0.028);

      osc.connect(oscGain);
      oscGain.connect(this.masterGain);
      osc.start(startTime);
      osc.stop(startTime + 0.032);

      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer();
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(sub ? 2200 : accent ? 3100 : 2600, startTime);
      bp.Q.setValueAtTime(3.2, startTime);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, startTime);
      nGain.gain.linearRampToValueAtTime(sub ? 0.12 : accent ? 0.42 : 0.28, startTime + 0.001);
      nGain.gain.exponentialRampToValueAtTime(0.0008, startTime + 0.018);

      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.masterGain);
      noise.start(startTime);
      noise.stop(startTime + 0.022);
      return;
    }

    if (sound === 'hihat') {
      // Soft closed hi-hat / shaker pulse: airy, gentle on the ears for acoustic practice
      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer();
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(sub ? 7800 : accent ? 6200 : 7200, startTime);
      const bp = ctx.createBiquadFilter();
      bp.type = 'peaking';
      bp.frequency.setValueAtTime(9200, startTime);
      bp.gain.setValueAtTime(4, startTime);

      const dur = sub ? 0.024 : accent ? 0.062 : 0.038;
      const peak = sub ? 0.12 : accent ? 0.34 : 0.22;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(peak, startTime + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0008, startTime + dur);

      noise.connect(hp);
      hp.connect(bp);
      bp.connect(gain);
      gain.connect(this.masterGain);
      noise.start(startTime);
      noise.stop(startTime + dur + 0.008);
      return;
    }

    if (sound === 'drum') {
      if (sub) {
        // Soft ghost hi-hat tick for subdivisions
        const noise = ctx.createBufferSource();
        noise.buffer = this.getNoiseBuffer();
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(7500, startTime);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, startTime);
        gain.gain.linearRampToValueAtTime(0.11, startTime + 0.002);
        gain.gain.exponentialRampToValueAtTime(0.0008, startTime + 0.024);
        noise.connect(hp);
        hp.connect(gain);
        gain.connect(this.masterGain);
        noise.start(startTime);
        noise.stop(startTime + 0.03);
        return;
      }

      if (accent) {
        // Warm acoustic kick drum ("boom") on accented beats
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(148, startTime);
        osc.frequency.exponentialRampToValueAtTime(48, startTime + 0.085);

        gain.gain.setValueAtTime(0.001, startTime);
        gain.gain.linearRampToValueAtTime(0.68, startTime + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.145);

        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(startTime);
        osc.stop(startTime + 0.155);

        // Subtle beater attack for phone speakers
        const click = ctx.createOscillator();
        const cGain = ctx.createGain();
        click.type = 'triangle';
        click.frequency.setValueAtTime(340, startTime);
        click.frequency.exponentialRampToValueAtTime(120, startTime + 0.016);
        cGain.gain.setValueAtTime(0.24, startTime);
        cGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.018);
        click.connect(cGain);
        cGain.connect(this.masterGain);
        click.start(startTime);
        click.stop(startTime + 0.022);
        return;
      }

      // Crisp cross-stick / snare rim tap on weak beats
      const osc = ctx.createOscillator();
      const oGain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(980, startTime);
      osc.frequency.exponentialRampToValueAtTime(380, startTime + 0.024);
      oGain.gain.setValueAtTime(0.001, startTime);
      oGain.gain.linearRampToValueAtTime(0.26, startTime + 0.0015);
      oGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.03);
      osc.connect(oGain);
      oGain.connect(this.masterGain);
      osc.start(startTime);
      osc.stop(startTime + 0.035);

      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer();
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(2400, startTime);
      hp.Q.setValueAtTime(1.4, startTime);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, startTime);
      nGain.gain.linearRampToValueAtTime(0.24, startTime + 0.0015);
      nGain.gain.exponentialRampToValueAtTime(0.0008, startTime + 0.042);
      noise.connect(hp);
      hp.connect(nGain);
      nGain.connect(this.masterGain);
      noise.start(startTime);
      noise.stop(startTime + 0.048);
      return;
    }

    if (sound === 'mech') {
      // Authentic pyramid mechanical metronome:
      // 1) Crisp dry escapement pawl click (short bandpass noise impulse)
      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer();
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(sub ? 2500 : accent ? 2100 : 1850, startTime);
      bp.Q.setValueAtTime(1.8, startTime);

      const nGain = ctx.createGain();
      const nDur = sub ? 0.008 : 0.011;
      nGain.gain.setValueAtTime(0.001, startTime);
      nGain.gain.linearRampToValueAtTime(sub ? 0.16 : accent ? 0.44 : 0.34, startTime + 0.0008);
      nGain.gain.exponentialRampToValueAtTime(0.0008, startTime + nDur);

      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.masterGain);
      noise.start(startTime);
      noise.stop(startTime + nDur + 0.004);

      // 2) Hollow wooden casing knock (fixed-pitch damped sine, no sci-fi sweep)
      const body = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      body.type = 'sine';
      body.frequency.setValueAtTime(sub ? 1180 : accent ? 940 : 800, startTime);

      const bDur = sub ? 0.012 : 0.019;
      bodyGain.gain.setValueAtTime(0.001, startTime);
      bodyGain.gain.linearRampToValueAtTime(sub ? 0.1 : accent ? 0.28 : 0.22, startTime + 0.001);
      bodyGain.gain.exponentialRampToValueAtTime(0.0008, startTime + bDur);

      body.connect(bodyGain);
      bodyGain.connect(this.masterGain);
      body.start(startTime);
      body.stop(startTime + bDur + 0.004);

      // 3) Subtle classic brass bell ding on accented beat 1
      if (accent && !sub) {
        const bell1 = ctx.createOscillator();
        const b1Gain = ctx.createGain();
        bell1.type = 'sine';
        bell1.frequency.setValueAtTime(2793, startTime);
        b1Gain.gain.setValueAtTime(0.001, startTime);
        b1Gain.gain.linearRampToValueAtTime(0.15, startTime + 0.0015);
        b1Gain.gain.exponentialRampToValueAtTime(0.0008, startTime + 0.11);
        bell1.connect(b1Gain);
        b1Gain.connect(this.masterGain);
        bell1.start(startTime);
        bell1.stop(startTime + 0.12);

        const bell2 = ctx.createOscillator();
        const b2Gain = ctx.createGain();
        bell2.type = 'sine';
        bell2.frequency.setValueAtTime(5620, startTime);
        b2Gain.gain.setValueAtTime(0.001, startTime);
        b2Gain.gain.linearRampToValueAtTime(0.05, startTime + 0.0012);
        b2Gain.gain.exponentialRampToValueAtTime(0.0008, startTime + 0.055);
        bell2.connect(b2Gain);
        b2Gain.connect(this.masterGain);
        bell2.start(startTime);
        bell2.stop(startTime + 0.06);
      }
      return;
    }

    if (sound === 'digital') {
      // Classic quartz LCD digital metronome: crisp gated electronic square-wave pip (distinct from wooden clicks)
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'square';
      const freq = sub ? 880 : accent ? 2093 : 1318.5;
      osc.frequency.setValueAtTime(freq, startTime);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(sub ? 2600 : accent ? 4800 : 3600, startTime);

      const peak = sub ? 0.08 : accent ? 0.2 : 0.13;
      const hold = sub ? 0.015 : accent ? 0.028 : 0.022;
      const release = 0.007;

      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(peak, startTime + 0.0012);
      gain.gain.setValueAtTime(peak, startTime + hold);
      gain.gain.exponentialRampToValueAtTime(0.0008, startTime + hold + release);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(this.masterGain);
      osc.start(startTime);
      osc.stop(startTime + hold + release + 0.004);
      return;
    }

    // Default 'wood': authentic hollow temple woodblock (fixed-pitch wooden cavity resonance + inharmonic overtone + mallet tap)
    const f1 = sub ? 1120 : accent ? 920 : 690;
    const bodyDur = sub ? 0.024 : accent ? 0.056 : 0.048;
    const bodyPeak = sub ? 0.14 : accent ? 0.42 : 0.3;

    // 1) Primary hollow cavity resonance (pure fixed-pitch sine — no cartoon pitch drop)
    const body = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    body.type = 'sine';
    body.frequency.setValueAtTime(f1, startTime);
    bodyGain.gain.setValueAtTime(0.001, startTime);
    bodyGain.gain.linearRampToValueAtTime(bodyPeak, startTime + 0.0015);
    bodyGain.gain.exponentialRampToValueAtTime(0.0008, startTime + bodyDur);
    body.connect(bodyGain);
    bodyGain.connect(this.masterGain);
    body.start(startTime);
    body.stop(startTime + bodyDur + 0.006);

    // 2) Characteristic hollow hardwood overtone (~2.48x fundamental, faster decay)
    const overtone = ctx.createOscillator();
    const otGain = ctx.createGain();
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(f1 * 2.48, startTime);
    const otDur = sub ? 0.012 : 0.019;
    otGain.gain.setValueAtTime(0.001, startTime);
    otGain.gain.linearRampToValueAtTime(bodyPeak * 0.24, startTime + 0.001);
    otGain.gain.exponentialRampToValueAtTime(0.0008, startTime + otDur);
    overtone.connect(otGain);
    otGain.connect(this.masterGain);
    overtone.start(startTime);
    overtone.stop(startTime + otDur + 0.004);

    // 3) Brief wooden mallet impact transient
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(f1 * 2.2, startTime);
    bp.Q.setValueAtTime(2.4, startTime);
    const nGain = ctx.createGain();
    const nDur = sub ? 0.006 : 0.008;
    nGain.gain.setValueAtTime(0.001, startTime);
    nGain.gain.linearRampToValueAtTime(sub ? 0.07 : accent ? 0.2 : 0.14, startTime + 0.0008);
    nGain.gain.exponentialRampToValueAtTime(0.0008, startTime + nDur);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(startTime);
    noise.stop(startTime + nDur + 0.004);
  }
}
