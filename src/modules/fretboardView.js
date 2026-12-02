/**
 * Tab 1: Interactive Playable Fretboard & Beginner Chord Library
 * Supports single-note plucking, open strings (0品), horizontal drag-to-slide along a string,
 * vertical swipe-to-strum across any subset of strings, and Down/Up/Arpeggio playback in both
 * Chord and Free Play modes.
 */

import { CHORDS, findChord, getChordName, getInstrumentTuning, midiToNoteName } from '../data/musicData.js';
import { renderChordBoxSVG, renderHorizontalFretboardSVG } from './chordDiagram.js';

export function createFretboardView(app) {
  let selectedChordId = 'C';
  let freePlayMode = false;
  let showNotes = false;
  let lastPluckedLabel = '';
  let lastLang = app.state.lang;

  function getActiveChord() {
    if (freePlayMode) return null;
    const list = CHORDS[app.state.instrument];
    if (!list.some((c) => c.id === selectedChordId)) {
      selectedChordId = list[0].id;
    }
    return findChord(app.state.instrument, selectedChordId);
  }

  function stop() {
    // No persistent timers to clean up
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
    const tuning = getInstrumentTuning(inst, app.state.lowG);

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
            <button type="button" class="btn-primary" id="fb-strum-down">${t.strumDown}</button>
            <button type="button" class="btn-secondary" id="fb-strum-up">${t.strumUp}</button>
            <button type="button" class="btn-secondary" id="fb-arpeggio">${t.arpeggio}</button>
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
    const totalStrings = tuning.length;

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

    // Bind strum controls (works in both Chord mode and Free Play open-strings mode!)
    const playActive = (mode) => {
      const chord = getActiveChord();
      const targetChord = chord || { frets: Array(totalStrings).fill(0) };
      app.synth.strumChord(targetChord, inst, {
        mode,
        lowG: app.state.lowG,
        onStringTrigger: (sIdx) => vibrateString(sIdx),
      });
      app.recordPractice(2);
      if (chord) {
        app.trackChordStrum?.(chord.id);
      }
    };
    container.querySelector('#fb-strum-down')?.addEventListener('click', () => playActive('down'));
    container.querySelector('#fb-strum-up')?.addEventListener('click', () => playActive('up'));
    container.querySelector('#fb-arpeggio')?.addEventListener('click', () => playActive('arpeggio'));

    // Bind chord library buttons
    container.querySelectorAll('[data-chord-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedChordId = btn.dataset.chordId;
        freePlayMode = false;
        const chord = getActiveChord();
        if (chord) {
          app.synth.strumChord(chord, inst, {
            mode: 'down',
            lowG: app.state.lowG,
            onStringTrigger: (sIdx) => vibrateString(sIdx),
          });
          app.recordPractice(1);
          app.trackChordStrum?.(chord.id);
        }
        render(container);
      });
    });

    // Smart pointer interaction:
    // - Tap/click any fret -> pluck that exact note
    // - Drag horizontally along a string -> smooth Slide
    // - Swipe vertically across strings -> real-time Strum across ONLY the strings you cross!
    let gesture = null;

    function findHitAtPoint(clientX, clientY) {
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

    function clientXToSvgX(clientX) {
      if (!svgEl) return 0;
      const rect = svgEl.getBoundingClientRect();
      const vb = svgEl.viewBox?.baseVal;
      const vbW = vb && vb.width ? vb.width : 820;
      if (!rect.width) return 0;
      return Math.max(16, Math.min(vbW - 16, ((clientX - rect.left) / rect.width) * vbW));
    }

    function getStringY(stringIdx) {
      const z = svgEl?.querySelector(`.fb-hit-zone[data-string="${stringIdx}"]`);
      return z ? Number(z.dataset.cy) : null;
    }

    function pluckStringInStrum(stringIdx, pointerFret, goingTowardTreble, strumSvgX) {
      const chord = getActiveChord();
      // In Chord mode, follow active chord voicing (respecting muted X strings);
      // in Free Play mode, play the exact fret column under the finger/mouse!
      const fretToPlay = chord ? chord.frets[stringIdx] : pointerFret;
      if (fretToPlay < 0) return null; // muted string in chord

      const midi = tuning[stringIdx].midi + fretToPlay;
      const noteInfo = midiToNoteName(midi);
      // Sweeping from thin->thick (goingTowardTreble === false) gets bright upstroke character
      const isUpstroke = !goingTowardTreble;
      const velocity = isUpstroke ? 0.68 : 0.78;
      app.synth.playNoteMidi(midi, inst, 0, velocity, isUpstroke ? 0.85 : 0);
      vibrateString(stringIdx);
      const cy = getStringY(stringIdx);
      return cy !== null ? { cx: strumSvgX, cy, note: noteInfo.note, stringIdx } : null;
    }

    container.querySelectorAll('.fb-hit-zone').forEach((zone) => {
      zone.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        stop();
        const stringIdx = Number(zone.dataset.string);
        const startFret = Number(zone.dataset.fret);
        const startMidi = Number(zone.dataset.midi);
        const displayString = totalStrings - stringIdx;
        const startInfo = midiToNoteName(startMidi);

        // If clicking the open-string column while a chord is active, sound the chord's actual note for that string
        const chord = getActiveChord();
        let initialFret = startFret;
        let initialMidi = startMidi;
        if (chord && startFret === 0) {
          if (chord.frets[stringIdx] >= 0) {
            initialFret = chord.frets[stringIdx];
            initialMidi = tuning[stringIdx].midi + initialFret;
          }
        }
        const initialInfo = midiToNoteName(initialMidi);

        const handle =
          chord && startFret === 0 && chord.frets[stringIdx] < 0
            ? null
            : app.synth.startSlideNote(initialMidi, inst, 0.86);

        if (handle) {
          vibrateString(stringIdx);
          drawSlideOverlay(stringIdx, initialFret, initialFret, initialInfo.note);
          setHint(
            lang === 'zh'
              ? `刚弹响：${displayString}弦 ${initialFret === 0 ? '空弦' : `${initialFret}品`} → ${initialInfo.full}（左右拖滑弦 · 上下划扫弦）`
              : `Played: String ${displayString}, ${initialFret === 0 ? 'Open' : `Fret ${initialFret}`} → ${initialInfo.full} (drag ↔ slide · swipe ↕ strum)`
          );
        }

        const startSvgX = clientXToSvgX(e.clientX);
        const startCy = getStringY(stringIdx);
        gesture = {
          pointerId: e.pointerId,
          mode: 'pending', // 'pending' | 'slide' | 'strum'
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
          strumPoints:
            handle && startCy !== null ? [{ cx: startSvgX, cy: startCy, note: initialInfo.note, stringIdx }] : [],
          strumCount: handle ? 1 : 0,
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
      if (!gesture || e.pointerId !== gesture.pointerId) return;

      const dx = e.clientX - gesture.startX;
      const dy = e.clientY - gesture.startY;
      const hit = findHitAtPoint(e.clientX, e.clientY);

      // Decide between horizontal slide vs vertical strum on first clear movement
      if (gesture.mode === 'pending') {
        if (hit && hit.stringIdx !== gesture.lastStrumString && Math.abs(dy) >= Math.abs(dx) * 0.85) {
          gesture.mode = 'strum';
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

      if (gesture.mode === 'strum' && hit && hit.stringIdx !== gesture.lastStrumString) {
        const fromIdx = gesture.lastStrumString;
        const toIdx = hit.stringIdx;
        const step = toIdx > fromIdx ? 1 : -1; // +1 = low->high (downstroke), -1 = high->low (upstroke)
        const goingTowardTreble = step > 0;

        for (let s = fromIdx + step; step > 0 ? s <= toIdx : s >= toIdx; s += step) {
          const pt = pluckStringInStrum(s, hit.fret, goingTowardTreble, gesture.strumSvgX);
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
          setHint(
            lang === 'zh'
              ? `手势扫弦 ${dirIcon}：${gesture.firstStrumDisplay}弦 → ${endDisplay}弦（共 ${gesture.strumCount} 根弦）`
              : `Swipe Strum ${dirIcon}: String ${gesture.firstStrumDisplay} → ${endDisplay} (${gesture.strumCount} strings)`
          );
        }
      }
    });

    const endGesture = (e) => {
      if (!gesture || (e && e.pointerId !== gesture.pointerId)) return;
      gesture.handle?.release();
      if (gesture.mode === 'strum' && gesture.strumCount >= 2) {
        app.recordPractice(1);
        const ch = getActiveChord();
        if (ch) app.trackChordStrum?.(ch.id);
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
      selectedChordId = chordId;
      freePlayMode = false;
    },
  };
}
