/**
 * Tab 3: Chord Progression Builder & Play-Along Jam Looper.
 */

import { CHORDS, PROGRESSION_PRESETS, STRUM_PATTERNS, findChord, getChordName } from '../data/musicData.js';
import { renderChordBoxSVG } from './chordDiagram.js';

const SAVED_LOOPS_KEY = 'fretflow_saved_loops_v1';

export function createJamLooper(app) {
  let stateByInstrument = {
    guitar: {
      bars: ['C', 'G', 'Am', 'F'],
      bpm: 88,
      patternId: 'island',
    },
    ukulele: {
      bars: ['C', 'G', 'Am', 'F'],
      bpm: 94,
      patternId: 'island',
    },
  };

  let editingSlotIdx = null;
  let isPlaying = false;
  let timerId = null;
  let nextSlotTime = 0;
  let currentSlot = 0;
  let currentBar = 0;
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
    return STRUM_PATTERNS.find((p) => p.id === cfg.patternId) || STRUM_PATTERNS[1];
  }

  function stop() {
    isPlaying = false;
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
    if (rootEl) {
      const t = app.t().looper;
      const btn = rootEl.querySelector('#loop-toggle-play');
      if (btn) {
        btn.textContent = t.playLoop;
        btn.classList.remove('is-stop');
      }
      rootEl.querySelectorAll('.bar-slot').forEach((el) => el.classList.remove('is-playing'));
    }
  }

  function start() {
    if (isPlaying) return;
    const ctx = app.synth.ensureContext();
    isPlaying = true;
    currentSlot = 0;
    currentBar = 0;
    nextSlotTime = ctx.currentTime + 0.08;

    const scheduleAhead = 0.12;
    timerId = setInterval(() => {
      if (!isPlaying) return;
      const cfg = getCfg();
      const pattern = getPattern();
      const slotDur = 60 / cfg.bpm / pattern.subdivisions;

      while (nextSlotTime < ctx.currentTime + scheduleAhead) {
        const barIdx = currentBar;
        const slotIdx = currentSlot;
        const audioTime = nextSlotTime;
        const inst = app.state.instrument;
        const chord = findChord(inst, cfg.bars[barIdx]);
        const token = pattern.slots[slotIdx];

        if (slotIdx === 0) {
          app.synth.playClick(true, audioTime);
        } else if (slotIdx % pattern.subdivisions === 0) {
          app.synth.playClick(false, audioTime);
        }

        if (token !== '-') {
          const mode = token === 'D' ? 'down' : token === 'U' ? 'up' : 'chuck';
          app.synth.strumChord(chord, inst, {
            mode,
            when: audioTime,
            lowG: app.state.lowG,
            velocity: slotIdx === 0 ? 0.74 : 0.58,
          });
        }

        const delayMs = Math.max(0, (audioTime - ctx.currentTime) * 1000);
        setTimeout(() => {
          if (!isPlaying || !rootEl) return;
          highlightBar(barIdx, chord);
        }, delayMs);

        nextSlotTime += slotDur;
        currentSlot++;
        if (currentSlot >= pattern.slots.length) {
          currentSlot = 0;
          currentBar = (currentBar + 1) % cfg.bars.length;
          app.recordPractice(2);
        }
      }
    }, 25);

    if (rootEl) {
      const t = app.t().looper;
      const btn = rootEl.querySelector('#loop-toggle-play');
      if (btn) {
        btn.textContent = t.stopLoop;
        btn.classList.add('is-stop');
      }
    }
  }

  function highlightBar(barIdx, chord) {
    if (!rootEl) return;
    rootEl.querySelectorAll('.bar-slot').forEach((el, idx) => {
      el.classList.toggle('is-playing', idx === barIdx);
    });
    const preview = rootEl.querySelector('#loop-live-chord');
    if (preview && preview.dataset.chordId !== chord.id) {
      preview.dataset.chordId = chord.id;
      preview.querySelector('.pt-chord-name').textContent = getChordName(chord, app.state.lang);
      preview.querySelector('.pt-chord-svg').innerHTML = renderChordBoxSVG(
        chord,
        app.state.instrument,
        { lowG: app.state.lowG, lang: app.state.lang }
      );
    }
  }

  function render(container) {
    rootEl = container;
    const t = app.t().looper;
    const lang = app.state.lang;
    const inst = app.state.instrument;
    const cfg = getCfg();
    const allChords = CHORDS[inst];
    const presets = PROGRESSION_PRESETS[inst];
    const savedLoops = loadSavedLoops().filter((l) => l.instrument === inst);

    cfg.bars = cfg.bars.map((cid) => (allChords.some((c) => c.id === cid) ? cid : allChords[0].id));
    const liveChord = findChord(inst, cfg.bars[editingSlotIdx ?? 0]);

    container.innerHTML = `
      <div class="section-header">
        <div>
          <h2 class="section-title">${t.title}</h2>
          <p class="section-subtitle">${t.subtitle}</p>
        </div>
        <div class="toolbar-pills">
          <button type="button" class="btn-pill ${cfg.bars.length === 4 ? 'is-active' : ''}" id="loop-len-4">${t.bars4}</button>
          <button type="button" class="btn-pill ${cfg.bars.length === 8 ? 'is-active' : ''}" id="loop-len-8">${t.bars8}</button>
          <button type="button" class="btn-primary btn-lg ${isPlaying ? 'is-stop' : ''}" id="loop-toggle-play">
            ${isPlaying ? t.stopLoop : t.playLoop}
          </button>
        </div>
      </div>

      <div class="looper-main-grid">
        <div class="card">
          <div class="looper-bar-header">
            <span class="hint-text">${t.clickSlotHint}</span>
            <label class="inline-bpm">
              <strong id="loop-bpm-val">${cfg.bpm} BPM</strong>
              <input type="range" id="loop-bpm-slider" min="50" max="145" value="${cfg.bpm}" />
            </label>
          </div>

          <div class="bar-slots-grid ${cfg.bars.length === 8 ? 'is-eight' : ''}">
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
                        (c) => `<button type="button" class="btn-pill ${cfg.bars[editingSlotIdx] === c.id ? 'is-active' : ''}" data-pick-chord="${c.id}">${getChordName(c, lang)}</button>`
                      )
                      .join('')}
                  </div>
                </div>
              `
              : ''
          }

          <div class="pattern-row-compact">
            ${STRUM_PATTERNS.map(
              (p) => `<button type="button" class="btn-pill ${p.id === cfg.patternId ? 'is-active' : ''}" data-loop-pattern="${p.id}">
                ${lang === 'zh' ? p.nameZh : p.nameEn}
              </button>`
            ).join('')}
          </div>

          <div class="save-loop-row">
            <input type="text" id="loop-name-input" class="text-input" placeholder="${t.loopNamePlaceholder}" maxlength="32" />
            <button type="button" class="btn-secondary" id="loop-save-btn">${t.saveLoop}</button>
          </div>
        </div>

        <div class="card pt-chord-card" id="loop-live-chord" data-chord-id="${liveChord.id}">
          <span class="badge-label">${lang === 'zh' ? '当前小节指法' : 'Active Chord'}</span>
          <div class="pt-chord-name">${getChordName(liveChord, lang)}</div>
          <div class="pt-chord-svg">${renderChordBoxSVG(liveChord, inst, { lowG: app.state.lowG, lang })}</div>
        </div>
      </div>

      <div class="practice-config-grid">
        <div class="card">
          <div class="group-label">${t.presets}</div>
          <div class="preset-list">
            ${presets
              .map(
                (pr) => `<button type="button" class="preset-btn" data-preset-loop="${pr.id}">
                  <strong>${lang === 'zh' ? pr.nameZh : pr.nameEn}</strong>
                  <span>${pr.chords.join(' · ')}</span>
                </button>`
              )
              .join('')}
          </div>
        </div>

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
      </div>
    `;

    container.querySelector('#loop-toggle-play')?.addEventListener('click', () => {
      if (isPlaying) stop();
      else start();
    });

    container.querySelector('#loop-len-4')?.addEventListener('click', () => {
      stop();
      cfg.bars = cfg.bars.slice(0, 4);
      editingSlotIdx = null;
      render(container);
    });

    container.querySelector('#loop-len-8')?.addEventListener('click', () => {
      stop();
      if (cfg.bars.length < 8) {
        cfg.bars = [...cfg.bars, ...cfg.bars].slice(0, 8);
      }
      editingSlotIdx = null;
      render(container);
    });

    container.querySelector('#loop-bpm-slider')?.addEventListener('input', (e) => {
      cfg.bpm = Number(e.target.value);
      const out = container.querySelector('#loop-bpm-val');
      if (out) out.textContent = `${cfg.bpm} BPM`;
    });

    container.querySelectorAll('[data-bar-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.barIdx);
        editingSlotIdx = editingSlotIdx === idx ? null : idx;
        const c = findChord(inst, cfg.bars[idx]);
        app.synth.strumChord(c, inst, { mode: 'down', lowG: app.state.lowG });
        render(container);
      });
    });

    container.querySelectorAll('[data-pick-chord]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (editingSlotIdx === null) return;
        cfg.bars[editingSlotIdx] = btn.dataset.pickChord;
        const c = findChord(inst, cfg.bars[editingSlotIdx]);
        app.synth.strumChord(c, inst, { mode: 'down', lowG: app.state.lowG });
        render(container);
      });
    });

    container.querySelectorAll('[data-loop-pattern]').forEach((btn) => {
      btn.addEventListener('click', () => {
        cfg.patternId = btn.dataset.loopPattern;
        render(container);
      });
    });

    container.querySelectorAll('[data-preset-loop]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pr = presets.find((p) => p.id === btn.dataset.presetLoop);
        if (!pr) return;
        stop();
        cfg.bars = [...pr.chords];
        cfg.bpm = pr.bpm;
        cfg.patternId = pr.patternId;
        editingSlotIdx = null;
        render(container);
      });
    });

    container.querySelector('#loop-save-btn')?.addEventListener('click', () => {
      const input = container.querySelector('#loop-name-input');
      const name = (input?.value || '').trim() || cfg.bars.join('-');
      const all = loadSavedLoops();
      all.unshift({
        id: String(Date.now()),
        name,
        instrument: inst,
        chords: [...cfg.bars],
        bpm: cfg.bpm,
        patternId: cfg.patternId,
      });
      persistSavedLoops(all.slice(0, 20));
      render(container);
    });

    container.querySelectorAll('[data-load-saved]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = loadSavedLoops().find((x) => x.id === btn.dataset.loadSaved);
        if (!item) return;
        stop();
        cfg.bars = [...item.chords];
        cfg.bpm = item.bpm;
        cfg.patternId = item.patternId;
        render(container);
      });
    });

    container.querySelectorAll('[data-del-saved]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = loadSavedLoops().filter((x) => x.id !== btn.dataset.delSaved);
        persistSavedLoops(next);
        render(container);
      });
    });
  }

  return {
    render,
    stop,
    applyLoop({ bars, bpm, patternId }) {
      stop();
      const cfg = getCfg();
      if (bars && bars.length) cfg.bars = [...bars];
      if (bpm) cfg.bpm = bpm;
      if (patternId) cfg.patternId = patternId;
      editingSlotIdx = null;
    },
  };
}
