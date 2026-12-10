/**
 * Active Practice Time Tracker & Practice Log Modal (Option A).
 *
 * Smart anti-AFK active tracking:
 * - Hands-free tools (Metronome, Rhythm Trainer, Microphone Tuner): counts continuously while active & tab visible.
 * - Interactive tools (Fretboard, Mini-Games, etc.): counts during a 60-second active window after user interactions.
 * - Background / screen lock: pauses immediately; wall-clock jumps are clamped to <= 2s per tick.
 * - Pure localStorage persistence (retains rolling 90-day daily breakdown + all-time totals).
 */

import { loadSavedCustomChords } from '../data/musicData.js';
import {
  BADGES_PER_PAGE,
  BADGE_PAGE_KEYS,
  DAILY_GOAL_BONUS_XP,
  DEFAULT_WOOD_ID,
  WOODS_PER_PAGE,
  WOOD_PAGE_KEYS,
  WOOD_SKINS,
  XP_PER_ACTIVE_MIN,
  evaluateBadges,
  formatXpNumber,
  getRankInfo,
  getWoodPageIndex,
  getWoodSkin,
  isWoodUnlocked,
} from '../data/progression.js';
import { renderHorizontalFretboardSVG } from './chordDiagram.js';

const PRACTICE_LOG_KEY = 'fretflow_practice_log_v1';
const GAME_STATS_KEY = 'fretflow_game_stats_v2';
const TRACKED_TABS = ['fretboard', 'metronome', 'practice', 'tuner', 'games'];
const GOAL_OPTIONS = [10, 30, 60];
const DEFAULT_GOAL_MIN = 10;
const MIN_GOAL_MIN = 1;
const MAX_GOAL_MIN = 480;
const IDLE_WINDOW_MS = 60_000;
const RETENTION_DAYS = 90;

function emptyTabMap() {
  return { fretboard: 0, practice: 0, tuner: 0, metronome: 0, games: 0 };
}

function emptyMilestones() {
  return {
    bestStreak: 0,
    maxDaySeconds: 0,
    instruments: { guitar: false, ukulele: false },
    woodsUsed: [DEFAULT_WOOD_ID],
    nightPractice: false,
    morningPractice: false,
    lunchPractice: false,
    weekendJam: false,
    fullWeekGoal: false,
  };
}

export function localDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function readGameBadgeStats() {
  try {
    const raw = localStorage.getItem(GAME_STATS_KEY);
    if (!raw) {
      return {
        bestStreak: 0,
        bestEarStreak: 0,
        bestProgStreak: 0,
        noteEarCorrect: 0,
        chordReadCorrect: 0,
        fretFindCorrect: 0,
      };
    }
    const parsed = JSON.parse(raw);
    return {
      bestStreak: Math.max(0, Math.floor(Number(parsed?.bestStreak) || 0)),
      bestEarStreak: Math.max(0, Math.floor(Number(parsed?.bestEarStreak) || 0)),
      bestProgStreak: Math.max(0, Math.floor(Number(parsed?.bestProgStreak) || 0)),
      noteEarCorrect: Math.max(0, Math.floor(Number(parsed?.noteEarCorrect) || 0)),
      chordReadCorrect: Math.max(0, Math.floor(Number(parsed?.chordReadCorrect) || 0)),
      fretFindCorrect: Math.max(0, Math.floor(Number(parsed?.fretFindCorrect) || 0)),
    };
  } catch {
    return {
      bestStreak: 0,
      bestEarStreak: 0,
      bestProgStreak: 0,
      noteEarCorrect: 0,
      chordReadCorrect: 0,
      fretFindCorrect: 0,
    };
  }
}

function computeMaxDaySeconds(days) {
  let maxSec = 0;
  if (!days || typeof days !== 'object') return 0;
  for (const v of Object.values(days)) {
    const s = Math.max(0, Math.floor(Number(v?.sec) || 0));
    if (s > maxSec) maxSec = s;
  }
  return maxSec;
}

function hasWeekendPair(days) {
  if (!days || typeof days !== 'object') return false;
  for (const [k, v] of Object.entries(days)) {
    if (!v || (v.sec || 0) <= 0) continue;
    const parts = k.split('-').map(Number);
    if (parts.length !== 3) continue;
    const d = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
    if (d.getDay() === 6) {
      const sun = new Date(d);
      sun.setDate(d.getDate() + 1);
      const sunKey = localDateKey(sun);
      if ((days[sunKey]?.sec || 0) > 0) return true;
    }
  }
  return false;
}

