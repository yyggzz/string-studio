/**
 * Tab 1: Interactive Playable Fretboard & Beginner Chord Library
 * Supports single-note plucking, open strings (0品), drag-to-slide across frets,
 * and a 1-click Slide Demo (e.g. 4th string fret 1 -> fret 4).
 */

import { CHORDS, findChord, getChordName, getInstrumentTuning, midiToNoteName } from '../data/musicData.js';
import { renderChordBoxSVG, renderHorizontalFretboardSVG } from './chordDiagram.js';

export function createFretboardView(app) {
  let selectedChordId = 'C';
  let freePlayMode = false;
  let showNotes = false;
  let lastPluckedLabel = '';
  let lastLang = app.state.lang;
  let cancelDemo = null;

  function getActiveChord() {
    if (freePlayMode) return null;
    const list = CHORDS[app.state.instrument];
    if (!list.some((c) => c.id === selectedChordId)) {
      selectedChordId = list[0].id;
    }
    return findChord(app.state.instrument, selectedChordId);
  }

  function stop() {
    if (cancelDemo) {
      cancelDemo();
      cancelDemo = null;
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
    const activeChord = getActiveChord();

    const lvl1 = chords.filter((c) => c.level === 1);
    const lvl2 = chords.filter((c) => c.level === 2);

    const renderChordButtons = (items) =>
      items
        .map((c) => {
          const isActive = !freePlayMode && activeChord && activeChord.id === c.id;
          return `<button type="button" class="chord-chip ${isActive ? 'is-active' : ''}" data-chord-id="${c.id}">
            <span class="chord-chip-name">${getChordName(c, lang)}</span>
            <span class="chord-chip-sub">${lang === 'zh' ? c.qualityZh : c.qualityEn}</span>
          </button>`;
        })
        .join('');

    container.innerHTML = `
      <div class="section-header">
        <div>
          <h2 class="section-title">${t.title}</h2>
          <p class="section-subtitle">${t.subtitle}</p>
        </div>
        <div class="toolbar-pills">
          <button type="button" class="btn-pill ${!showNotes ? 'is-active' : ''}" id="fb-mode-fingers">${t.showFingers}</button>
          <button type="button" class="btn-pill ${showNotes ? 'is-active' : ''}" id="fb-mode-notes">${t.showNotes}</button>
          <button type="button" class="btn-pill ${freePlayMode ? 'is-active' : ''}" id="fb-mode-free">${t.clearFret}</button>
        </div>
      </div>

      <div class="fretboard-stage card">
        <div class="fretboard-topbar">
          <span class="hint-text">${lastPluckedLabel || t.openStringHint}</span>
          <div class="strum-actions">
            <button type="button" class="btn-primary" id="fb-strum-down" ${freePlayMode ? 'disabled' : ''}>${t.strumDown}</button>
            <button type="button" class="btn-secondary" id="fb-strum-up" ${freePlayMode ? 'disabled' : ''}>${t.strumUp}</button>
            <button type="button" class="btn-secondary" id="fb-arpeggio" ${freePlayMode ? 'disabled' : ''}>${t.arpeggio}</button>
            <button type="button" class="btn-secondary" id="fb-slide-demo">〰 ${t.slideDemo}</button>
          </div>
        </div>

        <div class="fretboard-scroll" id="fb-svg-host">
          ${renderHorizontalFretboardSVG({
            instrumentId: inst,
            lowG: app.state.lowG,
            activeChord,
            showNotes,
            clickable: true,
            lang,
          })}
        </div>

        <div class="fretboard-footer">
          <span class="legend-text">${t.fingerLegend}</span>
          <span class="root-legend"><i class="root-swatch"></i> ${t.rootBadge}</span>
        </div>
      </div>

      <div class="fretboard-bottom-grid">
        <div class="card chord-detail-card">
          ${
            activeChord
              ? `
                <div class="chord-detail-head">
                  <div>
                    <div class="chord-big-title">${getChordName(activeChord, lang)}</div>
                    <div class="chord-quality">${lang === 'zh' ? activeChord.qualityZh : activeChord.qualityEn}</div>
                  </div>
                  <div class="chord-diagram-wrap">
                    ${renderChordBoxSVG(activeChord, inst, { showNotes, lowG: app.state.lowG, lang })}
                  </div>
                </div>
                <div class="tip-box">
                  <div class="tip-label">${t.beginnerTip}</div>
                  <p class="tip-body">${lang === 'zh' ? activeChord.tipZh : activeChord.tipEn}</p>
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
    const slideLayer = svgEl?.querySelector('.fb-slide-layer');
    const hintEl = container.querySelector('.hint-text');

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

    function clearSlideOverlay() {
      if (slideLayer) slideLayer.innerHTML = '';
    }

    // Bind toggles
    container.querySelector('#fb-mode-fingers')?.addEventListener('click', () => {
      showNotes = false;
      render(container);
    });
    container.querySelector('#fb-mode-notes')?.addEventListener('click', () => {
      showNotes = true;
      render(container);
    });
    container.querySelector('#fb-mode-free')?.addEventListener('click', () => {
      freePlayMode = !freePlayMode;
      render(container);
    });

    // Bind strum controls
    const playActive = (mode) => {
      const chord = getActiveChord();
      if (!chord) return;
      app.synth.strumChord(chord, inst, { mode, lowG: app.state.lowG });
      app.recordPractice(2);
      app.trackChordStrum?.(chord.id);
    };
    container.querySelector('#fb-strum-down')?.addEventListener('click', () => playActive('down'));
    container.querySelector('#fb-strum-up')?.addEventListener('click', () => playActive('up'));
    container.querySelector('#fb-arpeggio')?.addEventListener('click', () => playActive('arpeggio'));

    // One-click Slide Demo: 4th string fret 1 -> fret 4 on Guitar (D3+1 -> D3+4), or 4th string (index 0) 1 -> 4 on Ukulele!
    container.querySelector('#fb-slide-demo')?.addEventListener('click', () => {
      stop();
      const tuning = getInstrumentTuning(inst, app.state.lowG);
      // Guitar string 4 is index 2 (6->0, 5->1, 4->2). Ukulele string 4 is index 0 (4->0, 3->1, 2->2, 1->3).
      const stringIdx = inst === 'guitar' ? 2 : 0;
      const displayString = 4;
      const startFret = 1;
      const endFret = 4;
      const startMidi = tuning[stringIdx].midi + startFret;
      const endMidi = tuning[stringIdx].midi + endFret;

      vibrateString(stringIdx);
      cancelDemo = app.synth.playAutoSlide(startMidi, endMidi, inst, 95, (midi, step, total) => {
        const curFret = startFret + step;
        const curInfo = midiToNoteName(midi);
        const startInfo = midiToNoteName(startMidi);
        drawSlideOverlay(stringIdx, startFret, curFret, curInfo.note);
        setHint(
          lang === 'zh'
            ? `滑弦示范：${displayString}弦 ${startFret}品 → ${curFret}品 (${startInfo.full} → ${curInfo.full})`
            : `Slide Demo: String ${displayString}, Fret ${startFret} → ${curFret} (${startInfo.full} → ${curInfo.full})`
        );
        if (step === total) {
          setTimeout(() => clearSlideOverlay(), 650);
        }
      });
      app.recordPractice(2);
      app.trackSlide?.();
    });

    // Bind chord library buttons
    container.querySelectorAll('[data-chord-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedChordId = btn.dataset.chordId;
        freePlayMode = false;
        const chord = getActiveChord();
        if (chord) {
          app.synth.strumChord(chord, inst, { mode: 'down', lowG: app.state.lowG });
          app.recordPractice(1);
          app.trackChordStrum?.(chord.id);
        }
        render(container);
      });
    });

    // Interactive click-to-pluck & pointer-drag-to-slide along a string
    let activeSlide = null;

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

    container.querySelectorAll('.fb-hit-zone').forEach((zone) => {
      zone.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        stop();
        const stringIdx = Number(zone.dataset.string);
        const startFret = Number(zone.dataset.fret);
        const startMidi = Number(zone.dataset.midi);
        const totalStrings = inst === 'guitar' ? 6 : 4;
        const displayString = totalStrings - stringIdx;
        const startInfo = midiToNoteName(startMidi);

        const handle = app.synth.startSlideNote(startMidi, inst, 0.88);
        vibrateString(stringIdx);
        drawSlideOverlay(stringIdx, startFret, startFret, startInfo.note);
        setHint(
          lang === 'zh'
            ? `刚弹响：${displayString}弦 ${startFret === 0 ? '空弦' : `${startFret}品`} → ${startInfo.full}（按住左右拖动可滑弦）`
            : `Played: String ${displayString}, ${startFret === 0 ? 'Open' : `Fret ${startFret}`} → ${startInfo.full} (drag to slide)`
        );

        activeSlide = {
          pointerId: e.pointerId,
          stringIdx,
          displayString,
          startFret,
          currentFret: startFret,
          startInfo,
          handle,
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

    svgEl?.addEventListener('pointermove', (e) => {
      if (!activeSlide || e.pointerId !== activeSlide.pointerId) return;
      const hit = findFretAtClientX(activeSlide.stringIdx, e.clientX);
      if (!hit || hit.fret === activeSlide.currentFret) return;

      activeSlide.currentFret = hit.fret;
      activeSlide.handle.slideTo(hit.midi, 0.058);
      app.trackSlide?.();
      const curInfo = midiToNoteName(hit.midi);
      drawSlideOverlay(activeSlide.stringIdx, activeSlide.startFret, hit.fret, curInfo.note);

      const fromLabel = activeSlide.startFret === 0 ? (lang === 'zh' ? '空弦' : 'Open') : lang === 'zh' ? `${activeSlide.startFret}品` : `Fret ${activeSlide.startFret}`;
      const toLabel = hit.fret === 0 ? (lang === 'zh' ? '空弦' : 'Open') : lang === 'zh' ? `${hit.fret}品` : `Fret ${hit.fret}`;
      setHint(
        lang === 'zh'
          ? `滑弦：${activeSlide.displayString}弦 ${fromLabel} → ${toLabel} (${activeSlide.startInfo.full} → ${curInfo.full})`
          : `Slide: String ${activeSlide.displayString}, ${fromLabel} → ${toLabel} (${activeSlide.startInfo.full} → ${curInfo.full})`
      );
    });

    const endSlide = (e) => {
      if (!activeSlide || (e && e.pointerId !== activeSlide.pointerId)) return;
      activeSlide.handle.release();
      activeSlide = null;
      setTimeout(() => {
        if (!activeSlide) clearSlideOverlay();
      }, 280);
    };

    svgEl?.addEventListener('pointerup', endSlide);
    svgEl?.addEventListener('pointercancel', endSlide);
  }

  return {
    render,
    stop,
    selectChord(chordId) {
      selectedChordId = chordId;
      freePlayMode = false;
    },
  };
}
