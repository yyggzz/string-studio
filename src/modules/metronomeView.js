/**
 * Tab 5: Standalone Studio Metronome
 * Precision Web Audio lookahead scheduler with:
 * - 30–240 BPM fine adjustment (-5 / -1 / +1 / +5 + slider) & musical tempo markings
 * - Tap Tempo averaging (2–8 taps)
 * - 2/4, 3/4, 4/4, 6/8 time signatures with clickable per-beat accent / normal / mute states
 * - Quarter, eighth, triplet, and sixteenth subdivisions (1–4 clicks per beat)
 * - 8 synthesized click timbres: woodblock, kick & rim, mechanical, drumsticks, hi-hat, marimba, cowbell, digital
 */

const TIME_SIG_CONFIGS = {
  '4/4': { beats: 4, defaultLevels: [2, 1, 1, 1] },
  '3/4': { beats: 3, defaultLevels: [2, 1, 1] },
  '6/8': { beats: 6, defaultLevels: [2, 1, 1, 2, 1, 1] },
  '2/4': { beats: 2, defaultLevels: [2, 1] },
};

const ICO_PLAY = `<svg class="btn-svg-ico" viewBox="0 0 16 16" width="12" height="12" fill="currentColor" aria-hidden="true"><path d="M4.2 2.8l8.8 5.2-8.8 5.2V2.8z"></path></svg>`;
const ICO_STOP = `<svg class="btn-svg-ico" viewBox="0 0 16 16" width="11" height="11" fill="currentColor" aria-hidden="true"><rect x="3" y="3" width="10" height="10" rx="1.6"></rect></svg>`;

const QUICK_TEMPOS = [
  { bpm: 60, key: 'presetSlow' },
  { bpm: 80, key: 'presetBallad' },
  { bpm: 100, key: 'presetPop' },
  { bpm: 120, key: 'presetUpbeat' },
];

function getTempoMarking(bpm, lang) {
  if (bpm < 44) return lang === 'zh' ? '庄板 · Grave' : 'Grave';
  if (bpm < 60) return lang === 'zh' ? '广板 · Largo' : 'Largo';
  if (bpm < 76) return lang === 'zh' ? '慢板 · Adagio' : 'Adagio';
  if (bpm < 96) return lang === 'zh' ? '行板 · Andante' : 'Andante';
  if (bpm < 116) return lang === 'zh' ? '中板 · Moderato' : 'Moderato';
  if (bpm < 144) return lang === 'zh' ? '快板 · Allegro' : 'Allegro';
  if (bpm < 176) return lang === 'zh' ? '急快板 · Vivace' : 'Vivace';
  if (bpm < 200) return lang === 'zh' ? '急板 · Presto' : 'Presto';
  return lang === 'zh' ? '最急板 · Prestissimo' : 'Prestissimo';
}

