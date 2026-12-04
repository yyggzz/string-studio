/**
 * FretFlow Studio (弦律工坊) main entry point.
 * Manages global app state, instrument toggle, Chinese/English i18n,
 * daily streak/XP & AI telemetry persistence, cross-tab AI launch actions, and routing.
 */

import { I18N } from './data/i18n.js';
import { SynthEngine } from './audio/synthEngine.js';
import { ensureChordStat, loadTelemetry, saveTelemetry } from './ai/coachEngine.js';
import { createFretboardView } from './modules/fretboardView.js';
import { createPracticeTrainer } from './modules/practiceTrainer.js';
import { createMiniGames } from './modules/miniGames.js';
import { createTunerView } from './modules/tunerView.js';
import { createAiCoachView } from './modules/aiCoachView.js';

const PROGRESS_KEY = 'fretflow_progress_v1';

function loadProgress() {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return { xp: 0, streakDays: 1, lastDate: todayKey() };
}

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function saveProgress(progress) {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // ignore
  }
}

function isDevEnvironment() {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('dev') === '1') return true;
    if (params.get('dev') === '0') return false;
    const host = window.location.hostname || '';
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.startsWith('dev.') ||
      host.startsWith('dev-') ||
      host.endsWith('.workers.dev')
    );
  } catch {
    return false;
  }
}

