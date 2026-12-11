/**
 * Tab 1: Interactive Playable Fretboard, Expanded Chord Library & Custom Chord Builder
 * Clean real-guitar two-zone physics:
 * - Left-Hand Fretboard (0..12 frets):
 *     * Normal/Free Play: click any fret to hear that exact note, drag ↔ to slide, swipe ↕ to sweep frets.
 *     * Custom Chord Builder: click any fret to place/remove finger dots, click column 0 to toggle Open/Muted,
 *       with real-time music-theory chord identification and local custom chord saving.
 * - Right-Hand Soundhole Strum Zone: tap or swipe ↕ across any subset of strings to strum
 *   the active/custom chord (or open strings in Free Play mode) cleanly from the very first string.
 */

import {
  CHORDS,
  findChord,
  getChordName,
  getInstrumentTuning,
  identifyChord,
  midiToNoteName,
} from '../data/musicData.js';
import { renderChordBoxSVG, renderHorizontalFretboardSVG } from './chordDiagram.js';

const LEGACY_CUSTOM_CHORDS_KEY = 'fretflow_custom_chords_v1';
const CUSTOM_CHORDS_KEY = 'fretflow_custom_chords_v2';

function expectedStringCount(inst) {
  return inst === 'ukulele' ? 4 : 6;
}

function isValidCustomChordForInst(c, inst) {
  return (
    c &&
    typeof c === 'object' &&
    c.instrument === inst &&
    Array.isArray(c.frets) &&
    c.frets.length === expectedStringCount(inst)
  );
}

