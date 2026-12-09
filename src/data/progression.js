/**
 * Progression & cosmetic rewards catalog for String Studio (弦律工坊).
 * Purely optional & cosmetic: never gates any core instrument or practice tools.
 */

export const DEFAULT_WOOD_ID = 'rosewood';
export const DAILY_GOAL_BONUS_XP = 30;

export const RANKS = [
  { id: 'r1', level: 1, minXp: 0, icon: '🌱' },
  { id: 'r2', level: 2, minXp: 80, icon: '🎵' },
  { id: 'r3', level: 3, minXp: 250, icon: '🎸' },
  { id: 'r4', level: 4, minXp: 600, icon: '🥁' },
  { id: 'r5', level: 5, minXp: 1400, icon: '🧭' },
  { id: 'r6', level: 6, minXp: 3000, icon: '✨' },
  { id: 'r7', level: 7, minXp: 6000, icon: '🏆' },
];

export const WOOD_SKINS = [
  {
    id: 'rosewood',
    minXp: 0,
    texture: './assets/woods/rosewood.webp',
    swatchBg: 'linear-gradient(135deg, #4b3326 0%, #362319 52%, #473023 100%)',
    inlayColor: '#d9cbb8',
    fretColor: '#b9aa9a',
    stringColor: 'rgba(236, 224, 206, 0.82)',
  },
  {
    id: 'walnut',
    minXp: 50,
    texture: './assets/woods/walnut.webp',
    swatchBg: 'linear-gradient(135deg, #6d492e 0%, #523520 50%, #684429 100%)',
    inlayColor: '#f3e5cf',
    fretColor: '#c9b79f',
    stringColor: 'rgba(246, 234, 214, 0.85)',
  },
  {
    id: 'mahogany',
    minXp: 120,
    texture: './assets/woods/mahogany.webp',
    swatchBg: 'linear-gradient(135deg, #6d2e24 0%, #512018 52%, #682b21 100%)',
    inlayColor: '#f5e4d6',
    fretColor: '#ccb6a7',
    stringColor: 'rgba(247, 232, 220, 0.84)',
  },
  {
    id: 'ebony',
    minXp: 250,
    texture: './assets/woods/ebony.webp',
    swatchBg: 'linear-gradient(135deg, #2b292e 0%, #19181b 55%, #27252a 100%)',
    inlayColor: '#f3f0e8',
    fretColor: '#a8a29b',
    stringColor: 'rgba(236, 232, 224, 0.84)',
  },
  {
    id: 'koa',
    minXp: 500,
    texture: './assets/woods/koa.webp',
    swatchBg: 'linear-gradient(135deg, #965c2c 0%, #73421d 48%, #8f5729 100%)',
    inlayColor: '#fbf1dc',
    fretColor: '#d8c5a9',
    stringColor: 'rgba(250, 240, 222, 0.88)',
  },
  {
    id: 'maple',
    minXp: 1000,
    texture: './assets/woods/maple.webp',
    swatchBg: 'linear-gradient(135deg, #e3c693 0%, #cfa96e 52%, #dfc08b 100%)',
    inlayColor: '#3a2818',
    fretColor: '#84725a',
    stringColor: 'rgba(62, 47, 33, 0.78)',
  },
];

const WOOD_MAP = new Map(WOOD_SKINS.map((w) => [w.id, w]));

export function getWoodTextureUrl(woodId) {
  return (WOOD_MAP.get(woodId) || WOOD_MAP.get(DEFAULT_WOOD_ID)).texture;
}

export function getRankInfo(xp) {
  const val = Math.max(0, Math.floor(Number(xp) || 0));
  let idx = 0;
  for (let i = RANKS.length - 1; i >= 0; i--) {
    if (val >= RANKS[i].minXp) {
      idx = i;
      break;
    }
  }
  const current = RANKS[idx];
  const next = RANKS[idx + 1] || null;
  if (!next) {
    return { current, next: null, progressPct: 100, xpToNext: 0, isMax: true };
  }
  const span = Math.max(1, next.minXp - current.minXp);
  const progressPct = Math.min(100, Math.max(0, Math.round(((val - current.minXp) / span) * 100)));
  return {
    current,
    next,
    progressPct,
    xpToNext: Math.max(0, next.minXp - val),
    isMax: false,
  };
}

export function isWoodUnlocked(woodId, xp) {
  const skin = WOOD_MAP.get(woodId);
  if (!skin) return false;
  return (Number(xp) || 0) >= skin.minXp;
}

export function resolveWoodId(preferredWoodId, xp) {
  if (preferredWoodId && isWoodUnlocked(preferredWoodId, xp)) {
    return preferredWoodId;
  }
  return DEFAULT_WOOD_ID;
}

export function evaluateBadges({ xp = 0, streakDays = 0, totalSeconds = 0, totalByTab = {}, goalMetDays = 0 }) {
  const rhythmSec = (totalByTab.metronome || 0) + (totalByTab.practice || 0);
  const gamesSec = totalByTab.games || 0;
  const activeTabsCount = ['fretboard', 'metronome', 'practice', 'tuner', 'games'].filter(
    (k) => (totalByTab[k] || 0) >= 60
  ).length;

  return [
    {
      id: 'first_note',
      icon: '🎵',
      image: './assets/badges/first_note.webp',
      unlocked: xp >= 1 || totalSeconds >= 10,
      progress: null,
    },
    {
      id: 'daily_goal',
      icon: '🎯',
      image: './assets/badges/daily_goal.webp',
      unlocked: goalMetDays >= 1,
      progress: null,
    },
    {
      id: 'streak_3',
      icon: '🔥',
      image: './assets/badges/streak_3.webp',
      unlocked: streakDays >= 3,
      progress: { cur: Math.min(3, streakDays), target: 3, unit: 'days' },
    },
    {
      id: 'streak_7',
      icon: '🌟',
      image: './assets/badges/streak_7.webp',
      unlocked: streakDays >= 7,
      progress: { cur: Math.min(7, streakDays), target: 7, unit: 'days' },
    },
    {
      id: 'hour_1',
      icon: '⏱',
      image: './assets/badges/hour_1.webp',
      unlocked: totalSeconds >= 3600,
      progress: { cur: Math.min(60, Math.floor(totalSeconds / 60)), target: 60, unit: 'min' },
    },
    {
      id: 'rhythm_steady',
      icon: '🥁',
      image: './assets/badges/rhythm_steady.webp',
      unlocked: rhythmSec >= 1800,
      progress: { cur: Math.min(30, Math.floor(rhythmSec / 60)), target: 30, unit: 'min' },
    },
    {
      id: 'golden_ear',
      icon: '👂',
      image: './assets/badges/golden_ear.webp',
      unlocked: gamesSec >= 1200,
      progress: { cur: Math.min(20, Math.floor(gamesSec / 60)), target: 20, unit: 'min' },
    },
    {
      id: 'all_rounder',
      icon: '🎸',
      image: './assets/badges/all_rounder.webp',
      unlocked: activeTabsCount >= 5,
      progress: { cur: activeTabsCount, target: 5, unit: 'modules' },
    },
  ];
}
