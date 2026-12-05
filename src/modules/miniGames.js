/**
 * Tab 5: Ear-Training & Fretboard Mini-Games.
 * 10-question structured rounds with 3 distinct, zero-scroll modes:
 * 1) Ear Chord Quiz (4-choice + play-first guidance + top answer reveal with mini diagram & A/B compare)
 * 2) Chord Chart Quiz (desktop side-by-side chart + 4-choice + instant strum reveal)
 * 3) Fretboard Note Finder (3 tiers: 0–5 any 1 / 0–5 find ALL / 0–12 chromatic + top feedback & deduction tip)
 * Plus visual mistake review (mini chord diagrams & fret coordinates), persistent cross-round streak,
 * per-mode best scores, and zero-backend Wordle copy + Canvas PNG score card export.
 */

import { CHORDS, NOTE_NAMES, getChordName, getInstrumentTuning, midiToNoteName } from '../data/musicData.js';
import { renderChordBoxSVG, renderHorizontalFretboardSVG } from './chordDiagram.js';

const LEGACY_STATS_KEY = 'fretflow_game_stats_v1';
const GAME_STATS_KEY = 'fretflow_game_stats_v2';
const ROUND_LENGTH = 10;

// Curated starter & core chord pools per instrument (musically ordered)
const CURATED_POOLS = {
  guitar: {
    easy: ['C', 'G', 'D', 'Em'],
    medium: ['C', 'G', 'D', 'Em', 'Am', 'A', 'E', 'Dm'],
  },
  ukulele: {
    easy: ['C', 'Am', 'F', 'G'],
    medium: ['C', 'Am', 'F', 'G', 'Dm', 'G7', 'A', 'C7'],
  },
};

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function loadGameStats() {
  try {
    const raw = localStorage.getItem(GAME_STATS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        currentStreak: Number(parsed.currentStreak) || 0,
        bestStreak: Number(parsed.bestStreak) || 0,
        bestByMode: parsed.bestByMode && typeof parsed.bestByMode === 'object' ? parsed.bestByMode : {},
      };
    }
    const legacyBest = Number(localStorage.getItem(LEGACY_STATS_KEY) || 0);
    return { currentStreak: 0, bestStreak: legacyBest, bestByMode: {} };
  } catch {
    return { currentStreak: 0, bestStreak: 0, bestByMode: {} };
  }
}

