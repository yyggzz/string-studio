/**
 * Realistic zero-dependency Web Audio synthesizer for Guitar (warm steel acoustic)
 * and Ukulele (bright nylon) using fractional-delay Karplus-Strong plucked string synthesis,
 * plus sample-accurate metronome clicks and percussive muted strums.
 */

import { NOTE_NAMES, getInstrumentTuning, midiToFreq } from '../data/musicData.js';

// 20ms 8kHz 8-bit mono PCM silence used once on first gesture to switch iOS/WebView audio into playback mode
const SILENT_WAV_URI =
  'data:audio/wav;base64,UklGRsQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YaAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA';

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
    this._audioSessionMode = 'playback';
    this._htmlAudioUnlocked = false;
    this._silentAudioEl = null;
    this.onMutedAttempt = null;
  }

  _notifyIfMuted(ctx) {
    if (this.volume <= 0.001 && !this._isOfflineContext(ctx) && typeof this.onMutedAttempt === 'function') {
      this.onMutedAttempt();
    }
  }

  /**
   * Coordinates iOS 17+ Safari AudioSession so Web Audio plays through media playback
   * channel (like YouTube/music apps) and seamlessly switches to 'play-and-record' while Tuner mic is live.
   */
  setAudioSessionType(type = 'playback') {
    this._audioSessionMode = type;
    try {
      if (typeof navigator !== 'undefined' && 'audioSession' in navigator && navigator.audioSession) {
        if (navigator.audioSession.type !== type) {
          navigator.audioSession.type = type;
        }
      }
    } catch {
      // Ignore on browsers without writable navigator.audioSession
    }
  }

  _isOfflineContext(ctx) {
    return typeof OfflineAudioContext !== 'undefined' && ctx instanceof OfflineAudioContext;
  }

  _shouldDeferLiveNote(ctx, when) {
    return when <= 0 && ctx.state !== 'running' && !this._isOfflineContext(ctx);
  }

  /**
   * Synchronous gesture-driven audio unlock for iOS Safari, WeChat WKWebView, and strict mobile browsers.
   * Safe to call repeatedly on touchend/click/keydown; becomes a near-zero-cost no-op once running & unlocked.
   */
  unlock() {
    if (this.ctx && this.ctx.state === 'running' && this._htmlAudioUnlocked) {
      return;
    }

    this.setAudioSessionType(this._audioSessionMode || 'playback');
    const ctx = this.ensureContext();

    if (ctx.state !== 'running' && typeof ctx.resume === 'function') {
      ctx.resume().catch(() => {});
    }

    // Wake WebKit/Chromium Web Audio hardware render thread with a 1-sample silent node
    try {
      if (!this._isOfflineContext(ctx)) {
        const silentBuf = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
        const src = ctx.createBufferSource();
        src.buffer = silentBuf;
        src.connect(ctx.destination);
        src.start(0);
      }
    } catch {
      // ignore unlock errors
    }

    // Fallback for iOS < 17 & WeChat WKWebView: play 20ms silent PCM <audio> once on user gesture
    if (!this._htmlAudioUnlocked && typeof Audio !== 'undefined') {
      try {
        if (!this._silentAudioEl) {
          const el = new Audio(SILENT_WAV_URI);
          el.setAttribute('playsinline', '');
          el.playsInline = true;
          el.preload = 'auto';
          this._silentAudioEl = el;
        }
        const p = this._silentAudioEl.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            this._htmlAudioUnlocked = true;
          }).catch(() => {
            // Will retry on next trusted gesture (e.g. touchend/click)
          });
        } else {
          this._htmlAudioUnlocked = true;
        }
      } catch {
        // ignore if HTMLAudioElement is unavailable
      }
    }
  }

  ensureContext() {
    if (this.ctx && this.ctx.state === 'closed') {
      this.ctx = null;
      this.masterGain = null;
      this.guitarBus = null;
      this.ukuleleBus = null;
      this.bufferCache.clear();
      this.chuckBuffer = null;
      this.slapBuffers = null;
      this.noiseBuffer = null;
      this.fretZipBuffer = null;
    }

    if (!this.ctx) {
      this.setAudioSessionType(this._audioSessionMode || 'playback');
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

      // Guitar warm wooden body EQ (subtle warmth without muddying treble clarity)
      this.guitarBus = this.ctx.createBiquadFilter();
      this.guitarBus.type = 'peaking';
      this.guitarBus.frequency.value = 185;
      this.guitarBus.Q.value = 1.2;
      this.guitarBus.gain.value = 2.0;
      this.guitarBus.connect(this.masterGain);

      // Ukulele bright resonant nylon EQ
      this.ukuleleBus = this.ctx.createBiquadFilter();
      this.ukuleleBus.type = 'peaking';
      this.ukuleleBus.frequency.value = 460;
      this.ukuleleBus.Q.value = 1.4;
      this.ukuleleBus.gain.value = 2.8;
      this.ukuleleBus.connect(this.masterGain);
    }

    if (this.ctx.state !== 'running' && typeof this.ctx.resume === 'function') {
      this.ctx.resume().catch(() => {});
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
    // Authentic wound-metal Low-G string on ukulele (G3–B3 < 260 Hz): longer sustain & richer harmonics
    const isUkeLowG = isUke && freq < 260;
    const duration = isUke && !isUkeLowG ? 2.1 : 2.8;
    const totalSamples = Math.floor(sr * duration);
    const buffer = ctx.createBuffer(1, totalSamples, sr);
    const out = buffer.getChannelData(0);

    // Smooth continuous acoustic sustain & damping across the entire fretboard (no 320 Hz cliff)
    const pitchNorm = Math.max(0, Math.min(1, Math.log2(Math.max(40, freq) / 82.4) / 3.0));
    const tauSec = isUkeLowG ? 1.55 : isUke ? 0.95 - 0.18 * pitchNorm : 1.9 - 0.48 * pitchNorm;
    const decay = Math.min(0.9993, Math.exp(-1 / (freq * tauSec)));
    const blend = isUkeLowG
      ? 0.26
      : isUke
        ? Math.max(0.28, 0.38 - 0.06 * pitchNorm)
        : Math.max(0.28, 0.44 - 0.12 * pitchNorm);

    // Total loop delay = intPeriod + blend (2-pt loop lowpass) + frac (lossless 1st-order Thiran allpass)
    // Keeping frac in [0.25, 1.25) gives < 0.1 cent pitch accuracy with zero extra high-frequency damping
    const totalDelay = sr / freq;
    const intPeriod = Math.max(2, Math.floor(totalDelay - blend - 0.25));
    const frac = totalDelay - blend - intPeriod;
    const apCoeff = (1 - frac) / (1 + frac);

    const bufLen = intPeriod + 4;
    const ring = new Float32Array(bufLen);

    // Filtered noise burst excitation with pick-position comb filtering (warmth!)
    let prevNoise = 0;
    const pickRatio = isUkeLowG ? 0.19 : isUke ? 0.27 : 0.21;
    const pickOffset = Math.max(1, Math.round(intPeriod * pickRatio));
    const rawBurst = new Float32Array(bufLen);

    for (let i = 0; i < bufLen; i++) {
      const white = Math.random() * 2 - 1;
      // Gentle pink/lowpass smoothing for finger/nylon softness; crisper burst for wound Low-G
      const smooth = isUkeLowG
        ? 0.34 * prevNoise + 0.66 * white
        : isUke
          ? 0.56 * prevNoise + 0.44 * white
          : 0.42 * prevNoise + 0.58 * white;
      prevNoise = smooth;
      rawBurst[i] = smooth;
    }

    // Apply pick-position comb, remove DC offset, and normalize RMS so short high-note bursts stay balanced
    let mean = 0;
    for (let i = 0; i < bufLen; i++) {
      const comb = i >= pickOffset ? rawBurst[i] - 0.52 * rawBurst[i - pickOffset] : rawBurst[i];
      ring[i] = comb;
      mean += comb;
    }
    mean /= bufLen;
    let sqSum = 0;
    for (let i = 0; i < bufLen; i++) {
      ring[i] -= mean;
      sqSum += ring[i] * ring[i];
    }
    const rmsInit = Math.sqrt(sqSum / bufLen) || 1;
    const normScale = 0.38 / rmsInit;
    for (let i = 0; i < bufLen; i++) {
      ring[i] = Math.max(-0.98, Math.min(0.98, ring[i] * normScale));
    }

    let writeIdx = 0;
    let apPrevIn = 0;
    let apPrevOut = 0;
    let prevOut = 0;

    for (let i = 0; i < totalSamples; i++) {
      const idx0 = (writeIdx - intPeriod + bufLen) % bufLen;
      const idx1 = (idx0 - 1 + bufLen) % bufLen;
      // 1) Pure 1-sample-apart lowpass average (phase delay = blend)
      const avg = ring[idx0] * (1 - blend) + ring[idx1] * blend;
      // 2) Lossless 1st-order allpass fractional delay (preserves upper harmonics equally on every pitch)
      const apOut = apCoeff * (avg - apPrevOut) + apPrevIn;
      apPrevIn = avg;
      apPrevOut = apOut;
      const sample = apOut * decay;

      ring[writeIdx] = sample;
      writeIdx = (writeIdx + 1) % bufLen;

      // Soft attack ramp (~2.5ms) to avoid harsh click
      const env = i < 110 ? i / 110 : 1;
      // Gentle tail fade in last 80ms
      const tailStart = totalSamples - Math.floor(sr * 0.08);
      const tail = i > tailStart ? (totalSamples - i) / (totalSamples - tailStart) : 1;

      const shaped = isUke && !isUkeLowG ? 0.78 * sample + 0.22 * prevOut : sample;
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
   * Authentic acoustic string-slap (拍弦): captures wound/nylon strings snapping onto the
   * fret wires (bright double-bounce fret clack + damped string choke) with zero drum-tom boom.
   */
  getSlapBuffer(instrumentId = 'guitar') {
    const ctx = this.ensureContext();
    const key = instrumentId === 'ukulele' ? 'ukulele' : 'guitar';
    if (!this.slapBuffers) this.slapBuffers = {};
    if (this.slapBuffers[key]) return this.slapBuffers[key];

    const isUke = key === 'ukulele';
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * (isUke ? 0.055 : 0.068));
    const buf = ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);

    // Build two micro-offset string-on-fret impulses (~3.2ms apart) for realistic fret rattle
    const bounceOffset = Math.floor(sr * (isUke ? 0.0028 : 0.0034));
    const raw = new Float32Array(len);
    let prev1 = 0;
    let prev2 = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const white = Math.random() * 2 - 1;
      // High-passed crisp fret-wire clack
      const hp = white - 0.82 * prev1 + 0.25 * prev2;
      prev2 = prev1;
      prev1 = white;
      const hit1 = Math.exp(-t / (isUke ? 0.0055 : 0.007));
      raw[i] = hp * hit1;
    }

    // Short comb delay (~2.2ms guitar / ~1.6ms uke) adds metallic fret-wire & damped-string ring
    const combDelay = Math.floor(sr * (isUke ? 0.0016 : 0.0023));
    const comb = new Float32Array(len);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const bounce = i >= bounceOffset ? raw[i - bounceOffset] * 0.55 : 0;
      const dry = raw[i] + bounce;
      const delayed = i >= combDelay ? comb[i - combDelay] * (isUke ? 0.34 : 0.48) : 0;
      comb[i] = dry + delayed;

      // Damped palm/thumb choke noise (short woody brush, no pitched drum sweep)
      const white2 = Math.random() * 2 - 1;
      lp = 0.72 * lp + 0.28 * white2;
      const chokeEnv = Math.exp(-t / (isUke ? 0.014 : 0.018));
      const choke = lp * chokeEnv * (isUke ? 0.42 : 0.38);

      // Subtle dry fingerboard wood knock (very short 8ms impulse, not a tom drum)
      const knockFreq = isUke ? 420 : 295;
      const knock = Math.sin(2 * Math.PI * knockFreq * t) * Math.exp(-t / 0.0065) * 0.14;

      data[i] = Math.max(-1, Math.min(1, comb[i] * (isUke ? 0.72 : 0.85) + choke + knock));
    }

    this.slapBuffers[key] = buf;
    return buf;
  }

  playSlap(instrumentId = 'guitar', when = 0, velocity = 0.72, chord = null, lowG = false) {
    const ctx = this.ensureContext();
    this._notifyIfMuted(ctx);
    if (this._shouldDeferLiveNote(ctx, when)) {
      ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') {
            this.playSlap(instrumentId, ctx.currentTime + 0.005, velocity, chord, lowG);
          }
        })
        .catch(() => {});
      return;
    }
    const startTime = when > 0 ? when : ctx.currentTime;
    const isUke = instrumentId === 'ukulele';
    const bus = isUke ? this.ukuleleBus : this.guitarBus;

    // 1) Crisp string-against-fret slap transient routed through the instrument body bus
    const src = ctx.createBufferSource();
    src.buffer = this.getSlapBuffer(instrumentId);

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = isUke ? 340 : 220;

    const fretPeak = ctx.createBiquadFilter();
    fretPeak.type = 'peaking';
    fretPeak.frequency.value = isUke ? 2050 : 3100;
    fretPeak.Q.value = 1.4;
    fretPeak.gain.value = isUke ? 3.5 : 5.0;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(velocity * 1.15, startTime);

    src.connect(hp);
    hp.connect(fretPeak);
    fretPeak.connect(gain);
    gain.connect(bus);
    src.start(startTime);

    // 2) Ultra-short choked chord-string buzz (~26ms): gives unmistakable real-string slap timbre
    if (chord && Array.isArray(chord.frets)) {
      const tuning = getInstrumentTuning(instrumentId, lowG);
      let added = 0;
      for (let i = 0; i < tuning.length && added < 2; i++) {
        const f = chord.frets[i];
        if (typeof f === 'number' && f >= 0) {
          const midi = tuning[i].midi + f;
          const strSrc = ctx.createBufferSource();
          strSrc.buffer = this.getPluckedBuffer(midiToFreq(midi), instrumentId);
          const muteGain = ctx.createGain();
          const t0 = startTime + added * 0.002;
          muteGain.gain.setValueAtTime(velocity * (isUke ? 0.24 : 0.28), t0);
          muteGain.gain.exponentialRampToValueAtTime(0.001, t0 + (isUke ? 0.022 : 0.028));
          strSrc.connect(muteGain);
          muteGain.connect(bus);
          strSrc.start(t0);
          strSrc.stop(t0 + 0.036);
          added++;
        }
      }
    }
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
    this._notifyIfMuted(ctx);
    if (this._shouldDeferLiveNote(ctx, when)) {
      ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') {
            this.playNoteMidi(midi, instrumentId, ctx.currentTime + 0.005, velocity, brightness);
          }
        })
        .catch(() => {});
      return;
    }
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
    this._notifyIfMuted(ctx);
    const freq = midiToFreq(baseMidi);
    const buffer = this.getPluckedBuffer(freq, instrumentId);
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const gain = ctx.createGain();
    const wasSuspended = this._shouldDeferLiveNote(ctx, 0);

    src.connect(gain);
    gain.connect(instrumentId === 'ukulele' ? this.ukuleleBus : this.guitarBus);
    if (wasSuspended) {
      ctx
        .resume()
        .then(() => {
          if (ctx.state !== 'running') return;
          try {
            const t0 = ctx.currentTime + 0.005;
            gain.gain.setValueAtTime(velocity, t0);
            src.start(t0);
          } catch {
            // ignore if stopped before resume completed
          }
        })
        .catch(() => {});
    } else {
      const now = ctx.currentTime;
      gain.gain.setValueAtTime(velocity, now);
      src.start(now);
    }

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
    this._notifyIfMuted(ctx);
    const {
      mode = 'down',
      when = 0,
      lowG = false,
      velocity = 0.68,
      onStringTrigger = null,
    } = options;

    if (this._shouldDeferLiveNote(ctx, when)) {
      ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') {
            this.strumChord(chord, instrumentId, { ...options, when: ctx.currentTime + 0.005 });
          }
        })
        .catch(() => {});
      return;
    }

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
      if (typeof fret === 'number' && fret >= 0 && tuning[idx]) {
        activeNotes.push({
          stringIndex: idx,
          midi: tuning[idx].midi + fret,
        });
      }
    });

    const isUp = mode === 'up';
    const isRoll = mode === 'roll';
    if (isUp) {
      // Upstroke sweeps all non-muted strings from highest string back toward bass strings
      activeNotes.reverse();
    }

    let spacing = 0;
    let rollTotal = 0;
    if (isRoll) {
      const gaps = Math.max(1, activeNotes.length - 1);
      const targetTotal = instrumentId === 'ukulele' ? 0.135 : Math.min(0.185, 0.042 * gaps);
      const maxDur = options.maxRollDuration;
      rollTotal = maxDur > 0 ? Math.max(0.095, Math.min(targetTotal, maxDur)) : targetTotal;
    } else if (mode === 'arpeggio') {
      spacing = 0.15;
    } else if (isUp) {
      spacing = instrumentId === 'ukulele' ? 0.028 : 0.032;
    } else {
      spacing = instrumentId === 'ukulele' ? 0.032 : 0.038;
    }

    const gainBoost = isRoll ? 1.26 : 1.15;
    const perStringGain = (velocity / Math.sqrt(Math.max(1, activeNotes.length))) * gainBoost;

    activeNotes.forEach((item, i) => {
      // Downstroke: balanced bass-to-treble sweep so high color notes (e.g. G4 in G, F#4 in D) stay clear
      // Upstroke: bright treble attack that tapers gently toward the bass strings (all non-muted strings ring)
      // Roll (琶音): brisk, shimmering thumb-to-finger sweep (~135-185ms) swelling into the top melody string
      const strPos = activeNotes.length > 1 ? i / (activeNotes.length - 1) : 0;
      const baseVelScale = isUp
        ? Math.max(0.62, 0.98 - i * 0.08)
        : isRoll
          ? 0.94 + 0.16 * strPos
          : mode === 'arpeggio'
            ? 0.95
            : 0.96 + 0.08 * strPos;
      // Wound Low-G 4th string naturally projects stronger bass warmth at the start of a downstroke/roll
      const lowGBoost = instrumentId === 'ukulele' && lowG && item.stringIndex === 0 && !isUp ? 1.24 : 1.0;
      const velScale = baseVelScale * lowGBoost;
      const offsetSec = isRoll ? rollTotal * Math.pow(strPos, 0.88) : i * spacing;
      const noteTime = startTime + offsetSec;
      const noteBrightness = isUp ? 1 : isRoll && i >= activeNotes.length - 2 ? 0.26 : 0;
      this.playNoteMidi(item.midi, instrumentId, noteTime, perStringGain * velScale, noteBrightness);

      if (onStringTrigger) {
        const delayMs = Math.max(0, (noteTime - ctx.currentTime) * 1000);
        setTimeout(() => onStringTrigger(item.stringIndex), delayMs);
      }
    });
  }

  /**
   * Plucks specific 1-based strings (e.g. [5], [3], [1, 2]) of a chord for arpeggio / fingerpicking patterns.
   * Falls back to the nearest sounding string if a requested string is muted in the voicing.
   */
  pluckChordStrings(chord, instrumentId = 'guitar', stringNumbers = [], options = {}) {
    const ctx = this.ensureContext();
    this._notifyIfMuted(ctx);
    const { when = 0, lowG = false, velocity = 0.68 } = options;

    if (this._shouldDeferLiveNote(ctx, when)) {
      ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') {
            this.pluckChordStrings(chord, instrumentId, stringNumbers, {
              ...options,
              when: ctx.currentTime + 0.005,
            });
          }
        })
        .catch(() => {});
      return;
    }

    const startTime = when > 0 ? when : ctx.currentTime;
    const tuning = getInstrumentTuning(instrumentId, lowG);
    const count = tuning.length;
    const frets = Array.isArray(chord?.frets) ? chord.frets : [];
    const soundingIndices = [];
    for (let i = 0; i < count; i++) {
      if (typeof frets[i] === 'number' && frets[i] >= 0) {
        soundingIndices.push(i);
      }
    }
    if (!soundingIndices.length) return;

    const picked = [];
    const seen = new Set();
    for (const sNum of stringNumbers) {
      let targetIdx = count - Number(sNum);
      if (!Number.isInteger(targetIdx) || targetIdx < 0 || targetIdx >= count) continue;
      if (typeof frets[targetIdx] !== 'number' || frets[targetIdx] < 0) {
        // Fallback to nearest non-muted string so custom/partial voicings still ring musically
        targetIdx = soundingIndices.reduce((best, idx) =>
          Math.abs(idx - targetIdx) < Math.abs(best - targetIdx) ? idx : best
        );
      }
      if (!seen.has(targetIdx) && tuning[targetIdx]) {
        seen.add(targetIdx);
        picked.push({
          stringIndex: targetIdx,
          midi: tuning[targetIdx].midi + frets[targetIdx],
        });
      }
    }
    if (!picked.length) return;

    // Natural per-finger pluck balance: simultaneous pinches sound fuller than a single note
    // while the master compressor keeps peaks smooth and distortion-free.
    const n = picked.length;
    const pinchScale = n === 1 ? 1.0 : n === 2 ? 0.92 : Math.max(0.76, 0.84 - (n - 3) * 0.04);
    const perNoteGain = velocity * pinchScale;
    picked.forEach((item, i) => {
      const isBass = item.stringIndex <= (instrumentId === 'ukulele' ? 0 : 2);
      const isTopTreble = item.stringIndex >= count - 2;
      const lowGBoost = instrumentId === 'ukulele' && lowG && item.stringIndex === 0 ? 1.16 : 1.0;
      const stringBalance = isBass ? 1.04 : n > 1 ? 1.06 : 1.0;
      const pinchSparkle = n > 1 && isTopTreble ? 0.28 : 0;
      this.playNoteMidi(
        item.midi,
        instrumentId,
        startTime + i * 0.004,
        perNoteGain * stringBalance * lowGBoost,
        pinchSparkle
      );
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
   * sound: 'wood' | 'drum' | 'mech' | 'sticks' | 'hihat' | 'marimba' | 'cowbell' | 'digital'
   * sub: true for quieter subdivision sub-beat clicks
   */
  playClick(accent = false, when = 0, options = {}) {
    const ctx = this.ensureContext();
    this._notifyIfMuted(ctx);
    if (this._shouldDeferLiveNote(ctx, when)) {
      ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') {
            this.playClick(accent, ctx.currentTime + 0.005, options);
          }
        })
        .catch(() => {});
      return;
    }
    const startTime = when > 0 ? when : ctx.currentTime;
    const { sound = 'wood', sub = false, gain: clickGain = 1.0 } = options;

    let out = this.masterGain;
    if (clickGain !== 1.0) {
      out = ctx.createGain();
      out.gain.setValueAtTime(clickGain, startTime);
      out.connect(this.masterGain);
    }

    if (sound === 'marimba') {
      // Warm concert rosewood Marimba: pure resonator fundamental + classic 4x undercut bar overtone + soft yarn mallet
      const f1 = sub ? 659.25 : accent ? 523.25 : 392.0; // E5 sub, C5 accent, G4 normal
      const bodyDur = sub ? 0.068 : accent ? 0.165 : 0.145;
      const peak = sub ? 0.15 : accent ? 0.44 : 0.33;

      // 1) Warm resonator tube fundamental
      const body = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      body.type = 'sine';
      body.frequency.setValueAtTime(f1, startTime);
      bodyGain.gain.setValueAtTime(0.001, startTime);
      bodyGain.gain.linearRampToValueAtTime(peak, startTime + 0.0025);
      bodyGain.gain.exponentialRampToValueAtTime(0.0008, startTime + bodyDur);
      body.connect(bodyGain);
      bodyGain.connect(out);
      body.start(startTime);
      body.stop(startTime + bodyDur + 0.008);

      // 2) Signature marimba 4x harmonic (two octaves up from undercut rosewood bar)
      const h4 = ctx.createOscillator();
      const h4Gain = ctx.createGain();
      h4.type = 'sine';
      h4.frequency.setValueAtTime(f1 * 4, startTime);
      const h4Dur = sub ? 0.015 : 0.028;
      h4Gain.gain.setValueAtTime(0.001, startTime);
      h4Gain.gain.linearRampToValueAtTime(peak * 0.16, startTime + 0.0015);
      h4Gain.gain.exponentialRampToValueAtTime(0.0008, startTime + h4Dur);
      h4.connect(h4Gain);
      h4Gain.connect(out);
      h4.start(startTime);
      h4.stop(startTime + h4Dur + 0.005);

      // 3) Soft yarn-mallet wooden touch
      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer();
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(sub ? 1600 : accent ? 1450 : 1200, startTime);
      bp.Q.setValueAtTime(1.5, startTime);
      const nGain = ctx.createGain();
      const nDur = 0.009;
      nGain.gain.setValueAtTime(0.001, startTime);
      nGain.gain.linearRampToValueAtTime(sub ? 0.04 : accent ? 0.1 : 0.075, startTime + 0.0015);
      nGain.gain.exponentialRampToValueAtTime(0.0008, startTime + nDur);
      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(out);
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
      toneGain.connect(out);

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
      nGain.connect(out);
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
      oscGain.connect(out);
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
      nGain.connect(out);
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
      gain.connect(out);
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
        gain.connect(out);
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
        gain.connect(out);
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
        cGain.connect(out);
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
      oGain.connect(out);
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
      nGain.connect(out);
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
      nGain.connect(out);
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
      bodyGain.connect(out);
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
        b1Gain.connect(out);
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
        b2Gain.connect(out);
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
      gain.connect(out);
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
    bodyGain.connect(out);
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
    otGain.connect(out);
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
    nGain.connect(out);
    noise.start(startTime);
    noise.stop(startTime + nDur + 0.004);
  }

  /**
   * Acoustic backing-band drum kit synthesis (zero external samples).
   * piece: 'kick' | 'snare' | 'hat' | 'hatOpen' | 'rim'
   */
  playDrumHit(piece, when = 0, velocity = 0.8) {
    const ctx = this.ensureContext();
    const startTime = when > 0 ? when : ctx.currentTime;
    const vel = Math.max(0.05, Math.min(1.2, velocity));

    if (piece === 'kick') {
      // Punchy warm acoustic bass drum + upper-body thump & beater click for phone/laptop clarity
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(162, startTime);
      osc.frequency.exponentialRampToValueAtTime(58, startTime + 0.036);
      osc.frequency.exponentialRampToValueAtTime(46, startTime + 0.21);

      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(0.64 * vel, startTime + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.22);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(startTime);
      osc.stop(startTime + 0.24);

      // Subtle mid-punch harmonic (130–240 Hz) so phone speakers reproduce the kick weight cleanly
      const punch = ctx.createOscillator();
      const pGain = ctx.createGain();
      punch.type = 'triangle';
      punch.frequency.setValueAtTime(220, startTime);
      punch.frequency.exponentialRampToValueAtTime(98, startTime + 0.045);
      pGain.gain.setValueAtTime(0.001, startTime);
      pGain.gain.linearRampToValueAtTime(0.24 * vel, startTime + 0.002);
      pGain.gain.exponentialRampToValueAtTime(0.0008, startTime + 0.065);
      punch.connect(pGain);
      pGain.connect(this.masterGain);
      punch.start(startTime);
      punch.stop(startTime + 0.075);

      // Crisp beater click
      const click = ctx.createBufferSource();
      click.buffer = this.getNoiseBuffer();
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1750, startTime);
      bp.Q.setValueAtTime(1.4, startTime);
      const cGain = ctx.createGain();
      cGain.gain.setValueAtTime(0.001, startTime);
      cGain.gain.linearRampToValueAtTime(0.24 * vel, startTime + 0.0015);
      cGain.gain.exponentialRampToValueAtTime(0.0008, startTime + 0.016);
      click.connect(bp);
      bp.connect(cGain);
      cGain.connect(this.masterGain);
      click.start(startTime);
      click.stop(startTime + 0.022);
      return;
    }

    if (piece === 'snare') {
      // 1) Woody shell body
      const body = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      body.type = 'triangle';
      body.frequency.setValueAtTime(204, startTime);
      body.frequency.exponentialRampToValueAtTime(150, startTime + 0.075);
      bodyGain.gain.setValueAtTime(0.001, startTime);
      bodyGain.gain.linearRampToValueAtTime(0.38 * vel, startTime + 0.002);
      bodyGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.1);
      body.connect(bodyGain);
      bodyGain.connect(this.masterGain);
      body.start(startTime);
      body.stop(startTime + 0.115);

      // 2) Crisp snare-wire brush/snap noise
      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer();
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(1350, startTime);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(7600, startTime);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, startTime);
      nGain.gain.linearRampToValueAtTime(0.5 * vel, startTime + 0.002);
      nGain.gain.exponentialRampToValueAtTime(0.0009, startTime + 0.145);
      noise.connect(hp);
      hp.connect(lp);
      lp.connect(nGain);
      nGain.connect(this.masterGain);
      noise.start(startTime);
      noise.stop(startTime + 0.16);
      return;
    }

    if (piece === 'rim') {
      // Warm acoustic cross-stick / rimshot (ideal for waltz & quiet folk)
      const body = ctx.createOscillator();
      const bGain = ctx.createGain();
      body.type = 'sine';
      body.frequency.setValueAtTime(430, startTime);
      bGain.gain.setValueAtTime(0.001, startTime);
      bGain.gain.linearRampToValueAtTime(0.3 * vel, startTime + 0.0015);
      bGain.gain.exponentialRampToValueAtTime(0.0008, startTime + 0.03);
      body.connect(bGain);
      bGain.connect(this.masterGain);
      body.start(startTime);
      body.stop(startTime + 0.038);

      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer();
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1850, startTime);
      bp.Q.setValueAtTime(3.4, startTime);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, startTime);
      nGain.gain.linearRampToValueAtTime(0.46 * vel, startTime + 0.001);
      nGain.gain.exponentialRampToValueAtTime(0.0008, startTime + 0.025);
      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.masterGain);
      noise.start(startTime);
      noise.stop(startTime + 0.032);
      return;
    }

    // Closed or half-open Hi-Hat
    const isOpen = piece === 'hatOpen';
    const dur = isOpen ? 0.165 : 0.044;
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer();
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(6600, startTime);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(9200, startTime);
    bp.Q.setValueAtTime(1.0, startTime);
    const hGain = ctx.createGain();
    hGain.gain.setValueAtTime(0.001, startTime);
    hGain.gain.linearRampToValueAtTime((isOpen ? 0.32 : 0.28) * vel, startTime + 0.0015);
    hGain.gain.exponentialRampToValueAtTime(0.0008, startTime + dur);
    noise.connect(hp);
    hp.connect(bp);
    bp.connect(hGain);
    hGain.connect(this.masterGain);
    noise.start(startTime);
    noise.stop(startTime + dur + 0.01);
  }

  /**
   * Warm fingerstyle electric bass note following chord roots & fifths.
   */
  playBassNote(midi, when = 0, durationSec = 0.55, velocity = 0.72) {
    const ctx = this.ensureContext();
    const startTime = when > 0 ? when : ctx.currentTime;
    const freq = midiToFreq(midi);
    const dur = Math.max(0.14, durationSec);
    const vel = Math.max(0.05, Math.min(1.1, velocity));

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.setValueAtTime(1.1, startTime);
    lp.frequency.setValueAtTime(Math.min(1800, freq * 12), startTime);
    lp.frequency.exponentialRampToValueAtTime(Math.max(540, freq * 5.2), startTime + 0.16);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0008, startTime);
    env.gain.linearRampToValueAtTime(0.45 * vel, startTime + 0.008);
    env.gain.setTargetAtTime(0.32 * vel, startTime + 0.05, 0.12);
    env.gain.setValueAtTime(0.28 * vel, Math.max(startTime + 0.05, startTime + dur - 0.045));
    env.gain.exponentialRampToValueAtTime(0.0008, startTime + dur);

    // Warm fundamental sine + triangle body + gentle 2x sawtooth amp warmth (deep on headphones, clear on phone speakers)
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(freq, startTime);
    const subGain = ctx.createGain();
    subGain.gain.value = 0.66;

    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(freq, startTime);
    const bodyGain = ctx.createGain();
    bodyGain.gain.value = 0.56;

    const overtone = ctx.createOscillator();
    overtone.type = 'sawtooth';
    overtone.frequency.setValueAtTime(freq * 2, startTime);
    const otGain = ctx.createGain();
    otGain.gain.value = 0.28;

    sub.connect(subGain);
    body.connect(bodyGain);
    overtone.connect(otGain);
    subGain.connect(lp);
    bodyGain.connect(lp);
    otGain.connect(lp);
    lp.connect(env);
    env.connect(this.masterGain);

    sub.start(startTime);
    body.start(startTime);
    overtone.start(startTime);
    sub.stop(startTime + dur + 0.02);
    body.stop(startTime + dur + 0.02);
    overtone.stop(startTime + dur + 0.02);
  }

  /**
   * Soft mellow Rhodes-style electric piano chord pad for backing-band warmth.
   */
  playKeysChord(midiNotes, when = 0, durationSec = 1.4, velocity = 0.42) {
    if (!Array.isArray(midiNotes) || midiNotes.length === 0) return;
    const ctx = this.ensureContext();
    const startTime = when > 0 ? when : ctx.currentTime;
    const dur = Math.max(0.25, durationSec);
    const perNoteVel = (Math.max(0.05, Math.min(1, velocity)) / Math.sqrt(midiNotes.length)) * 0.68;

    const bus = ctx.createBiquadFilter();
    bus.type = 'lowpass';
    bus.frequency.setValueAtTime(2550, startTime);
    bus.Q.setValueAtTime(0.6, startTime);
    bus.connect(this.masterGain);

    midiNotes.forEach((midi, idx) => {
      const t0 = startTime + idx * 0.011; // subtle natural pianist hand roll
      const freq = midiToFreq(midi);

      // Warm fundamental body
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0008, t0);
      gain.gain.linearRampToValueAtTime(perNoteVel, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(perNoteVel * 0.56, t0 + dur * 0.55);
      gain.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
      osc.connect(gain);
      gain.connect(bus);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);

      // Gentle Rhodes bell-tine overtone (2x harmonic, fast decay)
      const tine = ctx.createOscillator();
      tine.type = 'sine';
      tine.frequency.setValueAtTime(freq * 2, t0);
      const tGain = ctx.createGain();
      tGain.gain.setValueAtTime(0.0008, t0);
      tGain.gain.linearRampToValueAtTime(perNoteVel * 0.3, t0 + 0.006);
      tGain.gain.exponentialRampToValueAtTime(0.0008, t0 + Math.min(0.24, dur * 0.36));
      tine.connect(tGain);
      tGain.connect(bus);
      tine.start(t0);
      tine.stop(t0 + Math.min(0.27, dur * 0.42));
    });
  }

  /**
   * Pure equal-temperament acoustic grand piano single note for ear training.
   * Layered harmonic partials + crisp felt-hammer attack + singing soundboard filter,
   * tuned to match Guitar/Ukulele perceived loudness on both headphones and phone speakers.
   */
  playPianoNote(midi, when = 0, durationSec = 1.75, velocity = 0.78) {
    const ctx = this.ensureContext();
    this._notifyIfMuted(ctx);
    if (this._shouldDeferLiveNote(ctx, when)) {
      ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') {
            this.playPianoNote(midi, ctx.currentTime + 0.005, durationSec, velocity);
          }
        })
        .catch(() => {});
      return;
    }
    const startTime = when > 0 ? when : ctx.currentTime;
    const freq = midiToFreq(midi);
    const vel = Math.max(0.05, Math.min(1.2, velocity));
    // Higher piano strings naturally decay slightly faster than warm bass strings
    const pitchScale = Math.max(0.6, Math.min(1.15, 1.12 - (midi - 48) * 0.014));
    const dur = Math.max(0.4, durationSec * pitchScale);

    // Open, singing piano soundboard filter (preserves 1–3.5 kHz presence for phone speakers)
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.setValueAtTime(0.7, startTime);
    lp.frequency.setValueAtTime(Math.min(6800, Math.max(3000, freq * 11)), startTime);
    lp.frequency.exponentialRampToValueAtTime(
      Math.min(3400, Math.max(1500, freq * 5.2)),
      startTime + Math.min(0.55, dur * 0.45)
    );
    lp.connect(this.masterGain);

    // Exact integer harmonics (1x–5x) for rock-solid intonation & clear mobile speaker projection
    const partials = [
      { mult: 1, amp: 0.56, decay: 1.0 },
      { mult: 2, amp: 0.3, decay: 0.78 },
      { mult: 3, amp: 0.16, decay: 0.58 },
      { mult: 4, amp: 0.085, decay: 0.42 },
      { mult: 5, amp: 0.042, decay: 0.3 },
    ];

    partials.forEach((p) => {
      if (freq * p.mult > 12000) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * p.mult, startTime);

      const pDur = Math.max(0.11, dur * p.decay);
      const peak = p.amp * vel;
      gain.gain.setValueAtTime(0.0008, startTime);
      gain.gain.linearRampToValueAtTime(peak, startTime + 0.004);
      // Natural two-stage acoustic piano decay with fuller singing sustain body
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0008, peak * 0.5), startTime + Math.min(0.32, pDur * 0.32));
      gain.gain.exponentialRampToValueAtTime(0.0008, startTime + pDur);

      osc.connect(gain);
      gain.connect(lp);
      osc.start(startTime);
      osc.stop(startTime + pDur + 0.02);
    });

    // Crisp acoustic felt-hammer strike transient
    const hammer = ctx.createBufferSource();
    hammer.buffer = this.getNoiseBuffer();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(Math.min(3600, Math.max(1400, freq * 5.0)), startTime);
    bp.Q.setValueAtTime(1.5, startTime);
    const hGain = ctx.createGain();
    hGain.gain.setValueAtTime(0.0008, startTime);
    hGain.gain.linearRampToValueAtTime(0.13 * vel, startTime + 0.0018);
    hGain.gain.exponentialRampToValueAtTime(0.0008, startTime + 0.016);
    hammer.connect(bp);
    bp.connect(hGain);
    hGain.connect(this.masterGain);
    hammer.start(startTime);
    hammer.stop(startTime + 0.022);
  }

  /**
   * Plays a chord object on acoustic grand piano with clear ear-training voicing:
   * left-hand bass root (A2–G#3, respecting slash chords) + right-hand close-position chord (G3–E5).
   * mode: 'down' (block chord) | 'arpeggio' (slow broken chord low-to-high)
   */
  playPianoChord(chord, instrumentId = 'guitar', options = {}) {
    if (!chord) return;
    const ctx = this.ensureContext();
    this._notifyIfMuted(ctx);
    const { mode = 'down', when = 0, lowG = false, velocity = 0.78 } = options;
    if (this._shouldDeferLiveNote(ctx, when)) {
      ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') {
            this.playPianoChord(chord, instrumentId, { ...options, when: ctx.currentTime + 0.005 });
          }
        })
        .catch(() => {});
      return;
    }
    const startTime = when > 0 ? when : ctx.currentTime;

    const noteNameToPc = (name) => {
      if (!name) return 0;
      const flatMap = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#' };
      const idx = NOTE_NAMES.indexOf(flatMap[name] || name);
      return idx >= 0 ? idx : 0;
    };

    // Extract actual sounding pitch classes from the chord so 7ths, sus4, add9, etc. are 100% accurate
    const tuning = getInstrumentTuning(instrumentId, lowG);
    const pcs = new Set();
    if (Array.isArray(chord.frets)) {
      chord.frets.forEach((f, idx) => {
        if (f >= 0 && tuning[idx]) {
          pcs.add((tuning[idx].midi + f) % 12);
        }
      });
    }
    const rootPc = noteNameToPc(chord.root || 'C');
    if (pcs.size === 0) {
      pcs.add(rootPc);
      pcs.add((rootPc + 4) % 12);
      pcs.add((rootPc + 7) % 12);
    }

    // Left-hand bass note (respects slash chords like G/B or C/G) in warm A2–G#3 register (MIDI 45–56)
    let bassNoteName = chord.root || 'C';
    if (chord.id && chord.id.includes('/')) {
      const slash = chord.id.split('/')[1];
      if (slash) bassNoteName = slash;
    }
    const bassPc = noteNameToPc(bassNoteName);
    let bassMidi = 48 + bassPc;
    if (bassMidi > 56) bassMidi -= 12;

    // Right-hand chord tones stacked cleanly in bright mid register (MIDI 57–77)
    const orderedPcs = [...pcs].sort((a, b) => ((a - rootPc + 12) % 12) - ((b - rootPc + 12) % 12));
    let rhRoot = 60 + rootPc;
    if (rhRoot > 67) rhRoot -= 12;
    const rhNotes = [rhRoot];
    orderedPcs.slice(1).forEach((pc) => {
      let m = 60 + pc;
      while (m <= rhRoot) m += 12;
      while (m - rhRoot > 15) m -= 12;
      if (!rhNotes.includes(m)) rhNotes.push(m);
    });
    rhNotes.sort((a, b) => a - b);

    // Combine bass + right hand (guarantee clear separation without unison collision)
    const midiNotes = [bassMidi, ...rhNotes.filter((m) => m !== bassMidi)];
    const isArp = mode === 'arpeggio';
    const spacing = isArp ? 0.165 : 0.011;
    const perNoteVel = (velocity / Math.sqrt(Math.max(1, midiNotes.length))) * 1.15;
    const noteDur = isArp ? 1.65 : 1.8;

    midiNotes.forEach((midi, idx) => {
      const velScale = idx === 0 ? 1.04 : 0.98;
      this.playPianoNote(midi, startTime + idx * spacing, noteDur, perNoteVel * velScale);
    });
  }
}
