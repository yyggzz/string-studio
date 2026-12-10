/**
 * Reusable crisp SVG vertical chord box diagram and horizontal playable fretboard renderer.
 */

import { getChordName, getInstrumentTuning, midiToNoteName } from '../data/musicData.js';
import { DEFAULT_WOOD_ID, getSoundboardTextureUrl, getWoodTextureUrl } from '../data/progression.js';

/**
 * Renders a compact vertical chord box SVG (standard chord chart format:
 * strings left-to-right from thickest to thinnest, nut at top, frets 1..4).
 */
export function renderChordBoxSVG(chord, instrumentId, options = {}) {
  const { showNotes = false, lowG = false, compact = false, lang = 'zh' } = options;
  const tuning = getInstrumentTuning(instrumentId, lowG);
  const numStrings = tuning.length;
  const numFrets = 4;

  // Automatically shift fret window for high-position custom chords (e.g. frets 5..8)
  const fretted = (chord.frets || []).filter((f) => f > 0);
  const maxFret = fretted.length ? Math.max(...fretted) : 0;
  const minFret = fretted.length ? Math.min(...fretted) : 1;
  const baseFret = maxFret > numFrets ? minFret : 1;

  const width = compact ? 132 : 168;
  const height = compact ? 156 : 196;
  const padLeft = compact ? 24 : 30;
  const padRight = compact ? 20 : 26;
  const padTop = compact ? 30 : 36;
  const padBottom = compact ? 22 : 26;

  const gridW = width - padLeft - padRight;
  const gridH = height - padTop - padBottom;
  const strGap = gridW / (numStrings - 1);
  const fretGap = gridH / numFrets;

  const stringXs = Array.from({ length: numStrings }, (_, i) => padLeft + i * strGap);
  const fretYs = Array.from({ length: numFrets + 1 }, (_, i) => padTop + i * fretGap);

  let svg = `<svg viewBox="0 0 ${width} ${height}" class="chord-box-svg" role="img" aria-label="${getChordName(chord, lang)}">`;

  // Nut (thick bar at top only when baseFret === 1; otherwise fret line + baseFret marker)
  if (baseFret === 1) {
    svg += `<rect x="${padLeft - 1.5}" y="${padTop - 3}" width="${gridW + 3}" height="5" rx="1.5" class="cb-nut" />`;
  } else {
    svg += `<line x1="${padLeft}" y1="${padTop}" x2="${padLeft + gridW}" y2="${padTop}" class="cb-fret" />`;
    svg += `<text x="${padLeft - 6}" y="${padTop + fretGap * 0.62}" text-anchor="end" class="cb-base-fret">${baseFret}fr</text>`;
  }

  // Fret lines
  for (let f = 1; f <= numFrets; f++) {
    svg += `<line x1="${padLeft}" y1="${fretYs[f]}" x2="${padLeft + gridW}" y2="${fretYs[f]}" class="cb-fret" />`;
  }

  // String lines (thicker on the left for guitar)
  for (let s = 0; s < numStrings; s++) {
    const strokeW = instrumentId === 'guitar' ? 2.2 - s * 0.24 : 1.5;
    svg += `<line x1="${stringXs[s]}" y1="${padTop}" x2="${stringXs[s]}" y2="${padTop + gridH}" stroke-width="${strokeW.toFixed(2)}" class="cb-string" />`;
  }

  // Open / Muted markers & fretted finger dots
  const dotR = compact ? 8.5 : 10.5;
  for (let s = 0; s < numStrings; s++) {
    const fret = chord.frets[s];
    const finger = chord.fingers?.[s] || 0;
    const x = stringXs[s];
    const noteInfo = midiToNoteName(tuning[s].midi + Math.max(0, fret));
    const isRoot = fret >= 0 && chord.root && noteInfo.note === chord.root;

    if (fret < 0) {
      // Muted X
      svg += `<text x="${x}" y="${padTop - 11}" text-anchor="middle" class="cb-muted">×</text>`;
    } else if (fret === 0) {
      // Open O
      svg += `<circle cx="${x}" cy="${padTop - 14}" r="4.8" class="${isRoot ? 'cb-open-root' : 'cb-open'}" />`;
    } else {
      const relFret = fret - baseFret + 1;
      if (relFret >= 1 && relFret <= numFrets) {
        const cy = padTop + (relFret - 0.5) * fretGap;
        const label = showNotes ? noteInfo.note : finger > 0 ? String(finger) : '';
        svg += `<circle cx="${x}" cy="${cy}" r="${dotR}" class="${isRoot ? 'cb-dot-root' : 'cb-dot'}" />`;
        if (label) {
          svg += `<text x="${x}" y="${cy + 3.8}" text-anchor="middle" class="cb-dot-text">${label}</text>`;
        }
      }
    }

    // Bottom string note labels
    svg += `<text x="${x}" y="${height - 6}" text-anchor="middle" class="cb-str-label">${tuning[s].note}</text>`;
  }

  svg += `</svg>`;
  return svg;
}

