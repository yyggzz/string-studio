/**
 * Tab 5: Live Microphone Tuner + Reference-Pitch Tuning Pegs.
 */

import { getInstrumentTuning, getStringLabel, midiToFreq } from '../data/musicData.js';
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
      updateStatusUI();
      updateLevelMeter(0);
    }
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
      // Some mobile browsers reject strict audio constraints; retry with plain { audio: true }
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError' || err?.name === 'NotFoundError') {
        throw err;
      }
      return await navigator.mediaDevices.getUserMedia({ audio: true });
    }
  }

  async function startMic() {
    stop();
    micErrorKey = '';

    // Create dedicated AudioContext synchronously inside user click gesture (critical for iOS Safari)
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

      // Re-resume AFTER getUserMedia resolves because iOS Safari interrupts AudioContext during permission prompts
      if (micCtx.state !== 'running') {
        await micCtx.resume();
      }

      sourceNode = micCtx.createMediaStreamSource(stream);
      analyser = micCtx.createAnalyser();
      analyser.fftSize = 4096;
      analyser.smoothingTimeConstant = 0;

      // Connect through a zero-gain sink to destination so iOS Safari / WebKit actively pulls audio frames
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
    const status = rootEl.querySelector('#tuner-status-line');
    if (btn) {
      btn.textContent = micActive ? t.stopMic : t.startMic;
      btn.classList.toggle('is-stop', micActive);
    }
    if (status) {
      status.textContent = micActive ? t.listening : t.micIdle;
    }
  }

  function updateGauge(freq) {
    if (!rootEl) return;
    const t = app.t().tuner;
    const lang = app.state.lang;
    const tuning = getInstrumentTuning(app.state.instrument, app.state.lowG);
    const noteInfo = freqToNoteInfo(freq);
    const closest = findClosestString(freq, tuning);

    // Smooth needle motion
    const clampedCents = Math.max(-50, Math.min(50, noteInfo.cents));
    smoothCents = smoothCents * 0.65 + clampedCents * 0.35;
    const angle = (smoothCents / 50) * 62; // -62deg to +62deg

    const needle = rootEl.querySelector('#tuner-needle');
    if (needle) {
      needle.setAttribute('transform', `rotate(${angle.toFixed(1)} 150 142)`);
    }

    const inTune = Math.abs(noteInfo.cents) <= 5;
    const noteEl = rootEl.querySelector('#tuner-note-display');
    const hzEl = rootEl.querySelector('#tuner-hz-display');
    const stateEl = rootEl.querySelector('#tuner-tune-verdict');
    const closestEl = rootEl.querySelector('#tuner-closest-str');

    if (noteEl) {
      noteEl.textContent = noteInfo.full;
      noteEl.classList.toggle('is-intune', inTune);
    }
    if (hzEl) {
      const sign = noteInfo.cents > 0 ? '+' : '';
      hzEl.textContent = `${freq.toFixed(1)} Hz  (${sign}${noteInfo.cents} ${t.cents})`;
    }
    if (stateEl) {
      stateEl.textContent = inTune ? t.inTune : noteInfo.cents < 0 ? t.flat : t.sharp;
      stateEl.className = `tuner-verdict ${inTune ? 'is-ok' : 'is-warn'}`;
    }
    if (closestEl) {
      closestEl.textContent = `${t.closestString}: ${getStringLabel(closest.string, lang)} (${closest.targetFreq.toFixed(1)} Hz)`;
    }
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
        <button type="button" class="btn-primary btn-lg ${micActive ? 'is-stop' : ''}" id="tuner-mic-btn">
          ${micActive ? t.stopMic : t.startMic}
        </button>
      </div>

      ${errorMsg ? `<div class="alert-banner">${errorMsg}</div>` : ''}

      <div class="tuner-layout-grid">
        <div class="card tuner-meter-card">
          <div class="tuner-svg-wrap">
            <svg viewBox="0 0 300 170" class="tuner-gauge-svg" aria-label="Tuner Gauge">
              <!-- Outer arc -->
              <path d="M 30 142 A 120 120 0 0 1 270 142" fill="none" class="gauge-track" stroke-width="10" stroke-linecap="round" />
              <!-- Center in-tune green arc -->
              <path d="M 134 23 A 120 120 0 0 1 166 23" fill="none" class="gauge-ok-arc" stroke-width="12" stroke-linecap="round" />
              <!-- Tick labels -->
              <text x="26" y="162" text-anchor="middle" class="gauge-label">-50♭</text>
              <text x="150" y="14" text-anchor="middle" class="gauge-label is-center">0</text>
              <text x="274" y="162" text-anchor="middle" class="gauge-label">+50♯</text>
              <!-- Needle -->
              <g id="tuner-needle" transform="rotate(0 150 142)">
                <line x1="150" y1="142" x2="150" y2="34" class="gauge-needle" stroke-width="4" stroke-linecap="round" />
              </g>
              <circle cx="150" cy="142" r="9" class="gauge-pivot" />
            </svg>
          </div>

          <div class="tuner-readout">
            <div class="tuner-note-big" id="tuner-note-display">--</div>
            <div class="tuner-hz" id="tuner-hz-display">440.0 Hz</div>
            <div class="tuner-verdict" id="tuner-tune-verdict"></div>
            <div class="hint-text" id="tuner-closest-str"></div>
            <div class="hint-text" id="tuner-status-line">${micActive ? t.listening : t.micIdle}</div>
            <div class="tuner-level-row">
              <span class="tuner-level-label">${t.micSignal}</span>
              <div class="tuner-level-track"><div class="tuner-level-fill" id="tuner-level-fill"></div></div>
            </div>
          </div>
        </div>

        <div class="card tuner-pegs-card">
          <div class="group-label">${t.refTonesTitle}</div>
          <p class="hint-text">${t.refTonesHint}</p>

          <div class="tuning-pegs-grid">
            ${tuning
              .map((str) => {
                const hz = midiToFreq(str.midi).toFixed(1);
                const pegLabel = lang === 'en' ? `String ${str.stringNum}` : `${str.stringNum}弦`;
                return `<button type="button" class="tuning-peg-btn" data-peg-midi="${str.midi}">
                  <span class="peg-str-num">${pegLabel}</span>
                  <strong class="peg-note">${str.note}${str.octave}</strong>
                  <span class="peg-hz">${hz} Hz</span>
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
