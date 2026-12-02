/**
 * Tab 4: Ear-Training & Fretboard Note Hunter Mini-Games.
 */

import { CHORDS, NOTE_NAMES, getChordName, getInstrumentTuning, midiToNoteName } from '../data/musicData.js';
import { renderHorizontalFretboardSVG } from './chordDiagram.js';

const GAME_STATS_KEY = 'fretflow_game_stats_v1';

export function createMiniGames(app) {
  let mode = 'ear'; // 'ear' | 'fretRead' | 'fretClick'
  let poolSize = 'easy'; // 'easy' (4) | 'medium' (7) | 'all'
  let fretRange = 5; // 5 or 12

  let currentQuestion = null;
  let answered = false;
  let lastResult = null; // { correct: boolean, answerLabel: string }
  let streak = 0;
  let totalAnswered = 0;
  let totalCorrect = 0;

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
    const all = CHORDS[app.state.instrument];
    if (poolSize === 'easy') return all.slice(0, 4);
    if (poolSize === 'medium') return all.slice(0, Math.min(7, all.length));
    return all;
  }

  function nextQuestion(autoPlay = false) {
    answered = false;
    lastResult = null;
    const inst = app.state.instrument;
    const tuning = getInstrumentTuning(inst, app.state.lowG);

    if (mode === 'ear') {
      const pool = getChordPool();
      const target = pool[Math.floor(Math.random() * pool.length)];
      currentQuestion = { type: 'ear', target, pool };
      if (autoPlay) {
        app.synth.strumChord(target, inst, { mode: 'down', lowG: app.state.lowG });
      }
    } else if (mode === 'fretRead') {
      const stringIndex = Math.floor(Math.random() * tuning.length);
      const fret = Math.floor(Math.random() * (fretRange + 1));
      const midi = tuning[stringIndex].midi + fret;
      const noteInfo = midiToNoteName(midi);
      // 4 distinct note choices including answer
      const choices = new Set([noteInfo.note]);
      while (choices.size < 4) {
        choices.add(NOTE_NAMES[Math.floor(Math.random() * NOTE_NAMES.length)]);
      }
      currentQuestion = {
        type: 'fretRead',
        stringIndex,
        fret,
        midi,
        note: noteInfo.note,
        choices: Array.from(choices).sort(),
      };
      if (autoPlay) {
        app.synth.playNoteMidi(midi, inst, 0, 0.85);
      }
    } else {
      // fretClick: ask user to click any occurrence of a natural/chromatic note within fretRange
      const naturalNotes = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
      const notePool = fretRange <= 5 ? naturalNotes : NOTE_NAMES;
      const targetNote = notePool[Math.floor(Math.random() * notePool.length)];
      currentQuestion = {
        type: 'fretClick',
        targetNote,
        clicked: null,
      };
    }
  }

  function submitAnswer(isCorrect, answerLabel, container) {
    if (answered) return;
    answered = true;
    totalAnswered++;
    if (currentQuestion?.type === 'ear' && currentQuestion.target) {
      app.trackEarResult?.(currentQuestion.target.id, isCorrect);
    } else if (!isCorrect && currentQuestion?.note) {
      app.trackNoteMiss?.(currentQuestion.note);
    } else if (!isCorrect && currentQuestion?.targetNote) {
      app.trackNoteMiss?.(currentQuestion.targetNote);
    }
    if (isCorrect) {
      totalCorrect++;
      streak++;
      saveBestStreak(streak);
      app.recordPractice(10);
    } else {
      streak = 0;
    }
    lastResult = { correct: isCorrect, answerLabel };
    render(container);
  }

  function render(container) {
    const t = app.t().games;
    const inst = app.state.instrument;
    if (!currentQuestion || currentQuestion.type !== mode) {
      nextQuestion(false);
    }

    const best = Math.max(streak, loadBestStreak());
    const accuracy = totalAnswered ? Math.round((totalCorrect / totalAnswered) * 100) : 100;

    container.innerHTML = `
      <div class="section-header">
        <div>
          <h2 class="section-title">${t.title}</h2>
          <p class="section-subtitle">${t.subtitle}</p>
        </div>
        <div class="game-scoreboard">
          <div class="stat-mini"><span>${t.streak}</span><strong>${streak}</strong></div>
          <div class="stat-mini"><span>${t.bestStreak}</span><strong>${best}</strong></div>
          <div class="stat-mini"><span>${t.accuracy}</span><strong>${accuracy}%</strong></div>
        </div>
      </div>

      <div class="card game-mode-bar">
        <div class="toolbar-pills">
          <button type="button" class="btn-pill ${mode === 'ear' ? 'is-active' : ''}" data-gmode="ear">${t.modeEar}</button>
          <button type="button" class="btn-pill ${mode === 'fretRead' ? 'is-active' : ''}" data-gmode="fretRead">${t.modeFretRead}</button>
          <button type="button" class="btn-pill ${mode === 'fretClick' ? 'is-active' : ''}" data-gmode="fretClick">${t.modeFretClick}</button>
        </div>

        <div class="toolbar-pills">
          ${
            mode === 'ear'
              ? `
                <button type="button" class="btn-pill ${poolSize === 'easy' ? 'is-active' : ''}" data-pool="easy">${t.poolEasy}</button>
                <button type="button" class="btn-pill ${poolSize === 'medium' ? 'is-active' : ''}" data-pool="medium">${t.poolMedium}</button>
                <button type="button" class="btn-pill ${poolSize === 'all' ? 'is-active' : ''}" data-pool="all">${t.poolAll}</button>
              `
              : `
                <button type="button" class="btn-pill ${fretRange === 5 ? 'is-active' : ''}" data-frange="5">${t.rangeEasy}</button>
                <button type="button" class="btn-pill ${fretRange === 12 ? 'is-active' : ''}" data-frange="12">${t.rangeFull}</button>
              `
          }
        </div>
      </div>

      <div class="card game-stage">
        ${
          mode === 'ear'
            ? `
              <p class="game-prompt">${t.earPrompt}</p>
              <div class="game-audio-btns">
                <button type="button" class="btn-primary btn-lg" id="game-replay-strum">🔊 ${t.replayStrum}</button>
                <button type="button" class="btn-secondary" id="game-hint-arp">🎵 ${t.hintArp}</button>
              </div>
              <div class="quiz-options-grid">
                ${currentQuestion.pool
                  .map((c) => {
                    let extraCls = '';
                    if (answered) {
                      if (c.id === currentQuestion.target.id) extraCls = 'is-correct';
                    }
                    return `<button type="button" class="quiz-option-btn ${extraCls}" data-ear-guess="${c.id}" ${answered ? 'disabled' : ''}>
                      ${getChordName(c, app.state.lang)}
                    </button>`;
                  })
                  .join('')}
              </div>
            `
            : mode === 'fretRead'
              ? `
                <p class="game-prompt">${t.fretReadPrompt}</p>
                <div class="fretboard-scroll">
                  ${renderHorizontalFretboardSVG({
                    instrumentId: inst,
                    lowG: app.state.lowG,
                    fretsCount: fretRange,
                    clickable: false,
                    lang: app.state.lang,
                    highlightTarget: {
                      stringIndex: currentQuestion.stringIndex,
                      fret: currentQuestion.fret,
                      revealNote: answered ? currentQuestion.note : '?',
                    },
                  })}
                </div>
                <div class="quiz-options-grid">
                  ${currentQuestion.choices
                    .map((n) => {
                      const extraCls = answered && n === currentQuestion.note ? 'is-correct' : '';
                      return `<button type="button" class="quiz-option-btn ${extraCls}" data-note-guess="${n}" ${answered ? 'disabled' : ''}>${n}</button>`;
                    })
                    .join('')}
                </div>
              `
              : `
                <p class="game-prompt">
                  ${t.fretClickPrompt}
                  <strong class="target-note-badge">${currentQuestion.targetNote}</strong>
                  ${t.fretClickSuffix}
                </p>
                <div class="fretboard-scroll">
                  ${renderHorizontalFretboardSVG({
                    instrumentId: inst,
                    lowG: app.state.lowG,
                    fretsCount: fretRange,
                    clickable: !answered,
                    maxClickableFret: fretRange,
                    lang: app.state.lang,
                    highlightTarget: currentQuestion.clicked
                      ? {
                          stringIndex: currentQuestion.clicked.stringIndex,
                          fret: currentQuestion.clicked.fret,
                          revealNote: currentQuestion.clicked.note,
                        }
                      : null,
                  })}
                </div>
              `
        }

        ${
          lastResult
            ? `
              <div class="game-feedback ${lastResult.correct ? 'is-ok' : 'is-err'}">
                <span>${lastResult.correct ? t.correctMsg : `${t.wrongMsg} ${lastResult.answerLabel}`}</span>
                <button type="button" class="btn-primary" id="game-next-btn">${t.nextQuestion} →</button>
              </div>
            `
            : ''
        }
      </div>
    `;

    container.querySelectorAll('[data-gmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        mode = btn.dataset.gmode;
        nextQuestion(true);
        render(container);
      });
    });

    container.querySelectorAll('[data-pool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        poolSize = btn.dataset.pool;
        nextQuestion(true);
        render(container);
      });
    });

    container.querySelectorAll('[data-frange]').forEach((btn) => {
      btn.addEventListener('click', () => {
        fretRange = Number(btn.dataset.frange);
        nextQuestion(false);
        render(container);
      });
    });

    container.querySelector('#game-replay-strum')?.addEventListener('click', () => {
      if (currentQuestion?.target) {
        app.synth.strumChord(currentQuestion.target, inst, { mode: 'down', lowG: app.state.lowG });
      }
    });

    container.querySelector('#game-hint-arp')?.addEventListener('click', () => {
      if (currentQuestion?.target) {
        app.synth.strumChord(currentQuestion.target, inst, { mode: 'arpeggio', lowG: app.state.lowG });
      }
    });

    container.querySelectorAll('[data-ear-guess]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const guess = btn.dataset.earGuess;
        const ok = guess === currentQuestion.target.id;
        submitAnswer(ok, getChordName(currentQuestion.target, app.state.lang), container);
      });
    });

    container.querySelectorAll('[data-note-guess]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const guess = btn.dataset.noteGuess;
        app.synth.playNoteMidi(currentQuestion.midi, inst, 0, 0.85);
        const ok = guess === currentQuestion.note;
        submitAnswer(ok, currentQuestion.note, container);
      });
    });

    if (mode === 'fretClick') {
      container.querySelectorAll('.fb-hit-zone').forEach((zone) => {
        zone.addEventListener('click', () => {
          if (answered) return;
          const midi = Number(zone.dataset.midi);
          const note = zone.dataset.note;
          const stringIndex = Number(zone.dataset.string);
          const fret = Number(zone.dataset.fret);
          app.synth.playNoteMidi(midi, inst, 0, 0.85);
          currentQuestion.clicked = { stringIndex, fret, note };
          const ok = note === currentQuestion.targetNote;
          submitAnswer(ok, `${currentQuestion.targetNote} (${note})`, container);
        });
      });
    }

    container.querySelector('#game-next-btn')?.addEventListener('click', () => {
      nextQuestion(true);
      render(container);
    });
  }

  return {
    render,
    stop() {},
    setMode(nextMode) {
      if (nextMode) {
        mode = nextMode;
        currentQuestion = null;
        answered = false;
        lastResult = null;
      }
    },
    resetOnInstrumentChange() {
      currentQuestion = null;
      answered = false;
      lastResult = null;
    },
  };
}