/**
 * Renders the full horizontal interactive SVG fretboard (frets 0..12).
 * Standard TAB orientation: String 1 (thinnest) at TOP, thickest string at BOTTOM.
 */
export function renderHorizontalFretboardSVG({
  instrumentId,
  lowG = false,
  fretsCount = 12,
  activeChord = null,
  showNotes = false,
  highlightTarget = null, // { stringIndex, fret, revealNote, variant }
  highlightTargets = null, // Array of { stringIndex, fret, revealNote, variant: 'target' | 'ok' | 'err' | 'ok-soft' }
  clickable = true,
  maxClickableFret = 12,
  showStrumZone = false,
  lang = 'zh',
  woodId = null,
  idSuffix = '',
}) {
  const tuning = getInstrumentTuning(instrumentId, lowG);
  const numStrings = tuning.length;

  const nutX = 96;
  const neckW = fretsCount <= 5 ? 430 : 700;
  const neckEndX = nutX + neckW;
  const strumZoneGap = 8;
  const strumZoneX = neckEndX + strumZoneGap;
  const strumZoneW = 92;
  const rightPad = showStrumZone ? 14 : 24;
  const width = showStrumZone ? strumZoneX + strumZoneW + rightPad : neckEndX + rightPad;

  const rowGap = numStrings === 6 ? 34 : 44;
  const padTop = 34;
  const padBottom = 42;
  const height = padTop + (numStrings - 1) * rowGap + padBottom;
  const boardTop = padTop - 16;
  const boardH = (numStrings - 1) * rowGap + 32;

  // Slightly tapered realistic fret spacing
  const fretXs = [nutX];
  let totalWeight = 0;
  const weights = [];
  for (let f = 1; f <= fretsCount; f++) {
    const w = Math.pow(0.955, f - 1);
    weights.push(w);
    totalWeight += w;
  }
  let acc = nutX;
  for (let f = 1; f <= fretsCount; f++) {
    acc += (weights[f - 1] / totalWeight) * neckW;
    fretXs.push(acc);
  }

  // Visual row y for a tuning stringIndex (0=thickest -> bottom row, numStrings-1=thinnest -> top row)
  const stringY = (stringIndex) => padTop + (numStrings - 1 - stringIndex) * rowGap;
  const midY = padTop + ((numStrings - 1) * rowGap) / 2;

  const activeWood =
    woodId || (typeof document !== 'undefined' && document.documentElement?.dataset?.wood) || DEFAULT_WOOD_ID;
  const woodTex = getWoodTextureUrl(activeWood);
  const bodyTex = getSoundboardTextureUrl(activeWood);
  const fixedAttr = woodId ? ' data-fixed-wood="1"' : '';
  const suf = idSuffix ? `-${idSuffix}` : '';
  const woodClipId = `fb-wood-clip-${instrumentId}-${fretsCount}-${showStrumZone ? 's' : 'n'}${suf}`;
  const woodGradId = `fb-wood-sheen-${instrumentId}-${fretsCount}-${showStrumZone ? 's' : 'n'}${suf}`;

  let svg = `<svg viewBox="0 0 ${width} ${height}" class="fretboard-svg" data-instrument="${instrumentId}">`;
  svg += `<defs>`;
  svg += `<clipPath id="${woodClipId}"><rect x="${nutX}" y="${boardTop}" width="${neckW}" height="${boardH}" rx="6" /></clipPath>`;
  svg += `<linearGradient id="${woodGradId}" x1="0" y1="0" x2="0" y2="1">`;
  svg += `<stop offset="0%" stop-color="#000000" stop-opacity="0.22" />`;
  svg += `<stop offset="14%" stop-color="#ffffff" stop-opacity="0.06" />`;
  svg += `<stop offset="50%" stop-color="#ffffff" stop-opacity="0" />`;
  svg += `<stop offset="86%" stop-color="#000000" stop-opacity="0.06" />`;
  svg += `<stop offset="100%" stop-color="#000000" stop-opacity="0.26" />`;
  svg += `</linearGradient>`;
  svg += `</defs>`;

  // Wood fingerboard backdrop (crisp solid fill + optional luthiery grain texture & bevel sheen)
  svg += `<rect x="${nutX}" y="${boardTop}" width="${neckW}" height="${boardH}" rx="6" class="fb-wood" />`;
  svg += `<image x="${nutX}" y="${boardTop}" width="${neckW}" height="${boardH}" ${woodTex ? `href="${woodTex}"` : ''} preserveAspectRatio="xMidYMid slice" clip-path="url(#${woodClipId})" class="fb-wood-img"${fixedAttr} style="${woodTex ? '' : 'display:none'}" />`;
  svg += `<rect x="${nutX}" y="${boardTop}" width="${neckW}" height="${boardH}" rx="6" fill="url(#${woodGradId})" class="fb-wood-sheen"${fixedAttr} pointer-events="none" style="${woodTex ? '' : 'display:none'}" />`;

  // Right-hand acoustic body & large strictly symmetric soundhole Strum Zone
  if (showStrumZone) {
    const clipId = `fb-strum-clip-${instrumentId}${suf}`;
    const holeCx = strumZoneX + strumZoneW / 2;
    const holeR = Math.min(boardH * 0.34, 60);
    svg += `<defs><clipPath id="${clipId}"><rect x="${strumZoneX}" y="${boardTop}" width="${strumZoneW}" height="${boardH}" rx="8" /></clipPath></defs>`;
    svg += `<rect x="${strumZoneX}" y="${boardTop}" width="${strumZoneW}" height="${boardH}" rx="8" class="fb-strum-body" />`;
    svg += `<image x="${strumZoneX}" y="${boardTop}" width="${strumZoneW}" height="${boardH}" ${bodyTex ? `href="${bodyTex}"` : ''} preserveAspectRatio="xMidYMid slice" clip-path="url(#${clipId})" class="fb-strum-wood-img"${fixedAttr} pointer-events="none" style="${bodyTex ? '' : 'display:none'}" />`;
    svg += `<rect x="${strumZoneX}" y="${boardTop}" width="${strumZoneW}" height="${boardH}" rx="8" fill="url(#${woodGradId})" class="fb-strum-wood-sheen"${fixedAttr} pointer-events="none" style="${bodyTex ? '' : 'display:none'}" />`;
    svg += `<g clip-path="url(#${clipId})">`;
    svg += `<circle cx="${holeCx}" cy="${midY}" r="${holeR + 9}" class="fb-soundhole-ring" />`;
    svg += `<circle cx="${holeCx}" cy="${midY}" r="${holeR}" class="fb-soundhole" />`;
    svg += `</g>`;
    svg += `<text x="${holeCx}" y="${height - 10}" text-anchor="middle" class="fb-fret-num fb-strum-label">${lang === 'en' ? 'Strum ↕' : '扫弦区 ↕'}</text>`;
  }

  // Inlay markers at frets 3, 5, 7, 9, 12
  const inlayFrets = [3, 5, 7, 9, 12];
  for (const f of inlayFrets) {
    if (f > fretsCount) continue;
    const cx = (fretXs[f - 1] + fretXs[f]) / 2;
    if (f === 12) {
      svg += `<circle cx="${cx}" cy="${midY - rowGap * 0.9}" r="5" class="fb-inlay" />`;
      svg += `<circle cx="${cx}" cy="${midY + rowGap * 0.9}" r="5" class="fb-inlay" />`;
    } else {
      svg += `<circle cx="${cx}" cy="${midY}" r="5.5" class="fb-inlay" />`;
    }
  }

  // Fret 0 (Open String) column label + Fret wires & fret numbers
  svg += `<text x="32" y="${height - 10}" text-anchor="middle" class="fb-fret-num is-marker">${lang === 'en' ? '0 (Open)' : '0 (空弦)'}</text>`;
  for (let f = 1; f <= fretsCount; f++) {
    const x = fretXs[f];
    svg += `<line x1="${x}" y1="${boardTop}" x2="${x}" y2="${boardTop + boardH}" class="fb-fret-wire" />`;
    const numX = (fretXs[f - 1] + fretXs[f]) / 2;
    const highlightFretNum = inlayFrets.includes(f);
    svg += `<text x="${numX}" y="${height - 10}" text-anchor="middle" class="fb-fret-num ${highlightFretNum ? 'is-marker' : ''}">${f}</text>`;
  }

  // Bone nut
  svg += `<rect x="${nutX - 4}" y="${boardTop}" width="7" height="${boardH}" rx="2" class="fb-nut" />`;

  // Strings & open-string tuning buttons on the left (when clickable, buttons live inside .fb-hit-open to prevent occlusion)
  const stringEndX = showStrumZone ? strumZoneX + strumZoneW - 2 : neckEndX;
  for (let s = 0; s < numStrings; s++) {
    const y = stringY(s);
    const gauge = instrumentId === 'guitar' ? 3.0 - s * 0.36 : 2.1 - s * 0.16;
    const isMuted = activeChord && activeChord.frets[s] < 0;
    svg += `<line x1="${nutX - 4}" y1="${y}" x2="${stringEndX}" y2="${y}" stroke-width="${gauge.toFixed(2)}" class="fb-string ${isMuted ? 'is-muted' : ''}" data-string-line="${s}" />`;
    if (!clickable) {
      svg += `<rect x="6" y="${y - 12}" width="52" height="24" rx="7" class="fb-open-btn" pointer-events="none" />`;
      svg += `<text x="32" y="${y + 4.5}" text-anchor="middle" class="fb-tuning-label" pointer-events="none">${tuning[s].note}${tuning[s].octave}</text>`;
    }
  }

  // Active chord open/muted indicators & finger dots
  if (activeChord) {
    for (let s = 0; s < numStrings; s++) {
      const y = stringY(s);
      const fret = activeChord.frets[s];
      const finger = activeChord.fingers[s];
      const noteInfo = midiToNoteName(tuning[s].midi + Math.max(0, fret));
      const isRoot = fret >= 0 && noteInfo.note === activeChord.root;

      if (fret < 0) {
        svg += `<text x="${nutX - 18}" y="${y + 5}" text-anchor="middle" class="fb-muted-x" pointer-events="none">×</text>`;
      } else if (fret === 0) {
        svg += `<circle cx="${nutX - 18}" cy="${y}" r="9.5" class="${isRoot ? 'fb-open-root' : 'fb-open-o'}" pointer-events="none" />`;
        svg += `<text x="${nutX - 18}" y="${y + 4}" text-anchor="middle" class="fb-open-text" pointer-events="none">${showNotes ? noteInfo.note : 'O'}</text>`;
      } else if (fret <= fretsCount) {
        const cx = (fretXs[fret - 1] + fretXs[fret]) / 2;
        const label = showNotes ? noteInfo.note : finger > 0 ? String(finger) : '●';
        svg += `<circle cx="${cx}" cy="${y}" r="12.5" class="${isRoot ? 'fb-dot-root' : 'fb-dot'}" pointer-events="none" />`;
        svg += `<text x="${cx}" y="${y + 4.5}" text-anchor="middle" class="fb-dot-text" pointer-events="none">${label}</text>`;
      }
    }
  }

  // Game highlight targets (single or array for showing clicked + all valid answer positions)
  const targetsToDraw = Array.isArray(highlightTargets)
    ? highlightTargets
    : highlightTarget
      ? [highlightTarget]
      : [];
  for (const item of targetsToDraw) {
    const { stringIndex, fret, revealNote, variant = 'target' } = item;
    if (fret < 0 || fret > fretsCount || stringIndex < 0 || stringIndex >= numStrings) continue;
    const y = stringY(stringIndex);
    const cx = fret === 0 ? nutX - 18 : (fretXs[fret - 1] + fretXs[fret]) / 2;
    const cls =
      variant === 'ok'
        ? 'fb-game-target is-ok'
        : variant === 'err'
          ? 'fb-game-target is-err'
          : variant === 'ok-soft'
            ? 'fb-game-target is-ok-soft'
            : 'fb-game-target';
    const r = variant === 'ok-soft' ? 12 : 14;
    svg += `<circle cx="${cx}" cy="${y}" r="${r}" class="${cls}" pointer-events="none" />`;
    svg += `<text x="${cx}" y="${y + 4.5}" text-anchor="middle" class="fb-dot-text" pointer-events="none">${revealNote || '?'}</text>`;
  }

  // Clickable transparent hit targets for every string & fret (0..maxClickableFret)
  if (clickable) {
    const limitFret = Math.min(fretsCount, maxClickableFret);
    const strumCenterX = (strumZoneX + strumZoneW / 2).toFixed(1);
    for (let s = 0; s < numStrings; s++) {
      const y = stringY(s);
      const midiBase = tuning[s].midi;
      const strNum = tuning[s].stringNum;

      // Left open-string hit zone unifying visual tuning pill + label + O/X slot
      const openNote = midiToNoteName(midiBase);
      const openAria =
        lang === 'en' ? `String ${strNum} Open ${openNote.full}` : `${strNum}弦 空弦 ${openNote.full}`;
      svg += `<g class="fb-hit-zone fb-hit-open" role="button" tabindex="0" aria-label="${openAria}" data-zone="fret" data-string="${s}" data-fret="0" data-midi="${midiBase}" data-note="${openNote.note}" data-cx="${nutX - 18}" data-cy="${y}">
        <rect class="fb-hit-rect" x="4" y="${y - rowGap / 2}" width="${nutX - 8}" height="${rowGap}" rx="6" fill="transparent" />
        <rect x="6" y="${y - 12}" width="52" height="24" rx="7" class="fb-open-btn" />
        <text x="32" y="${y + 4.5}" text-anchor="middle" class="fb-tuning-label">${tuning[s].note}${tuning[s].octave}</text>
      </g>`;

      for (let f = 1; f <= limitFret; f++) {
        const x0 = fretXs[f - 1];
        const w = fretXs[f] - x0;
        const cx = (x0 + fretXs[f]) / 2;
        const midi = midiBase + f;
        const noteInfo = midiToNoteName(midi);
        const fretAria =
          lang === 'en' ? `String ${strNum} Fret ${f} ${noteInfo.full}` : `${strNum}弦 ${f}品 ${noteInfo.full}`;
        svg += `<g class="fb-hit-zone" role="button" tabindex="0" aria-label="${fretAria}" data-zone="fret" data-string="${s}" data-fret="${f}" data-midi="${midi}" data-note="${noteInfo.note}" data-cx="${cx.toFixed(1)}" data-cy="${y}">
          <rect class="fb-hit-rect" x="${x0}" y="${y - rowGap / 2}" width="${w}" height="${rowGap}" fill="transparent" />
        </g>`;
      }

      // Dedicated right-hand Soundhole Strum Zone hit targets (100% active-chord or open-string strumming)
      if (showStrumZone) {
        svg += `<g class="fb-strum-hit" data-zone="strum" data-string="${s}" data-cx="${strumCenterX}" data-cy="${y}">
          <rect x="${strumZoneX}" y="${y - rowGap / 2}" width="${strumZoneW}" height="${rowGap}" fill="transparent" />
        </g>`;
      }
    }
  }

  svg += `<g class="fb-slide-layer" pointer-events="none"></g>`;
  svg += `</svg>`;
  return svg;
}