export function createFretboardView(app) {
  const selectedChordByInst = {
    guitar: 'C',
    ukulele: 'C',
  };
  let viewMode = 'chord'; // 'chord' | 'free' | 'custom'
  let showNotes = false;
  let lastPluckedLabel = '';
  let lastLang = app.state.lang;
  let savedScrollRatio = 0;
  let pendingAutoFocusChord = false;
  let strumFlashTimer = null;

  // Custom chord frets per instrument
  const customFretsByInst = {
    guitar: [-1, 3, 2, 0, 0, 0], // Cmaj7 starter example when user enters Custom mode from blank
    ukulele: [0, 0, 0, 2],
  };

  function loadCustomBuckets() {
    const empty = { guitar: [], ukulele: [] };
    try {
      const rawV2 = localStorage.getItem(CUSTOM_CHORDS_KEY);
      if (rawV2) {
        const parsed = JSON.parse(rawV2);
        return {
          guitar: Array.isArray(parsed?.guitar)
            ? parsed.guitar.filter((c) => isValidCustomChordForInst(c, 'guitar'))
            : [],
          ukulele: Array.isArray(parsed?.ukulele)
            ? parsed.ukulele.filter((c) => isValidCustomChordForInst(c, 'ukulele'))
            : [],
        };
      }
      // Migrate legacy flat array safely into strict per-instrument buckets
      const rawV1 = localStorage.getItem(LEGACY_CUSTOM_CHORDS_KEY);
      if (rawV1) {
        const legacy = JSON.parse(rawV1);
        if (Array.isArray(legacy)) {
          const migrated = {
            guitar: legacy.filter((c) => isValidCustomChordForInst(c, 'guitar')).slice(0, 30),
            ukulele: legacy.filter((c) => isValidCustomChordForInst(c, 'ukulele')).slice(0, 30),
          };
          persistCustomBuckets(migrated);
          return migrated;
        }
      }
      return empty;
    } catch {
      return empty;
    }
  }

  function persistCustomBuckets(buckets) {
    try {
      const clean = {
        guitar: (buckets.guitar || []).filter((c) => isValidCustomChordForInst(c, 'guitar')).slice(0, 30),
        ukulele: (buckets.ukulele || []).filter((c) => isValidCustomChordForInst(c, 'ukulele')).slice(0, 30),
      };
      localStorage.setItem(CUSTOM_CHORDS_KEY, JSON.stringify(clean));
    } catch {
      // ignore storage errors
    }
  }

  function getSavedCustomChords(inst) {
    const buckets = loadCustomBuckets();
    return buckets[inst] || [];
  }

  function buildCustomChordObj(inst) {
    const frets = customFretsByInst[inst];
    const detected = identifyChord(frets, inst, app.state.lowG);
    return {
      id: '__custom_draft__',
      name: detected.name,
      nameEn: detected.name,
      qualityZh: detected.qualityZh,
      qualityEn: detected.qualityEn,
      root: detected.root,
      frets: [...frets],
      fingers: Array(frets.length).fill(0),
      detected,
    };
  }

  function getActiveChord() {
    const inst = app.state.instrument;
    if (viewMode === 'free') return null;
    if (viewMode === 'custom') return buildCustomChordObj(inst);

    const saved = getSavedCustomChords(inst);
    const savedHit = saved.find((c) => c.id === selectedChordByInst[inst]);
    if (savedHit) {
      const detected = identifyChord(savedHit.frets, inst, app.state.lowG);
      return { ...savedHit, detected };
    }

    const list = CHORDS[inst];
    if (!list.some((c) => c.id === selectedChordByInst[inst])) {
      selectedChordByInst[inst] = list[0].id;
    }
    const base = findChord(inst, selectedChordByInst[inst]);
    const detected = identifyChord(base.frets, inst, app.state.lowG);
    return { ...base, detected };
  }

  function stop() {
    if (strumFlashTimer) {
      clearTimeout(strumFlashTimer);
      strumFlashTimer = null;
    }
  }

  function render(container) {
    stop();
    const t = app.t().fretboard;
    const lang = app.state.lang;
    if (lang !== lastLang) {
      lastPluckedLabel = '';
      lastLang = lang;
    }
    const inst = app.state.instrument;
    const chords = CHORDS[inst];
    const savedCustom = getSavedCustomChords(inst);
    const activeChord = getActiveChord();
    const tuning = getInstrumentTuning(inst, app.state.lowG);

    const lvl1 = chords.filter((c) => c.level === 1);
    const lvl2 = chords.filter((c) => c.level === 2);

    const renderChordButtons = (items) =>
      items
        .map((c) => {
          const isActive = viewMode === 'chord' && activeChord && activeChord.id === c.id;
          return `<button type="button" class="chord-chip ${isActive ? 'is-active' : ''}" data-chord-id="${c.id}">
            <span class="chord-chip-name">${getChordName(c, lang)}</span>
            <span class="chord-chip-sub">${lang === 'zh' ? c.qualityZh : c.qualityEn}</span>
          </button>`;
        })
        .join('');

    const escapeHtml = (str) =>
      String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const renderSavedCustomButtons = (items) =>
      items
        .map((c) => {
          const isActive = viewMode === 'chord' && activeChord && activeChord.id === c.id;
          const safeName = escapeHtml(c.name);
          const safeSub = escapeHtml(lang === 'zh' ? c.qualityZh : c.qualityEn);
          const longCls = String(c.name || '').length >= 8 ? 'is-long-name' : '';
          return `<div class="chord-chip-wrap ${isActive ? 'is-active-wrap' : ''}">
            <button type="button" class="chord-chip ${isActive ? 'is-active' : ''}" data-chord-id="${c.id}" title="${safeName}">
              <span class="chord-chip-name ${longCls}">${safeName}</span>
              <span class="chord-chip-sub">${safeSub}</span>
            </button>
            <button type="button" class="chord-chip-del" data-del-custom="${c.id}" title="${t.delete}" aria-label="${t.delete}">×</button>
          </div>`;
        })
        .join('');

    const defaultHint = viewMode === 'custom' ? t.customHint : t.openStringHint;
    const detectedNotesStr = activeChord?.detected?.notes?.length ? activeChord.detected.notes.join(' · ') : '—';
    const isCustomEmpty = viewMode === 'custom' && Boolean(activeChord?.detected?.empty);

    const formatChordTitle = (rawName) => {
      const text = String(rawName || '');
      const m = text.match(/^(.+?)\s*\((.+?)\)$/);
      if (!m) {
        const sizeCls = text.length > 14 ? 'is-very-long' : text.length > 8 ? 'is-long' : '';
        const safe = escapeHtml(text);
        return `<div class="chord-big-title ${sizeCls}" title="${safe}">${safe}</div>`;
      }
      const mainText = m[1];
      const sizeCls = mainText.length > 14 ? 'is-very-long' : mainText.length > 8 ? 'is-long' : '';
      return `<div class="chord-title-row" title="${escapeHtml(text)}"><span class="chord-big-title ${sizeCls}">${escapeHtml(mainText)}</span><span class="chord-title-badge">${escapeHtml(m[2])}</span></div>`;
    };

    container.innerHTML = `
      <div class="section-header">
        <div>
          <h2 class="section-title">${t.title}</h2>
          <p class="section-subtitle">${t.subtitle}</p>
        </div>
        <div class="toolbar-pills">
          <button type="button" class="btn-pill ${viewMode === 'chord' && !showNotes ? 'is-active' : ''}" id="fb-mode-fingers">${t.showFingers}</button>
          <button type="button" class="btn-pill ${viewMode === 'chord' && showNotes ? 'is-active' : ''}" id="fb-mode-notes">${t.showNotes}</button>
          <span class="toolbar-divider" aria-hidden="true"></span>
          <button type="button" class="btn-pill ${viewMode === 'custom' ? 'is-active' : ''}" id="fb-mode-custom"><span class="fb-custom-deco" aria-hidden="true">✦ </span>${t.customMode}</button>
          <button type="button" class="btn-pill ${viewMode === 'free' ? 'is-active' : ''}" id="fb-mode-free">${t.clearFret}</button>
        </div>
      </div>

      <div class="fretboard-stage card">
        <div class="fretboard-topbar">
          <span class="hint-text">${lastPluckedLabel || defaultHint}</span>
          <div class="strum-actions">
            <button type="button" class="btn-secondary strum-action-btn" id="fb-strum-down">${t.strumDown}</button>
            <button type="button" class="btn-secondary strum-action-btn" id="fb-strum-up">${t.strumUp}</button>
            <button type="button" class="btn-secondary strum-action-btn" id="fb-arpeggio">${t.arpeggio}</button>
          </div>
        </div>

        <div class="fretboard-scroll" id="fb-svg-host">
          ${renderHorizontalFretboardSVG({
            instrumentId: inst,
            lowG: app.state.lowG,
            activeChord,
            showNotes: viewMode === 'custom' ? true : showNotes,
            clickable: true,
            showStrumZone: true,
            lang,
          })}
        </div>

        <div class="fb-mobile-scrubber" aria-label="Fretboard position">
          <button type="button" class="fb-pan-btn ${savedScrollRatio <= 0.15 ? 'is-active' : ''}" id="fb-pan-low">${t.panLow}</button>
          <input type="range" class="fb-pan-slider" id="fb-pan-slider" min="0" max="100" value="${Math.round(savedScrollRatio * 100)}" />
          <button type="button" class="fb-pan-btn ${savedScrollRatio >= 0.85 ? 'is-active' : ''}" id="fb-pan-high">${t.panHigh}</button>
        </div>

        <div class="fretboard-footer">
          <span class="legend-text lbl-full">${t.fingerLegend}</span>
          <span class="legend-text lbl-short">${t.fingerLegendMobile}</span>
          <span class="root-legend"><i class="root-swatch"></i> ${t.rootBadge}</span>
        </div>
      </div>

      <div class="fretboard-bottom-grid">
        <div class="card chord-detail-card">
          ${
            viewMode === 'custom'
              ? `
                <div class="chord-detail-head">
                  <div class="chord-detail-meta">
                    ${formatChordTitle(activeChord.name)}
                    <div class="chord-quality">${lang === 'zh' ? activeChord.qualityZh : activeChord.qualityEn}</div>
                    <div class="detected-notes-line">${t.notesLabel}: <strong>${detectedNotesStr}</strong></div>
                  </div>
                  <div class="chord-diagram-wrap">
                    ${renderChordBoxSVG(activeChord, inst, { showNotes: true, lowG: app.state.lowG, lang })}
                  </div>
                </div>
                <div class="tip-box">
                  <div class="tip-label">${t.customTipTitle}</div>
                  <p class="tip-body">${t.customHint}</p>
                  <div class="custom-builder-actions">
                    <button type="button" class="btn-pill ${activeChord.frets.every((f) => f === 0) ? 'is-active' : ''}" id="fb-custom-open">${t.allOpen}</button>
                    <button type="button" class="btn-pill ${isCustomEmpty ? 'is-active' : ''}" id="fb-custom-mute">${t.allMuted}</button>
                  </div>
                  <div class="custom-save-row">
                    <input type="text" id="fb-custom-name" class="text-input" placeholder="${t.customNamePlaceholder}" maxlength="20" />
                    <button type="button" class="btn-primary" id="fb-custom-save" ${isCustomEmpty ? 'disabled' : ''}>${t.saveCustom}</button>
                  </div>
                  ${isCustomEmpty ? `<div class="custom-save-warn" role="alert">${t.allMutedWarning}</div>` : ''}
                </div>
              `
              : activeChord
                ? `
                  <div class="chord-detail-head">
                    <div class="chord-detail-meta">
                      ${formatChordTitle(getChordName(activeChord, lang))}
                      <div class="chord-quality">${lang === 'zh' ? activeChord.qualityZh : activeChord.qualityEn}</div>
                      <div class="detected-notes-line">${t.notesLabel}: <strong>${detectedNotesStr}</strong></div>
                    </div>
                    <div class="chord-diagram-wrap">
                      ${renderChordBoxSVG(activeChord, inst, { showNotes, lowG: app.state.lowG, lang })}
                    </div>
                  </div>
                  <div class="tip-box">
                    <span class="tip-label">${t.beginnerTip}</span>
                    <p class="tip-body">${(lang === 'zh' ? activeChord.tipZh : activeChord.tipEn) || t.openStringHint}</p>
                  </div>
                `
                : `
                  <div class="freeplay-notice">
                    <div class="chord-big-title">${t.clearFret}</div>
                    <p class="tip-body">${t.openStringHint}</p>
                  </div>
                `
          }
        </div>

        <div class="card chord-library-card">
          ${
            savedCustom.length
              ? `
                <div class="library-group">
                  <div class="group-label">${t.myCustomChords}</div>
                  <div class="chord-grid">${renderSavedCustomButtons(savedCustom)}</div>
                </div>
              `
              : ''
          }
          <div class="library-group">
            <div class="group-label">${t.level1}</div>
            <div class="chord-grid">${renderChordButtons(lvl1)}</div>
          </div>
          ${
            lvl2.length
              ? `
                <div class="library-group">
                  <div class="group-label">${t.level2}</div>
                  <div class="chord-grid">${renderChordButtons(lvl2)}</div>
                </div>
              `
              : ''
          }
        </div>
      </div>
    `;

    const svgEl = container.querySelector('.fretboard-svg');
    const scrollHost = container.querySelector('#fb-svg-host');
    const panSlider = container.querySelector('#fb-pan-slider');
    const panLowBtn = container.querySelector('#fb-pan-low');
    const panHighBtn = container.querySelector('#fb-pan-high');
    const slideLayer = svgEl?.querySelector('.fb-slide-layer');
    const hintEl = container.querySelector('.hint-text');
    const totalStrings = tuning.length;

    function syncPanButtons(ratio) {
      panLowBtn?.classList.toggle('is-active', ratio <= 0.15);
      panHighBtn?.classList.toggle('is-active', ratio >= 0.85);
    }

    if (scrollHost && panSlider) {
      requestAnimationFrame(() => {
        const maxScroll = Math.max(0, scrollHost.scrollWidth - scrollHost.clientWidth);
        if (pendingAutoFocusChord) {
          pendingAutoFocusChord = false;
          if (maxScroll > 0 && viewMode === 'chord' && activeChord && Array.isArray(activeChord.frets)) {
            const pressed = activeChord.frets.filter((f) => typeof f === 'number' && f > 0);
            let targetLeft = 0;
            if (pressed.length && Math.max(...pressed) >= 5 && svgEl) {
              const minF = Math.min(...pressed);
              const maxF = Math.max(...pressed);
              const minEl = svgEl.querySelector(`.fb-hit-zone[data-fret="${minF}"]`);
              const maxEl = svgEl.querySelector(`.fb-hit-zone[data-fret="${maxF}"]`);
              const vbWidth = svgEl.viewBox?.baseVal?.width || 0;
              const svgRect = svgEl.getBoundingClientRect();
              if (minEl && maxEl && vbWidth > 0 && svgRect.width > 0) {
                const scaleX = svgRect.width / vbWidth;
                const midPx = ((Number(minEl.dataset.cx) + Number(maxEl.dataset.cx)) / 2) * scaleX;
                targetLeft = Math.max(0, Math.min(maxScroll, Math.round(midPx - scrollHost.clientWidth * 0.5)));
              }
            }
            const nextRatio = maxScroll > 0 ? targetLeft / maxScroll : 0;
            savedScrollRatio = nextRatio;
            panSlider.value = String(Math.round(nextRatio * 100));
            syncPanButtons(nextRatio);
            scrollHost.scrollTo({ left: targetLeft, behavior: 'smooth' });
            return;
          }
        }
        if (maxScroll > 0 && savedScrollRatio > 0) {
          scrollHost.scrollLeft = Math.round(savedScrollRatio * maxScroll);
        }
        syncPanButtons(savedScrollRatio);
      });

      panSlider.addEventListener('input', () => {
        const maxScroll = Math.max(0, scrollHost.scrollWidth - scrollHost.clientWidth);
        const ratio = Number(panSlider.value) / 100;
        savedScrollRatio = ratio;
        scrollHost.scrollLeft = Math.round(ratio * maxScroll);
        syncPanButtons(ratio);
      });

      panLowBtn?.addEventListener('click', () => {
        savedScrollRatio = 0;
        panSlider.value = '0';
        syncPanButtons(0);
        scrollHost.scrollTo({ left: 0, behavior: 'smooth' });
      });

      panHighBtn?.addEventListener('click', () => {
        const maxScroll = Math.max(0, scrollHost.scrollWidth - scrollHost.clientWidth);
        savedScrollRatio = 1;
        panSlider.value = '100';
        syncPanButtons(1);
        scrollHost.scrollTo({ left: maxScroll, behavior: 'smooth' });
      });

      scrollHost.addEventListener('scroll', () => {
        const maxScroll = Math.max(1, scrollHost.scrollWidth - scrollHost.clientWidth);
        const ratio = Math.max(0, Math.min(1, scrollHost.scrollLeft / maxScroll));
        savedScrollRatio = ratio;
        const pct = String(Math.round(ratio * 100));
        if (panSlider.value !== pct) panSlider.value = pct;
        syncPanButtons(ratio);
      });
    }

    function setHint(text) {
      lastPluckedLabel = text;
      if (hintEl) hintEl.textContent = text;
    }

    function vibrateString(stringIdx) {
      const line = container.querySelector(`[data-string-line="${stringIdx}"]`);
      if (line) {
        line.classList.remove('is-vibrating');
        void line.getBoundingClientRect();
        line.classList.add('is-vibrating');
      }
    }

    function getZoneCenter(stringIdx, fret) {
      const z = svgEl?.querySelector(`.fb-hit-zone[data-string="${stringIdx}"][data-fret="${fret}"]`);
      if (!z) return null;
      return { cx: Number(z.dataset.cx), cy: Number(z.dataset.cy) };
    }

    function clientXToSvgX(clientX) {
      if (!svgEl) return 0;
      const rect = svgEl.getBoundingClientRect();
      const vb = svgEl.viewBox?.baseVal;
      const vbW = vb && vb.width ? vb.width : 908;
      if (!rect.width) return 0;
      return Math.max(16, Math.min(vbW - 16, ((clientX - rect.left) / rect.width) * vbW));
    }

    function getStringY(stringIdx) {
      const z = svgEl?.querySelector(`.fb-hit-zone[data-string="${stringIdx}"]`);
      return z ? Number(z.dataset.cy) : null;
    }

    function drawSlideOverlay(stringIdx, startFret, currentFret, labelText) {
      if (!slideLayer) return;
      const p0 = getZoneCenter(stringIdx, startFret);
      const p1 = getZoneCenter(stringIdx, currentFret);
      if (!p0 || !p1) return;
      let html = '';
      if (startFret !== currentFret) {
        html += `<line x1="${p0.cx}" y1="${p0.cy}" x2="${p1.cx}" y2="${p1.cy}" class="fb-slide-trail" />`;
      }
      html += `<circle cx="${p1.cx}" cy="${p1.cy}" r="14" class="fb-slide-dot" />`;
      html += `<text x="${p1.cx}" y="${p1.cy + 4}" text-anchor="middle" class="fb-slide-label">${labelText}</text>`;
      slideLayer.innerHTML = html;
    }

    function drawStrumOverlay(points) {
      if (!slideLayer || !points.length) return;
      let html = '';
      if (points.length >= 2) {
        const first = points[0];
        const last = points[points.length - 1];
        html += `<line x1="${first.cx}" y1="${first.cy}" x2="${last.cx}" y2="${last.cy}" class="fb-strum-trail" />`;
      }
      const cur = points[points.length - 1];
      html += `<circle cx="${cur.cx}" cy="${cur.cy}" r="11" class="fb-slide-dot" />`;
      html += `<text x="${cur.cx}" y="${cur.cy + 3.5}" text-anchor="middle" class="fb-slide-label">${cur.note}</text>`;
      slideLayer.innerHTML = html;
    }

    function clearSlideOverlay() {
      if (slideLayer) slideLayer.innerHTML = '';
    }

    // Bind mode toggles
    container.querySelector('#fb-mode-fingers')?.addEventListener('click', () => {
      showNotes = false;
      if (viewMode !== 'chord') viewMode = 'chord';
      render(container);
    });
    container.querySelector('#fb-mode-notes')?.addEventListener('click', () => {
      showNotes = true;
      if (viewMode !== 'chord') viewMode = 'chord';
      render(container);
    });
    container.querySelector('#fb-mode-free')?.addEventListener('click', () => {
      viewMode = viewMode === 'free' ? 'chord' : 'free';
      lastPluckedLabel = '';
      render(container);
    });
    container.querySelector('#fb-mode-custom')?.addEventListener('click', () => {
      if (viewMode === 'custom') {
        viewMode = 'chord';
      } else {
        // Seed custom builder from currently selected chord if coming from chord mode
        if (viewMode === 'chord' && activeChord) {
          customFretsByInst[inst] = [...activeChord.frets];
        } else if (viewMode === 'free') {
          customFretsByInst[inst] = Array(totalStrings).fill(0);
        }
        viewMode = 'custom';
      }
      lastPluckedLabel = '';
      render(container);
    });

    // Custom builder quick buttons
    container.querySelector('#fb-custom-open')?.addEventListener('click', () => {
      customFretsByInst[inst] = Array(totalStrings).fill(0);
      lastPluckedLabel = '';
      render(container);
    });
    container.querySelector('#fb-custom-mute')?.addEventListener('click', () => {
      customFretsByInst[inst] = Array(totalStrings).fill(-1);
      lastPluckedLabel = '';
      render(container);
    });
    const saveCustomDraft = () => {
      const draft = buildCustomChordObj(inst);
      if (draft.detected.empty) return;
      const input = container.querySelector('#fb-custom-name');
      const customName = (input?.value || '').trim() || draft.name;
      const buckets = loadCustomBuckets();
      const newChord = {
        id: `custom_${Date.now()}`,
        instrument: inst,
        name: customName,
        nameEn: customName,
        qualityZh: draft.qualityZh,
        qualityEn: draft.qualityEn,
        root: draft.root,
        frets: [...draft.frets],
        fingers: Array(totalStrings).fill(0),
        tipZh: `自定义和弦 · 组成音：${draft.detected.notes.join(' · ')}`,
        tipEn: `Custom chord · Notes: ${draft.detected.notes.join(' · ')}`,
      };
      buckets[inst] = [newChord, ...(buckets[inst] || [])].slice(0, 30);
      persistCustomBuckets(buckets);
      selectedChordByInst[inst] = newChord.id;
      viewMode = 'chord';
      pendingAutoFocusChord = true;
      lastPluckedLabel = '';
      render(container);
    };
    container.querySelector('#fb-custom-save')?.addEventListener('click', saveCustomDraft);
    container.querySelector('#fb-custom-name')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        saveCustomDraft();
      }
    });

    // Delete saved custom chord
    container.querySelectorAll('[data-del-custom]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const delId = btn.dataset.delCustom;
        const buckets = loadCustomBuckets();
        buckets[inst] = (buckets[inst] || []).filter((c) => c.id !== delId);
        persistCustomBuckets(buckets);
        if (selectedChordByInst[inst] === delId) {
          selectedChordByInst[inst] = CHORDS[inst][0].id;
          pendingAutoFocusChord = true;
        }
        render(container);
      });
    });

    // Bind strum controls (works in Chord, Custom, and Free Play modes!)
    const flashStrumBtn = (btn) => {
      if (!btn) return;
      container.querySelectorAll('.strum-action-btn').forEach((el) => el.classList.remove('is-strumming'));
      void btn.offsetWidth;
      btn.classList.add('is-strumming');
      if (strumFlashTimer) clearTimeout(strumFlashTimer);
      strumFlashTimer = setTimeout(() => {
        btn.classList.remove('is-strumming');
        strumFlashTimer = null;
      }, 420);
    };
    const playActive = (mode, btn) => {
      flashStrumBtn(btn);
      const chord = getActiveChord();
      const targetChord = chord || { frets: Array(totalStrings).fill(0) };
      app.synth.strumChord(targetChord, inst, {
        mode,
        lowG: app.state.lowG,
        onStringTrigger: (sIdx) => vibrateString(sIdx),
      });
      app.recordPractice(0);
      if (chord && viewMode === 'chord' && !chord.id.startsWith('custom_')) {
        app.trackChordStrum?.(chord.id);
      }
    };
    const strumDownBtn = container.querySelector('#fb-strum-down');
    const strumUpBtn = container.querySelector('#fb-strum-up');
    const arpeggioBtn = container.querySelector('#fb-arpeggio');
    strumDownBtn?.addEventListener('click', () => playActive('down', strumDownBtn));
    strumUpBtn?.addEventListener('click', () => playActive('up', strumUpBtn));
    arpeggioBtn?.addEventListener('click', () => playActive('arpeggio', arpeggioBtn));

    // Bind chord library buttons
    container.querySelectorAll('[data-chord-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedChordByInst[inst] = btn.dataset.chordId;
        viewMode = 'chord';
        pendingAutoFocusChord = true;
        lastPluckedLabel = '';
        const chord = getActiveChord();
        if (chord) {
          app.synth.strumChord(chord, inst, {
            mode: 'down',
            lowG: app.state.lowG,
            onStringTrigger: (sIdx) => vibrateString(sIdx),
          });
          app.recordPractice(0);
          if (!chord.id.startsWith('custom_')) {
            app.trackChordStrum?.(chord.id);
          }
        }
        render(container);
      });
    });

    // =========================================================================
    // Two-Zone Real-Guitar Pointer Handling
    // =========================================================================
    let gesture = null;

    function findStringAtClientY(clientY) {
      if (!svgEl) return null;
      const zones = svgEl.querySelectorAll('.fb-strum-hit');
      for (const z of zones) {
        const rect = z.getBoundingClientRect();
        if (clientY >= rect.top && clientY <= rect.bottom) {
          return Number(z.dataset.string);
        }
      }
      return null;
    }

    function findFretHitAtPoint(clientX, clientY) {
      if (!svgEl) return null;
      const zones = svgEl.querySelectorAll('.fb-hit-zone');
      for (const z of zones) {
        const rect = z.getBoundingClientRect();
        if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
          return {
            stringIdx: Number(z.dataset.string),
            fret: Number(z.dataset.fret),
            midi: Number(z.dataset.midi),
          };
        }
      }
      return null;
    }

    function findFretAtClientX(stringIdx, clientX) {
      if (!svgEl) return null;
      const zones = svgEl.querySelectorAll(`.fb-hit-zone[data-string="${stringIdx}"]`);
      for (const z of zones) {
        const rect = z.getBoundingClientRect();
        if (clientX >= rect.left && clientX <= rect.right) {
          return {
            fret: Number(z.dataset.fret),
            midi: Number(z.dataset.midi),
          };
        }
      }
      return null;
    }

    function pluckRightHandString(stringIdx, goingTowardTreble, strumSvgX) {
      const chord = getActiveChord();
      const fretToPlay = chord ? chord.frets[stringIdx] : 0;
      if (fretToPlay < 0) return null;

      const midi = tuning[stringIdx].midi + fretToPlay;
      const noteInfo = midiToNoteName(midi);
      const isUpstroke = !goingTowardTreble;
      const velocity = isUpstroke ? 0.72 : 0.82;
      app.synth.playNoteMidi(midi, inst, 0, velocity, isUpstroke ? 0.85 : 0);
      vibrateString(stringIdx);
      const cy = getStringY(stringIdx);
      return cy !== null ? { cx: strumSvgX, cy, note: noteInfo.note, stringIdx, noteFull: noteInfo.full } : null;
    }

    function pluckFretboardString(stringIdx, fretToPlay, goingTowardTreble, strumSvgX) {
      const midi = tuning[stringIdx].midi + fretToPlay;
      const noteInfo = midiToNoteName(midi);
      const isUpstroke = !goingTowardTreble;
      const velocity = isUpstroke ? 0.68 : 0.78;
      app.synth.playNoteMidi(midi, inst, 0, velocity, isUpstroke ? 0.85 : 0);
      vibrateString(stringIdx);
      const cy = getStringY(stringIdx);
      return cy !== null ? { cx: strumSvgX, cy, note: noteInfo.note, stringIdx, noteFull: noteInfo.full } : null;
    }

    // --- Zone 1: Right-Hand Soundhole Strum Zone ---
    container.querySelectorAll('.fb-strum-hit').forEach((zone) => {
      zone.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        stop();
        const stringIdx = Number(zone.dataset.string);
        const displayString = totalStrings - stringIdx;
        const strumSvgX = clientXToSvgX(e.clientX);
        const chord = getActiveChord();
        const chordLabel = chord ? getChordName(chord, lang) : lang === 'zh' ? '空弦' : 'Open';

        const pt = pluckRightHandString(stringIdx, true, strumSvgX);
        const points = pt ? [pt] : [];
        if (points.length) {
          drawStrumOverlay(points);
          setHint(
            lang === 'zh'
              ? `右手拨弦（${chordLabel}）：${displayString}弦 → ${pt.noteFull}（上下划扫任意几根弦）`
              : `Right-Hand Pluck (${chordLabel}): String ${displayString} → ${pt.noteFull} (swipe ↕ to strum)`
          );
        } else {
          setHint(
            lang === 'zh'
              ? `${chordLabel} 和弦的 ${displayString}弦 为闷音 (×)，继续上下划扫其他弦`
              : `String ${displayString} is muted (×) in ${chordLabel} — swipe ↕ across active strings`
          );
        }

        gesture = {
          pointerId: e.pointerId,
          zone: 'strum',
          mode: 'strum',
          strumSvgX,
          chordLabel,
          lastStrumString: stringIdx,
          firstStrumDisplay: displayString,
          strumPoints: points,
          strumCount: points.length,
        };

        if (svgEl?.setPointerCapture) {
          try {
            svgEl.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
        }
      });
    });

    // --- Zone 2: Left-Hand Fretboard ---
    container.querySelectorAll('.fb-hit-zone').forEach((zone) => {
      zone.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        stop();
        const stringIdx = Number(zone.dataset.string);
        const startFret = Number(zone.dataset.fret);
        const startMidi = Number(zone.dataset.midi);
        const displayString = totalStrings - stringIdx;

        // Custom Chord Builder Mode: click fret to toggle finger dot, click col 0 to toggle Open/Muted!
        if (viewMode === 'custom') {
          const curFret = customFretsByInst[inst][stringIdx];
          let nextFret;
          if (startFret === 0) {
            nextFret = curFret === 0 ? -1 : 0;
          } else {
            nextFret = curFret === startFret ? 0 : startFret;
          }
          customFretsByInst[inst][stringIdx] = nextFret;
          if (nextFret >= 0) {
            app.synth.playNoteMidi(tuning[stringIdx].midi + nextFret, inst, 0, 0.85);
          }
          const updated = buildCustomChordObj(inst);
          lastPluckedLabel =
            lang === 'zh'
              ? `已更新 ${displayString}弦 → 识别和弦：${updated.name}（${updated.qualityZh}）`
              : `Updated String ${displayString} → Detected: ${updated.name} (${updated.qualityEn})`;
          render(container);
          return;
        }

        const startInfo = midiToNoteName(startMidi);
        const handle = app.synth.startSlideNote(startMidi, inst, 0.86);
        vibrateString(stringIdx);
        drawSlideOverlay(stringIdx, startFret, startFret, startInfo.note);
        setHint(
          lang === 'zh'
            ? `指板单音：${displayString}弦 ${startFret === 0 ? '空弦' : `${startFret}品`} → ${startInfo.full}（左右拖滑弦 · 右侧扫弦区扫和弦）`
            : `Fret Note: String ${displayString}, ${startFret === 0 ? 'Open' : `Fret ${startFret}`} → ${startInfo.full} (drag ↔ slide · right zone to strum chord)`
        );

        const startSvgX = clientXToSvgX(e.clientX);
        const startCy = getStringY(stringIdx);
        gesture = {
          pointerId: e.pointerId,
          zone: 'fret',
          mode: 'pending',
          startX: e.clientX,
          startY: e.clientY,
          strumSvgX: startSvgX,
          stringIdx,
          lastStrumString: stringIdx,
          firstStrumDisplay: displayString,
          displayString,
          startFret,
          currentFret: startFret,
          startInfo,
          handle,
          strumPoints: startCy !== null ? [{ cx: startSvgX, cy: startCy, note: startInfo.note, stringIdx }] : [],
          strumCount: 1,
        };

        if (svgEl?.setPointerCapture) {
          try {
            svgEl.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
        }
      });

      zone.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        const stringIdx = Number(zone.dataset.string);
        const startFret = Number(zone.dataset.fret);
        const startMidi = Number(zone.dataset.midi);
        const displayString = totalStrings - stringIdx;
        if (viewMode === 'custom') {
          const curFret = customFretsByInst[inst][stringIdx];
          const nextFret = startFret === 0 ? (curFret === 0 ? -1 : 0) : curFret === startFret ? 0 : startFret;
          customFretsByInst[inst][stringIdx] = nextFret;
          if (nextFret >= 0) {
            app.synth.playNoteMidi(tuning[stringIdx].midi + nextFret, inst, 0, 0.85);
          }
          const updated = buildCustomChordObj(inst);
          lastPluckedLabel =
            lang === 'zh'
              ? `已更新 ${displayString}弦 → 识别和弦：${updated.name}（${updated.qualityZh}）`
              : `Updated String ${displayString} → Detected: ${updated.name} (${updated.qualityEn})`;
          render(container);
          return;
        }
        const info = midiToNoteName(startMidi);
        app.synth.playNoteMidi(startMidi, inst, 0, 0.86);
        vibrateString(stringIdx);
        drawSlideOverlay(stringIdx, startFret, startFret, info.note);
        setHint(
          lang === 'zh'
            ? `指板单音：${displayString}弦 ${startFret === 0 ? '空弦' : `${startFret}品`} → ${info.full}`
            : `Fret Note: String ${displayString}, ${startFret === 0 ? 'Open' : `Fret ${startFret}`} → ${info.full}`
        );
        app.recordPractice(0);
      });
    });

    svgEl?.addEventListener('pointermove', (e) => {
      if (!gesture || e.pointerId !== gesture.pointerId) return;

      // Zone 1: Right-Hand Soundhole Strum
      if (gesture.zone === 'strum') {
        const curStr = findStringAtClientY(e.clientY);
        if (curStr === null || curStr === gesture.lastStrumString) return;

        const fromIdx = gesture.lastStrumString;
        const step = curStr > fromIdx ? 1 : -1;
        const goingTowardTreble = step > 0;

        for (let s = fromIdx + step; step > 0 ? s <= curStr : s >= curStr; s += step) {
          const pt = pluckRightHandString(s, goingTowardTreble, gesture.strumSvgX);
          if (pt) {
            gesture.strumPoints.push(pt);
            gesture.strumCount++;
          }
        }
        gesture.lastStrumString = curStr;
        if (gesture.strumPoints.length > 0) {
          drawStrumOverlay(gesture.strumPoints);
          const endDisplay = totalStrings - curStr;
          const dirIcon = goingTowardTreble ? '↓' : '↑';
          setHint(
            lang === 'zh'
              ? `右手扫弦 ${dirIcon}（${gesture.chordLabel}）：${gesture.firstStrumDisplay}弦 → ${endDisplay}弦（共 ${gesture.strumCount} 根弦）`
              : `Strum ${dirIcon} (${gesture.chordLabel}): String ${gesture.firstStrumDisplay} → ${endDisplay} (${gesture.strumCount} strings)`
          );
        }
        return;
      }

      // Zone 2: Left-Hand Fretboard (horizontal Slide OR vertical Fret Sweep)
      const dx = e.clientX - gesture.startX;
      const dy = e.clientY - gesture.startY;
      const hit = findFretHitAtPoint(e.clientX, e.clientY);

      if (gesture.mode === 'pending') {
        if (hit && hit.stringIdx !== gesture.lastStrumString && Math.abs(dy) >= Math.abs(dx) * 0.85) {
          gesture.mode = 'fretStrum';
          gesture.handle?.release();
          gesture.handle = null;
        } else if (Math.abs(dx) >= 12 && Math.abs(dx) > Math.abs(dy) * 1.15 && gesture.handle) {
          gesture.mode = 'slide';
        }
      }

      if (gesture.mode === 'slide') {
        const fretHit = findFretAtClientX(gesture.stringIdx, e.clientX);
        if (!fretHit || fretHit.fret === gesture.currentFret) return;

        gesture.currentFret = fretHit.fret;
        gesture.handle.slideTo(fretHit.midi, 0.058);
        app.trackSlide?.();
        const curInfo = midiToNoteName(fretHit.midi);
        drawSlideOverlay(gesture.stringIdx, gesture.startFret, fretHit.fret, curInfo.note);

        const fromLabel =
          gesture.startFret === 0
            ? lang === 'zh'
              ? '空弦'
              : 'Open'
            : lang === 'zh'
              ? `${gesture.startFret}品`
              : `Fret ${gesture.startFret}`;
        const toLabel =
          fretHit.fret === 0
            ? lang === 'zh'
              ? '空弦'
              : 'Open'
            : lang === 'zh'
              ? `${fretHit.fret}品`
              : `Fret ${fretHit.fret}`;
        setHint(
          lang === 'zh'
            ? `滑弦：${gesture.displayString}弦 ${fromLabel} → ${toLabel} (${gesture.startInfo.full} → ${curInfo.full})`
            : `Slide: String ${gesture.displayString}, ${fromLabel} → ${toLabel} (${gesture.startInfo.full} → ${curInfo.full})`
        );
        return;
      }

      if (gesture.mode === 'fretStrum' && hit && hit.stringIdx !== gesture.lastStrumString) {
        const fromIdx = gesture.lastStrumString;
        const toIdx = hit.stringIdx;
        const step = toIdx > fromIdx ? 1 : -1;
        const goingTowardTreble = step > 0;

        for (let s = fromIdx + step; step > 0 ? s <= toIdx : s >= toIdx; s += step) {
          const pt = pluckFretboardString(s, hit.fret, goingTowardTreble, gesture.strumSvgX);
          if (pt) {
            gesture.strumPoints.push(pt);
            gesture.strumCount++;
          }
        }
        gesture.lastStrumString = toIdx;
        if (gesture.strumPoints.length > 0) {
          drawStrumOverlay(gesture.strumPoints);
          const endDisplay = totalStrings - toIdx;
          const dirIcon = goingTowardTreble ? '↓' : '↑';
          const fretLbl =
            hit.fret === 0 ? (lang === 'zh' ? '空弦' : 'Open') : lang === 'zh' ? `${hit.fret}品` : `Fret ${hit.fret}`;
          setHint(
            lang === 'zh'
              ? `品格扫弦 ${dirIcon}（${fretLbl}）：${gesture.firstStrumDisplay}弦 → ${endDisplay}弦（共 ${gesture.strumCount} 根弦）`
              : `Fret Sweep ${dirIcon} (${fretLbl}): String ${gesture.firstStrumDisplay} → ${endDisplay} (${gesture.strumCount} strings)`
          );
        }
      }
    });

    const endGesture = (e) => {
      if (!gesture || (e && e.pointerId !== gesture.pointerId)) return;
      gesture.handle?.release();
      if ((gesture.zone === 'strum' || gesture.mode === 'fretStrum') && gesture.strumCount >= 2) {
        app.recordPractice(0);
        const ch = getActiveChord();
        if (ch && gesture.zone === 'strum' && viewMode === 'chord' && !ch.id.startsWith('custom_')) {
          app.trackChordStrum?.(ch.id);
        }
      }
      gesture = null;
      setTimeout(() => {
        if (!gesture) clearSlideOverlay();
      }, 280);
    };

    svgEl?.addEventListener('pointerup', endGesture);
    svgEl?.addEventListener('pointercancel', endGesture);
  }

  return {
    render,
    stop,
    selectChord(chordId) {
      selectedChordByInst[app.state.instrument] = chordId;
      viewMode = 'chord';
      pendingAutoFocusChord = true;
    },
  };
}
