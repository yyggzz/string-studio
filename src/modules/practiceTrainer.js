/**
 * Tab 2: Unified Rhythm, Chord-Switching & Jam Looper Studio
 * Redesigned around a clear, single-screen 3-step workflow:
 *   1. Quick-Start Preset Strip (4 tabs × strictly 1 row of 4 cards on desktop)
 *   2. Live Rhythm Stage (Time Signature 4/4·3/4·6/8·2/4, single-row visual arrow patterns,
 *      beat-grouped clickable strum slots showing whole-beat & half-beat structure,
 *      integrated Play/BPM controls, compact Current & Next chord previews)
 *   3. Visual Bar Chord Timeline (explicit 1 bar = 1 chord loop with inline chord picker & compact Save)
 */

import {
  CHORDS,
  DRILL_PRESETS,
  GROOVE_PRESETS,
  PROGRESSION_PRESETS,
  STRUM_PATTERNS,
  TIME_SIGNATURES,
  findChord,
  getChordName,
} from '../data/musicData.js';
import { renderChordBoxSVG } from './chordDiagram.js';

const SAVED_LOOPS_KEY = 'fretflow_saved_loops_v1';
const SLOT_CYCLE = ['D', 'U', 'X', '-'];

export function createPracticeTrainer(app) {
  let stateByInstrument = {
    guitar: {
      bars: ['C', 'G', 'Am', 'F'],
      bpm: 88,
      patternId: 'island',
      customSlots: null,
      activePresetId: 'pop-axis',
      presetTab: 'songs',
    },
    ukulele: {
      bars: ['C', 'G', 'Am', 'F'],
      bpm: 94,
      patternId: 'island',
      customSlots: null,
      activePresetId: 'u-pop-axis',
      presetTab: 'songs',
    },
  };

  let metronomeOn = true;
  let chordAudioOn = true;
  let editingSlotIdx = null;
  let showSaveRow = false;
  let justSaved = false;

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

  function getActiveSlots(cfg, pattern) {
    if (Array.isArray(cfg.customSlots) && cfg.customSlots.length === pattern.slots.length) {
      return cfg.customSlots;
    }
    return pattern.slots;
  }

  function slotsEqual(a, b) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]);
  }

  function formatArrows(slots) {
    return slots
      .map((tok) => (tok === 'D' ? '↓' : tok === 'U' ? '↑' : tok === 'X' ? '×' : '·'))
      .join('');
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
      const slots = getActiveSlots(cfg, pattern);
      const slotDuration = 60 / cfg.bpm / pattern.subdivisions;

      while (nextSlotTime < ctx.currentTime + scheduleAhead) {
        scheduleSlot(currentSlot, currentBarIdx, nextSlotTime, pattern, slots, cfg);
        nextSlotTime += slotDuration;
        currentSlot++;

        if (currentSlot >= slots.length) {
          const finishedChordId = cfg.bars[currentBarIdx];
          currentSlot = 0;
          currentBarIdx = (currentBarIdx + 1) % cfg.bars.length;
          barsCompleted++;
          app.recordPractice(3);
          app.trackDrillBar?.(finishedChordId, cfg.bpm);
        }
      }
    }, 25);

    updatePlaybackUI();
  }

  function scheduleSlot(slotIdx, barIdx, audioTime, pattern, slots, cfg) {
    const inst = app.state.instrument;
    const chord = findChord(inst, cfg.bars[barIdx]);
    const token = slots[slotIdx];
    const clickEvery = pattern.clickEvery || pattern.subdivisions;
    const isBeatStart = slotIdx % clickEvery === 0;
    const isAccent = Array.isArray(pattern.accentSlots) ? pattern.accentSlots.includes(slotIdx) : slotIdx === 0;

    if (metronomeOn && isBeatStart) {
      app.synth.playClick(slotIdx === 0, audioTime);
    }

    if (chordAudioOn && token !== '-') {
      const mode = token === 'D' ? 'down' : token === 'U' ? 'up' : 'chuck';
      const velocity = token === 'X' ? 0.72 : isAccent ? 0.74 : token === 'U' ? 0.56 : 0.64;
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
    const totalSlots = slots.length;
    setTimeout(() => {
      if (!isPlaying || !rootEl) return;
      highlightActiveStep(slotIdx, barIdx, barSnapshot, bpmSnapshot, totalSlots);
    }, delayMs);
  }

  function highlightActiveStep(slotIdx, barIdx, barCount, bpmVal, totalSlots) {
    if (!rootEl) return;
    const cfg = getCfg();
    const inst = app.state.instrument;
    const lang = app.state.lang;

    rootEl.querySelectorAll('.strum-slot').forEach((el, idx) => {
      el.classList.toggle('is-current', idx === slotIdx);
    });

    rootEl.querySelectorAll('.bar-slot').forEach((el, idx) => {
      el.classList.toggle('is-playing', idx === barIdx);
    });

    const curChord = findChord(inst, cfg.bars[barIdx]);
    const nextChord = findChord(inst, cfg.bars[(barIdx + 1) % cfg.bars.length]);
    const isAnticipating = slotIdx >= Math.max(1, totalSlots - 2);

    const curHost = rootEl.querySelector('#pt-current-card');
    const nextHost = rootEl.querySelector('#pt-next-card');
    if (curHost && curHost.dataset.chordId !== curChord.id) {
      curHost.dataset.chordId = curChord.id;
      curHost.querySelector('.pt-chord-name').textContent = getChordName(curChord, lang);
      curHost.querySelector('.pt-chord-svg').innerHTML = renderChordBoxSVG(curChord, inst, {
        lowG: app.state.lowG,
        compact: true,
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
      toggleBtn.innerHTML = `${isPlaying ? `■ ${t.stop}` : `▶ ${t.start}`} <kbd class="kbd-hint" aria-hidden="true">Space</kbd>`;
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
    cfg.activePresetId = null;
    if (editingSlotIdx !== null && editingSlotIdx >= cfg.bars.length) {
      editingSlotIdx = null;
    }
  }

  function buildBeatGroupsHtml(pattern, activeSlots, t) {
    const groupSize = pattern.groupSize || 2;
    const is68 = pattern.timeSig === '6/8';
    const numGroups = Math.ceil(activeSlots.length / groupSize);
    const groups = [];

    for (let g = 0; g < numGroups; g++) {
      const startIdx = g * groupSize;
      const endIdx = Math.min(activeSlots.length, startIdx + groupSize);
      const groupTitle = is68
        ? g === 0
          ? t.group68First
          : t.group68Second
        : `${t.beatGroupPrefix}${g + 1}${t.beatGroupSuffix}`;

      let slotsHtml = '';
      for (let idx = startIdx; idx < endIdx; idx++) {
        const tok = activeSlots[idx];
        const info = tokenSymbol(tok, t);
        const isFirstInGroup = idx === startIdx;
        slotsHtml += `<button type="button" class="strum-slot ${info.cls} ${isFirstInGroup ? 'is-onbeat' : 'is-offbeat'}" data-slot-idx="${idx}" title="${t.clickBeatTooltip}">
          ${is68 ? `<span class="slot-beat">${pattern.labels[idx] || String(idx + 1)}</span>` : ''}
          <span class="slot-arrow">${info.arrow}</span>
          <span class="slot-label">${info.label}</span>
        </button>`;
      }

      groups.push(`<div class="strum-beat-group ${g === 0 ? 'is-strong-group' : ''} ${is68 ? 'is-triplet-group' : ''}">
        <div class="beat-group-head">${groupTitle}</div>
        <div class="beat-group-cells">${slotsHtml}</div>
      </div>`);
    }

    return `<div class="strum-groups-track is-groups-${numGroups}">${groups.join('')}</div>`;
  }

  function render(container) {
    rootEl = container;
    const t = app.t().practice;
    const lang = app.state.lang;
    const inst = app.state.instrument;
    const cfg = getCfg();
    const pattern = getPattern();
    const activeSlots = getActiveSlots(cfg, pattern);
    const isCustomPattern = Array.isArray(cfg.customSlots) && !slotsEqual(cfg.customSlots, pattern.slots);
    const allChords = CHORDS[inst];
    const drillPresets = DRILL_PRESETS[inst];
    const songPresets = PROGRESSION_PRESETS[inst];
    const groovePresets = GROOVE_PRESETS[inst];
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

    const activeTimeSig = pattern.timeSig || '4/4';
    const patternsForTimeSig = STRUM_PATTERNS.filter((p) => (p.timeSig || '4/4') === activeTimeSig);
    const presetTab = cfg.presetTab || 'songs';
    const activePresets =
      presetTab === 'drills' ? drillPresets : presetTab === 'songs' ? songPresets : groovePresets;

    container.innerHTML = `
      <div class="section-header">
        <div>
          <h2 class="section-title">${t.title}</h2>
          <p class="section-subtitle">${t.subtitle}</p>
        </div>
      </div>

      <!-- 1. Compact Quick-Start Preset Strip (always 1 single row of 4 cards on desktop) -->
      <div class="card pt-preset-strip">
        <div class="pt-preset-head">
          <div class="pt-preset-tabs">
            <span class="pt-strip-label">${t.quickPresets}</span>
            <button type="button" class="btn-pill ${presetTab === 'drills' ? 'is-active' : ''}" data-preset-tab="drills">${t.presetDrills}</button>
            <button type="button" class="btn-pill ${presetTab === 'songs' ? 'is-active' : ''}" data-preset-tab="songs">${t.presetSongs}</button>
            <button type="button" class="btn-pill ${presetTab === 'grooves' ? 'is-active' : ''}" data-preset-tab="grooves">${t.presetGrooves}</button>
            <button type="button" class="btn-pill ${presetTab === 'saved' ? 'is-active' : ''}" data-preset-tab="saved">
              ${t.presetSaved}${savedLoops.length ? ` (${savedLoops.length})` : ''}
            </button>
          </div>
        </div>

        ${
          presetTab === 'saved'
            ? savedLoops.length
              ? `<div class="pt-preset-pills">
                  ${savedLoops
                    .map(
                      (sl) => `<div class="pt-saved-chip ${cfg.activePresetId === sl.id ? 'is-active' : ''}">
                        <button type="button" class="pt-saved-load" data-load-saved="${sl.id}">
                          <strong>${sl.name}</strong>
                          <span>${sl.chords.join(' → ')} · ${sl.bpm} BPM</span>
                        </button>
                        <button type="button" class="pt-saved-del" data-del-saved="${sl.id}" title="${t.delete}" aria-label="${t.delete}">×</button>
                      </div>`
                    )
                    .join('')}
                </div>`
              : `<p class="hint-text pt-empty-saved">${t.noSaved}</p>`
            : `<div class="pt-preset-pills">
                ${activePresets
                  .map((pr) => {
                    const prPat = STRUM_PATTERNS.find((p) => p.id === pr.patternId);
                    const sigBadge = prPat ? prPat.timeSig : '4/4';
                    return `<button type="button" class="pt-preset-chip ${cfg.activePresetId === pr.id ? 'is-active' : ''}" data-preset-id="${pr.id}">
                      <span class="pt-preset-top">
                        <strong>${lang === 'zh' ? pr.nameZh : pr.nameEn}</strong>
                        <em class="pt-sig-mini">${sigBadge}</em>
                      </span>
                      <span class="pt-preset-meta">${pr.chords.join(' → ')} · ${pr.bpm} BPM</span>
                    </button>`;
                  })
                  .join('')}
              </div>`
        }
      </div>

      <!-- 2. Live Rhythm & Chord Stage -->
      <div class="practice-stage-grid">
        <div class="card pt-chord-card is-primary-card" id="pt-current-card" data-chord-id="${curChord.id}">
          <span class="badge-label">${t.currentChord}</span>
          <div class="pt-chord-name">${getChordName(curChord, lang)}</div>
          <div class="pt-chord-svg">${renderChordBoxSVG(curChord, inst, { lowG: app.state.lowG, compact: true, lang })}</div>
        </div>

        <div class="card pt-center-panel">
          <!-- Step 1 & 2: Time Signature + Single-Row Pattern Picker -->
          <div class="pt-rhythm-config">
            <div class="pt-config-row">
              <span class="pt-row-tag">${t.timeSigLabel}</span>
              <div class="pt-timesig-pills">
                ${TIME_SIGNATURES.map(
                  (sig) =>
                    `<button type="button" class="btn-pill pt-sig-btn ${sig === activeTimeSig ? 'is-active' : ''}" data-time-sig="${sig}">${sig}</button>`
                ).join('')}
              </div>
              ${
                isCustomPattern
                  ? `<div class="pt-custom-actions">
                      <span class="pt-custom-tag">${t.customPatternBadge}</span>
                      <button type="button" class="btn-pill pt-reset-btn" id="pt-reset-pattern">↺ ${t.resetPattern}</button>
                    </div>`
                  : ''
              }
            </div>

            <div class="pt-config-row is-pattern-row">
              <span class="pt-row-tag">${t.patternLabel}</span>
              <div class="pt-pattern-row-grid is-pat-cols-${patternsForTimeSig.length}">
                ${patternsForTimeSig
                  .map(
                    (p) => `<button type="button" class="pt-pat-pill ${p.id === cfg.patternId && !isCustomPattern ? 'is-active' : ''}" data-pattern-id="${p.id}" title="${formatArrows(p.slots)}">
                      <span class="pt-pat-name">${lang === 'zh' ? p.nameZh : p.nameEn}</span>
                    </button>`
                  )
                  .join('')}
              </div>
            </div>
          </div>

          <!-- Interactive Beat-Grouped Clickable Strum Track -->
          <div class="pt-track-section">
            ${buildBeatGroupsHtml(pattern, activeSlots, t)}
            <div class="pt-track-foot">
              <span class="pattern-desc">${isCustomPattern ? t.customPatternDesc : lang === 'zh' ? pattern.descZh : pattern.descEn}</span>
              <span class="pt-edit-tip">${t.clickBeatHint}</span>
            </div>
          </div>

          <!-- Integrated Play / Tempo / Options Bar -->
          <div class="practice-controls-row">
            <div class="pt-transport-group">
              <button type="button" class="btn-primary ${isPlaying ? 'is-stop' : ''}" id="pt-toggle-play" title="${t.start} / ${t.stop} (Space)">
                ${isPlaying ? `■ ${t.stop}` : `▶ ${t.start}`} <kbd class="kbd-hint" aria-hidden="true">Space</kbd>
              </button>
              <div class="pt-bars-counter">
                <span>${t.barCount}</span>
                <strong id="pt-bar-count">${barsCompleted}</strong>
              </div>
            </div>

            <label class="slider-control pt-bpm-inline">
              <span>${t.bpm} <strong id="pt-bpm-val">${cfg.bpm} BPM</strong></span>
              <input type="range" id="pt-bpm-slider" min="40" max="150" value="${cfg.bpm}" />
            </label>

            <div class="toggle-checks">
              <label class="check-pill"><input type="checkbox" id="pt-metro" ${metronomeOn ? 'checked' : ''} /> ${t.metronome}</label>
              <label class="check-pill"><input type="checkbox" id="pt-audio" ${chordAudioOn ? 'checked' : ''} /> ${t.chordAudio}</label>
            </div>
          </div>
        </div>

        <div class="card pt-chord-card is-next-card" id="pt-next-card" data-chord-id="${nextChord.id}">
          <span class="badge-label">${t.nextChord}</span>
          <div class="pt-chord-name">${getChordName(nextChord, lang)}</div>
          <div class="pt-chord-svg">${renderChordBoxSVG(nextChord, inst, { lowG: app.state.lowG, compact: true, lang })}</div>
        </div>
      </div>

      <!-- 3. Visual Bar Chord Timeline (1 Bar = 1 Chord) -->
      <div class="card pt-bars-card">
        <div class="looper-bar-header">
          <div>
            <div class="pt-bars-title-row">
              <h3 class="pt-bars-heading">${t.barsTitle}</h3>
              <span class="pt-bars-sig-chip">${activeTimeSig} · ${cfg.bars.length}${lang === 'zh' ? '小节循环' : '-bar loop'}</span>
            </div>
            <span class="hint-text">${t.clickSlotHint}</span>
          </div>
          <div class="toolbar-pills">
            <button type="button" class="btn-pill ${cfg.bars.length === 2 ? 'is-active' : ''}" data-bar-len="2">${t.bars2}</button>
            <button type="button" class="btn-pill ${cfg.bars.length === 4 ? 'is-active' : ''}" data-bar-len="4">${t.bars4}</button>
            <button type="button" class="btn-pill ${cfg.bars.length === 8 ? 'is-active' : ''}" data-bar-len="8">${t.bars8}</button>
            <button type="button" class="btn-pill pt-save-trigger ${showSaveRow || justSaved ? 'is-active' : ''}" id="pt-toggle-save">
              ${justSaved ? t.savedToast : `★ ${t.saveTrigger}`}
            </button>
          </div>
        </div>

        ${
          showSaveRow
            ? `<div class="save-loop-row pt-inline-save">
                <input type="text" id="pt-loop-name" class="text-input" placeholder="${t.loopNamePlaceholder}" maxlength="32" />
                <button type="button" class="btn-primary" id="pt-save-loop">${t.saveLoop}</button>
                <button type="button" class="btn-secondary" id="pt-cancel-save">${t.cancelSave}</button>
              </div>`
            : ''
        }

        <div class="bar-slots-grid ${gridModifier}">
          ${cfg.bars
            .map((cid, idx) => {
              const c = findChord(inst, cid);
              const isLast = idx === cfg.bars.length - 1;
              const barTitle = `${t.barLabelPrefix}${idx + 1}${t.barLabelSuffix}`;
              return `<div class="bar-slot-wrap">
                <button type="button" class="bar-slot ${editingSlotIdx === idx ? 'is-editing' : ''}" data-bar-idx="${idx}">
                  <span class="bar-slot-top">
                    <span class="bar-num">${barTitle}</span>
                    <span class="bar-edit-icon" aria-hidden="true">✎</span>
                  </span>
                  <strong class="bar-chord">${getChordName(c, lang)}</strong>
                  <span class="bar-sub">${lang === 'zh' ? c.qualityZh : c.qualityEn}</span>
                </button>
                ${
                  isLast
                    ? `<span class="bar-flow-badge is-loop" title="${t.loopBack}">↺</span>`
                    : `<span class="bar-flow-badge" aria-hidden="true">→</span>`
                }
              </div>`;
            })
            .join('')}
        </div>

        ${
          editingSlotIdx !== null
            ? `
              <div class="slot-picker-drawer">
                <div class="group-label">${t.pickingBarPrefix}${editingSlotIdx + 1}${t.pickingBarSuffix}</div>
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

    // Time signature switch (4/4, 3/4, 6/8, 2/4)
    container.querySelectorAll('[data-time-sig]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sig = btn.dataset.timeSig;
        const candidates = STRUM_PATTERNS.filter((p) => (p.timeSig || '4/4') === sig);
        if (!candidates.length) return;
        const wasPlaying = isPlaying;
        stop();
        const preferred = sig === '4/4' ? candidates.find((p) => p.id === 'island') || candidates[0] : candidates[0];
        cfg.patternId = preferred.id;
        cfg.customSlots = null;
        cfg.activePresetId = null;
        render(container);
        if (wasPlaying) start();
      });
    });

    // Pattern picker
    container.querySelectorAll('[data-pattern-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const wasPlaying = isPlaying;
        stop();
        cfg.patternId = btn.dataset.patternId;
        cfg.customSlots = null;
        cfg.activePresetId = null;
        render(container);
        if (wasPlaying) start();
      });
    });

    // Reset custom strum pattern back to preset default
    container.querySelector('#pt-reset-pattern')?.addEventListener('click', () => {
      cfg.customSlots = null;
      render(container);
    });

    // Click any beat slot to cycle D -> U -> X -> -
    container.querySelectorAll('[data-slot-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.slotIdx);
        const curSlots = [...getActiveSlots(cfg, pattern)];
        const curTok = curSlots[idx] || '-';
        const nextTok = SLOT_CYCLE[(SLOT_CYCLE.indexOf(curTok) + 1) % SLOT_CYCLE.length];
        curSlots[idx] = nextTok;
        cfg.customSlots = slotsEqual(curSlots, pattern.slots) ? null : curSlots;
        cfg.activePresetId = null;

        if (!isPlaying && nextTok !== '-') {
          const previewChord = findChord(inst, cfg.bars[editingSlotIdx ?? 0]);
          const mode = nextTok === 'D' ? 'down' : nextTok === 'U' ? 'up' : 'chuck';
          app.synth.strumChord(previewChord, inst, {
            mode,
            lowG: app.state.lowG,
            velocity: nextTok === 'X' ? 0.72 : 0.65,
          });
        }
        render(container);
      });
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
        cfg.activePresetId = null;
        const ch = findChord(inst, cid);
        app.synth.strumChord(ch, inst, { mode: 'down', lowG: app.state.lowG });
        render(container);
      });
    });

    // Preset tab switch: automatically load & highlight the first preset in the chosen category
    container.querySelectorAll('[data-preset-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.presetTab;
        if (nextTab === presetTab) return;
        cfg.presetTab = nextTab;
        const firstItem =
          nextTab === 'drills'
            ? drillPresets[0]
            : nextTab === 'songs'
              ? songPresets[0]
              : nextTab === 'grooves'
                ? groovePresets[0]
                : savedLoops[0];
        if (firstItem) {
          stop();
          cfg.bars = [...firstItem.chords];
          cfg.bpm = firstItem.bpm;
          cfg.patternId = firstItem.patternId;
          cfg.customSlots = Array.isArray(firstItem.customSlots) ? [...firstItem.customSlots] : null;
          cfg.activePresetId = firstItem.id;
          editingSlotIdx = null;
        }
        render(container);
      });
    });

    // Load preset (drill, pop/folk, or groove)
    container.querySelectorAll('[data-preset-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pr = activePresets.find((p) => p.id === btn.dataset.presetId);
        if (!pr) return;
        stop();
        cfg.bars = [...pr.chords];
        cfg.bpm = pr.bpm;
        cfg.patternId = pr.patternId;
        cfg.customSlots = null;
        cfg.activePresetId = pr.id;
        editingSlotIdx = null;
        render(container);
      });
    });

    // Toggle inline save form
    container.querySelector('#pt-toggle-save')?.addEventListener('click', () => {
      showSaveRow = !showSaveRow;
      render(container);
      if (showSaveRow) {
        container.querySelector('#pt-loop-name')?.focus();
      }
    });

    container.querySelector('#pt-cancel-save')?.addEventListener('click', () => {
      showSaveRow = false;
      render(container);
    });

    // Save custom progression locally
    container.querySelector('#pt-save-loop')?.addEventListener('click', () => {
      const input = container.querySelector('#pt-loop-name');
      const rawName = (input?.value || '').trim();
      const name = rawName || cfg.bars.join(' - ');
      const list = loadSavedLoops();
      const newId = `loop_${Date.now()}`;
      list.unshift({
        id: newId,
        instrument: inst,
        name,
        chords: [...cfg.bars],
        bpm: cfg.bpm,
        patternId: cfg.patternId,
        customSlots: cfg.customSlots ? [...cfg.customSlots] : null,
      });
      persistSavedLoops(list.slice(0, 20));
      cfg.activePresetId = newId;
      showSaveRow = false;
      justSaved = true;
      render(container);
      setTimeout(() => {
        justSaved = false;
        if (rootEl) {
          const trig = rootEl.querySelector('#pt-toggle-save');
          if (trig) {
            trig.classList.remove('is-active');
            trig.textContent = `★ ${app.t().practice.saveTrigger}`;
          }
        }
      }, 1400);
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
        cfg.customSlots = Array.isArray(item.customSlots) ? [...item.customSlots] : null;
        cfg.activePresetId = item.id;
        editingSlotIdx = null;
        render(container);
      });
    });

    // Delete saved progression
    container.querySelectorAll('[data-del-saved]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.delSaved;
        const filtered = loadSavedLoops().filter((x) => x.id !== id);
        persistSavedLoops(filtered);
        if (cfg.activePresetId === id) cfg.activePresetId = null;
        render(container);
      });
    });
  }

  return {
    render,
    stop,
    togglePlay() {
      if (isPlaying) stop();
      else start();
    },
    applyConfig({ chords, bars, bpm, patternId } = {}) {
      stop();
      const cfg = getCfg();
      const seq = bars || chords;
      if (seq && seq.length >= 2) cfg.bars = [...seq];
      if (bpm) cfg.bpm = bpm;
      if (patternId) cfg.patternId = patternId;
      cfg.customSlots = null;
      cfg.activePresetId = null;
      editingSlotIdx = null;
    },
  };
}