function saveGameStats(stats) {
  try {
    localStorage.setItem(GAME_STATS_KEY, JSON.stringify(stats));
    localStorage.setItem(LEGACY_STATS_KEY, String(stats.bestStreak));
  } catch {
    // ignore storage errors
  }
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawBrandLogo(ctx, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  const s = size / 128;
  ctx.scale(s, s);

  const grad = ctx.createLinearGradient(0, 0, 128, 128);
  grad.addColorStop(0, '#d47238');
  grad.addColorStop(0.55, '#b85c28');
  grad.addColorStop(1, '#8f3f14');
  drawRoundedRect(ctx, 0, 0, 128, 128, 28);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(64, 64, 46, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(64, 64, 39, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  const notePath = new Path2D(
    'M51 84 V39.5 C51 36.2 53.3 33.4 56.5 32.7 L91.5 25.2 C95.6 24.3 99.5 27.4 99.5 31.6 V74.5 C99.5 76.7 97.7 78.5 95.5 78.5 C93.3 78.5 91.5 76.7 91.5 74.5 V42.2 L59 49.2 V84 C59 86.2 57.2 88 55 88 C52.8 88 51 86.2 51 84 Z'
  );
  ctx.fill(notePath);

  ctx.save();
  ctx.translate(45.5, 86.5);
  ctx.rotate((-20 * Math.PI) / 180);
  ctx.beginPath();
  ctx.ellipse(0, 0, 13.5, 10.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(86, 77.5);
  ctx.rotate((-20 * Math.PI) / 180);
  ctx.beginPath();
  ctx.ellipse(0, 0, 13.5, 10.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

export function createMiniGames(app) {
  let mode = 'ear'; // 'ear' | 'chordRead' | 'fretFind'
  let poolSize = 'easy'; // 'easy' (4) | 'medium' (8) | 'all'
  let fretTier = 'easy5'; // 'easy5' | 'all5' | 'full12' | 'all12'

  const stats = loadGameStats();

  // Round state
  let roundTotal = ROUND_LENGTH;
  let roundIndex = 0;
  let roundResults = []; // Array<'ok' | 'err'>
  let roundComplete = false;
  let roundMistakes = [];
  let reviewQueue = null;

  // Current question state
  let currentQuestion = null;
  let lastTargetKey = null;
  let hasPlayed = false;
  let answered = false;
  let lastResult = null;
  let saveCardFeedback = false;
  let savedFretScrollRatio = 0;

  function getFretRange() {
    return fretTier === 'full12' || fretTier === 'all12' ? 12 : 5;
  }

  function isFindAllTier() {
    return fretTier === 'all5' || fretTier === 'all12';
  }

  function getChordPool() {
    const inst = app.state.instrument;
    const all = CHORDS[inst] || [];
    if (poolSize === 'all') return all;
    const ids = CURATED_POOLS[inst]?.[poolSize];
    if (ids?.length) {
      const byId = new Map(all.map((c) => [c.id, c]));
      const picked = ids.map((id) => byId.get(id)).filter(Boolean);
      if (picked.length >= 4) return picked;
    }
    return poolSize === 'easy' ? all.slice(0, 4) : all.slice(0, Math.min(8, all.length));
  }

  function getPoolPreviewText(t, lang) {
    if (mode === 'fretFind') {
      const desc =
        fretTier === 'all5'
          ? t.rangeAll5Preview
          : fretTier === 'full12'
            ? t.rangeFullPreview
            : fretTier === 'all12'
              ? t.rangeAll12Preview
              : t.rangeEasyPreview;
      return `${t.poolPreviewPrefix}${desc}`;
    }
    const pool = getChordPool();
    if (poolSize === 'all') {
      return `${t.poolPreviewPrefix}${t.poolAllSummary.replace('{n}', String(pool.length))}`;
    }
    return `${t.poolPreviewPrefix}${pool.map((c) => getChordName(c, lang)).join(' · ')}`;
  }

  function getModeLabel(m, t) {
    if (m === 'ear') return t.modeEar;
    if (m === 'chordRead') return t.modeChordRead;
    return t.modeFretFind;
  }

  function getDiffLabel(t) {
    if (mode === 'fretFind') {
      if (fretTier === 'all5') return t.rangeAll5;
      if (fretTier === 'full12') return t.rangeFull;
      if (fretTier === 'all12') return t.rangeAll12;
      return t.rangeEasy;
    }
    if (poolSize === 'easy') return t.poolEasy;
    if (poolSize === 'medium') return t.poolMedium;
    return t.poolAll;
  }

  function getRankTitle(pct, t) {
    const isHard = mode === 'fretFind' ? fretTier !== 'easy5' : poolSize === 'all';
    if (pct === 100 && isHard) return t.rankMaster;
    if (pct >= 90) return pct === 100 ? t.rankMaster : t.rankPro;
    if (pct >= 70) return t.rankSolid;
    if (pct >= 50) return t.rankRising;
    return t.rankWarmup;
  }

  function getBestForMode(inst, m) {
    return stats.bestByMode[`${inst}:${m}`] || null;
  }

  function recordRoundCompletion() {
    if (reviewQueue) return;
    const inst = app.state.instrument;
    const key = `${inst}:${mode}`;
    const score = roundResults.filter((r) => r === 'ok').length;
    const prev = stats.bestByMode[key];
    if (!prev || score > prev.score) {
      stats.bestByMode[key] = { score, total: roundTotal };
      saveGameStats(stats);
    }
  }

  function buildChordChoices(target, pool) {
    const fallback = CHORDS[app.state.instrument] || [];
    const candidates = pool.length >= 4 ? pool : fallback;
    const others = shuffle(candidates.filter((c) => c.id !== target.id)).slice(0, 3);
    return shuffle([target, ...others]);
  }

  function findAllNotePositions(targetNote, inst, lowG, maxFret) {
    const tuning = getInstrumentTuning(inst, lowG);
    const positions = [];
    for (let s = 0; s < tuning.length; s++) {
      for (let f = 0; f <= maxFret; f++) {
        const midi = tuning[s].midi + f;
        const info = midiToNoteName(midi);
        if (info.note === targetNote) {
          positions.push({
            stringIndex: s,
            fret: f,
            midi,
            stringNum: tuning[s].stringNum,
            openNote: tuning[s].note,
          });
        }
      }
    }
    return positions;
  }

  function formatPositionsList(positions, lang) {
    return positions
      .slice()
      .sort((a, b) => a.stringNum - b.stringNum || a.fret - b.fret)
      .map((p) =>
        lang === 'zh'
          ? p.fret === 0
            ? `${p.stringNum}弦空弦`
            : `${p.stringNum}弦${p.fret}品`
          : p.fret === 0
            ? `S${p.stringNum} Open`
            : `S${p.stringNum} F${p.fret}`
      )
      .join(' · ');
  }

  function buildDeductionTip(targetNote, inst, lowG, maxFret, lang) {
    const positions = findAllNotePositions(targetNote, inst, lowG, maxFret);
    if (!positions.length) return '';
    positions.sort((a, b) => a.fret - b.fret || a.stringNum - b.stringNum);
    const best = positions[0];
    if (best.fret === 0) {
      return lang === 'zh'
        ? `第 ${best.stringNum} 弦空弦（0品）本身就是 ${targetNote} 音`
        : `String ${best.stringNum} open (fret 0) is ${targetNote} itself`;
    }
    return lang === 'zh'
      ? `第 ${best.stringNum} 弦空弦是 ${best.openNote}，往右 ${best.fret} 品就是 ${targetNote}`
      : `String ${best.stringNum} open is ${best.openNote} → ${best.fret} ${best.fret === 1 ? 'fret' : 'frets'} right is ${targetNote}`;
  }

  function startNewRound({ autoPlay = false, drillMistakes = null } = {}) {
    reviewQueue = drillMistakes && drillMistakes.length ? [...drillMistakes] : null;
    roundTotal = reviewQueue ? reviewQueue.length : ROUND_LENGTH;
    roundIndex = 0;
    roundResults = [];
    roundComplete = false;
    roundMistakes = [];
    lastTargetKey = null;
    saveCardFeedback = false;
    prepareQuestion(autoPlay);
  }

  function prepareQuestion(autoPlay = false) {
    answered = false;
    lastResult = null;
    hasPlayed = false;
    savedFretScrollRatio = 0;

    const inst = app.state.instrument;
    const lowG = app.state.lowG;

    if (mode === 'ear' || mode === 'chordRead') {
      const pool = getChordPool();
      let target;
      if (reviewQueue && reviewQueue[roundIndex]?.chord) {
        target = reviewQueue[roundIndex].chord;
      } else {
        const filtered = pool.length > 1 ? pool.filter((c) => c.id !== lastTargetKey) : pool;
        target = filtered[Math.floor(Math.random() * filtered.length)];
      }
      lastTargetKey = target.id;
      const choices = buildChordChoices(target, pool);
      currentQuestion = {
        type: mode,
        target,
        choices,
        chosenId: null,
        chosenChord: null,
      };
      if (mode === 'ear' && autoPlay) {
        hasPlayed = true;
        app.synth.strumChord(target, inst, { mode: 'down', lowG });
      }
    } else {
      const naturalNotes = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
      const range = getFretRange();
      const notePool = range === 12 ? NOTE_NAMES : naturalNotes;
      let targetNote;
      if (reviewQueue && reviewQueue[roundIndex]?.targetNote) {
        targetNote = reviewQueue[roundIndex].targetNote;
      } else {
        const filtered = notePool.length > 1 ? notePool.filter((n) => n !== lastTargetKey) : notePool;
        targetNote = filtered[Math.floor(Math.random() * filtered.length)];
      }
      lastTargetKey = targetNote;
      const allMatches = findAllNotePositions(targetNote, inst, lowG, range);
      currentQuestion = {
        type: 'fretFind',
        targetNote,
        findAll: isFindAllTier(),
        totalPositions: allMatches.length,
        foundPositions: [], // Array<{ stringIndex, fret }>
        clicked: null,
      };
    }
  }

  function recordMistake(item) {
    if (!roundMistakes.some((m) => m.key === item.key)) {
      roundMistakes.push(item);
    }
  }

  function applyOutcomeStats(isCorrect) {
    if (isCorrect) {
      stats.currentStreak += 1;
      if (stats.currentStreak > stats.bestStreak) {
        stats.bestStreak = stats.currentStreak;
      }
      saveGameStats(stats);
      app.recordPractice(10);
    } else {
      stats.currentStreak = 0;
      saveGameStats(stats);
    }
  }

  function submitChordAnswer(chosenId, container) {
    if (answered || !currentQuestion?.target) return;
    answered = true;
    const target = currentQuestion.target;
    const chosenChord = currentQuestion.choices.find((c) => c.id === chosenId) || null;
    currentQuestion.chosenId = chosenId;
    currentQuestion.chosenChord = chosenChord;

    const isCorrect = chosenId === target.id;
    roundResults.push(isCorrect ? 'ok' : 'err');
    applyOutcomeStats(isCorrect);

    if (!isCorrect) {
      recordMistake({ key: target.id, kind: 'chord', chord: target, chosenChord });
    }

    if (mode === 'chordRead') {
      app.synth.strumChord(target, app.state.instrument, { mode: 'down', lowG: app.state.lowG });
    }

    lastResult = {
      correct: isCorrect,
      answerLabel: getChordName(target, app.state.lang),
    };
    render(container);
  }

  function submitFretAnswer(stringIndex, fret, midi, note, container) {
    if (answered || !currentQuestion) return;
    const inst = app.state.instrument;
    app.synth.playNoteMidi(midi, inst, 0, 0.88);

    const isMatch = note === currentQuestion.targetNote;

    if (currentQuestion.findAll) {
      // Already found this exact spot? Just replay sound, no penalty
      const alreadyFound = currentQuestion.foundPositions.some(
        (p) => p.stringIndex === stringIndex && p.fret === fret
      );
      if (alreadyFound) return;

      if (isMatch) {
        currentQuestion.foundPositions.push({ stringIndex, fret });
        if (currentQuestion.foundPositions.length >= currentQuestion.totalPositions) {
          answered = true;
          currentQuestion.clicked = { stringIndex, fret, note };
          roundResults.push('ok');
          applyOutcomeStats(true);
          lastResult = {
            correct: true,
            foundAll: true,
            clickedNote: note,
            targetNote: currentQuestion.targetNote,
          };
        }
        render(container);
        return;
      }

      // Wrong tap ends this question & reveals all remaining target positions
      answered = true;
      currentQuestion.clicked = { stringIndex, fret, note };
      roundResults.push('err');
      applyOutcomeStats(false);
      recordMistake({
        key: currentQuestion.targetNote,
        kind: 'note',
        targetNote: currentQuestion.targetNote,
      });
      lastResult = {
        correct: false,
        clickedNote: note,
        targetNote: currentQuestion.targetNote,
      };
      render(container);
      return;
    }

    // Standard single-match mode (easy5 or full12)
    answered = true;
    currentQuestion.clicked = { stringIndex, fret, note };
    roundResults.push(isMatch ? 'ok' : 'err');
    applyOutcomeStats(isMatch);

    if (!isMatch) {
      recordMistake({
        key: currentQuestion.targetNote,
        kind: 'note',
        targetNote: currentQuestion.targetNote,
      });
    }

    lastResult = {
      correct: isMatch,
      clickedNote: note,
      targetNote: currentQuestion.targetNote,
    };
    render(container);
  }

  function advanceRound(container) {
    if (roundIndex + 1 >= roundTotal) {
      roundComplete = true;
      recordRoundCompletion();
      render(container);
    } else {
      roundIndex++;
      prepareQuestion(true);
      render(container);
    }
  }

  function generateScoreCardDataUrl() {
    const tAll = app.t();
    const t = tAll.games;
    const instName = app.state.instrument === 'guitar' ? tAll.guitar : tAll.ukulele;
    const correctCount = roundResults.filter((r) => r === 'ok').length;
    const pct = roundTotal ? Math.round((correctCount / roundTotal) * 100) : 0;
    const rank = getRankTitle(pct, t);

    const W = 900;
    const H = 1040;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const fontStack = "'PingFang SC', 'Hiragino Sans GB', 'Noto Sans SC', -apple-system, BlinkMacSystemFont, sans-serif";

    ctx.fillStyle = '#f6f2eb';
    ctx.fillRect(0, 0, W, H);

    const bgGlow = ctx.createRadialGradient(W * 0.82, H * 0.12, 20, W * 0.82, H * 0.12, 420);
    bgGlow.addColorStop(0, 'rgba(184, 92, 40, 0.12)');
    bgGlow.addColorStop(1, 'rgba(184, 92, 40, 0)');
    ctx.fillStyle = bgGlow;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.shadowColor = 'rgba(31, 27, 24, 0.08)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 12;
    drawRoundedRect(ctx, 56, 56, W - 112, H - 112, 36);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    drawRoundedRect(ctx, 56, 56, W - 112, H - 112, 36);
    ctx.strokeStyle = '#e6ddd1';
    ctx.lineWidth = 2;
    ctx.stroke();

    drawBrandLogo(ctx, 104, 102, 76);

    ctx.fillStyle = '#25201d';
    ctx.font = `800 36px ${fontStack}`;
    ctx.textAlign = 'left';
    ctx.fillText(tAll.appName, 198, 136);

    ctx.fillStyle = '#746a62';
    ctx.font = `500 22px ${fontStack}`;
    ctx.fillText(instName, 198, 170);

    const pillText = `${getModeLabel(mode, t)}  ·  ${getDiffLabel(t)}`;
    ctx.font = `700 22px ${fontStack}`;
    const pillW = Math.min(W - 208, ctx.measureText(pillText).width + 54);
    drawRoundedRect(ctx, (W - pillW) / 2, 224, pillW, 52, 26);
    ctx.fillStyle = '#fdf3ec';
    ctx.fill();
    ctx.strokeStyle = 'rgba(184, 92, 40, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#b85c28';
    ctx.textAlign = 'center';
    ctx.fillText(pillText, W / 2, 258);

    ctx.fillStyle = '#25201d';
    ctx.font = `800 132px ${fontStack}`;
    ctx.fillText(`${correctCount} / ${roundTotal}`, W / 2, 424);

    const rankLabel = `🏆  ${rank}  ·  ${pct}%`;
    ctx.font = `700 28px ${fontStack}`;
    const rankW = Math.min(W - 200, ctx.measureText(rankLabel).width + 64);
    drawRoundedRect(ctx, (W - rankW) / 2, 466, rankW, 60, 30);
    ctx.fillStyle = '#b85c28';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(rankLabel, W / 2, 506);

    const count = roundResults.length || roundTotal;
    const dotR = 20;
    const dotGap = 18;
    const stripW = count * (dotR * 2) + (count - 1) * dotGap;
    const startX = (W - stripW) / 2 + dotR;
    const dotY = 602;
    for (let i = 0; i < count; i++) {
      const cx = startX + i * (dotR * 2 + dotGap);
      ctx.beginPath();
      ctx.arc(cx, dotY, dotR, 0, Math.PI * 2);
      ctx.fillStyle = roundResults[i] === 'ok' ? '#2d8653' : '#c43d2e';
      ctx.fill();
    }

    const boxW = 340;
    const boxH = 116;
    const boxY = 678;
    const boxes = [
      { x: W / 2 - boxW - 14, label: t.summaryBestRun, value: `🔥 ${stats.bestStreak}` },
      { x: W / 2 + 14, label: t.summaryRank, value: rank },
    ];
    for (const b of boxes) {
      drawRoundedRect(ctx, b.x, boxY, boxW, boxH, 20);
      ctx.fillStyle = '#faf7f2';
      ctx.fill();
      ctx.strokeStyle = '#e6ddd1';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#746a62';
      ctx.font = `600 21px ${fontStack}`;
      ctx.fillText(b.label, b.x + boxW / 2, boxY + 42);

      ctx.fillStyle = '#25201d';
      ctx.font = `800 34px ${fontStack}`;
      ctx.fillText(b.value, b.x + boxW / 2, boxY + 90);
    }

    ctx.strokeStyle = '#ece4d9';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(110, 856);
    ctx.lineTo(W - 110, 856);
    ctx.stroke();

    ctx.fillStyle = '#746a62';
    ctx.font = `600 24px ${fontStack}`;
    ctx.fillText('stringstudio.app', W / 2, 916);

    return canvas.toDataURL('image/png');
  }

  function renderProgressDots() {
    return Array.from({ length: roundTotal }, (_, idx) => {
      const res = roundResults[idx];
      let cls = 'game-dot';
      if (res === 'ok') cls += ' is-ok';
      else if (res === 'err') cls += ' is-err';
      else if (!roundComplete && idx === roundIndex) cls += ' is-current';
      return `<span class="${cls}" aria-hidden="true"></span>`;
    }).join('');
  }

  function renderSummary(t, inst, lang) {
    const lowG = app.state.lowG;
    const range = getFretRange();
    const correctCount = roundResults.filter((r) => r === 'ok').length;
    const pct = roundTotal ? Math.round((correctCount / roundTotal) * 100) : 0;
    const badge = pct === 100 ? '🏆' : pct >= 80 ? '🌟' : pct >= 60 ? '👍' : '💪';
    const rankTitle = getRankTitle(pct, t);
    const headline =
      pct === 100
        ? t.summaryPerfect
        : pct >= 80
          ? t.summaryGreat
          : pct >= 60
            ? t.summaryGood
            : t.summaryKeepGoing;

    return `
      <div class="game-summary">
        <div class="game-summary-top">
          <div class="game-summary-hero">
            <span class="game-summary-badge" aria-hidden="true">${badge}</span>
            <div class="game-summary-heading">
              <h3 class="game-summary-title">${t.summaryTitle}</h3>
              <p class="game-summary-sub">${headline}</p>
            </div>
          </div>

          <div class="game-summary-actions-bar">
            <button type="button" class="btn-secondary btn-sm" id="game-save-card">
              📸 ${saveCardFeedback ? t.savedCard : t.saveCard}
            </button>
            ${
              roundMistakes.length > 0
                ? `<button type="button" class="btn-secondary btn-sm" id="game-drill-mistakes">🎯 ${t.practiceMistakes} (${roundMistakes.length})</button>`
                : ''
            }
            <button type="button" class="btn-primary btn-sm" id="game-play-again">↻ ${t.playAgain}</button>
          </div>
        </div>

        <div class="game-summary-stats">
          <div class="game-sum-stat">
            <span>${t.summaryScore}</span>
            <strong>${correctCount} / ${roundTotal}</strong>
          </div>
          <div class="game-sum-stat">
            <span>${t.summaryAccuracy}</span>
            <strong>${pct}%</strong>
          </div>
          <div class="game-sum-stat">
            <span>${t.summaryBestRun}</span>
            <strong>🔥 ${stats.bestStreak}</strong>
          </div>
          <div class="game-sum-stat is-rank">
            <span>${t.summaryRank}</span>
            <strong>${rankTitle}</strong>
          </div>
        </div>

        <div class="game-mistakes-box">
          <div class="game-mistakes-title">${t.mistakesTitle}</div>
          ${
            roundMistakes.length === 0
              ? `<div class="game-mistakes-empty">✨ ${t.mistakesEmpty}</div>`
              : `<div class="game-mistakes-grid">
                  ${roundMistakes
                    .map((m) => {
                      if (m.kind === 'chord') {
                        return `<div class="game-mistake-card">
                          <div class="game-mistake-diagram">
                            ${renderChordBoxSVG(m.chord, inst, { compact: true, lowG, lang })}
                          </div>
                          <div class="game-mistake-meta">
                            <div class="game-mistake-name">
                              <strong>${getChordName(m.chord, lang)}</strong>
                              <span>${lang === 'zh' ? m.chord.qualityZh : m.chord.qualityEn}</span>
                            </div>
                            <button type="button" class="btn-secondary btn-sm" data-hear-chord="${m.chord.id}">🔊 ${t.listenBtn}</button>
                          </div>
                        </div>`;
                      }
                      const positions = findAllNotePositions(m.targetNote, inst, lowG, range);
                      const posText = formatPositionsList(positions, lang);
                      const tip = buildDeductionTip(m.targetNote, inst, lowG, range, lang);
                      const sampleMidi = positions[0]?.midi || 60;
                      return `<div class="game-mistake-card is-note-card">
                        <div class="game-mistake-note-badge">${m.targetNote}</div>
                        <div class="game-mistake-meta">
                          <div class="game-mistake-pos">${t.positionsPrefix}<strong>${posText}</strong></div>
                          <div class="game-mistake-tip">💡 ${tip}</div>
                        </div>
                        <button type="button" class="btn-secondary btn-sm" data-hear-midi="${sampleMidi}">🔊 ${t.listenBtn}</button>
                      </div>`;
                    })
                    .join('')}
                </div>`
          }
        </div>
      </div>
    `;
  }

  function renderStageBody(t, inst, lang) {
    if (roundComplete) {
      return renderSummary(t, inst, lang);
    }

    const lowG = app.state.lowG;
    const isLast = roundIndex + 1 >= roundTotal;
    const nextLabel = isLast ? `${t.viewSummary} →` : `${t.nextQuestion} →`;

    if (mode === 'ear') {
      const q = currentQuestion;
      const quality = lang === 'zh' ? q.target.qualityZh : q.target.qualityEn;
      return `
        <div class="game-split-stage">
          <div class="game-side-box game-ear-box ${answered ? (lastResult?.correct ? 'is-ok' : 'is-err') : ''}">
            ${
              answered
                ? `
                  <div class="game-ear-revealed">
                    ${renderChordBoxSVG(q.target, inst, { compact: true, lowG, lang })}
                    <div class="game-ear-reveal-name">${getChordName(q.target, lang)} · ${quality}</div>
                  </div>
                `
                : `
                  <div class="game-ear-mystery">
                    <div class="game-ear-qmark" aria-hidden="true">🎧</div>
                    <button type="button" class="btn-primary btn-sm ${!hasPlayed ? 'is-pulse' : ''}" id="game-play-ear">
                      ${hasPlayed ? `🔊 ${t.replayStrum}` : `▶ ${t.playFirst}`}
                    </button>
                    ${
                      hasPlayed
                        ? `<button type="button" class="btn-secondary btn-sm" id="game-hint-arp">🎵 ${t.hintArp}</button>`
                        : ''
                    }
                  </div>
                `
            }
          </div>

          <div class="game-split-right">
            <p class="game-prompt">${hasPlayed || answered ? t.earPromptReady : t.earPrompt}</p>
            <div class="quiz-options-grid">
              ${q.choices
                .map((c) => {
                  let cls = '';
                  if (answered) {
                    if (c.id === q.target.id) cls = 'is-correct';
                    else if (c.id === q.chosenId) cls = 'is-wrong';
                  }
                  return `<button type="button" class="quiz-option-btn ${cls}" data-chord-guess="${c.id}" ${answered ? 'disabled' : ''}>
                    <span class="quiz-opt-name">${getChordName(c, lang)}</span>
                    <span class="quiz-opt-sub">${lang === 'zh' ? c.qualityZh : c.qualityEn}</span>
                  </button>`;
                })
                .join('')}
            </div>
          </div>
        </div>

        <div class="game-footer-slot ${answered && lastResult ? (lastResult.correct ? 'is-ok' : 'is-err') : 'is-idle'}">
          ${
            answered && lastResult
              ? `
                <div class="game-fb-text">
                  <div class="game-fb-headline">
                    ${lastResult.correct ? `✓ ${t.correctMsg}` : `✕ ${t.wrongMsg} <strong>${lastResult.answerLabel}</strong>`}
                  </div>
                </div>
                <div class="game-fb-btns">
                  ${
                    !lastResult.correct && q.chosenChord
                      ? `<button type="button" class="btn-secondary btn-sm" id="game-compare-yours">🔊 ${t.compareYours} ${getChordName(q.chosenChord, lang)}</button>
                         <button type="button" class="btn-secondary btn-sm" id="game-compare-correct">🔊 ${t.compareCorrect} ${getChordName(q.target, lang)}</button>`
                      : `<button type="button" class="btn-secondary btn-sm" id="game-compare-correct">🔊 ${t.replayChord}</button>`
                  }
                  <button type="button" class="btn-primary btn-sm" id="game-next-btn">${nextLabel}</button>
                </div>
              `
              : `<span class="game-footer-idle">${t.earFooterIdle}</span>`
          }
        </div>
      `;
    }

    if (mode === 'chordRead') {
      const q = currentQuestion;
      const tip = lang === 'zh' ? q.target.tipZh : q.target.tipEn;
      return `
        <div class="game-split-stage">
          <div class="game-side-box game-chart-stage">
            ${renderChordBoxSVG(q.target, inst, { showNotes: false, compact: false, lowG, lang })}
          </div>

          <div class="game-split-right">
            <p class="game-prompt">${t.chordReadPrompt}</p>
            <div class="quiz-options-grid">
              ${q.choices
                .map((c) => {
                  let cls = '';
                  if (answered) {
                    if (c.id === q.target.id) cls = 'is-correct';
                    else if (c.id === q.chosenId) cls = 'is-wrong';
                  }
                  return `<button type="button" class="quiz-option-btn ${cls}" data-chord-guess="${c.id}" ${answered ? 'disabled' : ''}>
                    <span class="quiz-opt-name">${getChordName(c, lang)}</span>
                    <span class="quiz-opt-sub">${lang === 'zh' ? c.qualityZh : c.qualityEn}</span>
                  </button>`;
                })
                .join('')}
            </div>
          </div>
        </div>

        <div class="game-footer-slot ${answered && lastResult ? (lastResult.correct ? 'is-ok' : 'is-err') : 'is-idle'}">
          ${
            answered && lastResult
              ? `
                <div class="game-fb-text">
                  <div class="game-fb-headline">
                    ${lastResult.correct ? `✓ ${t.correctMsg}` : `✕ ${t.wrongMsg} <strong>${lastResult.answerLabel}</strong>`}
                  </div>
                  ${tip ? `<div class="game-fb-tip">${tip}</div>` : ''}
                </div>
                <div class="game-fb-btns">
                  <button type="button" class="btn-secondary btn-sm" id="game-compare-correct">🔊 ${t.replayChord}</button>
                  <button type="button" class="btn-primary btn-sm" id="game-next-btn">${nextLabel}</button>
                </div>
              `
              : `<span class="game-footer-idle">${t.chordReadFooterIdle}</span>`
          }
        </div>
      `;
    }

    // mode === 'fretFind'
    const q = currentQuestion;
    const range = getFretRange();
    let highlightTargets = [];

    if (q.findAll && !answered) {
      for (const p of q.foundPositions) {
        highlightTargets.push({
          stringIndex: p.stringIndex,
          fret: p.fret,
          revealNote: q.targetNote,
          variant: 'ok',
        });
      }
    } else if (answered && q.clicked) {
      const validPositions = findAllNotePositions(q.targetNote, inst, lowG, range);
      if (lastResult?.correct) {
        for (const p of validPositions) {
          const isPicked = q.findAll
            ? true
            : p.stringIndex === q.clicked.stringIndex && p.fret === q.clicked.fret;
          highlightTargets.push({
            stringIndex: p.stringIndex,
            fret: p.fret,
            revealNote: q.targetNote,
            variant: isPicked ? 'ok' : 'ok-soft',
          });
        }
      } else {
        for (const p of validPositions) {
          highlightTargets.push({
            stringIndex: p.stringIndex,
            fret: p.fret,
            revealNote: q.targetNote,
            variant: 'ok',
          });
        }
        highlightTargets.push({
          stringIndex: q.clicked.stringIndex,
          fret: q.clicked.fret,
          revealNote: q.clicked.note,
          variant: 'err',
        });
      }
    }

    const deductionTip = buildDeductionTip(q.targetNote, inst, lowG, range, lang);
    const promptPrefix = q.findAll
      ? t.fretFindAllPrompt.replace('{range}', String(range)).replace('{total}', String(q.totalPositions))
      : t.fretFindPrompt;
    const progressPill =
      q.findAll && !answered
        ? `<span class="game-findall-chip">${t.fretFindAllProgress
            .replace('{found}', String(q.foundPositions.length))
            .replace('{total}', String(q.totalPositions))}</span>`
        : '';

    return `
      <p class="game-prompt">
        ${promptPrefix}
        <strong class="target-note-badge">${q.targetNote}</strong>
        ${t.fretFindSuffix}
        ${progressPill}
      </p>

      <div class="fretboard-scroll game-fretboard-wrap ${range <= 5 ? 'is-compact-neck' : ''}" id="game-fb-scroll">
        ${renderHorizontalFretboardSVG({
          instrumentId: inst,
          lowG,
          fretsCount: range,
          clickable: !answered,
          maxClickableFret: range,
          lang,
          highlightTargets,
        })}
      </div>

      ${
        range > 5
          ? `
            <div class="fb-mobile-scrubber" aria-label="Fretboard position">
              <button type="button" class="fb-pan-btn ${savedFretScrollRatio <= 0.15 ? 'is-active' : ''}" id="game-pan-low">${t.panLow}</button>
              <input type="range" class="fb-pan-slider" id="game-pan-slider" min="0" max="100" value="${Math.round(savedFretScrollRatio * 100)}" aria-label="Scroll frets" />
              <button type="button" class="fb-pan-btn ${savedFretScrollRatio >= 0.85 ? 'is-active' : ''}" id="game-pan-high">${t.panHigh}</button>
            </div>
          `
          : ''
      }

      <div class="game-footer-slot ${answered && lastResult ? (lastResult.correct ? 'is-ok' : 'is-err') : 'is-idle'}">
        ${
          answered && lastResult
            ? `
              <div class="game-fb-text">
                <div class="game-fb-headline">
                  ${
                    lastResult.correct
                      ? `✓ ${lastResult.foundAll ? t.correctAllMsg : t.correctMsg}`
                      : `✕ ${t.wrongFretPicked} <strong>${lastResult.clickedNote}</strong> · ${t.wrongFretCorrectShown}`
                  }
                </div>
                ${deductionTip ? `<div class="game-fb-tip">💡 ${t.deduceTipPrefix}${deductionTip}</div>` : ''}
              </div>
              <div class="game-fb-btns">
                <button type="button" class="btn-primary btn-sm" id="game-next-btn">${nextLabel}</button>
              </div>
            `
            : `<span class="game-footer-idle">${t.fretFindHintSub}</span>`
        }
      </div>
    `;
  }

  function renderModeBestBadge(inst, m, t) {
    const rec = getBestForMode(inst, m);
    if (!rec) return '';
    return `<span class="game-mode-best">${t.bestBadge} ${rec.score}/${rec.total}</span>`;
  }

  function render(container) {
    const t = app.t().games;
    const inst = app.state.instrument;
    const lang = app.state.lang;

    if (!currentQuestion || currentQuestion.type !== mode) {
      startNewRound({ autoPlay: false });
    }

    const correctSoFar = roundResults.filter((r) => r === 'ok').length;
    const poolPreview = getPoolPreviewText(t, lang);

    container.innerHTML = `
      <div class="section-header game-section-header">
        <div>
          <h2 class="section-title">${t.title}</h2>
          <p class="section-subtitle">${t.subtitle}</p>
        </div>
        <div class="game-best-pill" title="${t.currentStreak} · ${t.bestStreak}">
          🔥 <span>${t.currentStreak}</span> <strong id="game-streak-val">${stats.currentStreak}</strong>
          <span class="badge-sep">·</span>
          🏆 <span>${t.bestStreakShort}</span> <strong id="game-best-val">${stats.bestStreak}</strong>
        </div>
      </div>

      <!-- 3 Clear Game Mode Selector Cards -->
      <div class="game-mode-grid" role="tablist" aria-label="Game Modes">
        <button type="button" role="tab" aria-selected="${mode === 'ear'}" class="game-mode-card ${mode === 'ear' ? 'is-active' : ''}" data-gmode="ear">
          <span class="game-mode-icon" aria-hidden="true">🎧</span>
          <span class="game-mode-copy">
            <strong>${t.modeEar}</strong>
            <span>${t.modeEarDesc}</span>
          </span>
          ${renderModeBestBadge(inst, 'ear', t)}
        </button>
        <button type="button" role="tab" aria-selected="${mode === 'chordRead'}" class="game-mode-card ${mode === 'chordRead' ? 'is-active' : ''}" data-gmode="chordRead">
          <span class="game-mode-icon" aria-hidden="true">🎸</span>
          <span class="game-mode-copy">
            <strong>${t.modeChordRead}</strong>
            <span>${t.modeChordReadDesc}</span>
          </span>
          ${renderModeBestBadge(inst, 'chordRead', t)}
        </button>
        <button type="button" role="tab" aria-selected="${mode === 'fretFind'}" class="game-mode-card ${mode === 'fretFind' ? 'is-active' : ''}" data-gmode="fretFind">
          <span class="game-mode-icon" aria-hidden="true">🎯</span>
          <span class="game-mode-copy">
            <strong>${t.modeFretFind}</strong>
            <span>${t.modeFretFindDesc}</span>
          </span>
          ${renderModeBestBadge(inst, 'fretFind', t)}
        </button>
      </div>

      <!-- Unified Compact Game Stage Card -->
      <div class="card game-stage-card">
        <div class="game-hud-bar">
          <div class="game-diff-group">
            <span class="game-diff-label">${mode === 'fretFind' ? t.rangeLabel : t.diffLabel}</span>
            <div class="game-diff-pills ${mode === 'fretFind' ? 'is-cols-4' : ''}">
              ${
                mode === 'fretFind'
                  ? `
                    <button type="button" class="game-diff-btn ${fretTier === 'easy5' ? 'is-active' : ''}" data-ftier="easy5">${t.rangeEasy}</button>
                    <button type="button" class="game-diff-btn ${fretTier === 'all5' ? 'is-active' : ''}" data-ftier="all5">${t.rangeAll5}</button>
                    <button type="button" class="game-diff-btn ${fretTier === 'full12' ? 'is-active' : ''}" data-ftier="full12">${t.rangeFull}</button>
                    <button type="button" class="game-diff-btn ${fretTier === 'all12' ? 'is-active' : ''}" data-ftier="all12">${t.rangeAll12}</button>
                  `
                  : `
                    <button type="button" class="game-diff-btn ${poolSize === 'easy' ? 'is-active' : ''}" data-pool="easy">${t.poolEasy}</button>
                    <button type="button" class="game-diff-btn ${poolSize === 'medium' ? 'is-active' : ''}" data-pool="medium">${t.poolMedium}</button>
                    <button type="button" class="game-diff-btn ${poolSize === 'all' ? 'is-active' : ''}" data-pool="all">${t.poolAll}</button>
                  `
              }
            </div>
          </div>

          <div class="game-progress-group">
            ${reviewQueue ? `<span class="game-review-chip">${t.reviewTag}</span>` : ''}
            <span class="game-q-counter">${Math.min(roundIndex + 1, roundTotal)} / ${roundTotal}</span>
            <div class="game-dots-bar" aria-label="Round progress">${renderProgressDots()}</div>
            <span class="game-hud-stat is-score">✓ <strong>${correctSoFar}</strong></span>
            ${
              roundResults.length > 0 && !roundComplete
                ? `<button type="button" class="game-reset-link" id="game-restart-btn" title="${t.restart}">↻ ${t.restart}</button>`
                : ''
            }
          </div>
        </div>

        <div class="game-pool-strip">${poolPreview}</div>

        <div class="game-stage-body">
          ${renderStageBody(t, inst, lang)}
        </div>
      </div>
    `;

    // Mode switching
    container.querySelectorAll('[data-gmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.gmode;
        if (nextMode === mode && !roundComplete) return;
        mode = nextMode;
        startNewRound({ autoPlay: nextMode === 'ear' });
        render(container);
      });
    });

    // Difficulty / fret tier switching
    container.querySelectorAll('[data-pool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextPool = btn.dataset.pool;
        if (nextPool === poolSize && !roundComplete) return;
        poolSize = nextPool;
        startNewRound({ autoPlay: mode === 'ear' });
        render(container);
      });
    });

    container.querySelectorAll('[data-ftier]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTier = btn.dataset.ftier;
        if (nextTier === fretTier && !roundComplete) return;
        fretTier = nextTier;
        startNewRound({ autoPlay: false });
        render(container);
      });
    });

    container.querySelector('#game-restart-btn')?.addEventListener('click', () => {
      startNewRound({ autoPlay: mode === 'ear' });
      render(container);
    });

    // Ear playback
    container.querySelector('#game-play-ear')?.addEventListener('click', () => {
      if (!currentQuestion?.target) return;
      const wasUnplayed = !hasPlayed;
      hasPlayed = true;
      app.synth.strumChord(currentQuestion.target, inst, { mode: 'down', lowG: app.state.lowG });
      if (wasUnplayed) render(container);
    });

    container.querySelector('#game-hint-arp')?.addEventListener('click', () => {
      if (!currentQuestion?.target) return;
      hasPlayed = true;
      app.synth.strumChord(currentQuestion.target, inst, { mode: 'arpeggio', lowG: app.state.lowG });
    });

    // Chord guess buttons
    container.querySelectorAll('[data-chord-guess]').forEach((btn) => {
      btn.addEventListener('click', () => {
        submitChordAnswer(btn.dataset.chordGuess, container);
      });
    });

    // A/B compare & replay
    container.querySelector('#game-compare-yours')?.addEventListener('click', () => {
      if (currentQuestion?.chosenChord) {
        app.synth.strumChord(currentQuestion.chosenChord, inst, { mode: 'down', lowG: app.state.lowG });
      }
    });

    container.querySelector('#game-compare-correct')?.addEventListener('click', () => {
      if (currentQuestion?.target) {
        app.synth.strumChord(currentQuestion.target, inst, { mode: 'down', lowG: app.state.lowG });
      }
    });

    // Fretboard pan scrubber for 12-fret mobile view (works before & after answering to inspect all green dots)
    if (mode === 'fretFind' && !roundComplete) {
      const scrollHost = container.querySelector('#game-fb-scroll');
      const panSlider = container.querySelector('#game-pan-slider');
      const panLowBtn = container.querySelector('#game-pan-low');
      const panHighBtn = container.querySelector('#game-pan-high');

      const syncPanButtons = (ratio) => {
        panLowBtn?.classList.toggle('is-active', ratio <= 0.15);
        panHighBtn?.classList.toggle('is-active', ratio >= 0.85);
      };

      if (scrollHost && panSlider) {
        requestAnimationFrame(() => {
          const maxScroll = Math.max(0, scrollHost.scrollWidth - scrollHost.clientWidth);
          if (maxScroll > 0 && savedFretScrollRatio > 0) {
            scrollHost.scrollLeft = Math.round(savedFretScrollRatio * maxScroll);
          }
          syncPanButtons(savedFretScrollRatio);
        });

        panSlider.addEventListener('input', () => {
          const maxScroll = Math.max(0, scrollHost.scrollWidth - scrollHost.clientWidth);
          const ratio = Number(panSlider.value) / 100;
          savedFretScrollRatio = ratio;
          scrollHost.scrollLeft = Math.round(ratio * maxScroll);
          syncPanButtons(ratio);
        });

        panLowBtn?.addEventListener('click', () => {
          savedFretScrollRatio = 0;
          panSlider.value = '0';
          syncPanButtons(0);
          scrollHost.scrollTo({ left: 0, behavior: 'smooth' });
        });

        panHighBtn?.addEventListener('click', () => {
          const maxScroll = Math.max(0, scrollHost.scrollWidth - scrollHost.clientWidth);
          savedFretScrollRatio = 1;
          panSlider.value = '100';
          syncPanButtons(1);
          scrollHost.scrollTo({ left: maxScroll, behavior: 'smooth' });
        });

        scrollHost.addEventListener('scroll', () => {
          const maxScroll = Math.max(1, scrollHost.scrollWidth - scrollHost.clientWidth);
          const ratio = Math.max(0, Math.min(1, scrollHost.scrollLeft / maxScroll));
          savedFretScrollRatio = ratio;
          const pct = String(Math.round(ratio * 100));
          if (panSlider.value !== pct) panSlider.value = pct;
          syncPanButtons(ratio);
        });
      }
    }

    // Fretboard clicks & keyboard activation
    if (mode === 'fretFind' && !roundComplete && !answered) {
      container.querySelectorAll('.fb-hit-zone').forEach((zone) => {
        const triggerFretPick = () => {
          const midi = Number(zone.dataset.midi);
          const note = zone.dataset.note;
          const stringIndex = Number(zone.dataset.string);
          const fret = Number(zone.dataset.fret);
          submitFretAnswer(stringIndex, fret, midi, note, container);
        };
        zone.addEventListener('click', triggerFretPick);
        zone.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            triggerFretPick();
          }
        });
      });
    }

    // Next / Summary
    container.querySelector('#game-next-btn')?.addEventListener('click', () => {
      advanceRound(container);
    });

    // Summary actions
    container.querySelector('#game-play-again')?.addEventListener('click', () => {
      startNewRound({ autoPlay: mode === 'ear' });
      render(container);
    });

    container.querySelector('#game-drill-mistakes')?.addEventListener('click', () => {
      startNewRound({ autoPlay: mode === 'ear', drillMistakes: roundMistakes });
      render(container);
    });

    container.querySelector('#game-save-card')?.addEventListener('click', () => {
      try {
        const dataUrl = generateScoreCardDataUrl();
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = `stringstudio-${app.state.instrument}-${mode}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        saveCardFeedback = true;
        render(container);
      } catch {
        // ignore canvas error
      }
    });

    container.querySelectorAll('[data-hear-chord]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const chordId = btn.dataset.hearChord;
        const chord = (CHORDS[inst] || []).find((c) => c.id === chordId);
        if (chord) {
          app.synth.strumChord(chord, inst, { mode: 'down', lowG: app.state.lowG });
        }
      });
    });

    container.querySelectorAll('[data-hear-midi]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const midi = Number(btn.dataset.hearMidi);
        if (midi) app.synth.playNoteMidi(midi, inst, 0, 0.88);
      });
    });
  }

  return {
    render,
    stop() {},
    setMode(nextMode) {
      if (nextMode) {
        mode = nextMode;
        currentQuestion = null;
      }
    },
    resetOnInstrumentChange() {
      currentQuestion = null;
      roundComplete = false;
      reviewQueue = null;
    },
  };
}
