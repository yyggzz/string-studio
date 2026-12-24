/**
 * Tab 4: Live Microphone Tuner + Reference-Pitch Strings.
 * Features dedicated AudioContext lifecycle (iOS Safari safe), silent sink node,
 * 4096-sample YIN pitch detection (55–1100 Hz), clean visual hierarchy, and
 * live closest-string card highlighting.
 */

import { getInstrumentTuning, midiToFreq } from '../data/musicData.js';
import { computeRms, detectPitch, findClosestString, freqToNoteInfo } from '../audio/pitchDetector.js';

const IN_TUNE_ENTER_CENTS = 5;
const IN_TUNE_EXIT_CENTS = 6.5;
const LOCK_HOLD_MS = 420;
const LOCK_KEEP_SILENCE_MS = 950;
const SILENCE_RETURN_MS = 1200;
const TEXT_UPDATE_MS = 120;
const MEDIAN_WINDOW = 5;
const NOTE_CONFIRM_FRAMES = 3;

// Semi-circular gauge geometry: ±50 cents maps 1:1 to ±75° (1.5° per cent)
const GAUGE_CX = 150;
const GAUGE_CY = 148;
const GAUGE_R = 114;
const GAUGE_MAX_DEG = 75;

function centsToDeg(cents) {
  return (cents / 50) * GAUGE_MAX_DEG;
}

function gaugePt(radius, deg) {
  const rad = (deg * Math.PI) / 180;
  return {
    x: GAUGE_CX + radius * Math.sin(rad),
    y: GAUGE_CY - radius * Math.cos(rad),
  };
}

