/**
 * Tab 2: Unified Rhythm, Chord-Switching & Jam Looper Studio
 * Combines precision Web Audio lookahead scheduling, animated D/U/X strumming cursor,
 * next-chord look-ahead preview, optional auto-tempo ramp, 2/4/8-bar progression editing,
 * beginner drills + song presets, and local saved progressions.
 */

import {
  CHORDS,
  DRILL_PRESETS,
  PROGRESSION_PRESETS,
  STRUM_PATTERNS,
  findChord,
  getChordName,
} from '../data/musicData.js';
import { renderChordBoxSVG } from './chordDiagram.js';

const SAVED_LOOPS_KEY = 'fretflow_saved_loops_v1';

export function createPracticeTrainer(app) {
  let stateByInstrument = {
    guitar: {
      bars: ['C', 'G', 'Am', 'F'],
      bpm: 80,
      patternId: 'island',
    },
    ukulele: {
      bars: ['C', 'G', 'Am', 'F'],
      bpm: 86,
      patternId: 'island',
    },
  };

  let metronomeOn = true;
  let chordAudioOn = true;
  let autoRamp = false;
  let presetTab = 'drills'; // 'drills' | 'songs'
  let editingSlotIdx = null;

  // Scheduler state
  let isPlaying = false;
  let timerId = null;
  let nextSlotTime = 0;
  let currentSlot = 0;
  let currentBarIdx = 0;
  let barsCompleted = 0;
  let rootEl = null;

  function loadSavedLoops() {
    try {
      const raw = localStorage.getItem(SAVED_LOOPS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  function persistSavedLoops(list) {
    try {
      localStorage.setItem(SAVED_LOOPS_KEY, JSON.stringify(list));
    } catch {
      // ignore storage errors
    }
  }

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
    editingSlotIdx = null;
    currentSlot = 0;
    currentBarIdx = 0;
    barsCompleted = 0;
    nextSlotTime = ctx.currentTime + 0.08;

    const scheduleAhead = 0.12;
    timerId = setInterval(() => {
      if (!isPlaying) return;
      const cfg = getCfg();
      const pattern = getPattern();
      const slotDuration = 60 / cfg.bpm / pattern.subdivisions;

      while (nextSlotTime < ctx.currentTime + scheduleAhead) {
        scheduleSlot(currentSlot, currentBarIdx, nextSlotTime, pattern, cfg);
        nextSlotTime += slotDuration;
        currentSlot++;

        if (currentSlot >= pattern.slots.length) {
          const finishedChordId = cfg.bars[currentBarIdx];
          currentSlot = 0;
          currentBarIdx = (currentBarIdx + 1) % cfg.bars.length;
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

  function scheduleSlot(slotIdx, barIdx, audioTime, pattern, cfg) {
    const inst = app.state.instrument;
    const chord = findChord(inst, cfg.bars[barIdx]);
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

    const delayMs = Math.max(0, (audioTime - app.synth.ctx.currentTime) * 1000);
    const barSnapshot = barsCompleted;
    const bpmSnapshot = cfg.bpm;
    setTimeout(() => {
      if (!isPlaying || !rootEl) return;
      highlightActiveStep(slotIdx, barIdx, barSnapshot, bpmSnapshot, pattern);
    }, delayMs);
  }

  function highlightActiveStep(slotIdx, barIdx, barCount, bpmVal, pattern) {
    if (!rootEl) return;
    const cfg = getCfg();
    const inst = app.state.instrument;
    const lang = app.state.lang;

    // Highlight active strum slot
    rootEl.querySelectorAll('.strum-slot').forEach((el, idx) => {
      el.classList.toggle('is-current', idx === slotIdx);
    });

    // Highlight active bar slot in progression grid
    rootEl.querySelectorAll('.bar-slot').forEach((el, idx) => {
      el.classList.toggle('is-playing', idx === barIdx);
    });

    // Update current & next chord cards
    const curChord = findChord(inst, cfg.bars[barIdx]);
    const nextChord = findChord(inst, cfg.bars[(barIdx + 1) % cfg.bars.length]);
    const isAnticipating = slotIdx >= pattern.slots.length - 2;

    const curHost = rootEl.querySelector('#pt-current-card');
    const nextHost = rootEl.querySelector('#pt-next-card');
    if (curHost && curHost.dataset.chordId !== curChord.id) {
      curHost.dataset.chordId = curChord.id;
      curHost.querySelector('.pt-chord-name').textContent = getChordName(curChord, lang);
      curHost.querySelector('.pt-chord-svg').innerHTML = renderChordBoxSVG(curChord, inst, {
        lowG: app.state.lowG,
        lang,
      });
    }
    if (nextHost) {
      nextHost.classList.toggle('is-alert', isAnticipating);
      if (nextHost.dataset.chordId !== nextChord.id) {
        nextHost.dataset.chordId = nextChord.id;
        nextHost.querySelector('.pt-chord-name').textContent = getChordName(nextChord, lang);
        nextHost.querySelector('.pt-chord-svg').innerHTML = renderChordBoxSVG(nextChord, inst, {
          lowG: app.state.lowG,
          compact: true,
          lang,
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
      rootEl.querySelectorAll('.bar-slot').forEach((el) => el.classList.remove('is-playing'));
      rootEl.querySelector('#pt-next-card')?.classList.remove('is-alert');
    }
  }

  function tokenSymbol(tok, t) {
    if (tok === 'D') return { arrow: '↓', label: t.down, cls: 'tok-d' };
    if (tok === 'U') return { arrow: '↑', label: t.up, cls: 'tok-u' };
    if (tok === 'X') return { arrow: '×', label: t.chuck, cls: 'tok-x' };
    return { arrow: '·', label: t.rest, cls: 'tok-r' };
  }

  function setBarLength(len) {
    const cfg = getCfg();
    const cur = cfg.bars;
    if (len === cur.length) return;
    if (len < cur.length) {
      cfg.bars = cur.slice(0, len);
    } else {
      const next = [...cur];
      while (next.length < len) {
        next.push(cur[next.length % cur.length]);
      }
      cfg.bars = next;
    }
    if (editingSlotIdx !== null && editingSlotIdx >= cfg.bars.length) {
      editingSlotIdx = null;
    }
  }

  function render(container) {
    rootEl = container;
    const t = app.t().practice;
    const lang = app.state.lang;
    const inst = app.state.instrument;
    const cfg = getCfg();
    const pattern = getPattern();
    const allChords = CHORDS[inst];
    const drillPresets = DRILL_PRESETS[inst];
    const songPresets = PROGRESSION_PRESETS[inst];
    const savedLoops = loadSavedLoops().filter((l) => l.instrument === inst);

    // Ensure valid chord IDs for active instrument
    cfg.bars = cfg.bars.map((cid) => (allChords.some((c) => c.id === cid) ? cid : allChords[0].id));
    if (cfg.bars.length < 2) {
      cfg.bars = [allChords[0].id, allChords[1].id];
    }

    const previewIdx = editingSlotIdx ?? 0;
    const curChord = findChord(inst, cfg.bars[previewIdx]);
    const nextChord = findChord(inst, cfg.bars[(previewIdx + 1) % cfg.bars.length]);

    const gridModifier =
      cfg.bars.length === 2 ? 'is-two' : cfg.bars.length === 3 ? 'is-three' : cfg.bars.length === 8 ? 'is-eight' : '';

    const activePresets = presetTab === 'drills' ? drillPresets : songPresets;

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

      <!-- 1. Live Strumming & Chord Preview Stage -->
      <div class="practice-stage-grid">
        <div class="card pt-chord-card is-primary-card" id="pt-current-card" data-chord-id="${curChord.id}">
          <span class="badge-label">${t.currentChord}</span>
          <div class="pt-chord-name">${getChordName(curChord, lang)}</div>
          <div class="pt-chord-svg">${renderChordBoxSVG(curChord, inst, { lowG: app.state.lowG, lang })}</div>
        </div>

        <div class="card pt-center-panel">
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

      <!-- 2. Bar Progression Editor & Save -->
      <div class="card">
        <div class="looper-bar-header">
          <div>
            <div class="group-label" style="margin-bottom:2px;">${t.barsTitle}</div>
            <span class="hint-text">${t.clickSlotHint}</span>
          </div>
          <div class="toolbar-pills">
            <button type="button" class="btn-pill ${cfg.bars.length === 2 ? 'is-active' : ''}" data-bar-len="2">${t.bars2}</button>
            <button type="button" class="btn-pill ${cfg.bars.length === 4 ? 'is-active' : ''}" data-bar-len="4">${t.bars4}</button>
            <button type="button" class="btn-pill ${cfg.bars.length === 8 ? 'is-active' : ''}" data-bar-len="8">${t.bars8}</button>
          </div>
        </div>

        <div class="bar-slots-grid ${gridModifier}">
          ${cfg.bars
            .map((cid, idx) => {
              const c = findChord(inst, cid);
              return `<button type="button" class="bar-slot ${editingSlotIdx === idx ? 'is-editing' : ''}" data-bar-idx="${idx}">
                <span class="bar-num">#${idx + 1}</span>
                <strong class="bar-chord">${getChordName(c, lang)}</strong>
                <span class="bar-sub">${lang === 'zh' ? c.qualityZh : c.qualityEn}</span>
              </button>`;
            })
            .join('')}
        </div>

        ${
          editingSlotIdx !== null
            ? `
              <div class="slot-picker-drawer">
                <div class="group-label">#${editingSlotIdx + 1} →</div>
                <div class="custom-chord-chips">
                  ${allChords
                    .map(
                      (c) =>
                        `<button type="button" class="btn-pill ${cfg.bars[editingSlotIdx] === c.id ? 'is-active' : ''}" data-pick-chord="${c.id}">${getChordName(c, lang)}</button>`
                    )
                    .join('')}
                </div>
              </div>
            `
            : ''
        }

        <div class="save-loop-row">
          <input type="text" id="pt-loop-name" class="text-input" placeholder="${t.loopNamePlaceholder}" maxlength="32" />
          <button type="button" class="btn-secondary" id="pt-save-loop">${t.saveLoop}</button>
        </div>
      </div>

      <!-- 3. Presets & Strumming Patterns -->
      <div class="practice-config-grid">
        <div class="card">
          <div class="preset-card-head">
            <div class="toolbar-pills">
              <button type="button" class="btn-pill ${presetTab === 'drills' ? 'is-active' : ''}" data-preset-tab="drills">${t.presetDrills}</button>
              <button type="button" class="btn-pill ${presetTab === 'songs' ? 'is-active' : ''}" data-preset-tab="songs">${t.presetSongs}</button>
            </div>
          </div>
          <div class="preset-list">
            ${activePresets
              .map(
                (pr) => `<button type="button" class="preset-btn" data-preset-id="${pr.id}">
                  <strong>${lang === 'zh' ? pr.nameZh : pr.nameEn}</strong>
                  <span>${pr.chords.join(' · ')} · ${pr.bpm} BPM</span>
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

      <!-- 4. Locally Saved Custom Progressions -->
      <div class="card">
        <div class="group-label">${t.savedLoops}</div>
        ${
          savedLoops.length
            ? `<div class="saved-loops-list">
                ${savedLoops
                  .map(
                    (sl) => `<div class="saved-loop-item">
                      <div>
                        <strong>${sl.name}</strong>
                        <span class="saved-loop-chords">${sl.chords.join(' · ')} (${sl.bpm} BPM)</span>
                      </div>
                      <div class="saved-loop-actions">
                        <button type="button" class="btn-pill" data-load-saved="${sl.id}">${t.load}</button>
                        <button type="button" class="btn-pill is-danger" data-del-saved="${sl.id}">${t.delete}</button>
                      </div>
                    </div>`
                  )
                  .join('')}
              </div>`
            : `<p class="hint-text">${t.noSaved}</p>`
        }
      </div>
    `;

    // Playback toggle
    container.querySelector('#pt-toggle-play')?.addEventListener('click', () => {
      if (isPlaying) stop();
      else start();
    });

    // BPM slider
    container.querySelector('#pt-bpm-slider')?.addEventListener('input', (e) => {
      cfg.bpm = Number(e.target.value);
      const out = container.querySelector('#pt-bpm-val');
      if (out) out.textContent = `${cfg.bpm} BPM`;
    });

    // Option toggles
    container.querySelector('#pt-metro')?.addEventListener('change', (e) => {
      metronomeOn = e.target.checked;
    });
    container.querySelector('#pt-audio')?.addEventListener('change', (e) => {
      chordAudioOn = e.target.checked;
    });
    container.querySelector('#pt-ramp')?.addEventListener('change', (e) => {
      autoRamp = e.target.checked;
    });

    // Bar length switch (2 / 4 / 8)
    container.querySelectorAll('[data-bar-len]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stop();
        setBarLength(Number(btn.dataset.barLen));
        render(container);
      });
    });

    // Bar slot edit
    container.querySelectorAll('[data-bar-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.barIdx);
        editingSlotIdx = editingSlotIdx === idx ? null : idx;
        render(container);
      });
    });

    // Pick chord for active bar slot
    container.querySelectorAll('[data-pick-chord]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (editingSlotIdx === null) return;
        const cid = btn.dataset.pickChord;
        cfg.bars[editingSlotIdx] = cid;
        const ch = findChord(inst, cid);
        app.synth.strumChord(ch, inst, { mode: 'down', lowG: app.state.lowG });
        render(container);
      });
    });

    // Preset tab switch
    container.querySelectorAll('[data-preset-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        presetTab = btn.dataset.presetTab;
        render(container);
      });
    });

    // Load preset (drill or song)
    container.querySelectorAll('[data-preset-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pr = activePresets.find((p) => p.id === btn.dataset.presetId);
        if (!pr) return;
        stop();
        cfg.bars = [...pr.chords];
        cfg.bpm = pr.bpm;
        cfg.patternId = pr.patternId;
        editingSlotIdx = null;
        render(container);
      });
    });

    // Pattern picker
    container.querySelectorAll('[data-pattern-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const wasPlaying = isPlaying;
        stop();
        cfg.patternId = btn.dataset.patternId;
        render(container);
        if (wasPlaying) start();
      });
    });

    // Save custom progression locally
    container.querySelector('#pt-save-loop')?.addEventListener('click', () => {
      const input = container.querySelector('#pt-loop-name');
      const rawName = (input?.value || '').trim();
      const name = rawName || cfg.bars.join(' - ');
      const list = loadSavedLoops();
      list.unshift({
        id: `loop_${Date.now()}`,
        instrument: inst,
        name,
        chords: [...cfg.bars],
        bpm: cfg.bpm,
        patternId: cfg.patternId,
      });
      persistSavedLoops(list.slice(0, 20));
      render(container);
      const saveBtn = container.querySelector('#pt-save-loop');
      if (saveBtn) {
        saveBtn.textContent = t.savedToast;
        setTimeout(() => {
          if (saveBtn) saveBtn.textContent = t.saveLoop;
        }, 1200);
      }
    });

    // Load saved progression
    container.querySelectorAll('[data-load-saved]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = loadSavedLoops().find((x) => x.id === btn.dataset.loadSaved);
        if (!item) return;
        stop();
        cfg.bars = [...item.chords];
        cfg.bpm = item.bpm;
        cfg.patternId = item.patternId;
        editingSlotIdx = null;
        render(container);
      });
    });

    // Delete saved progression
    container.querySelectorAll('[data-del-saved]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const filtered = loadSavedLoops().filter((x) => x.id !== btn.dataset.delSaved);
        persistSavedLoops(filtered);
        render(container);
      });
    });
  }

  return {
    render,
    stop,
    applyConfig({ chords, bars, bpm, patternId, autoRamp: ramp } = {}) {
      stop();
      const cfg = getCfg();
      const seq = bars || chords;
      if (seq && seq.length >= 2) cfg.bars = [...seq];
      if (bpm) cfg.bpm = bpm;
      if (patternId) cfg.patternId = patternId;
      if (typeof ramp === 'boolean') autoRamp = ramp;
      editingSlotIdx = null;
    },
  };
}