export function initStudio(mountEl) {
  const isDev = isDevEnvironment();
  const visibleTabs = isDev
    ? ['fretboard', 'practice', 'games', 'tuner', 'coach']
    : ['fretboard', 'practice', 'games', 'tuner'];

  const progress = loadProgress();
  const telemetry = loadTelemetry();
  const state = {
    isDev,
    lang: 'zh',
    instrument: 'guitar', // 'guitar' | 'ukulele'
    lowG: false,
    activeTab: 'fretboard',
    volume: 0.78,
    progress,
  };

  const synth = new SynthEngine();
  synth.setVolume(state.volume);

  const app = {
    state,
    synth,
    telemetry,
    t() {
      return I18N[state.lang] || I18N.zh;
    },
    recordPractice(xpGain = 1) {
      const today = todayKey();
      if (state.progress.lastDate !== today) {
        const last = new Date(state.progress.lastDate);
        const now = new Date(today);
        const diffDays = Math.round((now - last) / (1000 * 60 * 60 * 24));
        state.progress.streakDays = diffDays === 1 ? state.progress.streakDays + 1 : 1;
        state.progress.lastDate = today;
      }
      state.progress.xp += xpGain;
      saveProgress(state.progress);
      const xpEl = mountEl.querySelector('#hdr-xp-val');
      const stEl = mountEl.querySelector('#hdr-streak-val');
      if (xpEl) xpEl.textContent = String(state.progress.xp);
      if (stEl) stEl.textContent = String(state.progress.streakDays);
    },
    trackChordStrum(chordId) {
      const st = ensureChordStat(telemetry, state.instrument, chordId);
      st.strums += 1;
      st.lastTs = Date.now();
      saveTelemetry(telemetry);
    },
    trackDrillBar(chordId, bpm) {
      const st = ensureChordStat(telemetry, state.instrument, chordId);
      st.drillBars += 1;
      st.lastTs = Date.now();
      const bucket = telemetry[state.instrument];
      bucket.totalBars += 1;
      if (bpm > bucket.maxBpm) bucket.maxBpm = bpm;
      saveTelemetry(telemetry);
    },
    trackEarResult(chordId, correct) {
      const st = ensureChordStat(telemetry, state.instrument, chordId);
      st.earAttempts += 1;
      if (correct) st.earCorrect += 1;
      st.lastTs = Date.now();
      saveTelemetry(telemetry);
    },
    trackNoteMiss(note) {
      const bucket = telemetry[state.instrument];
      bucket.noteMisses[note] = (bucket.noteMisses[note] || 0) + 1;
      saveTelemetry(telemetry);
    },
    trackSlide() {
      telemetry[state.instrument].slides += 1;
      saveTelemetry(telemetry);
    },
    togglePlanStep(stepId, done) {
      telemetry.completedPlanIds = telemetry.completedPlanIds || {};
      const wasDone = Boolean(telemetry.completedPlanIds[stepId]);
      telemetry.completedPlanIds[stepId] = done;
      saveTelemetry(telemetry);
      if (done && !wasDone) {
        this.recordPractice(15);
      }
    },
    launchAction(action) {
      if (!action || !action.tab) return;
      stopAllActive();
      const targetTab = action.tab === 'looper' ? 'practice' : action.tab;
      if (!visibleTabs.includes(targetTab)) return;
      if (targetTab === 'fretboard' && action.chordId) {
        views.fretboard.selectChord(action.chordId);
      } else if (targetTab === 'practice') {
        views.practice.applyConfig(action);
      } else if (targetTab === 'games' && action.mode) {
        views.games.setMode(action.mode);
      }
      state.activeTab = targetTab;
      mountEl.querySelectorAll('[data-tab]').forEach((el) => {
        el.classList.toggle('is-active', el.dataset.tab === targetTab);
      });
      renderActiveTab();
    },
  };

  const views = {
    fretboard: createFretboardView(app),
    practice: createPracticeTrainer(app),
    games: createMiniGames(app),
    tuner: createTunerView(app),
    coach: createAiCoachView(app),
  };

  function stopAllActive() {
    Object.values(views).forEach((v) => v.stop && v.stop());
  }

  const TAB_ICONS = {
    fretboard: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><line x1="9" y1="5" x2="9" y2="19"/><line x1="15" y1="5" x2="15" y2="19"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="3" y1="14" x2="21" y2="14"/></svg>`,
    practice: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`,
    games: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 12h4M8 10v4"/><circle cx="15.5" cy="11" r="1" fill="currentColor"/><circle cx="17.5" cy="13.5" r="1" fill="currentColor"/><rect x="2" y="6" width="20" height="12" rx="5"/></svg>`,
    tuner: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 17a8 8 0 0 1 16 0"/><line x1="12" y1="17" x2="16" y2="11"/><circle cx="12" cy="17" r="1.5" fill="currentColor"/></svg>`,
    coach: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/></svg>`,
  };

  function renderShell() {
    const t = app.t();
    document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en';
    document.title = `${isDev ? '[DEV] ' : ''}${t.appName} — ${t.appSubtitle}`;

    mountEl.innerHTML = `
      <header class="studio-header">
        <div class="header-inner">
          <div class="brand-block">
            <div class="brand-mark" aria-hidden="true">♪</div>
            <div>
              <h1 class="brand-title">${t.appName}${isDev ? ' <span class="env-dev-badge">DEV</span>' : ''}</h1>
              <p class="brand-sub">${t.appSubtitle}</p>
            </div>
          </div>

          <div class="header-controls">
            <div class="instrument-switch" role="group" aria-label="Instrument">
              <button type="button" class="inst-btn ${state.instrument === 'guitar' ? 'is-active' : ''}" id="btn-inst-guitar">
                <span class="lbl-full">${t.guitar}</span><span class="lbl-short">${t.guitarShort}</span>
              </button>
              <button type="button" class="inst-btn ${state.instrument === 'ukulele' ? 'is-active' : ''}" id="btn-inst-uke">
                <span class="lbl-full">${t.ukulele}</span><span class="lbl-short">${t.ukuleleShort}</span>
              </button>
            </div>

            ${
              state.instrument === 'ukulele'
                ? `<label class="lowg-toggle"><input type="checkbox" id="chk-lowg" ${state.lowG ? 'checked' : ''} /> <span class="lbl-full">${t.lowG}</span><span class="lbl-short">Low-G</span></label>`
                : ''
            }

            <label class="vol-control" title="${t.volume}">
              <span aria-hidden="true">🔊</span>
              <input type="range" id="hdr-volume" min="0" max="100" value="${Math.round(state.volume * 100)}" />
            </label>

            <div class="streak-badge" title="${t.streakUnit}">
              🔥 <strong id="hdr-streak-val">${state.progress.streakDays}</strong>
              <span class="badge-sep">·</span>
              ⭐ <strong id="hdr-xp-val">${state.progress.xp}</strong> <span class="badge-unit">${t.xpUnit}</span>
            </div>

            <button type="button" class="lang-btn" id="btn-lang-toggle">${state.lang === 'zh' ? 'EN' : '中文'}</button>
          </div>
        </div>

        <nav class="studio-nav" aria-label="Main Tabs">
          <div class="nav-inner">
            ${visibleTabs
              .map(
                (tabId) => `<button type="button" class="nav-tab ${state.activeTab === tabId ? 'is-active' : ''}" data-tab="${tabId}">
                  <span class="nav-tab-icon" aria-hidden="true">${TAB_ICONS[tabId] || ''}</span>
                  <span class="nav-tab-full">${t.tabs[tabId]}</span>
                  <span class="nav-tab-short">${t.tabsShort[tabId] || t.tabs[tabId]}</span>
                </button>`
              )
              .join('')}
          </div>
        </nav>
      </header>

      <main class="studio-main" id="studio-tab-host"></main>
    `;

    mountEl.querySelector('#btn-inst-guitar')?.addEventListener('click', () => {
      if (state.instrument === 'guitar') return;
      stopAllActive();
      state.instrument = 'guitar';
      views.games.resetOnInstrumentChange();
      renderShell();
    });

    mountEl.querySelector('#btn-inst-uke')?.addEventListener('click', () => {
      if (state.instrument === 'ukulele') return;
      stopAllActive();
      state.instrument = 'ukulele';
      views.games.resetOnInstrumentChange();
      renderShell();
    });

    mountEl.querySelector('#chk-lowg')?.addEventListener('change', (e) => {
      state.lowG = e.target.checked;
      renderActiveTab();
    });

    mountEl.querySelector('#hdr-volume')?.addEventListener('input', (e) => {
      state.volume = Number(e.target.value) / 100;
      synth.setVolume(state.volume);
    });

    mountEl.querySelector('#btn-lang-toggle')?.addEventListener('click', () => {
      stopAllActive();
      state.lang = state.lang === 'zh' ? 'en' : 'zh';
      renderShell();
    });

    mountEl.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.tab;
        if (nextTab === state.activeTab) return;
        stopAllActive();
        state.activeTab = nextTab;
        mountEl.querySelectorAll('[data-tab]').forEach((el) => {
          el.classList.toggle('is-active', el.dataset.tab === nextTab);
        });
        renderActiveTab();
        window.scrollTo({ top: 0 });
      });
    });

    renderActiveTab();
  }

  function renderActiveTab() {
    const host = mountEl.querySelector('#studio-tab-host');
    if (!host) return;
    views[state.activeTab].render(host);
  }

  renderShell();
}

const appRoot = document.getElementById('app');
if (appRoot) {
  initStudio(appRoot);
}
