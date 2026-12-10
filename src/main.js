/**
 * FretFlow Studio (弦律工坊) main entry point.
 * Manages global app state, instrument toggle, Chinese/English i18n,
 * daily streak/XP persistence, and 5-tab studio routing.
 */

import { I18N } from './data/i18n.js';
import { SynthEngine } from './audio/synthEngine.js';
import { createFretboardView } from './modules/fretboardView.js';
import { createPracticeTrainer } from './modules/practiceTrainer.js';
import { createMiniGames } from './modules/miniGames.js';
import { createTunerView } from './modules/tunerView.js';
import { createMetronomeView } from './modules/metronomeView.js';
import { createPracticeLog } from './modules/practiceLog.js';
import {
  DEFAULT_WOOD_ID,
  getRankInfo,
  getSoundboardTextureUrl,
  getWoodTextureUrl,
  isWoodUnlocked,
  resolveWoodId,
} from './data/progression.js';

const PROGRESS_KEY = 'fretflow_progress_v1';
const PREFS_KEY = 'fretflow_prefs_v1';

function loadProgress() {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return { xp: 0, streakDays: 1, lastDate: todayKey() };
}

function getQueryLang() {
  try {
    const q = (new URLSearchParams(window.location.search).get('lang') || '').trim().toLowerCase();
    if (q === 'en' || q.startsWith('en-')) return 'en';
    if (q === 'zh' || q.startsWith('zh-')) return 'zh';
  } catch {
    // ignore
  }
  return null;
}

function detectSystemLang() {
  try {
    const langs =
      Array.isArray(navigator.languages) && navigator.languages.length
        ? navigator.languages
        : [navigator.language || 'en'];
    const primary = String(langs[0] || 'en').toLowerCase();
    return primary.startsWith('zh') ? 'zh' : 'en';
  } catch {
    return 'zh';
  }
}

function loadPrefs() {
  const queryLang = getQueryLang();
  const defaultLang = queryLang || detectSystemLang();
  const defaults = {
    lang: defaultLang,
    instrument: 'guitar',
    lowG: false,
    volume: 0.78,
    theme: 'system',
    wood: DEFAULT_WOOD_ID,
  };
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    const vol = Number(parsed.volume);
    const theme = parsed.theme === 'light' || parsed.theme === 'dark' ? parsed.theme : 'system';
    const savedLang = parsed.lang === 'en' || parsed.lang === 'zh' ? parsed.lang : defaultLang;
    return {
      lang: queryLang || savedLang,
      instrument: parsed.instrument === 'ukulele' ? 'ukulele' : 'guitar',
      lowG: Boolean(parsed.lowG),
      volume: Number.isFinite(vol) ? Math.max(0, Math.min(1, vol)) : defaults.volume,
      theme,
      wood: typeof parsed.wood === 'string' ? parsed.wood : DEFAULT_WOOD_ID,
    };
  } catch {
    return defaults;
  }
}

function savePrefs(state) {
  try {
    localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({
        lang: state.lang,
        instrument: state.instrument,
        lowG: state.lowG,
        volume: state.volume,
        theme: state.theme,
        wood: state.wood || DEFAULT_WOOD_ID,
      })
    );
  } catch {
    // ignore
  }
}

