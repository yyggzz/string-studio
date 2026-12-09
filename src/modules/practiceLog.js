/**
 * Active Practice Time Tracker & Practice Log Modal (Option A).
 *
 * Smart anti-AFK active tracking:
 * - Hands-free tools (Metronome, Rhythm Trainer, Microphone Tuner): counts continuously while active & tab visible.
 * - Interactive tools (Fretboard, Mini-Games, etc.): counts during a 60-second active window after user interactions.
 * - Background / screen lock: pauses immediately; wall-clock jumps are clamped to <= 2s per tick.
 * - Pure localStorage persistence (retains rolling 90-day daily breakdown + all-time totals).
 */

import {
  DAILY_GOAL_BONUS_XP,
  WOOD_SKINS,
  evaluateBadges,
  getRankInfo,
  isWoodUnlocked,
} from '../data/progression.js';

const PRACTICE_LOG_KEY = 'fretflow_practice_log_v1';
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

export function localDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function loadLogState() {
  const fallback = {
    goalMinutes: DEFAULT_GOAL_MIN,
    totalSeconds: 0,
    totalByTab: emptyTabMap(),
    days: {},
    goalMetCount: 0,
    lastGoalBonusDate: '',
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
    return { goalMinutes: goal, totalSeconds, totalByTab, days, goalMetCount, lastGoalBonusDate };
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
    if (h > 0) return rem > 0 ? `${h} 小时 ${rem} 分钟` : `${h} 小时`;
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
  let modalOpen = false;
  let modalEl = null;
  let activeModalTab = 'log'; // 'log' | 'rewards'
  let selectedBadgeId = null;
  let breakdownScope = 'week'; // 'week' | 'all'
  let customGoalOpen = false;
  let lastCompactStr = '';
  let streakTouchedToday = '';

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

    const today = localDateKey(new Date(now));
    if (!log.days[today]) {
      log.days[today] = { sec: 0, byTab: emptyTabMap() };
    }
    log.days[today].sec += delta;
    log.days[today].byTab[tab] = (log.days[today].byTab[tab] || 0) + delta;
    log.totalSeconds += delta;
    log.totalByTab[tab] = (log.totalByTab[tab] || 0) + delta;
    dirtySeconds += delta;

    // Count a day toward the practice streak once the user reaches 60s of active practice
    if (log.days[today].sec >= 60 && streakTouchedToday !== today) {
      streakTouchedToday = today;
      app.touchStreak?.();
    }

    // Award daily goal completion bonus XP once per calendar day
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
      const currentWood = app.state.wood || 'rosewood';
      const unlockedWoodCount = WOOD_SKINS.filter((w) => isWoodUnlocked(w.id, xp)).length;

      const metAnyDay = Object.values(log.days).some((d) => (d?.sec || 0) >= log.goalMinutes * 60);
      const goalMetDays = Math.max(log.goalMetCount || 0, metAnyDay ? 1 : 0);
      const badges = evaluateBadges({
        xp,
        streakDays: app.state.progress.streakDays || 0,
        totalSeconds: log.totalSeconds || 0,
        totalByTab: log.totalByTab || {},
        goalMetDays,
      });
      const earnedBadgeCount = badges.filter((b) => b.unlocked).length;

      const rankHint = rank.isMax
        ? rt.maxRankHint
        : rt.nextRankHint(rank.xpToNext, rank.next.level, rt.ranks[rank.next.id]);

      const formatBadgeMeta = (b, info) => {
        if (b.unlocked) return `✓ ${rt.badgeEarned}`;
        if (b.progress) {
          const unit =
            b.progress.unit === 'days'
              ? rt.unitDays
              : b.progress.unit === 'min'
                ? rt.unitMin
                : rt.unitModules;
          return `${b.progress.cur}/${b.progress.target}${unit ? ` ${unit}` : ''}`;
        }
        return `🔒 ${rt.badgeLocked}`;
      };

      return `
        <!-- Rank & XP Progress Card -->
        <div class="plog-hero-card plog-rank-card">
          <div class="plog-hero-top">
            <div class="plog-rank-title-wrap">
              <span class="plog-rank-icon" aria-hidden="true">${rank.current.icon}</span>
              <div class="plog-rank-level">${rt.rankPrefix}${rank.current.level} · ${rt.ranks[rank.current.id]}</div>
            </div>
            <span class="plog-xp-pill">⭐ ${xp} XP</span>
          </div>
          <div class="plog-rank-sub">${rankHint}</div>
          <div class="plog-progress-track">
            <div class="plog-progress-fill ${rank.isMax ? 'is-met' : ''}" style="width:${rank.progressPct}%"></div>
          </div>
          <div class="plog-rank-tip">🎁 ${rt.dailyBonusHint}</div>
        </div>

        <!-- Fretboard Wood Skins -->
        <div class="plog-section">
          <div class="plog-section-head">
            <span class="plog-section-title">${rt.woodTitle}</span>
            <span class="plog-section-meta">${rt.woodMeta(unlockedWoodCount, WOOD_SKINS.length)}</span>
          </div>
          <div class="plog-wood-grid">
            ${WOOD_SKINS.map((w) => {
              const unlocked = isWoodUnlocked(w.id, xp);
              const equipped = unlocked && currentWood === w.id;
              const info = rt.woods[w.id] || { name: w.id, note: '' };
              const statusText = equipped
                ? `✓ ${rt.woodEquipped}`
                : unlocked
                  ? rt.woodApply
                  : `🔒 ${rt.woodNeedXp(w.minXp)}`;
              return `
                <button type="button" class="plog-wood-card ${equipped ? 'is-equipped' : ''} ${!unlocked ? 'is-locked' : ''}" data-plog-wood="${w.id}" ${!unlocked ? 'disabled' : ''} aria-pressed="${equipped}" title="${info.name}${info.note ? ` · ${info.note}` : ''}">
                  <div class="plog-wood-swatch" style="background-image:url('${w.texture}'), ${w.swatchBg}" aria-hidden="true">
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
            }).join('')}
          </div>
        </div>

        <!-- Practice Badges -->
        ${(() => {
          const activeBadge =
            badges.find((b) => b.id === selectedBadgeId) ||
            badges.find((b) => !b.unlocked) ||
            badges[badges.length - 1];
          const activeInfo = rt.badges[activeBadge.id] || { name: activeBadge.id, desc: '' };
          const activeState = formatBadgeMeta(activeBadge, activeInfo);
          return `
            <div class="plog-section">
              <div class="plog-section-head">
                <span class="plog-section-title">${rt.badgesTitle}</span>
                <span class="plog-section-meta">${earnedBadgeCount} / ${badges.length}</span>
              </div>
              <div class="plog-badge-grid">
                ${badges
                  .map((b) => {
                    const info = rt.badges[b.id] || { name: b.id, desc: '' };
                    const isSel = b.id === activeBadge.id;
                    const shortPill = b.unlocked
                      ? rt.badgeEarned
                      : b.progress
                        ? `${b.progress.cur}/${b.progress.target}`
                        : '🔒';
                    return `
                      <button type="button" class="plog-badge-tile ${b.unlocked ? 'is-earned' : 'is-locked'} ${isSel ? 'is-selected' : ''}" data-plog-badge="${b.id}" aria-pressed="${isSel}" title="${info.name} · ${info.desc}">
                        <span class="plog-badge-art-wrap">
                          <img class="plog-badge-art" src="${b.image}" alt="${info.name}" loading="lazy" decoding="async" />
                          ${b.unlocked ? '<span class="plog-badge-check" aria-hidden="true">✓</span>' : ''}
                        </span>
                        <span class="plog-badge-name">${info.name}</span>
                        <span class="plog-badge-pill">${shortPill}</span>
                      </button>
                    `;
                  })
                  .join('')}
              </div>
              <div class="plog-badge-detail" id="plog-badge-detail">
                <span class="plog-badge-detail-main"><strong>${activeInfo.name}</strong> · ${activeInfo.desc}</span>
                <span class="plog-badge-detail-state ${activeBadge.unlocked ? 'is-earned' : ''}">${activeState}</span>
              </div>
            </div>
          `;
        })()}
      `;
    }

    const logBodyHtml = `
          <!-- Today + Daily Goal Card -->
          <div class="plog-hero-card">
            <div class="plog-hero-top">
              <div>
                <div class="plog-hero-label">${t.todayLabel}</div>
                <div class="plog-hero-time" id="plog-today-val">${formatHeroDuration(todaySec, lang)}</div>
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
              <div class="plog-goal-line" style="bottom: calc(23px + ${goalLinePct} * 0.01 * 78px)" title="${t.goalPrefix}: ${log.goalMinutes} ${t.goalUnit}"></div>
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
            renderModal();
          }
        }
      });
    });
    modalEl.querySelectorAll('[data-plog-wood]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const woodId = btn.dataset.plogWood;
        if (app.setWood?.(woodId)) {
          renderModal();
        }
      });
    });
    modalEl.querySelectorAll('[data-plog-badge]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextBadge = btn.dataset.plogBadge;
        if (nextBadge && nextBadge !== selectedBadgeId) {
          selectedBadgeId = nextBadge;
          renderModal();
        }
      });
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
      closeModal();
    }
  }

  function openModal() {
    lastInteractionAt = 0;
    flushSave();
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
    selectedBadgeId = null;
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

  return {
    markInteraction,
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