export function createMetronomeView(app) {
  let bpm = 100;
  let timeSig = '4/4';
  let beatLevels = [...TIME_SIG_CONFIGS['4/4'].defaultLevels]; // 2=accent, 1=normal, 0=mute
  let subdivision = 1; // 1=quarter, 2=eighth, 3=triplet, 4=sixteenth
  let sound = 'wood'; // 'wood' | 'drum' | 'mech' | 'sticks' | 'hihat' | 'marimba' | 'cowbell' | 'digital'

  // Tap tempo timestamps
  let tapTimes = [];

  // Scheduler state
  let isRunning = false;
  let timerId = null;
  let nextStepTime = 0;
  let currentBeat = 0;
  let currentSub = 0;
  let rootEl = null;

  function clampBpm(val) {
    return Math.max(30, Math.min(240, Math.round(val)));
  }

  function setBpm(nextBpm) {
    bpm = clampBpm(nextBpm);
    if (!rootEl) return;
    const bpmNum = rootEl.querySelector('#metro-bpm-num');
    const bpmMark = rootEl.querySelector('#metro-tempo-mark');
    const slider = rootEl.querySelector('#metro-bpm-slider');
    if (bpmNum) bpmNum.textContent = String(bpm);
    if (bpmMark) bpmMark.textContent = getTempoMarking(bpm, app.state.lang);
    if (slider && Number(slider.value) !== bpm) slider.value = String(bpm);
    rootEl.querySelectorAll('[data-quick-bpm]').forEach((btn) => {
      btn.classList.toggle('is-active', Number(btn.dataset.quickBpm) === bpm);
    });
  }

  let startSessionId = 0;

  function stop() {
    startSessionId++;
    isRunning = false;
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
    app.syncWakeLock?.();
    if (rootEl) {
      updateRunningUI();
    }
  }

  function start() {
    if (isRunning) return;
    app.synth.unlock();
    const ctx = app.synth.ensureContext();
    app.synth._notifyIfMuted?.(ctx);
    const sid = ++startSessionId;
    isRunning = true;
    currentBeat = 0;
    currentSub = 0;
    app.syncWakeLock?.();
    updateRunningUI();

    const beginScheduler = () => {
      if (!isRunning || startSessionId !== sid) return;
      nextStepTime = ctx.currentTime + 0.05;
      const scheduleAhead = 0.12;
      timerId = setInterval(() => {
        if (!isRunning || startSessionId !== sid) return;
        // For 6/8, treat BPM as dotted-quarter-related eighth-note flow (2× eighth pulse at BPM)
        const beatSec = timeSig === '6/8' ? 60 / bpm / 2 : 60 / bpm;
        const stepSec = beatSec / subdivision;

        while (nextStepTime < ctx.currentTime + scheduleAhead) {
          scheduleStep(currentBeat, currentSub, nextStepTime, sid);
          nextStepTime += stepSec;
          currentSub++;
          if (currentSub >= subdivision) {
            currentSub = 0;
            currentBeat = (currentBeat + 1) % beatLevels.length;
            if (currentBeat === 0) {
              app.recordPractice(1);
            }
          }
        }
      }, 25);
    };

    if (ctx.state !== 'running' && typeof ctx.resume === 'function') {
      ctx
        .resume()
        .then(beginScheduler)
        .catch(() => {
          if (startSessionId === sid) stop();
        });
    } else {
      beginScheduler();
    }
  }

  const METRO_CLICK_GAIN = 1.85;

  function scheduleStep(beatIdx, subIdx, audioTime, sid) {
    const level = beatLevels[beatIdx] ?? 1;
    if (level > 0) {
      if (subIdx === 0) {
        app.synth.playClick(level === 2, audioTime, { sound, sub: false, gain: METRO_CLICK_GAIN });
      } else {
        app.synth.playClick(false, audioTime, { sound, sub: true, gain: METRO_CLICK_GAIN });
      }
    }

    const delayMs = Math.max(0, (audioTime - app.synth.ctx.currentTime) * 1000);
    setTimeout(() => {
      if (!isRunning || startSessionId !== sid || !rootEl) return;
      highlightBeat(beatIdx, subIdx, level);
    }, delayMs);
  }

  function highlightBeat(beatIdx, subIdx, level) {
    if (!rootEl) return;
    rootEl.querySelectorAll('.metro-beat-btn').forEach((el, idx) => {
      const isNow = idx === beatIdx;
      el.classList.toggle('is-hitting', isNow && subIdx === 0);
      el.classList.toggle('is-sub-hitting', isNow && subIdx > 0);
    });
    const dot = rootEl.querySelector('#metro-live-dot');
    if (dot && subIdx === 0 && level > 0) {
      dot.classList.remove('is-flash');
      void dot.getBoundingClientRect();
      dot.classList.add('is-flash');
    }
  }

  function updateRunningUI() {
    if (!rootEl) return;
    const t = app.t().metronome;
    const btn = rootEl.querySelector('#metro-toggle-btn');
    const dot = rootEl.querySelector('#metro-live-dot');
    const label = rootEl.querySelector('#metro-status-label');
    if (btn) {
      btn.innerHTML = `${isRunning ? `${ICO_STOP} ${t.stop}` : `${ICO_PLAY} ${t.start}`} <kbd class="kbd-hint" aria-hidden="true">Space</kbd>`;
      btn.classList.toggle('is-stop', isRunning);
    }
    if (dot) {
      dot.classList.toggle('is-live', isRunning);
      if (!isRunning) dot.classList.remove('is-flash');
    }
    if (label) {
      label.textContent = isRunning ? t.statusOn : t.statusOff;
    }
    if (!isRunning) {
      rootEl.querySelectorAll('.metro-beat-btn').forEach((el) => {
        el.classList.remove('is-hitting', 'is-sub-hitting');
      });
    }
  }

  function handleTapTempo() {
    const now = performance.now();
    if (tapTimes.length && now - tapTimes[tapTimes.length - 1] > 2600) {
      tapTimes = [];
    }
    tapTimes.push(now);
    if (tapTimes.length > 8) tapTimes.shift();

    // Give immediate crisp click feedback on tap
    app.synth.playClick(tapTimes.length === 1, 0, { sound, gain: METRO_CLICK_GAIN });

    if (tapTimes.length >= 2) {
      let sum = 0;
      for (let i = 1; i < tapTimes.length; i++) {
        sum += tapTimes[i] - tapTimes[i - 1];
      }
      const avgMs = sum / (tapTimes.length - 1);
      if (avgMs > 240 && avgMs < 2100) {
        setBpm(60000 / avgMs);
      }
    }

    const tapBtn = rootEl?.querySelector('#metro-tap-btn');
    if (tapBtn) {
      tapBtn.classList.remove('is-tapped');
      void tapBtn.getBoundingClientRect();
      tapBtn.classList.add('is-tapped');
    }
  }

  function levelLabel(lvl, t) {
    if (lvl === 2) return t.beatAccent;
    if (lvl === 1) return t.beatNormal;
    return t.beatMute;
  }

  function render(container) {
    rootEl = container;
    const t = app.t().metronome;
    const lang = app.state.lang;

    container.innerHTML = `
      <div class="section-header">
        <div>
          <h2 class="section-title">${t.title}</h2>
          <p class="section-subtitle">${t.subtitle}</p>
        </div>
      </div>

      <div class="metro-layout-grid">
        <!-- Main Metronome Stage Card -->
        <div class="card metro-stage-card">
          <div class="metro-card-topbar">
            <div class="metro-live-status">
              <span class="tuner-live-dot ${isRunning ? 'is-live' : ''}" id="metro-live-dot"></span>
              <span class="tuner-live-label" id="metro-status-label">${isRunning ? t.statusOn : t.statusOff}</span>
              <span class="metro-sig-chip">${timeSig}</span>
            </div>
            <button type="button" class="btn-primary ${isRunning ? 'is-stop' : ''}" id="metro-toggle-btn" title="${t.start} / ${t.stop} (Space)">
              ${isRunning ? `${ICO_STOP} ${t.stop}` : `${ICO_PLAY} ${t.start}`} <kbd class="kbd-hint" aria-hidden="true">Space</kbd>
            </button>
          </div>

          <!-- Visual Clickable Beat Dots -->
          <div class="metro-beats-section">
            <div class="metro-beats-row is-beats-${beatLevels.length}">
              ${beatLevels
                .map((lvl, idx) => {
                  const cls = lvl === 2 ? 'is-accent' : lvl === 1 ? 'is-normal' : 'is-muted';
                  return `<button type="button" class="metro-beat-btn ${cls}" data-beat-idx="${idx}" title="${t.beatClickHint}">
                    <span class="metro-beat-dot"></span>
                    <span class="metro-beat-num">${idx + 1}</span>
                    <span class="metro-beat-tag">${levelLabel(lvl, t)}</span>
                  </button>`;
                })
                .join('')}
            </div>
            <div class="metro-beat-hint">${t.beatClickHint}</div>
          </div>

          <!-- Hero BPM Readout + Fine Controls -->
          <div class="metro-bpm-stage">
            <div class="metro-bpm-stepper">
              <button type="button" class="metro-step-btn" data-bpm-delta="-5">-5</button>
              <button type="button" class="metro-step-btn" data-bpm-delta="-1">-1</button>
              <div class="metro-bpm-center">
                <div class="metro-bpm-value"><span id="metro-bpm-num">${bpm}</span> <small>BPM</small></div>
                <div class="metro-tempo-mark" id="metro-tempo-mark">${getTempoMarking(bpm, lang)}</div>
              </div>
              <button type="button" class="metro-step-btn" data-bpm-delta="1">+1</button>
              <button type="button" class="metro-step-btn" data-bpm-delta="5">+5</button>
            </div>

            <input type="range" class="metro-bpm-slider" id="metro-bpm-slider" min="30" max="240" value="${bpm}" aria-label="BPM" />
          </div>

          <!-- Tap Tempo Action -->
          <div class="metro-tap-row">
            <button type="button" class="btn-secondary metro-tap-btn" id="metro-tap-btn">
              <strong>${t.tapTempo}</strong>
              <span>${t.tapTempoHint}</span>
            </button>
          </div>
        </div>

        <!-- Settings Card -->
        <div class="card metro-config-card">
          <div class="metro-config-block">
            <div class="metro-config-label">${t.timeSigTitle}</div>
            <div class="metro-option-grid is-cols-4">
              ${Object.keys(TIME_SIG_CONFIGS)
                .map(
                  (sig) =>
                    `<button type="button" class="metro-opt-btn is-mono ${sig === timeSig ? 'is-active' : ''}" data-metro-sig="${sig}">${sig}</button>`
                )
                .join('')}
            </div>
          </div>

          <div class="metro-config-block">
            <div class="metro-config-label">${t.subdivTitle}</div>
            <div class="metro-option-grid is-cols-4">
              <button type="button" class="metro-opt-btn ${subdivision === 1 ? 'is-active' : ''}" data-metro-sub="1">
                <span class="metro-sub-sym">♩</span>
                <span>${t.sub1}</span>
              </button>
              <button type="button" class="metro-opt-btn ${subdivision === 2 ? 'is-active' : ''}" data-metro-sub="2">
                <span class="metro-sub-sym">♫</span>
                <span>${t.sub2}</span>
              </button>
              <button type="button" class="metro-opt-btn ${subdivision === 3 ? 'is-active' : ''}" data-metro-sub="3">
                <span class="metro-sub-sym">³♪</span>
                <span>${t.sub3}</span>
              </button>
              <button type="button" class="metro-opt-btn ${subdivision === 4 ? 'is-active' : ''}" data-metro-sub="4">
                <span class="metro-sub-sym">♬</span>
                <span>${t.sub4}</span>
              </button>
            </div>
          </div>

          <div class="metro-config-block">
            <div class="metro-config-label">${t.soundTitle}</div>
            <div class="metro-option-grid is-cols-4 metro-sound-grid">
              <button type="button" class="metro-opt-btn ${sound === 'wood' ? 'is-active' : ''}" data-metro-sound="wood">${t.soundWood}</button>
              <button type="button" class="metro-opt-btn ${sound === 'drum' ? 'is-active' : ''}" data-metro-sound="drum">${t.soundDrum}</button>
              <button type="button" class="metro-opt-btn ${sound === 'mech' ? 'is-active' : ''}" data-metro-sound="mech">${t.soundMech}</button>
              <button type="button" class="metro-opt-btn ${sound === 'sticks' ? 'is-active' : ''}" data-metro-sound="sticks">${t.soundSticks}</button>
              <button type="button" class="metro-opt-btn ${sound === 'hihat' ? 'is-active' : ''}" data-metro-sound="hihat">${t.soundHihat}</button>
              <button type="button" class="metro-opt-btn ${sound === 'marimba' ? 'is-active' : ''}" data-metro-sound="marimba">${t.soundMarimba}</button>
              <button type="button" class="metro-opt-btn ${sound === 'cowbell' ? 'is-active' : ''}" data-metro-sound="cowbell">${t.soundCowbell}</button>
              <button type="button" class="metro-opt-btn ${sound === 'digital' ? 'is-active' : ''}" data-metro-sound="digital">${t.soundDigital}</button>
            </div>
          </div>

          <div class="metro-config-block">
            <div class="metro-config-label">${t.quickTempoTitle}</div>
            <div class="metro-option-grid is-cols-4">
              ${QUICK_TEMPOS.map(
                (q) => `<button type="button" class="metro-opt-btn ${bpm === q.bpm ? 'is-active' : ''}" data-quick-bpm="${q.bpm}">
                  <strong>${q.bpm}</strong>
                  <span class="metro-q-name">${t[q.key]}</span>
                </button>`
              ).join('')}
            </div>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#metro-toggle-btn')?.addEventListener('click', () => {
      if (isRunning) stop();
      else start();
    });

    container.querySelector('#metro-bpm-slider')?.addEventListener('input', (e) => {
      setBpm(Number(e.target.value));
    });

    container.querySelectorAll('[data-bpm-delta]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setBpm(bpm + Number(btn.dataset.bpmDelta));
      });
    });

    container.querySelector('#metro-tap-btn')?.addEventListener('click', handleTapTempo);

    container.querySelectorAll('[data-beat-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.beatIdx);
        // Cycle: Accent (2) -> Normal (1) -> Mute (0) -> Accent (2)
        const next = beatLevels[idx] === 2 ? 1 : beatLevels[idx] === 1 ? 0 : 2;
        beatLevels[idx] = next;
        if (!isRunning && next > 0) {
          app.synth.playClick(next === 2, 0, { sound, gain: METRO_CLICK_GAIN });
        }
        render(container);
      });
    });

    container.querySelectorAll('[data-metro-sig]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sig = btn.dataset.metroSig;
        if (sig === timeSig || !TIME_SIG_CONFIGS[sig]) return;
        const wasRunning = isRunning;
        stop();
        timeSig = sig;
        beatLevels = [...TIME_SIG_CONFIGS[sig].defaultLevels];
        render(container);
        if (wasRunning) start();
      });
    });

    container.querySelectorAll('[data-metro-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        subdivision = Number(btn.dataset.metroSub);
        currentSub = 0;
        render(container);
      });
    });

    container.querySelectorAll('[data-metro-sound]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound = btn.dataset.metroSound;
        if (!isRunning) {
          app.synth.playClick(true, 0, { sound, gain: METRO_CLICK_GAIN });
        }
        render(container);
      });
    });

    container.querySelectorAll('[data-quick-bpm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setBpm(Number(btn.dataset.quickBpm));
      });
    });
  }

  return {
    render,
    stop,
    isActive() {
      return isRunning;
    },
    togglePlay() {
      if (isRunning) stop();
      else start();
    },
  };
}