function gaugeArcPath(radius, startDeg, endDeg) {
  const p0 = gaugePt(radius, startDeg);
  const p1 = gaugePt(radius, endDeg);
  return `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} A ${radius} ${radius} 0 0 1 ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
}

function buildGaugeTicksSvg() {
  let ticks = '';
  for (let c = -50; c <= 50; c += 5) {
    const deg = centsToDeg(c);
    const isZero = c === 0;
    const isMajor = c % 10 === 0;
    const isInGreen = Math.abs(c) <= IN_TUNE_ENTER_CENTS;
    const rOuter = 104;
    const rInner = isZero ? 91 : isMajor ? 94 : 98.5;
    const pOut = gaugePt(rOuter, deg);
    const pIn = gaugePt(rInner, deg);
    const cls = `gauge-tick ${isZero ? 'is-zero' : isMajor ? 'is-major' : 'is-minor'}${isInGreen ? ' is-green' : ''}`;
    const sw = isZero ? 2.4 : isMajor ? 2 : 1.35;
    ticks += `<line x1="${pOut.x.toFixed(1)}" y1="${pOut.y.toFixed(1)}" x2="${pIn.x.toFixed(1)}" y2="${pIn.y.toFixed(1)}" class="${cls}" stroke-width="${sw}" stroke-linecap="round" />`;
  }
  return ticks;
}

function medianOf(arr) {
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function isEmbeddedFrame() {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function createTunerView(app) {
  let micActive = false;
  let micErrorKey = ''; // '' | 'micDenied' | 'micNotFound' | 'micBlocked' | 'micEmbedded'
  let stream = null;
  let micCtx = null;
  let sourceNode = null;
  let analyser = null;
  let silentGain = null;
  let rafId = null;
  let rootEl = null;

  // Smoothing & stability lock state
  let smoothCents = 0;
  let targetCents = 0;
  let freqHistory = [];
  let displayedMidi = null;
  let candidateMidi = null;
  let candidateCount = 0;
  let inTuneActive = false;
  let inTuneSince = 0;
  let isLocked = false;
  let lastSignalTime = 0;
  let lastTextUpdate = 0;
  let lastTickTime = 0;
  let smoothLevel = 0;

  function resetTrackingState() {
    smoothCents = 0;
    targetCents = 0;
    freqHistory = [];
    displayedMidi = null;
    candidateMidi = null;
    candidateCount = 0;
    inTuneActive = false;
    inTuneSince = 0;
    isLocked = false;
    lastSignalTime = 0;
    lastTextUpdate = 0;
    lastTickTime = 0;
    smoothLevel = 0;
  }

  function applyLockVisuals(locked, inTune) {
    if (!rootEl) return;
    const card = rootEl.querySelector('#tuner-meter-card');
    const needleLine = rootEl.querySelector('#tuner-needle-line');
    const pivot = rootEl.querySelector('#tuner-pivot');
    const lockBadge = rootEl.querySelector('#tuner-lock-badge');
    const okGlow = rootEl.querySelector('#tuner-ok-glow');
    const noteEl = rootEl.querySelector('#tuner-note-display');

    card?.classList.toggle('is-locked-intune', locked);
    needleLine?.classList.toggle('is-intune', inTune || locked);
    pivot?.classList.toggle('is-intune', locked);
    lockBadge?.classList.toggle('is-visible', locked);
    okGlow?.classList.toggle('is-active', locked);
    noteEl?.classList.toggle('is-intune', inTune || locked);
    noteEl?.classList.toggle('is-locked', locked);
  }

  function stop() {
    micActive = false;
    app.syncWakeLock?.();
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
    app.synth.setAudioSessionType('playback');
    resetTrackingState();
    if (rootEl) {
      const needle = rootEl.querySelector('#tuner-needle');
      const noteEl = rootEl.querySelector('#tuner-note-display');
      const hzEl = rootEl.querySelector('#tuner-hz-display');
      const verdict = rootEl.querySelector('#tuner-tune-verdict');
      if (needle) needle.setAttribute('transform', `rotate(0 ${GAUGE_CX} ${GAUGE_CY})`);
      if (noteEl) noteEl.textContent = '--';
      if (hzEl) hzEl.textContent = app.t().tuner.refPitchIdle;
      if (verdict) delete verdict.dataset.locked;
      applyLockVisuals(false, false);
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
      app.synth.setAudioSessionType('play-and-record');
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
      app.syncWakeLock?.();
      resetTrackingState();
      lastTickTime = performance.now();
      if (rootEl) {
        const alertEl = rootEl.querySelector('.alert-banner');
        if (alertEl) alertEl.remove();
        updateStatusUI();
      }

      const floatBuf = new Float32Array(analyser.fftSize);
      const byteBuf = new Uint8Array(analyser.fftSize);

      const tick = (now = performance.now()) => {
        if (!micActive || !analyser || !micCtx) return;

        const dt = Math.max(0.008, Math.min(0.1, (now - lastTickTime) / 1000));
        lastTickTime = now;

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
        smoothLevel = smoothLevel * 0.78 + rms * 0.22;
        updateLevelMeter(smoothLevel);

        const freq = detectPitch(floatBuf, micCtx.sampleRate);
        processPitchFrame(freq, now, dt);

        rafId = requestAnimationFrame(tick);
      };
      tick(performance.now());
    } catch (err) {
      stop();
      if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
        micErrorKey = 'micNotFound';
      } else if (isEmbeddedFrame()) {
        micErrorKey = 'micEmbedded';
      } else if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        micErrorKey = 'micDenied';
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

  function processPitchFrame(rawFreq, now, dt) {
    if (!rootEl) return;
    const t = app.t().tuner;
    const tuning = getInstrumentTuning(app.state.instrument, app.state.lowG);
    const needle = rootEl.querySelector('#tuner-needle');
    const noteEl = rootEl.querySelector('#tuner-note-display');
    const hzEl = rootEl.querySelector('#tuner-hz-display');
    const stateEl = rootEl.querySelector('#tuner-tune-verdict');

    if (rawFreq) {
      lastSignalTime = now;

      // Reject sudden 1-frame harmonic/octave outliers via sliding 5-frame median
      freqHistory.push(rawFreq);
      if (freqHistory.length > MEDIAN_WINDOW) freqHistory.shift();
      const stableFreq = freqHistory.length >= 3 ? medianOf(freqHistory) : rawFreq;
      const noteInfo = freqToNoteInfo(stableFreq);

      // Debounce note switching so brief pick-attack transients never flicker the note name
      if (displayedMidi === null) {
        displayedMidi = noteInfo.midi;
        candidateMidi = null;
        candidateCount = 0;
      } else if (noteInfo.midi === displayedMidi) {
        candidateMidi = null;
        candidateCount = 0;
      } else {
        if (candidateMidi === noteInfo.midi) {
          candidateCount++;
        } else {
          candidateMidi = noteInfo.midi;
          candidateCount = 1;
        }
        if (candidateCount >= NOTE_CONFIRM_FRAMES) {
          displayedMidi = noteInfo.midi;
          candidateMidi = null;
          candidateCount = 0;
          freqHistory = [stableFreq];
          inTuneActive = false;
          inTuneSince = 0;
          isLocked = false;
        }
      }

      const dispInfo = freqToNoteInfo(midiToFreq(displayedMidi));
      const relCents = 1200 * Math.log2(stableFreq / dispInfo.targetFreq);
      targetCents = Math.max(-50, Math.min(50, relCents));

      // Frame-rate-independent smooth analog damping (extra calm inside the green zone)
      const tau = inTuneActive ? 0.145 : 0.105;
      const alpha = 1 - Math.exp(-dt / tau);
      smoothCents += (targetCents - smoothCents) * alpha;

      // Hysteresis around ±5 cents so boundary never flickers
      const tol = inTuneActive ? IN_TUNE_EXIT_CENTS : IN_TUNE_ENTER_CENTS;
      const nowInTune = Math.abs(smoothCents) <= tol;

      if (nowInTune) {
        if (!inTuneActive) {
          inTuneActive = true;
          inTuneSince = now;
        } else if (!isLocked && now - inTuneSince >= LOCK_HOLD_MS) {
          isLocked = true;
        }
      } else {
        inTuneActive = false;
        inTuneSince = 0;
        isLocked = false;
      }

      if (needle) {
        const angle = centsToDeg(smoothCents);
        needle.setAttribute('transform', `rotate(${angle.toFixed(1)} ${GAUGE_CX} ${GAUGE_CY})`);
      }
      applyLockVisuals(isLocked, inTuneActive);

      // Throttle numeric text & verdict updates (~8 Hz) so numbers stay calm and readable
      const shouldUpdateText = now - lastTextUpdate >= TEXT_UPDATE_MS || isLocked;
      if (shouldUpdateText) {
        lastTextUpdate = now;
        const roundedCents = Math.round(smoothCents);
        if (noteEl) noteEl.textContent = dispInfo.full;
        if (hzEl) {
          const sign = roundedCents > 0 ? '+' : '';
          hzEl.textContent = `${stableFreq.toFixed(1)} Hz · ${sign}${roundedCents} ${t.cents}`;
        }
        if (stateEl) {
          stateEl.dataset.locked = '1';
          if (isLocked) {
            stateEl.textContent = t.inTuneLocked;
            stateEl.className = 'tuner-verdict-pill is-locked';
          } else if (inTuneActive) {
            stateEl.textContent = t.inTuneHold;
            stateEl.className = 'tuner-verdict-pill is-ok';
          } else {
            stateEl.textContent = smoothCents < 0 ? t.flat : t.sharp;
            stateEl.className = `tuner-verdict-pill ${smoothCents < 0 ? 'is-flat' : 'is-sharp'}`;
          }
        }

        // Highlight matching open string card cleanly
        const closest = findClosestString(stableFreq, tuning);
        const closestIdx = tuning.indexOf(closest.string);
        const closestInTune = Math.abs(closest.cents) <= tol;
        rootEl.querySelectorAll('[data-peg-idx]').forEach((el) => {
          const idx = Number(el.dataset.pegIdx);
          el.classList.toggle('is-detected', idx === closestIdx);
          el.classList.toggle('is-detected-ok', idx === closestIdx && (isLocked || closestInTune));
        });
      }
      return;
    }

    // No active pitch on this frame: hold lock celebration briefly as string decays, then glide back cleanly
    const silentFor = lastSignalTime ? now - lastSignalTime : Infinity;
    if (isLocked && silentFor < LOCK_KEEP_SILENCE_MS) {
      // Gently center needle at 0 while keeping the emerald lock glow visible
      const alpha = 1 - Math.exp(-dt / 0.18);
      smoothCents += (0 - smoothCents) * alpha;
      if (needle) {
        const angle = centsToDeg(smoothCents);
        needle.setAttribute('transform', `rotate(${angle.toFixed(1)} ${GAUGE_CX} ${GAUGE_CY})`);
      }
      return;
    }

    if (silentFor >= SILENCE_RETURN_MS) {
      freqHistory = [];
      displayedMidi = null;
      candidateMidi = null;
      candidateCount = 0;
      inTuneActive = false;
      inTuneSince = 0;
      isLocked = false;
      targetCents = 0;

      const alpha = 1 - Math.exp(-dt / 0.16);
      smoothCents += (0 - smoothCents) * alpha;
      if (Math.abs(smoothCents) < 0.08) smoothCents = 0;
      if (needle) {
        const angle = centsToDeg(smoothCents);
        needle.setAttribute('transform', `rotate(${angle.toFixed(1)} ${GAUGE_CX} ${GAUGE_CY})`);
      }
      applyLockVisuals(false, false);
      clearClosestStringHighlight();
      if (stateEl && stateEl.dataset.locked) {
        delete stateEl.dataset.locked;
        stateEl.textContent = t.listening;
        stateEl.className = 'tuner-verdict-pill is-idle';
      }
    }
  }

  function render(container) {
    rootEl = container;
    const t = app.t().tuner;
    const lang = app.state.lang;
    const inst = app.state.instrument;
    const tuning = getInstrumentTuning(inst, app.state.lowG);
    const errorMsg = micErrorKey ? t[micErrorKey] || t.micBlocked : '';
    const standaloneUrl = `https://stringstudio.app/?lang=${lang === 'en' ? 'en' : 'zh'}`;
    const errorHtml = errorMsg
      ? `<div class="alert-banner"><span>${errorMsg}</span>${
          micErrorKey === 'micEmbedded'
            ? `<a class="alert-banner-link" href="${standaloneUrl}" target="_blank" rel="noopener noreferrer">${t.openStandalone}</a>`
            : ''
        }</div>`
      : '';

    const fullArc = gaugeArcPath(GAUGE_R, -GAUGE_MAX_DEG, GAUGE_MAX_DEG);
    const greenHalfDeg = centsToDeg(IN_TUNE_ENTER_CENTS);
    const okArc = gaugeArcPath(GAUGE_R, -greenHalfDeg, greenHalfDeg);
    const lblNeg20 = gaugePt(129, centsToDeg(-20));
    const lblPos20 = gaugePt(129, centsToDeg(20));

    container.innerHTML = `
      <div class="section-header">
        <div>
          <h2 class="section-title">${t.title}</h2>
          <p class="section-subtitle">${t.subtitle}</p>
        </div>
      </div>

      ${errorHtml}

      <div class="tuner-layout-grid">
        <div class="card tuner-meter-card" id="tuner-meter-card">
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
            <svg viewBox="0 0 300 172" class="tuner-gauge-svg" aria-label="Tuner Gauge">
              <!-- Graduated semi-circular arc (±50 cents = ±75°) -->
              <path d="${fullArc}" fill="none" class="gauge-track" stroke-width="9" stroke-linecap="round" />
              <!-- Soft halo behind exact ±5 cent green zone (lights up when locked in tune) -->
              <path id="tuner-ok-glow" d="${okArc}" fill="none" class="gauge-ok-glow" stroke-width="22" stroke-linecap="round" />
              <!-- Exact ±5 cents in-tune green arc -->
              <path d="${okArc}" fill="none" class="gauge-ok-arc" stroke-width="11" stroke-linecap="round" />
              <!-- Crisp 5-cent minor & 10-cent major graduated ticks -->
              ${buildGaugeTicksSvg()}
              <!-- Scale labels aligned directly to ticks -->
              <text x="34" y="139" text-anchor="middle" class="gauge-label">-50♭</text>
              <text x="${lblNeg20.x.toFixed(1)}" y="${(lblNeg20.y + 3).toFixed(1)}" text-anchor="middle" class="gauge-label is-sub">-20</text>
              <text x="${GAUGE_CX}" y="18" text-anchor="middle" class="gauge-label is-center">0</text>
              <text x="${lblPos20.x.toFixed(1)}" y="${(lblPos20.y + 3).toFixed(1)}" text-anchor="middle" class="gauge-label is-sub">+20</text>
              <text x="266" y="139" text-anchor="middle" class="gauge-label">+50♯</text>
              <g id="tuner-needle" transform="rotate(0 ${GAUGE_CX} ${GAUGE_CY})">
                <line id="tuner-needle-line" x1="${GAUGE_CX}" y1="${GAUGE_CY}" x2="${GAUGE_CX}" y2="41" class="gauge-needle" stroke-width="3.8" stroke-linecap="round" />
              </g>
              <circle id="tuner-pivot" cx="${GAUGE_CX}" cy="${GAUGE_CY}" r="8" class="gauge-pivot" />
              <!-- Unmistakable center emerald checkmark medallion when locked in tune -->
              <g id="tuner-lock-badge" class="gauge-lock-badge" aria-hidden="true">
                <circle cx="${GAUGE_CX}" cy="100" r="23" class="gauge-lock-ring" />
                <circle cx="${GAUGE_CX}" cy="100" r="18" class="gauge-lock-fill" />
                <path d="M 142 100.5 L 147.8 106 L 159 94.5" fill="none" class="gauge-lock-check" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" />
              </g>
            </svg>
          </div>

          <div class="tuner-readout">
            <div class="tuner-note-big" id="tuner-note-display">--</div>
            <div class="tuner-hz" id="tuner-hz-display">${t.refPitchIdle}</div>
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
                    ? [6.0, 4.8, 3.8, 2.8, 1.9, 1.2][idx] || 2
                    : [app.state.lowG ? 5.4 : 2.1, 4.2, 2.8, 1.4][idx] || 2;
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
    isActive() {
      return micActive;
    },
  };
}
