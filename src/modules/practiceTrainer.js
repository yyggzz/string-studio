/**
 * Tab 2: Chord-Switching & Strumming Practice Trainer
 * Features precision Web Audio lookahead scheduling, visual D/U/X beat cursor,
 * next-chord look-ahead preview, and optional auto-tempo ramp.
 */

import { CHORDS, DRILL_PRESETS, STRUM_PATTERNS, findChord, getChordName } from '../data/musicData.js';
import { renderChordBoxSVG } from './chordDiagram.js';

export function createPracticeTrainer(app) {
  let stateByInstrument = {
    guitar: {
      chords: ['G', 'C', 'D', 'G'],
      bpm: 75,
      patternId: 'island',
    },
    ukulele: {
      chords: ['C', 'G', 'Am', 'F'],
      bpm: 82,
      patternId: 'island',
    },
  };

  let metronomeOn = true;
  let chordAudioOn = true;
  let autoRamp = false;

  // Scheduler state
  let isPlaying = false;
  let timerId = null;
  let nextSlotTime = 0;
  let currentSlot = 0;
  let currentChordIdx = 0;
  let barsCompleted = 0;
  let rootEl = null;

  function getCfg() {
    return stateByInstrument[app.state.instrument];
  }

  function getPattern() {
    const cfg = getCfg();
    return STRUM_PATTERNS.find((p) => p.id === cfg.patternId) || STRUM_PATTERNS[0];
  }

  function stop() {
    isPlaying = false;
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
    if (rootEl) {
      updatePlaybackUI();
    }
  }

  function start() {
    if (isPlaying) return;
    const ctx = app.synth.ensureContext();
    isPlaying = true;
    currentSlot = 0;
    currentChordIdx = 0;
    barsCompleted = 0;
    nextSlotTime = ctx.currentTime + 0.08;

    const scheduleAhead = 0.12;
    timerId = setInterval(() => {
      if (!isPlaying) return;
      const cfg = getCfg();
      const pattern = getPattern();
      const slotDuration = 60 / cfg.bpm / pattern.subdivisions;

      while (nextSlotTime < ctx.currentTime + scheduleAhead) {
        scheduleSlot(currentSlot, currentChordIdx, nextSlotTime, pattern, cfg);
        nextSlotTime += slotDuration;
        currentSlot++;

        if (currentSlot >= pattern.slots.length) {
          const finishedChordId = cfg.chords[currentChordIdx];
          currentSlot = 0;
          currentChordIdx = (currentChordIdx + 1) % cfg.chords.length;
          barsCompleted++;
          app.recordPractice(3);
          app.trackDrillBar?.(finishedChordId, cfg.bpm);

          if (autoRamp && barsCompleted > 0 && barsCompleted % 4 === 0 && cfg.bpm < 150) {
            cfg.bpm = Math.min(150, cfg.bpm + 5);
          }
        }
      }
    }, 25);

    updatePlaybackUI();
  }

  function scheduleSlot(slotIdx, chordIdx, audioTime, pattern, cfg) {
    const inst = app.state.instrument;
    const chord = findChord(inst, cfg.chords[chordIdx]);
    const token = pattern.slots[slotIdx];
    const isBeatStart = slotIdx % pattern.subdivisions === 0;

    if (metronomeOn && isBeatStart) {
      app.synth.playClick(slotIdx === 0, audioTime);
    }

    if (chordAudioOn && token !== '-') {
      const mode = token === 'D' ? 'down' : token === 'U' ? 'up' : 'chuck';
      const velocity = slotIdx === 0 ? 0.72 : token === 'U' ? 0.56 : 0.64;
      app.synth.strumChord(chord, inst, {
        mode,
        when: audioTime,
        lowG: app.state.lowG,
        velocity,
      });
    }

    // Schedule synchronized UI highlight
    const delayMs = Math.max(0, (audioTime - app.synth.ctx.currentTime) * 1000);
    const barSnapshot = barsCompleted;
    const bpmSnapshot = cfg.bpm;
    setTimeout(() => {
      if (!isPlaying || !rootEl) return;
      highlightActiveStep(slotIdx, chordIdx, barSnapshot, bpmSnapshot, pattern);
    }, delayMs);
  }

  function highlightActiveStep(slotIdx, chordIdx, barCount, bpmVal, pattern) {
    if (!rootEl) return;
    const cfg = getCfg();
    const inst = app.state.instrument;

    // Highlight active strum slot
    rootEl.querySelectorAll('.strum-slot').forEach((el, idx) => {
      el.classList.toggle('is-current', idx === slotIdx);
    });

    // Highlight active chord pill in drill sequence
    rootEl.querySelectorAll('.drill-seq-pill').forEach((el, idx) => {
      el.classList.toggle('is-current', idx === chordIdx);
    });

    // Update current & next chord cards on slot 0 (or whenever changed)
    const curChord = findChord(inst, cfg.chords[chordIdx]);
    const nextChord = findChord(inst, cfg.chords[(chordIdx + 1) % cfg.chords.length]);
    const isAnticipating = slotIdx >= pattern.slots.length - 2;

    const curHost = rootEl.querySelector('#pt-current-card');
    const nextHost = rootEl.querySelector('#pt-next-card');
    if (curHost && curHost.dataset.chordId !== curChord.id) {
      curHost.dataset.chordId = curChord.id;
      curHost.querySelector('.pt-chord-name').textContent = getChordName(curChord, app.state.lang);
      curHost.querySelector('.pt-chord-svg').innerHTML = renderChordBoxSVG(curChord, inst, {
        lowG: app.state.lowG,
        lang: app.state.lang,
      });
    }
    if (nextHost) {
      nextHost.classList.toggle('is-alert', isAnticipating);
      if (nextHost.dataset.chordId !== nextChord.id) {
        nextHost.dataset.chordId = nextChord.id;
        nextHost.querySelector('.pt-chord-name').textContent = getChordName(nextChord, app.state.lang);
        nextHost.querySelector('.pt-chord-svg').innerHTML = renderChordBoxSVG(nextChord, inst, {
          lowG: app.state.lowG,
          compact: true,
          lang: app.state.lang,
        });
      }
    }

    const barEl = rootEl.querySelector('#pt-bar-count');
    if (barEl) barEl.textContent = String(barCount);

    const bpmReadout = rootEl.querySelector('#pt-bpm-val');
    const bpmSlider = rootEl.querySelector('#pt-bpm-slider');
    if (bpmReadout) bpmReadout.textContent = `${bpmVal} BPM`;
    if (bpmSlider && Number(bpmSlider.value) !== bpmVal) bpmSlider.value = String(bpmVal);
  }

  function updatePlaybackUI() {
    if (!rootEl) return;
    const t = app.t().practice;
    const toggleBtn = rootEl.querySelector('#pt-toggle-play');
    if (toggleBtn) {
      toggleBtn.textContent = isPlaying ? t.stop : t.start;
      toggleBtn.classList.toggle('is-stop', isPlaying);
    }
    if (!isPlaying) {
      rootEl.querySelectorAll('.strum-slot').forEach((el) => el.classList.remove('is-current'));
      rootEl.querySelectorAll('.drill-seq-pill').forEach((el) => el.classList.remove('is-current'));
      rootEl.querySelector('#pt-next-card')?.classList.remove('is-alert');
    }
  }

  function tokenSymbol(tok, t) {
    if (tok === 'D') return { arrow: '↓', label: t.down, cls: 'tok-d' };
    if (tok === 'U') return { arrow: '↑', label: t.up, cls: 'tok-u' };
    if (tok === 'X') return { arrow: '×', label: t.chuck, cls: 'tok-x' };
    return { arrow: '·', label: t.rest, cls: 'tok-r' };
  }

  function render(container) {
    rootEl = container;
    const t = app.t().practice;
    const lang = app.state.lang;
    const inst = app.state.instrument;
    const cfg = getCfg();
    const pattern = getPattern();
    const presets = DRILL_PRESETS[inst];
    const allChords = CHORDS[inst];

    // Ensure valid chord IDs for current instrument
    cfg.chords = cfg.chords.filter((id) => allChords.some((c) => c.id === id));
    if (cfg.chords.length < 2) {
      cfg.chords = [allChords[0].id, allChords[1].id];
    }

    const curChord = findChord(inst, cfg.chords[0]);
    const nextChord = findChord(inst, cfg.chords[1 % cfg.chords.length]);

    container.innerHTML = `
      <div class="section-header">
        <div>
          <h2 class="section-title">${t.title}</h2>
          <p class="section-subtitle">${t.subtitle}</p>
        </div>
        <div class="practice-cta">
          <div class="stat-mini">
            <span>${t.barCount}</span>
            <strong id="pt-bar-count">${barsCompleted}</strong>
          </div>
          <button type="button" class="btn-primary btn-lg ${isPlaying ? 'is-stop' : ''}" id="pt-toggle-play">
            ${isPlaying ? t.stop : t.start}
          </button>
        </div>
      </div>

      <div class="practice-stage-grid">
        <div class="card pt-chord-card is-primary-card" id="pt-current-card" data-chord-id="${curChord.id}">
          <span class="badge-label">${t.currentChord}</span>
          <div class="pt-chord-name">${getChordName(curChord, lang)}</div>
          <div class="pt-chord-svg">${renderChordBoxSVG(curChord, inst, { lowG: app.state.lowG, lang })}</div>
        </div>

        <div class="card pt-center-panel">
          <div class="drill-seq-bar">
            ${cfg.chords
              .map(
                (cid, idx) =>
                  `<span class="drill-seq-pill ${idx === 0 && isPlaying ? 'is-current' : ''}">${getChordName(findChord(inst, cid), lang)}</span>`
              )
              .join('<span class="seq-arrow">→</span>')}
          </div>

          <div class="strum-track">
            ${pattern.slots
              .map((tok, idx) => {
                const info = tokenSymbol(tok, t);
                return `<div class="strum-slot ${info.cls}">
                  <span class="slot-beat">${pattern.labels[idx]}</span>
                  <span class="slot-arrow">${info.arrow}</span>
                  <span class="slot-label">${info.label}</span>
                </div>`;
              })
              .join('')}
          </div>
          <p class="pattern-desc">${lang === 'zh' ? pattern.descZh : pattern.descEn}</p>

          <div class="practice-controls-row">
            <label class="slider-control">
              <span>${t.bpm}: <strong id="pt-bpm-val">${cfg.bpm} BPM</strong></span>
              <input type="range" id="pt-bpm-slider" min="40" max="150" value="${cfg.bpm}" />
            </label>
            <div class="toggle-checks">
              <label class="check-pill"><input type="checkbox" id="pt-metro" ${metronomeOn ? 'checked' : ''} /> ${t.metronome}</label>
              <label class="check-pill"><input type="checkbox" id="pt-audio" ${chordAudioOn ? 'checked' : ''} /> ${t.chordAudio}</label>
              <label class="check-pill"><input type="checkbox" id="pt-ramp" ${autoRamp ? 'checked' : ''} /> ${t.autoRamp}</label>
            </div>
          </div>
        </div>

        <div class="card pt-chord-card is-next-card" id="pt-next-card" data-chord-id="${nextChord.id}">
          <span class="badge-label">${t.nextChord}</span>
          <div class="pt-chord-name">${getChordName(nextChord, lang)}</div>
          <div class="pt-chord-svg">${renderChordBoxSVG(nextChord, inst, { lowG: app.state.lowG, compact: true, lang })}</div>
        </div>
      </div>

      <div class="practice-config-grid">
        <div class="card">
          <div class="group-label">${t.presetDrills}</div>
          <div class="preset-list">
            ${presets
              .map(
                (pr) => `<button type="button" class="preset-btn" data-drill-id="${pr.id}">
                  <strong>${lang === 'zh' ? pr.nameZh : pr.nameEn}</strong>
                  <span>${pr.bpm} BPM</span>
                </button>`
              )
              .join('')}
          </div>
        </div>

        <div class="card">
          <div class="group-label">${t.strumPattern}</div>
          <div class="pattern-grid">
            ${STRUM_PATTERNS.map(
              (p) => `<button type="button" class="pattern-chip ${p.id === cfg.patternId ? 'is-active' : ''}" data-pattern-id="${p.id}">
                <span class="pattern-chip-name">${lang === 'zh' ? p.nameZh : p.nameEn}</span>
                <span class="pattern-chip-code">${p.slots.join(' ')}</span>
              </button>`
            ).join('')}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="group-label">${t.customChords}</div>
        <div class="custom-chord-chips">
          ${allChords
            .map((c) => {
              const selected = cfg.chords.includes(c.id);
              return `<button type="button" class="btn-pill ${selected ? 'is-active' : ''}" data-toggle-chord="${c.id}">${getChordName(c, lang)}</button>`;
            })
            .join('')}
        </div>
      </div>
    `;

    container.querySelector('#pt-toggle-play')?.addEventListener('click', () => {
      if (isPlaying) stop();
      else start();
    });

    container.querySelector('#pt-bpm-slider')?.addEventListener('input', (e) => {
      cfg.bpm = Number(e.target.value);
      const out = container.querySelector('#pt-bpm-val');
      if (out) out.textContent = `${cfg.bpm} BPM`;
    });

    container.querySelector('#pt-metro')?.addEventListener('change', (e) => {
      metronomeOn = e.target.checked;
    });
    container.querySelector('#pt-audio')?.addEventListener('change', (e) => {
      chordAudioOn = e.target.checked;
    });
    container.querySelector('#pt-ramp')?.addEventListener('change', (e) => {
      autoRamp = e.target.checked;
    });

    container.querySelectorAll('[data-drill-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pr = presets.find((p) => p.id === btn.dataset.drillId);
        if (!pr) return;
        stop();
        cfg.chords = [...pr.chords];
        cfg.bpm = pr.bpm;
        cfg.patternId = pr.patternId;
        render(container);
      });
    });

    container.querySelectorAll('[data-pattern-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const wasPlaying = isPlaying;
        stop();
        cfg.patternId = btn.dataset.patternId;
        render(container);
        if (wasPlaying) start();
      });
    });

    container.querySelectorAll('[data-toggle-chord]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = btn.dataset.toggleChord;
        const exists = cfg.chords.includes(cid);
        if (exists) {
          if (cfg.chords.length <= 2) return;
          cfg.chords = cfg.chords.filter((x) => x !== cid);
        } else {
          cfg.chords = [...cfg.chords, cid];
        }
        stop();
        render(container);
      });
    });
  }

  return {
    render,
    stop,
    applyConfig({ chords, bpm, patternId, autoRamp: ramp }) {
      stop();
      const cfg = getCfg();
      if (chords && chords.length >= 2) cfg.chords = [...chords];
      if (bpm) cfg.bpm = bpm;
      if (patternId) cfg.patternId = patternId;
      if (typeof ramp === 'boolean') autoRamp = ramp;
    },
  };
}
