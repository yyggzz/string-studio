/**
 * Tab 5: Ear-Training & Fretboard Mini-Games.
 * 10-question structured rounds with 3 distinct, beginner-friendly modes:
 * 1) Ear Chord Quiz (4-choice + play-first guidance + mini diagram & A/B compare on miss)
 * 2) Chord Chart Quiz (recognize chord from vertical diagram + instant strum reveal)
 * 3) Fretboard Note Finder (highlights all valid positions + open-string deduction tip)
 */

import { CHORDS, NOTE_NAMES, getChordName, getInstrumentTuning, midiToNoteName } from '../data/musicData.js';
import { renderChordBoxSVG, renderHorizontalFretboardSVG } from './chordDiagram.js';

const GAME_STATS_KEY = 'fretflow_game_stats_v1';
const ROUND_LENGTH = 10;

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function createMiniGames(app) {
  let mode = 'ear'; // 'ear' | 'chordRead' | 'fretFind'
  let poolSize = 'easy'; // 'easy' (4) | 'medium' (8) | 'all'
  let fretRange = 5; // 5 (natural notes) | 12 (all 12 chromatic notes)

  // Round state
  let roundTotal = ROUND_LENGTH;
  let roundIndex = 0; // 0 .. roundTotal - 1
  let roundResults = []; // Array<'ok' | 'err'>
  let roundComplete = false;
  let roundStreak = 0;
  let roundBestStreak = 0;
  let roundXp = 0;
  let roundMistakes = []; // Array<{ key, kind, chord?, chosenChord?, targetNote?, tip? }>
  let reviewQueue = null; // null for normal round, or array of missed items for mistake drill

  // Current question state
  let currentQuestion = null;
  let lastTargetKey = null;
  let hasPlayed = false;
  let answered = false;
  let lastResult = null;

  function loadBestStreak() {
    try {
      return Number(localStorage.getItem(GAME_STATS_KEY) || 0);
    } catch {
      return 0;
    }
  }

  function saveBestStreak(val) {
    try {
      const prev = loadBestStreak();
      if (val > prev) localStorage.setItem(GAME_STATS_KEY, String(val));
    } catch {
      // ignore
    }
  }

  function getChordPool() {
    const all = CHORDS[app.state.instrument] || [];
    if (poolSize === 'easy') return all.slice(0, Math.min(4, all.length));
    if (poolSize === 'medium') return all.slice(0, Math.min(8, all.length));
    return all;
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
        const info = midiToNoteName(tuning[s].midi + f);
        if (info.note === targetNote) {
          positions.push({ stringIndex: s, fret: f, stringNum: tuning[s].stringNum, openNote: tuning[s].note });
        }
      }
    }
    return positions;
  }

  function buildDeductionTip(targetNote, inst, lowG, maxFret, lang) {
    const positions = findAllNotePositions(targetNote, inst, lowG, maxFret);
    if (!positions.length) return '';
    // Prefer the lowest fret position (easiest mental-math anchor from open string)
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
    roundStreak = 0;
    roundBestStreak = 0;
    roundXp = 0;
    roundMistakes = [];
    lastTargetKey = null;
    prepareQuestion(autoPlay);
  }

  function prepareQuestion(autoPlay = false) {
    answered = false;
    lastResult = null;
    hasPlayed = false;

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
      // fretFind
      const naturalNotes = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
      const notePool = fretRange <= 5 ? naturalNotes : NOTE_NAMES;
      let targetNote;
      if (reviewQueue && reviewQueue[roundIndex]?.targetNote) {
        targetNote = reviewQueue[roundIndex].targetNote;
      } else {
        const filtered = notePool.length > 1 ? notePool.filter((n) => n !== lastTargetKey) : notePool;
        targetNote = filtered[Math.floor(Math.random() * filtered.length)];
      }
      lastTargetKey = targetNote;
      currentQuestion = {
        type: 'fretFind',
        targetNote,
        clicked: null,
      };
    }
  }

  function recordMistake(item) {
    if (!roundMistakes.some((m) => m.key === item.key)) {
      roundMistakes.push(item);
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

    if (isCorrect) {
      roundStreak++;
      if (roundStreak > roundBestStreak) roundBestStreak = roundStreak;
      saveBestStreak(roundStreak);
      roundXp += 10;
      app.recordPractice(10);
    } else {
      roundStreak = 0;
      recordMistake({ key: target.id, kind: 'chord', chord: target, chosenChord });
    }

    // In chordRead mode, strum the correct chord on reveal so shape -> name -> sound connect!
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
    answered = true;
    const inst = app.state.instrument;
    const lowG = app.state.lowG;

    app.synth.playNoteMidi(midi, inst, 0, 0.88);
    currentQuestion.clicked = { stringIndex, fret, note };

    const isCorrect = note === currentQuestion.targetNote;
    roundResults.push(isCorrect ? 'ok' : 'err');

    if (isCorrect) {
      roundStreak++;
      if (roundStreak > roundBestStreak) roundBestStreak = roundStreak;
      saveBestStreak(roundStreak);
      roundXp += 10;
      app.recordPractice(10);
    } else {
      roundStreak = 0;
      recordMistake({
        key: currentQuestion.targetNote,
        kind: 'note',
        targetNote: currentQuestion.targetNote,
      });
    }

    lastResult = {
      correct: isCorrect,
      clickedNote: note,
      targetNote: currentQuestion.targetNote,
    };
    render(container);
  }

  function advanceRound(container) {
    if (roundIndex + 1 >= roundTotal) {
      roundComplete = true;
      render(container);
    } else {
      roundIndex++;
      prepareQuestion(true);
      render(container);
    }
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
    const correctCount = roundResults.filter((r) => r === 'ok').length;
    const pct = roundTotal ? Math.round((correctCount / roundTotal) * 100) : 0;
    const badge = pct === 100 ? '🏆' : pct >= 80 ? '🌟' : pct >= 60 ? '👍' : '💪';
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
        <div class="game-summary-hero">
          <div class="game-summary-badge" aria-hidden="true">${badge}</div>
          <h3 class="game-summary-title">${t.summaryTitle}</h3>
          <p class="game-summary-sub">${headline}</p>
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
            <strong>🔥 ${roundBestStreak}</strong>
          </div>
          <div class="game-sum-stat">
            <span>${t.summaryXp}</span>
            <strong>+${roundXp}</strong>
          </div>
        </div>

        <div class="game-mistakes-box">
          <div class="game-mistakes-title">${t.mistakesTitle}</div>
          ${
            roundMistakes.length === 0
              ? `<div class="game-mistakes-empty">✨ ${t.mistakesEmpty}</div>`
              : `<div class="game-mistakes-list">
                  ${roundMistakes
                    .map((m) => {
                      if (m.kind === 'chord') {
                        return `<div class="game-mistake-row">
                          <div class="game-mistake-info">
                            <strong>${getChordName(m.chord, lang)}</strong>
                            <span>${lang === 'zh' ? m.chord.qualityZh : m.chord.qualityEn}</span>
                          </div>
                          <button type="button" class="btn-secondary btn-sm" data-hear-chord="${m.chord.id}">🔊 ${t.listenBtn}</button>
                        </div>`;
                      }
                      const tip = buildDeductionTip(m.targetNote, inst, app.state.lowG, fretRange, lang);
                      return `<div class="game-mistake-row">
                        <div class="game-mistake-info">
                          <strong>${m.targetNote}</strong>
                          <span>${tip}</span>
                        </div>
                      </div>`;
                    })
                    .join('')}
                </div>`
          }
        </div>

        <div class="game-summary-actions">
          ${
            roundMistakes.length > 0
              ? `<button type="button" class="btn-secondary" id="game-drill-mistakes">🎯 ${t.practiceMistakes} (${roundMistakes.length})</button>`
              : ''
          }
          <button type="button" class="btn-primary" id="game-play-again">↻ ${t.playAgain}</button>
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
        <p class="game-prompt">${hasPlayed || answered ? t.earPromptReady : t.earPrompt}</p>

        <div class="game-audio-btns">
          <button type="button" class="btn-primary btn-lg ${!hasPlayed && !answered ? 'is-pulse' : ''}" id="game-play-ear">
            ${hasPlayed || answered ? `🔊 ${t.replayStrum}` : `▶ ${t.playFirst}`}
          </button>
          ${
            hasPlayed || answered
              ? `<button type="button" class="btn-secondary" id="game-hint-arp">🎵 ${t.hintArp}</button>`
              : ''
          }
        </div>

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

        ${
          answered && lastResult
            ? `
              <div class="game-reveal-card ${lastResult.correct ? 'is-ok' : 'is-err'}">
                <div class="game-reveal-diagram">
                  ${renderChordBoxSVG(q.target, inst, { compact: true, lowG, lang })}
                </div>
                <div class="game-reveal-body">
                  <div class="game-reveal-status">
                    ${lastResult.correct ? `✓ ${t.correctMsg}` : `✕ ${t.wrongMsg} <strong>${lastResult.answerLabel}</strong>（${quality}）`}
                  </div>
                  <div class="game-reveal-actions">
                    ${
                      !lastResult.correct && q.chosenChord
                        ? `<button type="button" class="btn-secondary btn-sm" id="game-compare-yours">🔊 ${t.compareYours} ${getChordName(q.chosenChord, lang)}</button>
                           <button type="button" class="btn-secondary btn-sm" id="game-compare-correct">🔊 ${t.compareCorrect} ${getChordName(q.target, lang)}</button>`
                        : `<button type="button" class="btn-secondary btn-sm" id="game-compare-correct">🔊 ${t.replayChord}</button>`
                    }
                    <button type="button" class="btn-primary btn-sm" id="game-next-btn">${nextLabel}</button>
                  </div>
                </div>
              </div>
            `
            : ''
        }
      `;
    }

    if (mode === 'chordRead') {
      const q = currentQuestion;
      const tip = lang === 'zh' ? q.target.tipZh : q.target.tipEn;
      return `
        <p class="game-prompt">${t.chordReadPrompt}</p>

        <div class="game-chart-stage">
          ${renderChordBoxSVG(q.target, inst, { showNotes: false, compact: false, lowG, lang })}
        </div>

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

        ${
          answered && lastResult
            ? `
              <div class="game-feedback-rich ${lastResult.correct ? 'is-ok' : 'is-err'}">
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
              </div>
            `
            : ''
        }
      `;
    }

    // mode === 'fretFind'
    const q = currentQuestion;
    let highlightTargets = [];
    if (answered && q.clicked) {
      const validPositions = findAllNotePositions(q.targetNote, inst, lowG, fretRange);
      if (lastResult?.correct) {
        for (const p of validPositions) {
          const isClicked = p.stringIndex === q.clicked.stringIndex && p.fret === q.clicked.fret;
          highlightTargets.push({
            stringIndex: p.stringIndex,
            fret: p.fret,
            revealNote: q.targetNote,
            variant: isClicked ? 'ok' : 'ok-soft',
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

    const deductionTip = buildDeductionTip(q.targetNote, inst, lowG, fretRange, lang);

    return `
      <div class="game-fret-header">
        <p class="game-prompt">
          ${t.fretFindPrompt}
          <strong class="target-note-badge">${q.targetNote}</strong>
          ${t.fretFindSuffix}
        </p>
        <p class="game-sub-hint">${t.fretFindHintSub}</p>
      </div>

      <div class="fretboard-scroll game-fretboard-wrap ${fretRange <= 5 ? 'is-compact-neck' : ''}">
        ${renderHorizontalFretboardSVG({
          instrumentId: inst,
          lowG,
          fretsCount: fretRange,
          clickable: !answered,
          maxClickableFret: fretRange,
          lang,
          highlightTargets,
        })}
      </div>

      ${
        answered && lastResult
          ? `
            <div class="game-feedback-rich ${lastResult.correct ? 'is-ok' : 'is-err'}">
              <div class="game-fb-text">
                <div class="game-fb-headline">
                  ${
                    lastResult.correct
                      ? `✓ ${t.correctMsg}`
                      : `✕ ${t.wrongFretPicked} <strong>${lastResult.clickedNote}</strong> · ${t.wrongFretCorrectShown}`
                  }
                </div>
                ${deductionTip ? `<div class="game-fb-tip">💡 ${t.deduceTipPrefix}${deductionTip}</div>` : ''}
              </div>
              <div class="game-fb-btns">
                <button type="button" class="btn-primary btn-sm" id="game-next-btn">${nextLabel}</button>
              </div>
            </div>
          `
          : ''
      }
    `;
  }

  function render(container) {
    const t = app.t().games;
    const inst = app.state.instrument;
    const lang = app.state.lang;

    if (!currentQuestion || currentQuestion.type !== mode) {
      startNewRound({ autoPlay: false });
    }

    const best = Math.max(roundStreak, loadBestStreak());
    const correctSoFar = roundResults.filter((r) => r === 'ok').length;

    container.innerHTML = `
      <div class="section-header">
        <div>
          <h2 class="section-title">${t.title}</h2>
          <p class="section-subtitle">${t.subtitle}</p>
        </div>
        <div class="game-best-pill" title="${t.bestStreak}">
          🏆 <span>${t.bestStreak}</span> <strong>${best}</strong>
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
        </button>
        <button type="button" role="tab" aria-selected="${mode === 'chordRead'}" class="game-mode-card ${mode === 'chordRead' ? 'is-active' : ''}" data-gmode="chordRead">
          <span class="game-mode-icon" aria-hidden="true">🎸</span>
          <span class="game-mode-copy">
            <strong>${t.modeChordRead}</strong>
            <span>${t.modeChordReadDesc}</span>
          </span>
        </button>
        <button type="button" role="tab" aria-selected="${mode === 'fretFind'}" class="game-mode-card ${mode === 'fretFind' ? 'is-active' : ''}" data-gmode="fretFind">
          <span class="game-mode-icon" aria-hidden="true">🎯</span>
          <span class="game-mode-copy">
            <strong>${t.modeFretFind}</strong>
            <span>${t.modeFretFindDesc}</span>
          </span>
        </button>
      </div>

      <!-- Unified Game Stage Card with Top Round HUD -->
      <div class="card game-stage-card">
        <div class="game-hud-bar">
          <div class="game-diff-group">
            <span class="game-diff-label">${mode === 'fretFind' ? t.rangeLabel : t.diffLabel}</span>
            <div class="game-diff-pills">
              ${
                mode === 'fretFind'
                  ? `
                    <button type="button" class="game-diff-btn ${fretRange === 5 ? 'is-active' : ''}" data-frange="5">${t.rangeEasy}</button>
                    <button type="button" class="game-diff-btn ${fretRange === 12 ? 'is-active' : ''}" data-frange="12">${t.rangeFull}</button>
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
            <span class="game-hud-stat">🔥 <strong>${roundStreak}</strong></span>
            <span class="game-hud-stat is-score">✓ <strong>${correctSoFar}</strong></span>
            ${
              roundResults.length > 0 && !roundComplete
                ? `<button type="button" class="game-reset-link" id="game-restart-btn" title="${t.restart}">↻ ${t.restart}</button>`
                : ''
            }
          </div>
        </div>

        <div class="game-stage-body">
          ${renderStageBody(t, inst, lang)}
        </div>
      </div>
    `;

    // Bind mode switching
    container.querySelectorAll('[data-gmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.gmode;
        if (nextMode === mode && !roundComplete) return;
        mode = nextMode;
        startNewRound({ autoPlay: nextMode === 'ear' });
        render(container);
      });
    });

    // Bind difficulty / range switching
    container.querySelectorAll('[data-pool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextPool = btn.dataset.pool;
        if (nextPool === poolSize && !roundComplete) return;
        poolSize = nextPool;
        startNewRound({ autoPlay: mode === 'ear' });
        render(container);
      });
    });

    container.querySelectorAll('[data-frange]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextRange = Number(btn.dataset.frange);
        if (nextRange === fretRange && !roundComplete) return;
        fretRange = nextRange;
        startNewRound({ autoPlay: false });
        render(container);
      });
    });

    container.querySelector('#game-restart-btn')?.addEventListener('click', () => {
      startNewRound({ autoPlay: mode === 'ear' });
      render(container);
    });

    // Ear playback buttons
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

    // Chord guess buttons (both ear & chordRead modes)
    container.querySelectorAll('[data-chord-guess]').forEach((btn) => {
      btn.addEventListener('click', () => {
        submitChordAnswer(btn.dataset.chordGuess, container);
      });
    });

    // A/B compare & replay buttons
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

    // Fretboard click targets
    if (mode === 'fretFind' && !roundComplete && !answered) {
      container.querySelectorAll('.fb-hit-zone').forEach((zone) => {
        zone.addEventListener('click', () => {
          const midi = Number(zone.dataset.midi);
          const note = zone.dataset.note;
          const stringIndex = Number(zone.dataset.string);
          const fret = Number(zone.dataset.fret);
          submitFretAnswer(stringIndex, fret, midi, note, container);
        });
      });
    }

    // Next question / View summary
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

    container.querySelectorAll('[data-hear-chord]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const chordId = btn.dataset.hearChord;
        const chord = (CHORDS[inst] || []).find((c) => c.id === chordId);
        if (chord) {
          app.synth.strumChord(chord, inst, { mode: 'down', lowG: app.state.lowG });
        }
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