function hasFullWeekGoal(days, goalSec) {
  if (!days || typeof days !== 'object' || goalSec <= 0) return false;
  const metKeys = Object.entries(days)
    .filter(([, v]) => (v?.sec || 0) >= goalSec)
    .map(([k]) => k)
    .sort();
  if (metKeys.length < 7) return false;
  const metSet = new Set(metKeys);
  for (const k of metKeys) {
    const parts = k.split('-').map(Number);
    if (parts.length !== 3) continue;
    const start = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
    let ok = true;
    for (let i = 1; i < 7; i++) {
      const next = new Date(start);
      next.setDate(start.getDate() + i);
      if (!metSet.has(localDateKey(next))) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

function loadLogState() {
  const fallback = {
    goalMinutes: DEFAULT_GOAL_MIN,
    totalSeconds: 0,
    totalByTab: emptyTabMap(),
    days: {},
    goalMetCount: 0,
    lastGoalBonusDate: '',
    milestones: emptyMilestones(),
  };
  try {
    const raw = localStorage.getItem(PRACTICE_LOG_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;
    const rawGoal = Math.round(Number(parsed.goalMinutes));
    const goal = Number.isFinite(rawGoal) && rawGoal >= MIN_GOAL_MIN && rawGoal <= MAX_GOAL_MIN ? rawGoal : DEFAULT_GOAL_MIN;
    const totalSeconds = Math.max(0, Math.floor(Number(parsed.totalSeconds) || 0));
    const totalByTab = emptyTabMap();
    if (parsed.totalByTab && typeof parsed.totalByTab === 'object') {
      for (const k of TRACKED_TABS) {
        totalByTab[k] = Math.max(0, Math.floor(Number(parsed.totalByTab[k]) || 0));
      }
    }
    const days = {};
    if (parsed.days && typeof parsed.days === 'object') {
      for (const [k, v] of Object.entries(parsed.days)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v || typeof v !== 'object') continue;
        const byTab = emptyTabMap();
        if (v.byTab && typeof v.byTab === 'object') {
          for (const tk of TRACKED_TABS) {
            byTab[tk] = Math.max(0, Math.floor(Number(v.byTab[tk]) || 0));
          }
        }
        const sec = Math.max(0, Math.floor(Number(v.sec) || 0));
        if (sec > 0) {
          days[k] = { sec, byTab };
        }
      }
    }
    const goalMetCount = Math.max(0, Math.floor(Number(parsed.goalMetCount) || 0));
    const lastGoalBonusDate =
      typeof parsed.lastGoalBonusDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.lastGoalBonusDate)
        ? parsed.lastGoalBonusDate
        : '';
    const rawM = parsed.milestones && typeof parsed.milestones === 'object' ? parsed.milestones : {};
    const validWoodIds = new Set(WOOD_SKINS.map((w) => w.id));
    const rawWoods = Array.isArray(rawM.woodsUsed) ? rawM.woodsUsed.filter((id) => validWoodIds.has(id)) : [];
    const woodsUsed = [...new Set([DEFAULT_WOOD_ID, ...rawWoods])];
    const milestones = {
      bestStreak: Math.max(0, Math.floor(Number(rawM.bestStreak) || 0)),
      maxDaySeconds: Math.max(Math.floor(Number(rawM.maxDaySeconds) || 0), computeMaxDaySeconds(days)),
      instruments: {
        guitar: Boolean(rawM.instruments?.guitar),
        ukulele: Boolean(rawM.instruments?.ukulele),
      },
      woodsUsed,
      nightPractice: Boolean(rawM.nightPractice),
      morningPractice: Boolean(rawM.morningPractice),
      lunchPractice: Boolean(rawM.lunchPractice),
      weekendJam: Boolean(rawM.weekendJam) || hasWeekendPair(days),
      fullWeekGoal: Boolean(rawM.fullWeekGoal) || hasFullWeekGoal(days, goal * 60),
    };
    return { goalMinutes: goal, totalSeconds, totalByTab, days, goalMetCount, lastGoalBonusDate, milestones };
  } catch {
    return fallback;
  }
}

function pruneOldDays(days) {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - RETENTION_DAYS);
  const cutoffKey = localDateKey(cutoff);
  for (const key of Object.keys(days)) {
    if (key < cutoffKey) delete days[key];
  }
}

function saveLogState(log) {
  try {
    pruneOldDays(log.days);
    localStorage.setItem(PRACTICE_LOG_KEY, JSON.stringify(log));
  } catch {
    // ignore storage quota errors
  }
}

export function formatCompactDuration(totalSec) {
  const sec = Math.max(0, Math.floor(totalSec || 0));
  if (sec === 0) return '0m';
  if (sec < 60) return '<1m';
  const mins = Math.floor(sec / 60);
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${h}h${rem}m` : `${h}h`;
}

function formatHeroDuration(totalSec, lang) {
  const sec = Math.max(0, Math.floor(totalSec || 0));
  if (sec === 0) return lang === 'zh' ? '0 分钟' : '0 min';
  if (sec < 60) return lang === 'zh' ? '不足 1 分钟' : '< 1 min';
  const mins = Math.floor(sec / 60);
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  if (lang === 'zh') {
    if (h > 0) return rem > 0 ? `${h}小时${rem}分` : `${h} 小时`;
    return `${mins} 分钟`;
  }
  if (h > 0) return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
  return `${mins} min`;
}

function formatTotalDuration(totalSec, lang) {
  const sec = Math.max(0, Math.floor(totalSec || 0));
  if (sec === 0) return lang === 'zh' ? '0 分钟' : '0m';
  if (sec < 60) return lang === 'zh' ? '<1 分钟' : '<1m';
  const mins = Math.floor(sec / 60);
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  if (lang === 'zh') {
    if (h > 0) return rem > 0 ? `${h}小时${rem}分` : `${h}小时`;
    return `${mins} 分钟`;
  }
  if (h > 0) return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
  return `${mins}m`;
}

const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatTodayHeaderDate(lang, weekdays) {
  const d = new Date();
  const y = d.getFullYear();
  const m = d.getMonth();
  const day = d.getDate();
  const wd = weekdays?.[d.getDay()] || '';
  if (lang === 'zh') {
    return `${y}年${m + 1}月${day}日 周${wd}`;
  }
  return `${wd}, ${EN_MONTHS[m]} ${day}, ${y}`;
}

export function createPracticeLog({ app, getActiveHandsFreeTab, onBadgeChange }) {
  const log = loadLogState();
  let lastInteractionAt = 0;
  let lastTickAt = null;
  let dirtySeconds = 0;
  let xpSecAccum = 0;
  let modalOpen = false;
  let modalEl = null;
  let activeModalTab = 'log'; // 'log' | 'rewards'
  let woodPage = 0;
  let badgePage = 0;
  let previewBadgeId = null;
  let previewWoodId = null;
  let breakdownScope = 'week'; // 'week' | 'all'
  let customGoalOpen = false;
  let lastCompactStr = '';
  let streakTouchedToday = '';

  function syncBestStreak() {
    const cur = Math.max(0, Math.floor(Number(app.state.progress?.streakDays) || 0));
    if (cur > (log.milestones.bestStreak || 0)) {
      log.milestones.bestStreak = cur;
    }
  }
  syncBestStreak();

  function getTodaySeconds() {
    const today = localDateKey();
    return log.days[today]?.sec || 0;
  }

  function notifyBadge(force = false) {
    const compact = formatCompactDuration(getTodaySeconds());
    if (force || compact !== lastCompactStr) {
      lastCompactStr = compact;
      onBadgeChange?.(compact);
    }
  }

  function markInteraction() {
    if (modalOpen) return;
    lastInteractionAt = Date.now();
    const inst = app.state.instrument === 'ukulele' ? 'ukulele' : 'guitar';
    if (!log.milestones.instruments[inst]) {
      log.milestones.instruments[inst] = true;
      dirtySeconds = Math.max(dirtySeconds, 1);
    }
    syncBestStreak();
  }

  function flushSave() {
    if (dirtySeconds > 0) {
      saveLogState(log);
      dirtySeconds = 0;
    }
  }

  function tick() {
    const now = Date.now();
    if (document.hidden) {
      lastTickAt = null;
      return;
    }
    if (lastTickAt === null) {
      lastTickAt = now;
      return;
    }
    const rawDelta = Math.round((now - lastTickAt) / 1000);
    lastTickAt = now;
    const delta = Math.min(2, Math.max(0, rawDelta));
    if (delta <= 0) return;

    const handsFreeTab = getActiveHandsFreeTab();
    // Pause interactive window counting while viewing the Practice Log modal
    if (modalOpen && !handsFreeTab) return;

    const active = Boolean(handsFreeTab) || (lastInteractionAt > 0 && now - lastInteractionAt <= IDLE_WINDOW_MS);
    if (!active) return;

    const tab = TRACKED_TABS.includes(handsFreeTab)
      ? handsFreeTab
      : TRACKED_TABS.includes(app.state.activeTab)
        ? app.state.activeTab
        : 'fretboard';

    const nowDate = new Date(now);
    const today = localDateKey(nowDate);
    if (!log.days[today]) {
      log.days[today] = { sec: 0, byTab: emptyTabMap() };
    }
    log.days[today].sec += delta;
    log.days[today].byTab[tab] = (log.days[today].byTab[tab] || 0) + delta;
    log.totalSeconds += delta;
    log.totalByTab[tab] = (log.totalByTab[tab] || 0) + delta;
    dirtySeconds += delta;
    xpSecAccum += delta;

    // Award steady anti-AFK XP (+10 XP per active foreground minute)
    if (xpSecAccum >= 60) {
      const minsEarned = Math.floor(xpSecAccum / 60);
      xpSecAccum -= minsEarned * 60;
      app.recordPractice?.(minsEarned * XP_PER_ACTIVE_MIN);
    }

    // Record instrument, daily peak, and time-of-day milestones
    const inst = app.state.instrument === 'ukulele' ? 'ukulele' : 'guitar';
    log.milestones.instruments[inst] = true;
    if (log.days[today].sec > (log.milestones.maxDaySeconds || 0)) {
      log.milestones.maxDaySeconds = log.days[today].sec;
    }
    const hour = nowDate.getHours();
    if (hour >= 0 && hour < 4) log.milestones.nightPractice = true;
    if (hour >= 4 && hour < 7) log.milestones.morningPractice = true;
    if (!log.milestones.weekendJam && (nowDate.getDay() === 0 || nowDate.getDay() === 6) && hasWeekendPair(log.days)) {
      log.milestones.weekendJam = true;
    }

    // Count a day toward the practice streak once the user reaches 60s of active practice
    if (log.days[today].sec >= 60 && streakTouchedToday !== today) {
      streakTouchedToday = today;
      app.touchStreak?.();
    }
    syncBestStreak();

    // Award daily goal completion bonus XP (+100 XP) once per calendar day
    if (log.days[today].sec >= log.goalMinutes * 60 && log.lastGoalBonusDate !== today) {
      log.lastGoalBonusDate = today;
      log.goalMetCount = (log.goalMetCount || 0) + 1;
      saveLogState(log);
      dirtySeconds = 0;
      app.recordPractice?.(DAILY_GOAL_BONUS_XP);
    }

    if (dirtySeconds >= 5) {
      flushSave();
    }

    notifyBadge();
  }

  function getLast7Days() {
    const result = [];
    const base = new Date();
    base.setHours(12, 0, 0, 0);
    for (let i = 6; i >= 0; i--) {
      const d = new Date(base);
      d.setDate(base.getDate() - i);
      const key = localDateKey(d);
      const entry = log.days[key];
      result.push({
        key,
        weekdayIdx: d.getDay(),
        isToday: i === 0,
        sec: entry?.sec || 0,
        byTab: entry?.byTab || emptyTabMap(),
      });
    }
    return result;
  }

  function renderModal() {
    if (!modalEl) return;
    const lang = app.state.lang;
    const fullT = app.t();
    const t = fullT.practiceLog;
    const todaySec = getTodaySeconds();
    const goalSec = log.goalMinutes * 60;
    const pct = Math.min(100, Math.round((todaySec / goalSec) * 100));
    const goalMet = todaySec >= goalSec;

    const week = getLast7Days();
    const weekTotalSec = week.reduce((acc, d) => acc + d.sec, 0);
    const maxDaySec = Math.max(goalSec, ...week.map((d) => d.sec), 60);
    const goalLinePct = Math.round((goalSec / maxDaySec) * 100);

    const byTabSource = emptyTabMap();
    if (breakdownScope === 'week') {
      for (const d of week) {
        for (const k of TRACKED_TABS) {
          byTabSource[k] += d.byTab[k] || 0;
        }
      }
    } else {
      for (const k of TRACKED_TABS) {
        byTabSource[k] = log.totalByTab[k] || 0;
      }
    }
    const breakdownTotal = TRACKED_TABS.reduce((acc, k) => acc + byTabSource[k], 0);
    const breakdownRows = TRACKED_TABS.map((k) => ({ id: k, label: fullT.tabs[k] || k, sec: byTabSource[k] }))
      .filter((r) => r.sec > 0)
      .sort((a, b) => b.sec - a.sec);

    function renderRewardsBody() {
      const rt = t.rewards;
      const xp = app.state.progress.xp || 0;
      const rank = getRankInfo(xp);
      const currentWood = app.state.wood || DEFAULT_WOOD_ID;
      const unlockedWoodCount = WOOD_SKINS.filter((w) => isWoodUnlocked(w.id, xp)).length;

      const totalWoodPages = Math.ceil(WOOD_SKINS.length / WOODS_PER_PAGE);
      woodPage = Math.max(0, Math.min(totalWoodPages - 1, woodPage));
      const visibleWoods = WOOD_SKINS.slice(woodPage * WOODS_PER_PAGE, (woodPage + 1) * WOODS_PER_PAGE);
      const woodPageLabel = rt.woodPages?.[WOOD_PAGE_KEYS[woodPage]] || '';

      const metDaysInLog = Object.values(log.days).filter((d) => (d?.sec || 0) >= log.goalMinutes * 60).length;
      const goalMetDays = Math.max(log.goalMetCount || 0, metDaysInLog);
      const customChordCount =
        loadSavedCustomChords('guitar').length + loadSavedCustomChords('ukulele').length;
      const gameStats = readGameBadgeStats();
      const woodsUsedSet = new Set(log.milestones?.woodsUsed || [DEFAULT_WOOD_ID]);
      if (currentWood) woodsUsedSet.add(currentWood);
      const maxDaySeconds = Math.max(log.milestones?.maxDaySeconds || 0, computeMaxDaySeconds(log.days));
      const badges = evaluateBadges({
        xp,
        streakDays: app.state.progress.streakDays || 0,
        bestStreak: log.milestones?.bestStreak || 0,
        totalSeconds: log.totalSeconds || 0,
        maxDaySeconds,
        totalByTab: log.totalByTab || {},
        goalMetDays,
        instruments: log.milestones?.instruments || {},
        bestGameStreak: gameStats.bestStreak,
        bestEarStreak: gameStats.bestEarStreak,
        bestProgStreak: gameStats.bestProgStreak,
        noteEarCorrect: gameStats.noteEarCorrect,
        chordReadCorrect: gameStats.chordReadCorrect,
        fretFindCorrect: gameStats.fretFindCorrect,
        customChordCount,
        woodsUsedCount: woodsUsedSet.size,
        nightPractice: log.milestones?.nightPractice,
        morningPractice: log.milestones?.morningPractice,
        weekendJam: log.milestones?.weekendJam || hasWeekendPair(log.days),
      });
      const earnedBadgeCount = badges.filter((b) => b.unlocked).length;

      const totalBadgePages = Math.ceil(badges.length / BADGES_PER_PAGE);
      badgePage = Math.max(0, Math.min(totalBadgePages - 1, badgePage));
      const visibleBadges = badges.slice(badgePage * BADGES_PER_PAGE, (badgePage + 1) * BADGES_PER_PAGE);

      const formatShortProgress = (p) => {
        if (!p) return '🔒';
        if (p.unit === 'xp') {
          const fmtK = (n) => (n >= 1000 ? `${Math.round((n / 1000) * 10) / 10}k` : String(n));
          return `${fmtK(p.cur)}/${fmtK(p.target)}`;
        }
        return `${p.cur}/${p.target}`;
      };

      const formatBadgeDetailState = (b) => {
        if (b.unlocked) return `✓ ${rt.badgeEarned}`;
        if (b.progress) {
          const u = rt.units?.[b.progress.unit] || '';
          const curStr = b.progress.unit === 'xp' ? formatXpNumber(b.progress.cur) : b.progress.cur;
          const targetStr = b.progress.unit === 'xp' ? formatXpNumber(b.progress.target) : b.progress.target;
          return `${curStr}/${targetStr}${u ? ` ${u}` : ''}`;
        }
        return `🔒 ${rt.badgeLocked}`;
      };

      const previewBadge = previewBadgeId ? badges.find((b) => b.id === previewBadgeId) || null : null;
      const previewInfo = previewBadge ? rt.badges[previewBadge.id] || { name: previewBadge.id, desc: '' } : null;
      const previewState = previewBadge ? formatBadgeDetailState(previewBadge) : '';

      const previewWood = previewWoodId ? getWoodSkin(previewWoodId) : null;
      const previewWoodInfo = previewWood ? rt.woods[previewWood.id] || { name: previewWood.id, note: '' } : null;
      const previewWoodUnlocked = previewWood ? isWoodUnlocked(previewWood.id, xp) : false;
      const previewWoodEquipped = previewWoodUnlocked && previewWood && currentWood === previewWood.id;
      const previewWoodSvg = previewWood
        ? renderHorizontalFretboardSVG({
            instrumentId: app.state.instrument,
            lowG: app.state.lowG,
            fretsCount: 5,
            activeChord: null,
            clickable: false,
            showStrumZone: true,
            lang,
            woodId: previewWood.id,
            idSuffix: 'preview',
          })
        : '';

      return `
        <!-- Minimalist Rank & XP Progress Card -->
        <div class="plog-hero-card plog-rank-card">
          <div class="plog-rank-row">
            <div class="plog-rank-identity">
              <span class="plog-lv-tag">${rt.rankPrefix}${rank.current.level}</span>
              <strong class="plog-rank-name">${rt.ranks[rank.current.id]}</strong>
            </div>
            <span class="plog-xp-num">${formatXpNumber(xp)} <small>XP</small></span>
          </div>
          <div class="plog-progress-track">
            <div class="plog-progress-fill ${rank.isMax ? 'is-met' : ''}" style="width:${rank.progressPct}%"></div>
          </div>
          <div class="plog-rank-foot">
            ${
              rank.isMax
                ? `<span>${rt.maxRankHint}</span>`
                : `<span>${rt.nextRankLeft(rank.next.level, rt.ranks[rank.next.id])}</span><span class="plog-rank-rem">${rt.nextRankRight(formatXpNumber(rank.xpToNext))}</span>`
            }
          </div>
        </div>

        <!-- Fretboard Finishes (3 Solid + 6 Wood Grain, Paginated 3/page, Click to Preview) -->
        <div class="plog-section">
          <div class="plog-section-head">
            <span class="plog-section-title">${rt.woodTitle} <small class="plog-section-sub">· ${woodPageLabel}</small></span>
            <div class="plog-head-controls">
              <span class="plog-section-meta">${rt.woodMeta(unlockedWoodCount, WOOD_SKINS.length)}</span>
              <div class="plog-pager">
                <button type="button" class="plog-page-btn" data-plog-wood-page="${woodPage - 1}" ${woodPage <= 0 ? 'disabled' : ''} aria-label="${rt.prevPage}">‹</button>
                <span class="plog-page-ind">${woodPage + 1}/${totalWoodPages}</span>
                <button type="button" class="plog-page-btn" data-plog-wood-page="${woodPage + 1}" ${woodPage >= totalWoodPages - 1 ? 'disabled' : ''} aria-label="${rt.nextPage}">›</button>
              </div>
            </div>
          </div>
          <div class="plog-wood-grid">
            ${visibleWoods
              .map((w) => {
                const unlocked = isWoodUnlocked(w.id, xp);
                const equipped = unlocked && currentWood === w.id;
                const info = rt.woods[w.id] || { name: w.id, note: '' };
                const statusText = equipped
                  ? `✓ ${rt.woodEquipped}`
                  : unlocked
                    ? rt.woodApply
                    : `🔒 ${rt.woodNeedXp(formatXpNumber(w.minXp))}`;
                const bgStyle = w.texture
                  ? `background-image:url('${w.texture}'), ${w.swatchBg}`
                  : `background:${w.swatchBg}`;
                return `
                  <button type="button" class="plog-wood-card ${equipped ? 'is-equipped' : ''} ${!unlocked ? 'is-locked' : ''}" data-plog-wood="${w.id}" aria-pressed="${equipped}" title="${info.name}${info.note ? ` · ${info.note}` : ''}">
                    <div class="plog-wood-swatch ${w.texture ? 'is-textured' : 'is-solid'}" style="${bgStyle}" aria-hidden="true">
                      <svg viewBox="0 0 120 34" width="100%" height="100%" preserveAspectRatio="none">
                        <line x1="34" y1="0" x2="34" y2="34" stroke="${w.fretColor}" stroke-width="1.5" opacity="0.88"></line>
                        <line x1="86" y1="0" x2="86" y2="34" stroke="${w.fretColor}" stroke-width="1.5" opacity="0.88"></line>
                        <circle cx="60" cy="17" r="4.2" fill="${w.inlayColor}" opacity="0.9"></circle>
                        <line x1="0" y1="7" x2="120" y2="7" stroke="${w.stringColor}" stroke-width="0.9"></line>
                        <line x1="0" y1="13.5" x2="120" y2="13.5" stroke="${w.stringColor}" stroke-width="1.05"></line>
                        <line x1="0" y1="20.5" x2="120" y2="20.5" stroke="${w.stringColor}" stroke-width="1.25"></line>
                        <line x1="0" y1="27" x2="120" y2="27" stroke="${w.stringColor}" stroke-width="1.45"></line>
                      </svg>
                    </div>
                    <div class="plog-wood-name">${info.name}</div>
                    <div class="plog-wood-status ${equipped ? 'is-equipped' : ''}">${statusText}</div>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>

        <!-- Frameless Practice Badges (36 Medallions, Paginated 12/page, Click for 180px Lightbox) -->
        <div class="plog-section">
          <div class="plog-section-head">
            <span class="plog-section-title">${rt.badgesTitle}</span>
            <div class="plog-head-controls">
              <span class="plog-section-meta">${earnedBadgeCount}/${badges.length}</span>
              <div class="plog-pager">
                <button type="button" class="plog-page-btn" data-plog-badge-page="${badgePage - 1}" ${badgePage <= 0 ? 'disabled' : ''} aria-label="${rt.prevPage}">‹</button>
                <span class="plog-page-ind">${badgePage + 1}/${totalBadgePages}</span>
                <button type="button" class="plog-page-btn" data-plog-badge-page="${badgePage + 1}" ${badgePage >= totalBadgePages - 1 ? 'disabled' : ''} aria-label="${rt.nextPage}">›</button>
              </div>
            </div>
          </div>
          <div class="plog-badge-grid">
            ${visibleBadges
              .map((b) => {
                const info = rt.badges[b.id] || { name: b.id, desc: '' };
                return `
                  <button type="button" class="plog-badge-tile ${b.unlocked ? 'is-earned' : 'is-locked'}" data-plog-badge="${b.id}" title="${info.name} · ${info.desc}">
                    <span class="plog-badge-art-wrap">
                      <img class="plog-badge-art" src="${b.image}" alt="${info.name}" loading="lazy" decoding="async" />
                    </span>
                    <span class="plog-badge-name">${info.name}</span>
                    <span class="plog-badge-pill ${b.unlocked ? 'is-spacer' : ''}"${b.unlocked ? ' aria-hidden="true"' : ''}>${b.unlocked ? '&nbsp;' : formatShortProgress(b.progress)}</span>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>

        ${
          previewWood
            ? `<div class="plog-lightbox-backdrop" id="plog-wood-lightbox-backdrop" role="dialog" aria-modal="true" aria-label="${previewWoodInfo.name}">
                <div class="plog-lightbox-card plog-wood-lightbox-card">
                  <button type="button" class="plog-close-btn plog-lightbox-close" id="plog-wood-lightbox-close" aria-label="${t.close}" title="${t.close}">×</button>
                  <div class="plog-wood-preview-head">
                    <h4 class="plog-lightbox-title">${previewWoodInfo.name}</h4>
                    <p class="plog-lightbox-desc">${previewWoodInfo.note}</p>
                  </div>
                  <div class="plog-wood-preview-stage" data-wood="${previewWood.id}">
                    ${previewWoodSvg}
                  </div>
                  <div class="plog-wood-preview-foot">
                    ${
                      previewWoodEquipped
                        ? `<span class="plog-lightbox-status is-earned">✓ ${rt.woodEquipped}</span>`
                        : previewWoodUnlocked
                          ? `<button type="button" class="btn-primary plog-wood-apply-btn" id="plog-wood-apply-btn" data-apply-wood="${previewWood.id}">${rt.woodPreviewApply}</button>`
                          : `<span class="plog-lightbox-status">🔒 ${rt.woodPreviewLocked(formatXpNumber(previewWood.minXp), formatXpNumber(Math.max(0, previewWood.minXp - xp)))}</span>`
                    }
                  </div>
                </div>
              </div>`
            : ''
        }

        ${
          previewBadge
            ? `<div class="plog-lightbox-backdrop" id="plog-lightbox-backdrop" role="dialog" aria-modal="true" aria-label="${previewInfo.name}">
                <div class="plog-lightbox-card">
                  <button type="button" class="plog-close-btn plog-lightbox-close" id="plog-lightbox-close" aria-label="${t.close}" title="${t.close}">×</button>
                  <div class="plog-lightbox-art-wrap ${previewBadge.unlocked ? 'is-earned' : 'is-locked'}">
                    <img class="plog-lightbox-art" src="${previewBadge.image}" alt="${previewInfo.name}" />
                  </div>
                  <h4 class="plog-lightbox-title">${previewInfo.name}</h4>
                  <p class="plog-lightbox-desc">${previewInfo.desc}</p>
                  <span class="plog-lightbox-status ${previewBadge.unlocked ? 'is-earned' : ''}">${previewState}</span>
                </div>
              </div>`
            : ''
        }
      `;
    }

    const logBodyHtml = `
          <!-- Today + Daily Goal Card -->
          <div class="plog-hero-card">
            <div class="plog-hero-top">
              <div class="plog-hero-heading">
                <span class="plog-hero-label">${t.todayLabel}</span>
                <strong class="plog-hero-time" id="plog-today-val">${formatHeroDuration(todaySec, lang)}</strong>
              </div>
              <span class="plog-goal-badge ${goalMet ? 'is-met' : ''}" id="plog-goal-tag">
                ${goalMet ? `✓ ${t.goalMet}` : `${pct}%`}
              </span>
            </div>
            <div class="plog-progress-track">
              <div class="plog-progress-fill ${goalMet ? 'is-met' : ''}" id="plog-goal-fill" style="width:${pct}%"></div>
            </div>
            <div class="plog-goal-row">
              <span class="plog-goal-label">${t.goalPrefix}</span>
              <div class="plog-goal-pills" role="group" aria-label="${t.goalPrefix}">
                ${GOAL_OPTIONS.map(
                  (m) =>
                    `<button type="button" class="plog-goal-pill ${!customGoalOpen && log.goalMinutes === m ? 'is-active' : ''}" data-plog-goal="${m}">${m} ${t.goalUnit}</button>`
                ).join('')}
                ${(() => {
                  const isCustomVal = !GOAL_OPTIONS.includes(log.goalMinutes);
                  const customLbl = isCustomVal
                    ? `${t.goalCustom} (${log.goalMinutes}${lang === 'zh' ? '分' : 'm'})`
                    : t.goalCustom;
                  return `<button type="button" class="plog-goal-pill ${customGoalOpen || isCustomVal ? 'is-active' : ''}" id="plog-goal-custom-btn" aria-expanded="${customGoalOpen}">${customLbl}</button>`;
                })()}
              </div>
            </div>
            ${
              customGoalOpen
                ? `<form class="plog-custom-goal-form" id="plog-custom-goal-form">
                    <input type="number" class="plog-custom-goal-input" id="plog-goal-custom-input" min="${MIN_GOAL_MIN}" max="${MAX_GOAL_MIN}" step="1" inputmode="numeric" value="${log.goalMinutes}" placeholder="${t.goalCustomPlaceholder}" aria-label="${t.goalPrefix}" />
                    <span class="plog-custom-goal-unit">${t.goalUnit}</span>
                    <button type="submit" class="btn-primary btn-sm plog-custom-goal-apply" id="plog-goal-custom-apply">${t.goalCustomApply}</button>
                  </form>`
                : ''
            }
          </div>

          <!-- 3-Column Lifetime Summary -->
          <div class="plog-stats-row">
            <div class="plog-stat-box">
              <span class="plog-stat-label">🔥 ${t.streakLabel}</span>
              <strong class="plog-stat-val">${app.state.progress.streakDays} <small>${app.state.progress.streakDays === 1 ? t.streakDayUnit : t.streakDaysUnit}</small></strong>
            </div>
            <div class="plog-stat-box">
              <span class="plog-stat-label">⏱ ${t.totalTimeLabel}</span>
              <strong class="plog-stat-val" id="plog-total-val">${formatTotalDuration(log.totalSeconds, lang)}</strong>
            </div>
            <div class="plog-stat-box">
              <span class="plog-stat-label">⭐ ${t.totalXpLabel}</span>
              <strong class="plog-stat-val">${app.state.progress.xp}</strong>
            </div>
          </div>

          <!-- Last 7 Days Bar Chart -->
          <div class="plog-section">
            <div class="plog-section-head">
              <span class="plog-section-title">${t.weekTitle}</span>
              <span class="plog-section-meta">${t.weekTotalPrefix} ${formatTotalDuration(weekTotalSec, lang)}</span>
            </div>
            <div class="plog-chart-wrap">
              <div class="plog-goal-line" style="bottom: calc(23px + ${goalLinePct} * 0.01 * 86px)" title="${t.goalPrefix}: ${log.goalMinutes} ${t.goalUnit}"></div>
              <div class="plog-bars">
                ${week
                  .map((d) => {
                    const hPct = d.sec > 0 ? Math.max(8, Math.round((d.sec / maxDaySec) * 100)) : 0;
                    const hit = d.sec >= goalSec;
                    const dayLbl = d.isToday ? t.todayShort : t.weekdays[d.weekdayIdx];
                    const valLbl = d.sec > 0 ? `${hit ? '✓' : ''}${formatCompactDuration(d.sec)}` : '';
                    const segs =
                      d.sec > 0
                        ? TRACKED_TABS.filter((tk) => (d.byTab[tk] || 0) > 0)
                            .map((tk) => {
                              const s = d.byTab[tk];
                              const lbl = fullT.tabs[tk] || tk;
                              return `<span class="plog-bar-seg is-tab-${tk}" style="flex:${s} 0 0" title="${lbl}: ${formatTotalDuration(s, lang)}"></span>`;
                            })
                            .join('')
                        : '';
                    return `
                      <div class="plog-bar-col ${d.isToday ? 'is-today' : ''}">
                        <span class="plog-bar-val ${hit ? 'is-met' : ''}">${valLbl}</span>
                        <div class="plog-bar-slot">
                          ${
                            d.sec > 0
                              ? `<div class="plog-bar-stack" style="height:${hPct}%">${segs || `<span class="plog-bar-seg is-tab-fretboard" style="flex:1 0 0"></span>`}</div>`
                              : `<div class="plog-bar-stack is-empty"></div>`
                          }
                        </div>
                        <span class="plog-bar-day">${dayLbl}</span>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            </div>
          </div>

          <!-- Module Breakdown -->
          <div class="plog-section">
            <div class="plog-section-head">
              <span class="plog-section-title">${t.breakdownTitle}</span>
              <div class="plog-scope-pills" role="group">
                <button type="button" class="plog-scope-btn ${breakdownScope === 'week' ? 'is-active' : ''}" data-plog-scope="week">${t.scopeWeek}</button>
                <button type="button" class="plog-scope-btn ${breakdownScope === 'all' ? 'is-active' : ''}" data-plog-scope="all">${t.scopeAll}</button>
              </div>
            </div>
            ${
              breakdownRows.length
                ? `<div class="plog-breakdown-list">
                    ${breakdownRows
                      .map((r) => {
                        const share = breakdownTotal > 0 ? Math.max(4, Math.round((r.sec / breakdownTotal) * 100)) : 0;
                        const exactPct = breakdownTotal > 0 ? Math.round((r.sec / breakdownTotal) * 100) : 0;
                        return `
                          <div class="plog-mod-row">
                            <div class="plog-mod-meta">
                              <span class="plog-mod-name"><span class="plog-mod-dot is-tab-${r.id}" aria-hidden="true"></span>${r.label}</span>
                              <span class="plog-mod-val">${formatTotalDuration(r.sec, lang)} <small>(${exactPct}%)</small></span>
                            </div>
                            <div class="plog-mod-track">
                              <div class="plog-mod-fill is-tab-${r.id}" style="width:${share}%"></div>
                            </div>
                          </div>
                        `;
                      })
                      .join('')}
                  </div>`
                : `<p class="plog-empty-note">${t.emptyBreakdown}</p>`
            }
          </div>

          <p class="plog-footnote">${t.footerNote}</p>
    `;

    const isRewardsTab = activeModalTab === 'rewards';

    modalEl.innerHTML = `
      <div class="plog-dialog" role="dialog" aria-modal="true" aria-labelledby="plog-title">
        <div class="plog-head">
          <div class="plog-head-left">
            <h3 class="plog-title" id="plog-title">${isRewardsTab ? t.rewards.title : t.title}</h3>
            <span class="plog-date" id="plog-date">${formatTodayHeaderDate(lang, t.weekdays)}</span>
          </div>
          <button type="button" class="plog-close-btn" id="plog-close" aria-label="${t.close}" title="${t.close}">×</button>
        </div>

        <div class="plog-tabbar" role="tablist">
          <button type="button" role="tab" class="plog-tab-btn ${!isRewardsTab ? 'is-active' : ''}" data-plog-tab="log" aria-selected="${!isRewardsTab}">${t.tabLog}</button>
          <button type="button" role="tab" class="plog-tab-btn ${isRewardsTab ? 'is-active' : ''}" data-plog-tab="rewards" aria-selected="${isRewardsTab}">${t.tabRewards}</button>
        </div>

        <div class="plog-body">
          ${isRewardsTab ? renderRewardsBody() : logBodyHtml}
        </div>
      </div>
    `;

    modalEl.querySelector('#plog-close')?.addEventListener('click', closeModal);
    modalEl.querySelectorAll('[data-plog-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.plogTab;
        if (nextTab === 'log' || nextTab === 'rewards') {
          if (nextTab !== activeModalTab) {
            activeModalTab = nextTab;
            customGoalOpen = false;
            previewBadgeId = null;
            previewWoodId = null;
            if (nextTab === 'rewards') {
              woodPage = 0;
            }
            renderModal();
          }
        }
      });
    });
    modalEl.querySelectorAll('[data-plog-wood-page]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = Number(btn.dataset.plogWoodPage);
        if (Number.isFinite(p) && p !== woodPage) {
          woodPage = p;
          previewWoodId = null;
          renderModal();
        }
      });
    });
    modalEl.querySelectorAll('[data-plog-badge-page]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = Number(btn.dataset.plogBadgePage);
        if (Number.isFinite(p) && p !== badgePage) {
          badgePage = p;
          previewBadgeId = null;
          renderModal();
        }
      });
    });
    modalEl.querySelectorAll('[data-plog-wood]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const woodId = btn.dataset.plogWood;
        if (woodId) {
          previewBadgeId = null;
          previewWoodId = woodId;
          renderModal();
        }
      });
    });
    modalEl.querySelector('#plog-wood-apply-btn')?.addEventListener('click', (e) => {
      const woodId = e.currentTarget.dataset.applyWood;
      if (woodId && app.setWood?.(woodId)) {
        previewWoodId = null;
        renderModal();
      }
    });
    modalEl.querySelector('#plog-wood-lightbox-close')?.addEventListener('click', () => {
      previewWoodId = null;
      renderModal();
    });
    modalEl.querySelector('#plog-wood-lightbox-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'plog-wood-lightbox-backdrop') {
        previewWoodId = null;
        renderModal();
      }
    });
    modalEl.querySelectorAll('[data-plog-badge]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextBadge = btn.dataset.plogBadge;
        if (nextBadge) {
          previewWoodId = null;
          previewBadgeId = nextBadge;
          renderModal();
        }
      });
    });
    modalEl.querySelector('#plog-lightbox-close')?.addEventListener('click', () => {
      previewBadgeId = null;
      renderModal();
    });
    modalEl.querySelector('#plog-lightbox-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'plog-lightbox-backdrop') {
        previewBadgeId = null;
        renderModal();
      }
    });
    modalEl.querySelectorAll('[data-plog-goal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextGoal = Number(btn.dataset.plogGoal);
        customGoalOpen = false;
        if (GOAL_OPTIONS.includes(nextGoal)) {
          log.goalMinutes = nextGoal;
          saveLogState(log);
        }
        renderModal();
      });
    });
    modalEl.querySelector('#plog-goal-custom-btn')?.addEventListener('click', () => {
      customGoalOpen = !customGoalOpen;
      renderModal();
      if (customGoalOpen) {
        const inp = modalEl?.querySelector('#plog-goal-custom-input');
        inp?.focus();
        inp?.select();
      }
    });
    modalEl.querySelector('#plog-custom-goal-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = modalEl?.querySelector('#plog-goal-custom-input');
      const raw = Math.round(Number(inp?.value));
      if (!Number.isFinite(raw)) return;
      const clamped = Math.max(MIN_GOAL_MIN, Math.min(MAX_GOAL_MIN, raw));
      log.goalMinutes = clamped;
      customGoalOpen = false;
      saveLogState(log);
      renderModal();
    });
    modalEl.querySelectorAll('[data-plog-scope]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextScope = btn.dataset.plogScope;
        if (nextScope !== breakdownScope) {
          breakdownScope = nextScope;
          renderModal();
        }
      });
    });
  }

  function handleKeydown(e) {
    if (e.key === 'Escape' && modalOpen) {
      if (previewWoodId) {
        previewWoodId = null;
        renderModal();
      } else if (previewBadgeId) {
        previewBadgeId = null;
        renderModal();
      } else {
        closeModal();
      }
    }
  }

  function openModal(initialTab = 'log') {
    lastInteractionAt = 0;
    flushSave();
    activeModalTab = initialTab === 'rewards' ? 'rewards' : 'log';
    woodPage = 0;
    badgePage = 0;
    previewBadgeId = null;
    previewWoodId = null;
    customGoalOpen = false;
    if (!modalEl) {
      modalEl = document.createElement('div');
      modalEl.id = 'practice-log-modal';
      modalEl.className = 'plog-backdrop';
      modalEl.addEventListener('click', (e) => {
        if (e.target === modalEl) closeModal();
      });
      document.body.appendChild(modalEl);
    }
    modalOpen = true;
    renderModal();
    requestAnimationFrame(() => {
      modalEl?.classList.add('is-open');
    });
    document.addEventListener('keydown', handleKeydown);
  }

  function closeModal() {
    if (!modalOpen) return;
    modalOpen = false;
    activeModalTab = 'log';
    woodPage = 0;
    badgePage = 0;
    previewBadgeId = null;
    previewWoodId = null;
    customGoalOpen = false;
    modalEl?.classList.remove('is-open');
    document.removeEventListener('keydown', handleKeydown);
  }

  // Start background 1-second active-time tracker
  const timerId = setInterval(tick, 1000);

  // Flush immediately when leaving tab / closing page
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      flushSave();
      lastTickAt = null;
    } else {
      lastTickAt = Date.now();
    }
  });
  window.addEventListener('pagehide', flushSave);

  function recordWoodUsed(woodId) {
    if (!woodId) return;
    if (!Array.isArray(log.milestones.woodsUsed)) {
      log.milestones.woodsUsed = [DEFAULT_WOOD_ID];
    }
    if (!log.milestones.woodsUsed.includes(woodId)) {
      log.milestones.woodsUsed.push(woodId);
      saveLogState(log);
    }
  }

  return {
    markInteraction,
    recordWoodUsed,
    openModal,
    closeModal,
    isOpen() {
      return modalOpen;
    },
    refreshLanguage() {
      if (modalOpen) renderModal();
    },
    getTodayCompact() {
      return formatCompactDuration(getTodaySeconds());
    },
    getTodaySeconds,
    destroy() {
      clearInterval(timerId);
      flushSave();
      closeModal();
      modalEl?.remove();
    },
  };
}