function resolveEffectiveTheme(theme) {
  if (theme === 'dark' || theme === 'light') return theme;
  try {
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function applyTheme(theme) {
  const root = document.documentElement;
  root.classList.add('is-theme-switching');
  if (theme === 'dark' || theme === 'light') {
    root.dataset.theme = theme;
  } else {
    delete root.dataset.theme;
  }
  void root.offsetWidth;
  root.classList.remove('is-theme-switching');
}

function applyWood(woodId) {
  const root = document.documentElement;
  const safeId = woodId || DEFAULT_WOOD_ID;
  if (safeId !== DEFAULT_WOOD_ID) {
    root.dataset.wood = safeId;
  } else {
    delete root.dataset.wood;
  }
  const texUrl = getWoodTextureUrl(safeId);
  const bodyTexUrl = getSoundboardTextureUrl(safeId);
  document.querySelectorAll('.fb-wood-img:not([data-fixed-wood])').forEach((img) => {
    if (texUrl) {
      img.setAttribute('href', texUrl);
      img.style.display = '';
    } else {
      img.removeAttribute('href');
      img.style.display = 'none';
    }
  });
  document.querySelectorAll('.fb-wood-sheen:not([data-fixed-wood])').forEach((el) => {
    el.style.display = texUrl ? '' : 'none';
  });
  document.querySelectorAll('.fb-strum-wood-img:not([data-fixed-wood])').forEach((img) => {
    if (bodyTexUrl) {
      img.setAttribute('href', bodyTexUrl);
      img.style.display = '';
    } else {
      img.removeAttribute('href');
      img.style.display = 'none';
    }
  });
  document.querySelectorAll('.fb-strum-wood-sheen:not([data-fixed-wood])').forEach((el) => {
    el.style.display = bodyTexUrl ? '' : 'none';
  });
}

function themeIconSvg(isDark) {
  if (isDark) {
    return `<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="10" cy="10" r="3.4"></circle>
      <path d="M10 2.5v1.8M10 15.7v1.8M2.5 10h1.8M15.7 10h1.8M4.7 4.7l1.3 1.3M14 14l1.3 1.3M15.3 4.7L14 6M6 14l-1.3 1.3"></path>
    </svg>`;
  }
  return `<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M16.2 12.6A6.8 6.8 0 0 1 7.4 3.8a6.8 6.8 0 1 0 8.8 8.8Z"></path>
  </svg>`;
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

function parseTabFromHash(visibleTabs) {
  try {
    const raw = (window.location.hash || '').replace(/^#\/?/, '').trim().toLowerCase();
    return visibleTabs.includes(raw) ? raw : null;
  } catch {
    return null;
  }
}

function speakerIconSvg(muted) {
  if (muted) {
    return `<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <polygon points="3.5 7.5 7.5 7.5 11.5 4.2 11.5 15.8 7.5 12.5 3.5 12.5" fill="currentColor" stroke="none"></polygon>
      <line x1="14.2" y1="7.5" x2="18.2" y2="12.5"></line>
      <line x1="18.2" y1="7.5" x2="14.2" y2="12.5"></line>
    </svg>`;
  }
  return `<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <polygon points="3.5 7.5 7.5 7.5 11.5 4.2 11.5 15.8 7.5 12.5 3.5 12.5" fill="currentColor" stroke="none"></polygon>
    <path d="M14.2 7.2a3.8 3.8 0 0 1 0 5.6"></path>
    <path d="M16.6 4.8a7 7 0 0 1 0 10.4"></path>
  </svg>`;
}

function menuIconSvg() {
  return `<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" aria-hidden="true">
    <line x1="3.5" y1="5.5" x2="16.5" y2="5.5"></line>
    <line x1="3.5" y1="10" x2="16.5" y2="10"></line>
    <line x1="3.5" y1="14.5" x2="16.5" y2="14.5"></line>
  </svg>`;
}

export function initStudio(mountEl) {
  const isDev = isDevEnvironment();
  const visibleTabs = ['fretboard', 'practice', 'tuner', 'metronome', 'games'];

  const progress = loadProgress();
  const prefs = loadPrefs();
  const initialHashTab = parseTabFromHash(visibleTabs);
  let lastNonZeroVolume = prefs.volume > 0 ? prefs.volume : 0.78;
  let mobilePopoverOpen = false;

  const state = {
    isDev,
    lang: prefs.lang,
    instrument: prefs.instrument, // 'guitar' | 'ukulele'
    lowG: prefs.lowG,
    activeTab: initialHashTab || 'fretboard',
    volume: prefs.volume,
    theme: prefs.theme,
    wood: resolveWoodId(prefs.wood, progress.xp),
    progress,
  };

  applyTheme(state.theme);
  applyWood(state.wood);

  const synth = new SynthEngine();
  synth.setVolume(state.volume);

  let practiceLog = null;
  let wakeLockSentinel = null;
  let wakeLockPending = false;

  function syncStreakProgress() {
    const today = todayKey();
    if (state.progress.lastDate !== today) {
      const last = new Date(state.progress.lastDate);
      const now = new Date(today);
      const diffDays = Math.round((now - last) / (1000 * 60 * 60 * 24));
      state.progress.streakDays = diffDays === 1 ? state.progress.streakDays + 1 : 1;
      state.progress.lastDate = today;
      return true;
    }
    return false;
  }

  let views = null;

  function isAnyContinuousToolActive() {
    if (!views) return false;
    return Boolean(views.metronome.isActive?.() || views.practice.isActive?.() || views.tuner.isActive?.());
  }

  async function syncWakeLock() {
    if (typeof navigator === 'undefined' || !navigator.wakeLock?.request) return;
    const shouldHold = !document.hidden && isAnyContinuousToolActive();
    if (shouldHold) {
      if (wakeLockSentinel || wakeLockPending) return;
      wakeLockPending = true;
      try {
        const sentinel = await navigator.wakeLock.request('screen');
        if (document.hidden || !isAnyContinuousToolActive()) {
          sentinel.release().catch(() => {});
        } else {
          wakeLockSentinel = sentinel;
          sentinel.addEventListener('release', () => {
            if (wakeLockSentinel === sentinel) wakeLockSentinel = null;
          });
        }
      } catch {
        // Ignore if battery saver / browser policy blocks Wake Lock
      } finally {
        wakeLockPending = false;
      }
    } else if (wakeLockSentinel) {
      const sentinel = wakeLockSentinel;
      wakeLockSentinel = null;
      sentinel.release().catch(() => {});
    }
  }

  const app = {
    state,
    synth,
    t() {
      return I18N[state.lang] || I18N.zh;
    },
    syncWakeLock,
    setWood(woodId) {
      if (!isWoodUnlocked(woodId, state.progress.xp)) return false;
      state.wood = woodId;
      applyWood(woodId);
      savePrefs(state);
      practiceLog?.recordWoodUsed?.(woodId);
      return true;
    },
    touchStreak() {
      if (!syncStreakProgress()) return;
      saveProgress(state.progress);
      mountEl.querySelectorAll('#hdr-streak-val, #mob-streak-val').forEach((el) => {
        el.textContent = String(state.progress.streakDays);
      });
    },
    recordPractice(xpGain = 0) {
      if (xpGain > 0) {
        syncStreakProgress();
        state.progress.xp += xpGain;
        saveProgress(state.progress);
        mountEl.querySelectorAll('#hdr-xp-val, #mob-xp-val').forEach((el) => {
          el.textContent = String(state.progress.xp);
        });
        mountEl.querySelectorAll('#hdr-streak-val, #mob-streak-val').forEach((el) => {
          el.textContent = String(state.progress.streakDays);
        });
        const mobLvEl = mountEl.querySelector('#mob-lv-val');
        if (mobLvEl) {
          mobLvEl.textContent = `${app.t().practiceLog.rewards.rankPrefix}${getRankInfo(state.progress.xp).current.level}`;
        }
      }
      practiceLog?.markInteraction();
    },
  };

  views = {
    fretboard: createFretboardView(app),
    practice: createPracticeTrainer(app),
    games: createMiniGames(app),
    tuner: createTunerView(app),
    metronome: createMetronomeView(app),
  };

  practiceLog = createPracticeLog({
    app,
    getActiveHandsFreeTab() {
      if (views.metronome.isActive?.()) return 'metronome';
      if (views.practice.isActive?.()) return 'practice';
      if (views.tuner.isActive?.()) return 'tuner';
      return null;
    },
    onBadgeChange(compact) {
      mountEl.querySelectorAll('#hdr-time-val, #mob-time-val').forEach((el) => {
        el.textContent = compact;
      });
    },
  });

  ['pointerdown', 'keydown', 'input', 'change'].forEach((evt) => {
    mountEl.addEventListener(
      evt,
      (e) => {
        if (e.target instanceof Element && e.target.closest('#studio-tab-host')) {
          practiceLog.markInteraction();
        }
      },
      { passive: true }
    );
  });

  function stopAllActive() {
    Object.values(views).forEach((v) => v.stop && v.stop());
    syncWakeLock();
  }

  function syncVolumeUI() {
    const t = app.t();
    const muted = state.volume <= 0.001;
    const pct = Math.round(state.volume * 100);
    const muteLabel = muted ? t.unmute : t.mute;

    const desktopSlider = mountEl.querySelector('#hdr-volume');
    const mobileSlider = mountEl.querySelector('#mobile-volume-slider');
    const mobilePct = mountEl.querySelector('#mobile-volume-pct');
    if (desktopSlider && Number(desktopSlider.value) !== pct) desktopSlider.value = String(pct);
    if (mobileSlider && Number(mobileSlider.value) !== pct) mobileSlider.value = String(pct);
    if (mobilePct) mobilePct.textContent = `${pct}%`;

    mountEl.querySelectorAll('#btn-vol-mute, #btn-mobile-mute').forEach((btn) => {
      btn.innerHTML = speakerIconSvg(muted);
      btn.classList.toggle('is-muted', muted);
      btn.setAttribute('aria-label', muteLabel);
      btn.setAttribute('title', muteLabel);
    });

    const mobileTrigger = mountEl.querySelector('#btn-mobile-audio');
    if (mobileTrigger) {
      mobileTrigger.classList.toggle('is-muted', muted);
    }
  }

  function setVolume(nextVol) {
    const clamped = Math.max(0, Math.min(1, Number(nextVol) || 0));
    state.volume = clamped;
    if (clamped > 0.01) lastNonZeroVolume = clamped;
    synth.setVolume(clamped);
    savePrefs(state);
    syncVolumeUI();
  }

  function toggleMute() {
    if (state.volume > 0.001) {
      lastNonZeroVolume = state.volume;
      setVolume(0);
    } else {
      setVolume(lastNonZeroVolume || 0.78);
    }
  }

  function setMobilePopover(open) {
    mobilePopoverOpen = open;
    const pop = mountEl.querySelector('#mobile-audio-popover');
    const btn = mountEl.querySelector('#btn-mobile-audio');
    if (pop) pop.hidden = !open;
    if (btn) {
      btn.classList.toggle('is-open', open);
      btn.setAttribute('aria-expanded', String(open));
    }
  }

  function setActiveTab(nextTab, { updateHash = true } = {}) {
    if (!visibleTabs.includes(nextTab) || nextTab === state.activeTab) return;
    stopAllActive();
    setMobilePopover(false);
    state.activeTab = nextTab;
    mountEl.querySelectorAll('[data-tab]').forEach((el) => {
      el.classList.toggle('is-active', el.dataset.tab === nextTab);
    });
    if (updateHash) {
      const targetHash = `#/${nextTab}`;
      if (window.location.hash !== targetHash) {
        try {
          window.history.pushState(null, '', targetHash);
        } catch {
          window.location.hash = targetHash;
        }
      }
    }
    renderActiveTab();
    window.scrollTo({ top: 0 });
  }

  const TAB_ICONS = {
    fretboard: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><line x1="9" y1="5" x2="9" y2="19"/><line x1="15" y1="5" x2="15" y2="19"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="3" y1="14" x2="21" y2="14"/></svg>`,
    practice: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`,
    games: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 12h4M8 10v4"/><circle cx="15.5" cy="11" r="1" fill="currentColor"/><circle cx="17.5" cy="13.5" r="1" fill="currentColor"/><rect x="2" y="6" width="20" height="12" rx="5"/></svg>`,
    tuner: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 17a8 8 0 0 1 16 0"/><line x1="12" y1="17" x2="16" y2="11"/><circle cx="12" cy="17" r="1.5" fill="currentColor"/></svg>`,
    metronome: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 20L10 4h4l4 16H6z"/><line x1="12" y1="17" x2="17" y2="8"/><circle cx="12" cy="17" r="1.4" fill="currentColor"/></svg>`,
  };

  function syncThemeUI() {
    const t = app.t();
    const isDark = resolveEffectiveTheme(state.theme) === 'dark';
    const label = isDark ? t.themeToLight : t.themeToDark;
    const deskBtn = mountEl.querySelector('#btn-theme-toggle');
    if (deskBtn) {
      deskBtn.innerHTML = themeIconSvg(isDark);
      deskBtn.title = label;
      deskBtn.setAttribute('aria-label', label);
    }
    mountEl.querySelectorAll('[data-set-theme]').forEach((btn) => {
      const active = (btn.dataset.setTheme === 'dark') === isDark;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function setTheme(nextTheme) {
    if (nextTheme !== 'light' && nextTheme !== 'dark') return;
    if (resolveEffectiveTheme(state.theme) === nextTheme && state.theme === nextTheme) return;
    state.theme = nextTheme;
    applyTheme(state.theme);
    savePrefs(state);
    syncThemeUI();
  }

  function toggleTheme() {
    const currentlyDark = resolveEffectiveTheme(state.theme) === 'dark';
    setTheme(currentlyDark ? 'light' : 'dark');
  }

  function renderShell() {
    const t = app.t();
    const isMuted = state.volume <= 0.001;
    const volPct = Math.round(state.volume * 100);
    const muteLabel = isMuted ? t.unmute : t.mute;
    const isDark = resolveEffectiveTheme(state.theme) === 'dark';
    const themeLabel = isDark ? t.themeToLight : t.themeToDark;
    mobilePopoverOpen = false;

    document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en';
    document.title = `${isDev ? '[DEV] ' : ''}${t.appName} — ${t.appSubtitle}`;

    mountEl.innerHTML = `
      <header class="studio-header">
        <div class="header-inner">
          <div class="brand-block">
            <div class="brand-mark" aria-hidden="true"><img src="./favicon.svg?v=2" alt="" class="brand-mark-img" /></div>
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
                ? `<label class="lowg-toggle"><input type="checkbox" id="chk-lowg" ${state.lowG ? 'checked' : ''} /> <span class="lbl-full">${t.lowG}</span></label>
                   <button type="button" class="mobile-lowg-pill ${state.lowG ? 'is-active' : ''}" id="btn-mobile-lowg" aria-pressed="${state.lowG}" title="${t.lowG}">Low-G</button>`
                : ''
            }

            <div class="vol-control" title="${t.volume}">
              <button type="button" class="vol-icon-btn ${isMuted ? 'is-muted' : ''}" id="btn-vol-mute" title="${muteLabel}" aria-label="${muteLabel}">
                ${speakerIconSvg(isMuted)}
              </button>
              <input type="range" id="hdr-volume" min="0" max="100" value="${volPct}" aria-label="${t.volume}" />
            </div>

            <button type="button" class="streak-badge" id="btn-practice-log" title="${t.practiceLog.openBtnTitle}" aria-label="${t.practiceLog.openBtnTitle}">
              🔥 <strong id="hdr-streak-val">${state.progress.streakDays}</strong>
              <span class="badge-sep">·</span>
              ⏱ <strong id="hdr-time-val">${practiceLog.getTodayCompact()}</strong>
              <span class="badge-sep">·</span>
              ⭐ <strong id="hdr-xp-val">${state.progress.xp}</strong>
            </button>

            <button type="button" class="mobile-tools-btn ${isMuted ? 'is-muted' : ''}" id="btn-mobile-audio" aria-label="${t.audioPanel}" title="${t.audioPanel}" aria-expanded="false" aria-controls="mobile-audio-popover">
              ${menuIconSvg()}
              <span class="mobile-mute-dot" aria-hidden="true"></span>
            </button>

            <button type="button" class="theme-btn" id="btn-theme-toggle" title="${themeLabel}" aria-label="${themeLabel}">
              ${themeIconSvg(isDark)}
            </button>

            <button type="button" class="lang-btn" id="btn-lang-toggle" translate="no">${state.lang === 'zh' ? 'EN' : '中文'}</button>
          </div>
        </div>

        <div class="mobile-audio-popover" id="mobile-audio-popover" hidden>
          <div class="mobile-popover-row">
            <button type="button" class="vol-icon-btn ${isMuted ? 'is-muted' : ''}" id="btn-mobile-mute" title="${muteLabel}" aria-label="${muteLabel}">
              ${speakerIconSvg(isMuted)}
            </button>
            <input type="range" class="mobile-vol-slider" id="mobile-volume-slider" min="0" max="100" value="${volPct}" aria-label="${t.volume}" />
            <span class="mobile-vol-pct" id="mobile-volume-pct">${volPct}%</span>
          </div>
          <div class="mobile-popover-footer">
            <button type="button" class="mobile-popover-log-btn" id="btn-mobile-practice-log" title="${t.practiceLog.openBtnTitle}">
              <span class="mobile-popover-log-head">
                <span class="mobile-popover-log-left">📊 ${t.practiceLog.mobileBtnLabel}</span>
                <span class="mobile-popover-log-arrow" aria-hidden="true">›</span>
              </span>
              <span class="mobile-popover-log-stats">
                <span class="mobile-popover-stat">🔥 <strong id="mob-streak-val">${state.progress.streakDays}</strong></span>
                <span class="badge-sep">·</span>
                <span class="mobile-popover-stat">⏱ <strong id="mob-time-val">${practiceLog.getTodayCompact()}</strong></span>
                <span class="badge-sep">·</span>
                <span class="mobile-popover-stat">⭐ <strong id="mob-xp-val">${state.progress.xp}</strong></span>
              </span>
            </button>
            <button type="button" class="mobile-popover-rewards-btn" id="btn-mobile-rewards" title="${t.practiceLog.rewards.title}">
              <span class="mobile-popover-log-left">🏆 ${t.practiceLog.tabRewards}</span>
              <span class="mobile-popover-rewards-right">
                <span class="mobile-popover-lv-tag" id="mob-lv-val">${t.practiceLog.rewards.rankPrefix}${getRankInfo(state.progress.xp).current.level}</span>
                <span class="mobile-popover-log-arrow" aria-hidden="true">›</span>
              </span>
            </button>
            <div class="mobile-theme-row">
              <span class="mobile-theme-label">${t.themeLabel}</span>
              <div class="mobile-theme-seg" role="group" aria-label="${t.themeLabel}">
                <button type="button" class="mobile-theme-opt ${!isDark ? 'is-active' : ''}" data-set-theme="light" aria-pressed="${!isDark}">${themeIconSvg(true)}<span>${t.themeLight}</span></button>
                <button type="button" class="mobile-theme-opt ${isDark ? 'is-active' : ''}" data-set-theme="dark" aria-pressed="${isDark}">${themeIconSvg(false)}<span>${t.themeDark}</span></button>
              </div>
            </div>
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

      <footer class="studio-footer">
        <div class="studio-footer-inner">
          <span class="footer-feedback-label">💬 ${t.footer.feedbackLabel}</span>
          <a href="mailto:feedback@stringstudio.app" class="footer-email-link">feedback@stringstudio.app</a>
          <button type="button" class="footer-copy-btn" id="btn-copy-feedback-email">${t.footer.copyEmail}</button>
        </div>
      </footer>
    `;

    mountEl.querySelector('#btn-copy-feedback-email')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const email = 'feedback@stringstudio.app';
      let ok = false;
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(email);
          ok = true;
        } catch {
          ok = false;
        }
      }
      if (!ok) {
        try {
          const ta = document.createElement('textarea');
          ta.value = email;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          ok = document.execCommand('copy');
          ta.remove();
        } catch {
          ok = false;
        }
      }
      if (ok) {
        btn.textContent = app.t().footer.copiedEmail;
        btn.classList.add('is-copied');
        setTimeout(() => {
          btn.textContent = app.t().footer.copyEmail;
          btn.classList.remove('is-copied');
        }, 2000);
      }
    });

    mountEl.querySelector('#btn-inst-guitar')?.addEventListener('click', () => {
      if (state.instrument === 'guitar') return;
      stopAllActive();
      state.instrument = 'guitar';
      savePrefs(state);
      views.games.resetOnInstrumentChange();
      renderShell();
    });

    mountEl.querySelector('#btn-inst-uke')?.addEventListener('click', () => {
      if (state.instrument === 'ukulele') return;
      stopAllActive();
      state.instrument = 'ukulele';
      savePrefs(state);
      views.games.resetOnInstrumentChange();
      renderShell();
    });

    const handleLowGChange = (checked) => {
      state.lowG = checked;
      savePrefs(state);
      const desktopChk = mountEl.querySelector('#chk-lowg');
      const mobilePill = mountEl.querySelector('#btn-mobile-lowg');
      if (desktopChk) desktopChk.checked = checked;
      if (mobilePill) {
        mobilePill.classList.toggle('is-active', checked);
        mobilePill.setAttribute('aria-pressed', String(checked));
      }
      renderActiveTab();
    };

    mountEl.querySelector('#chk-lowg')?.addEventListener('change', (e) => {
      handleLowGChange(e.target.checked);
    });

    mountEl.querySelector('#btn-mobile-lowg')?.addEventListener('click', () => {
      handleLowGChange(!state.lowG);
    });

    mountEl.querySelector('#btn-vol-mute')?.addEventListener('click', toggleMute);
    mountEl.querySelector('#btn-mobile-mute')?.addEventListener('click', toggleMute);

    mountEl.querySelector('#hdr-volume')?.addEventListener('input', (e) => {
      setVolume(Number(e.target.value) / 100);
    });

    mountEl.querySelector('#mobile-volume-slider')?.addEventListener('input', (e) => {
      setVolume(Number(e.target.value) / 100);
    });

    mountEl.querySelector('#btn-mobile-audio')?.addEventListener('click', (e) => {
      e.stopPropagation();
      setMobilePopover(!mobilePopoverOpen);
    });

    mountEl.querySelector('#mobile-audio-popover')?.addEventListener('click', (e) => {
      e.stopPropagation();
    });

    mountEl.querySelector('#btn-practice-log')?.addEventListener('click', () => {
      practiceLog.openModal();
    });

    mountEl.querySelector('#btn-mobile-practice-log')?.addEventListener('click', () => {
      setMobilePopover(false);
      practiceLog.openModal('log');
    });

    mountEl.querySelector('#btn-mobile-rewards')?.addEventListener('click', () => {
      setMobilePopover(false);
      practiceLog.openModal('rewards');
    });

    mountEl.querySelector('#btn-theme-toggle')?.addEventListener('click', toggleTheme);
    mountEl.querySelectorAll('[data-set-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setTheme(btn.dataset.setTheme);
      });
    });

    mountEl.querySelector('#btn-lang-toggle')?.addEventListener('click', () => {
      stopAllActive();
      state.lang = state.lang === 'zh' ? 'en' : 'zh';
      savePrefs(state);
      renderShell();
      practiceLog.refreshLanguage();
    });

    mountEl.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setActiveTab(btn.dataset.tab, { updateHash: true });
      });
    });

    renderActiveTab();
  }

  function renderActiveTab() {
    const host = mountEl.querySelector('#studio-tab-host');
    if (!host) return;
    views[state.activeTab].render(host);
  }

  // Close mobile audio popover on outside click
  document.addEventListener('click', () => {
    if (mobilePopoverOpen) setMobilePopover(false);
  });

  // URL hash routing sync (Browser Back / Forward & direct links)
  const syncTabFromHash = () => {
    const hashTab = parseTabFromHash(visibleTabs) || 'fretboard';
    setActiveTab(hashTab, { updateHash: false });
  };
  window.addEventListener('hashchange', syncTabFromHash);
  window.addEventListener('popstate', syncTabFromHash);

  // Global keyboard shortcuts: Space play/stop for Rhythm & Metronome, Escape closes popover
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && mobilePopoverOpen) {
      setMobilePopover(false);
      return;
    }
    if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const activeEl = document.activeElement;
    const tag = activeEl?.tagName;
    if (
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      activeEl?.isContentEditable ||
      (tag === 'INPUT' && activeEl.type !== 'range' && activeEl.type !== 'checkbox')
    ) {
      return;
    }
    const activeView = views[state.activeTab];
    if (activeView && typeof activeView.togglePlay === 'function') {
      e.preventDefault();
      activeView.togglePlay();
    }
  });

  // Debounced muted-state toast so users who accidentally muted get a 1-tap unmute hint
  let mutedToastEl = null;
  let mutedToastTimer = null;
  let lastMutedToastAt = 0;

  const hideMutedToast = () => {
    if (mutedToastTimer) {
      clearTimeout(mutedToastTimer);
      mutedToastTimer = null;
    }
    if (mutedToastEl) {
      mutedToastEl.classList.remove('is-visible');
    }
  };

  const showMutedToast = () => {
    const now = Date.now();
    if (now - lastMutedToastAt < 4000) return;
    lastMutedToastAt = now;
    const t = app.t();
    if (!mutedToastEl) {
      mutedToastEl = document.createElement('div');
      mutedToastEl.id = 'studio-muted-toast';
      mutedToastEl.className = 'studio-muted-toast';
      mutedToastEl.setAttribute('role', 'status');
      mutedToastEl.setAttribute('aria-live', 'polite');
      document.body.appendChild(mutedToastEl);
    }
    mutedToastEl.innerHTML = `
      <span class="muted-toast-icon" aria-hidden="true">${speakerIconSvg(true)}</span>
      <span class="muted-toast-text">${t.mutedToast}</span>
      <button type="button" class="muted-toast-btn" id="btn-toast-unmute">${t.unmuteAction}</button>
    `;
    mutedToastEl.querySelector('#btn-toast-unmute')?.addEventListener('click', () => {
      if (state.volume <= 0.001) {
        toggleMute();
      }
      hideMutedToast();
    });
    requestAnimationFrame(() => {
      mutedToastEl?.classList.add('is-visible');
    });
    if (mutedToastTimer) clearTimeout(mutedToastTimer);
    mutedToastTimer = setTimeout(hideMutedToast, 3800);
  };

  synth.onMutedAttempt = showMutedToast;

  // Global trusted-gesture audio unlock (iOS Safari, iPad Pencil/hybrid pointer, WeChat WKWebView)
  const triggerAudioUnlock = () => {
    synth.unlock();
  };
  ['pointerdown', 'touchstart', 'touchend', 'click', 'keydown'].forEach((evt) => {
    window.addEventListener(evt, triggerAudioUnlock, { capture: true, passive: true });
  });
  const recoverAudioContext = () => {
    if (!synth.ctx) return;
    if (synth.ctx.state === 'closed') {
      const rebuilt = synth.ensureContext();
      if (rebuilt && rebuilt.state !== 'running') {
        rebuilt.resume().catch(() => {});
      }
    } else if (synth.ctx.state !== 'running') {
      synth.ctx.resume().catch(() => {});
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) recoverAudioContext();
    syncWakeLock();
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) {
      recoverAudioContext();
      syncWakeLock();
    }
  });
  window.addEventListener('pagehide', () => {
    if (wakeLockSentinel) {
      const sentinel = wakeLockSentinel;
      wakeLockSentinel = null;
      sentinel.release().catch(() => {});
    }
  });

  renderShell();
}

const appRoot = document.getElementById('app');
if (appRoot) {
  initStudio(appRoot);
}

// Register lightweight offline-capable PWA Service Worker
if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // ignore registration errors in unsupported/private contexts
    });
  });
}
