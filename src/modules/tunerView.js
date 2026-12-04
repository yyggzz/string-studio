/**
 * Tab 4: Live Microphone Tuner + Reference-Pitch Strings.
 * Features dedicated AudioContext lifecycle (iOS Safari safe), silent sink node,
 * 4096-sample YIN pitch detection (55–1100 Hz), clean visual hierarchy, and
 * live closest-string card highlighting.
 */

import { getInstrumentTuning, midiToFreq } from '../data/musicData.js';
import { computeRms, detectPitch, findClosestString, freqToNoteInfo } from '../audio/pitchDetector.js';

export function createTunerView(app) {
  let micActive = false;
  let micErrorKey = ''; // '' | 'micDenied' | 'micNotFound' | 'micBlocked'
  let stream = null;
  let micCtx = null;
  let sourceNode = null;
  let analyser = null;
  let silentGain = null;
  let rafId = null;
  let smoothCents = 0;
  let rootEl = null;

  function stop() {
    micActive = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    try {
      sourceNode?.disconnect();
    } catch {
      // ignore
    }
    try {
      analyser?.disconnect();
    } catch {
      // ignore
    }
    try {
      silentGain?.disconnect();
    } catch {
      // ignore
    }
    sourceNode = null;
    analyser = null;
    silentGain = null;

    if (stream) {
      stream.getTracks().forEach((tr) => tr.stop());
      stream = null;
    }
    if (micCtx) {
      micCtx.close().catch(() => {});
      micCtx = null;
    }
    if (rootEl) {
      smoothCents = 0;
      const needle = rootEl.querySelector('#tuner-needle');
      const needleLine = rootEl.querySelector('#tuner-needle-line');
      const noteEl = rootEl.querySelector('#tuner-note-display');
      const hzEl = rootEl.querySelector('#tuner-hz-display');
      const verdict = rootEl.querySelector('#tuner-tune-verdict');
      if (needle) needle.setAttribute('transform', 'rotate(0 150 142)');
      if (needleLine) needleLine.classList.remove('is-intune');
      if (noteEl) {
        noteEl.textContent = '--';
        noteEl.classList.remove('is-intune');
      }
      if (hzEl) hzEl.textContent = '440.0 Hz';
      if (verdict) delete verdict.dataset.locked;
      updateStatusUI();
      updateLevelMeter(0);
      clearClosestStringHighlight();
    }
  }

  function clearClosestStringHighlight() {
    if (!rootEl) return;
    rootEl.querySelectorAll('[data-peg-idx]').forEach((el) => {
      el.classList.remove('is-detected', 'is-detected-ok');
    });
  }

  async function requestMicStream() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const err = new Error('getUserMedia unavailable');
      err.name = 'NotSupportedError';
      throw err;
    }
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
    } catch (err) {
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError' || err?.name === 'NotFoundError') {
        throw err;
      }
      return await navigator.mediaDevices.getUserMedia({ audio: true });
    }
  }

  async function startMic() {
    stop();
    micErrorKey = '';

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      micErrorKey = 'micBlocked';
      if (rootEl) render(rootEl);
      return;
    }

    try {
      micCtx = new AudioCtx();
      if (micCtx.state === 'suspended') {
        micCtx.resume().catch(() => {});
      }

      stream = await requestMicStream();

      if (micCtx.state !== 'running') {
        await micCtx.resume();
      }

      sourceNode = micCtx.createMediaStreamSource(stream);
      analyser = micCtx.createAnalyser();
      analyser.fftSize = 4096;
      analyser.smoothingTimeConstant = 0;

      // Silent sink guarantees WebKit / iOS Safari actively pulls audio frames
      silentGain = micCtx.createGain();
      silentGain.gain.value = 0;
      sourceNode.connect(analyser);
      analyser.connect(silentGain);
      silentGain.connect(micCtx.destination);

      micActive = true;
      if (rootEl) {
        const alertEl = rootEl.querySelector('.alert-banner');
        if (alertEl) alertEl.remove();
        updateStatusUI();
      }

      const floatBuf = new Float32Array(analyser.fftSize);
      const byteBuf = new Uint8Array(analyser.fftSize);

      const tick = () => {
        if (!micActive || !analyser || !micCtx) return;

        if (micCtx.state === 'suspended' || micCtx.state === 'interrupted') {
          micCtx.resume().catch(() => {});
        }

        if (typeof analyser.getFloatTimeDomainData === 'function') {
          analyser.getFloatTimeDomainData(floatBuf);
        } else {
          analyser.getByteTimeDomainData(byteBuf);
          for (let i = 0; i < byteBuf.length; i++) {
            floatBuf[i] = (byteBuf[i] - 128) / 128;
          }
        }

        const rms = computeRms(floatBuf);
        updateLevelMeter(rms);

        const freq = detectPitch(floatBuf, micCtx.sampleRate);
        if (freq) {
          updateGauge(freq);
        }
        rafId = requestAnimationFrame(tick);
      };
      tick();
    } catch (err) {
      stop();
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        micErrorKey = 'micDenied';
      } else if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
        micErrorKey = 'micNotFound';
      } else {
        micErrorKey = 'micBlocked';
      }
      if (rootEl) render(rootEl);
    }
  }

  function updateLevelMeter(rms) {
    if (!rootEl) return;
    const fill = rootEl.querySelector('#tuner-level-fill');
    if (!fill) return;
    const pct = Math.min(100, Math.round(Math.pow(Math.min(1, rms * 14), 0.7) * 100));
    fill.style.width = `${pct}%`;
    fill.classList.toggle('is-active', rms >= 0.0025);
  }

  function updateStatusUI() {
    if (!rootEl) return;
    const t = app.t().tuner;
    const btn = rootEl.querySelector('#tuner-mic-btn');
    const dot = rootEl.querySelector('#tuner-live-dot');
    const stateLabel = rootEl.querySelector('#tuner-live-label');
    const verdict = rootEl.querySelector('#tuner-tune-verdict');

    if (btn) {
      btn.textContent = micActive ? t.stopMic : t.startMic;
      btn.classList.toggle('is-stop', micActive);
    }
    if (dot) dot.classList.toggle('is-live', micActive);
    if (stateLabel) stateLabel.textContent = micActive ? t.statusOn : t.statusOff;
    if (verdict && !verdict.dataset.locked) {
      verdict.textContent = micActive ? t.listening : t.micIdle;
      verdict.className = 'tuner-verdict-pill is-idle';
    }
  }

  function updateGauge(freq) {
    if (!rootEl) return;
    const t = app.t().tuner;
    const tuning = getInstrumentTuning(app.state.instrument, app.state.lowG);
    const noteInfo = freqToNoteInfo(freq);
    const closest = findClosestString(freq, tuning);

    const clampedCents = Math.max(-50, Math.min(50, noteInfo.cents));
    smoothCents = smoothCents * 0.65 + clampedCents * 0.35;
    const angle = (smoothCents / 50) * 62;

    const inTune = Math.abs(noteInfo.cents) <= 5;
    const needle = rootEl.querySelector('#tuner-needle');
    const needleLine = rootEl.querySelector('#tuner-needle-line');
    if (needle) {
      needle.setAttribute('transform', `rotate(${angle.toFixed(1)} 150 142)`);
    }
    if (needleLine) {
      needleLine.classList.toggle('is-intune', inTune);
    }

    const noteEl = rootEl.querySelector('#tuner-note-display');
    const hzEl = rootEl.querySelector('#tuner-hz-display');
    const stateEl = rootEl.querySelector('#tuner-tune-verdict');

    if (noteEl) {
      noteEl.textContent = noteInfo.full;
      noteEl.classList.toggle('is-intune', inTune);
    }
    if (hzEl) {
      const sign = noteInfo.cents > 0 ? '+' : '';
      hzEl.textContent = `${freq.toFixed(1)} Hz · ${sign}${noteInfo.cents} ${t.cents}`;
    }
    if (stateEl) {
      stateEl.dataset.locked = '1';
      stateEl.textContent = inTune ? t.inTune : noteInfo.cents < 0 ? t.flat : t.sharp;
      stateEl.className = `tuner-verdict-pill ${inTune ? 'is-ok' : noteInfo.cents < 0 ? 'is-flat' : 'is-sharp'}`;
    }

    // Highlight matching string card on the right panel cleanly without extra text clutter
    const closestIdx = tuning.indexOf(closest.string);
    const closestInTune = Math.abs(closest.cents) <= 6;
    rootEl.querySelectorAll('[data-peg-idx]').forEach((el) => {
      const idx = Number(el.dataset.pegIdx);
      el.classList.toggle('is-detected', idx === closestIdx);
      el.classList.toggle('is-detected-ok', idx === closestIdx && closestInTune);
    });
  }

  function render(container) {
    rootEl = container;
    const t = app.t().tuner;
    const lang = app.state.lang;
    const inst = app.state.instrument;
    const tuning = getInstrumentTuning(inst, app.state.lowG);
    const errorMsg = micErrorKey ? t[micErrorKey] || t.micBlocked : '';

    container.innerHTML = `
      <div class="section-header">
        <div>
          <h2 class="section-title">${t.title}</h2>
          <p class="section-subtitle">${t.subtitle}</p>
        </div>
      </div>

      ${errorMsg ? `<div class="alert-banner">${errorMsg}</div>` : ''}

      <div class="tuner-layout-grid">
        <div class="card tuner-meter-card">
          <div class="tuner-card-topbar">
            <div class="tuner-live-status">
              <span class="tuner-live-dot ${micActive ? 'is-live' : ''}" id="tuner-live-dot"></span>
              <span class="tuner-live-label" id="tuner-live-label">${micActive ? t.statusOn : t.statusOff}</span>
              <div class="tuner-level-track"><div class="tuner-level-fill" id="tuner-level-fill"></div></div>
            </div>
            <button type="button" class="btn-primary ${micActive ? 'is-stop' : ''}" id="tuner-mic-btn">
              ${micActive ? t.stopMic : t.startMic}
            </button>
          </div>

          <div class="tuner-svg-wrap">
            <svg viewBox="0 0 300 168" class="tuner-gauge-svg" aria-label="Tuner Gauge">
              <path d="M 30 142 A 120 120 0 0 1 270 142" fill="none" class="gauge-track" stroke-width="10" stroke-linecap="round" />
              <path d="M 134 23 A 120 120 0 0 1 166 23" fill="none" class="gauge-ok-arc" stroke-width="12" stroke-linecap="round" />
              <text x="26" y="160" text-anchor="middle" class="gauge-label">-50♭</text>
              <text x="150" y="14" text-anchor="middle" class="gauge-label is-center">0</text>
              <text x="274" y="160" text-anchor="middle" class="gauge-label">+50♯</text>
              <g id="tuner-needle" transform="rotate(0 150 142)">
                <line id="tuner-needle-line" x1="150" y1="142" x2="150" y2="34" class="gauge-needle" stroke-width="4" stroke-linecap="round" />
              </g>
              <circle cx="150" cy="142" r="8.5" class="gauge-pivot" />
            </svg>
          </div>

          <div class="tuner-readout">
            <div class="tuner-note-big" id="tuner-note-display">--</div>
            <div class="tuner-hz" id="tuner-hz-display">440.0 Hz</div>
            <div class="tuner-verdict-pill is-idle" id="tuner-tune-verdict">${micActive ? t.listening : t.micIdle}</div>
          </div>

          <div class="tuner-range-foot">${t.rangeHint}</div>
        </div>

        <div class="card tuner-pegs-card">
          <div class="tuner-pegs-header">
            <h3 class="tuner-pegs-title">${t.refTonesTitle}</h3>
            <span class="tuner-tuning-pill">${tuning.map((s) => s.note).join(' · ')}</span>
          </div>
          <p class="hint-text tuner-pegs-hint">${t.refTonesHint}</p>

          <div class="tuning-pegs-list ${inst === 'ukulele' ? 'is-uke' : ''}">
            ${tuning
              .map((str, idx) => {
                const hz = midiToFreq(str.midi).toFixed(1);
                const pegLabel = lang === 'en' ? `String ${str.stringNum}` : `${str.stringNum}弦`;
                const thickness =
                  inst === 'guitar'
                    ? [3.8, 3.2, 2.7, 2.2, 1.7, 1.3][idx] || 2
                    : app.state.lowG
                      ? [3.2, 2.6, 2.0, 1.5][idx] || 2
                      : [1.8, 2.8, 2.2, 1.5][idx] || 2;
                return `<button type="button" class="tuning-peg-btn" data-peg-idx="${idx}" data-peg-midi="${str.midi}">
                  <span class="peg-str-badge ${lang === 'en' ? 'is-en' : ''}">${pegLabel}</span>
                  <strong class="peg-note">${str.note}<span class="peg-oct">${str.octave}</span></strong>
                  <span class="peg-string-vis" aria-hidden="true">
                    <span class="peg-string-line" style="height: ${thickness}px"></span>
                  </span>
                  <span class="peg-hz">${hz} Hz</span>
                  <span class="peg-play-icon" aria-hidden="true">
                    <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                      <polygon points="4 7.5 8 7.5 12 4.2 12 15.8 8 12.5 4 12.5" fill="currentColor" stroke="none"></polygon>
                      <path d="M14.5 7.4a3.6 3.6 0 0 1 0 5.2"></path>
                      <path d="M16.8 5.2a6.6 6.6 0 0 1 0 9.6"></path>
                    </svg>
                  </span>
                </button>`;
              })
              .join('')}
          </div>
        </div>
      </div>
    `;

    container.querySelector('#tuner-mic-btn')?.addEventListener('click', () => {
      if (micActive) stop();
      else startMic();
    });

    container.querySelectorAll('[data-peg-midi]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const midi = Number(btn.dataset.pegMidi);
        app.synth.playNoteMidi(midi, inst, 0, 0.92);
        btn.classList.remove('is-ringing');
        void btn.getBoundingClientRect();
        btn.classList.add('is-ringing');
      });
    });
  }

  return {
    render,
    stop,
  };
}
