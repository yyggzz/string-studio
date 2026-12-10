/**
 * Progression & cosmetic rewards catalog for String Studio (弦律工坊).
 * Purely optional & cosmetic: never gates any core instrument or practice tools.
 */

export const DEFAULT_WOOD_ID = 'classic';
export const DAILY_GOAL_BONUS_XP = 100;
export const XP_PER_ACTIVE_MIN = 10;
export const WOODS_PER_PAGE = 3;
export const BADGES_PER_PAGE = 12;

export const RANKS = [
  { id: 'r1', level: 1, minXp: 0, icon: '🌱' },
  { id: 'r2', level: 2, minXp: 400, icon: '🎵' },
  { id: 'r3', level: 3, minXp: 1200, icon: '🎸' },
  { id: 'r4', level: 4, minXp: 2800, icon: '🥁' },
  { id: 'r5', level: 5, minXp: 5500, icon: '🧭' },
  { id: 'r6', level: 6, minXp: 9500, icon: '🌊' },
  { id: 'r7', level: 7, minXp: 15000, icon: '✨' },
  { id: 'r8', level: 8, minXp: 23000, icon: '🎼' },
  { id: 'r9', level: 9, minXp: 34000, icon: '🌟' },
  { id: 'r10', level: 10, minXp: 48000, icon: '🏆' },
];

export const WOOD_PAGE_KEYS = ['solid', 'classicWood', 'exoticWood'];
export const BADGE_PAGE_KEYS = ['habits', 'craft', 'extras'];

/**
 * 9 Fretboard Finishes (3 pages x 3 items), all XP-unlocked (30-min/day ~3+ month curve):
 * - Page 1: Minimal Solid (Classic Brown, Midnight Slate, Studio Pine)
 * - Page 2: Classic Wood Grain (Indian Rosewood, Vintage Walnut, Red Mahogany)
 * - Page 3: Exotic Wood Grain (Flame Maple, Jet Ebony, Hawaiian Koa)
 */
export const WOOD_SKINS = [
  {
    id: 'classic',
    minXp: 0,
    texture: null,
    swatchBg: '#3b281e',
    inlayColor: '#d4c5b2',
    fretColor: '#b8a99a',
    stringColor: 'rgba(229, 216, 197, 0.84)',
  },
  {
    id: 'midnight',
    minXp: 300,
    texture: null,
    swatchBg: '#232d3b',
    inlayColor: '#dce3ec',
    fretColor: '#98a6b8',
    stringColor: 'rgba(223, 232, 242, 0.84)',
  },
  {
    id: 'pine',
    minXp: 1000,
    texture: null,
    swatchBg: '#1f352e',
    inlayColor: '#e4dac4',
    fretColor: '#a3b3a8',
    stringColor: 'rgba(232, 224, 206, 0.84)',
  },
  {
    id: 'rosewood',
    minXp: 2500,
    texture: './assets/woods/rosewood.webp',
    swatchBg: 'linear-gradient(135deg, #4b3326 0%, #362319 52%, #473023 100%)',
    inlayColor: '#d9cbb8',
    fretColor: '#b9aa9a',
    stringColor: 'rgba(236, 224, 206, 0.82)',
  },
  {
    id: 'walnut',
    minXp: 5500,
    texture: './assets/woods/walnut.webp',
    swatchBg: 'linear-gradient(135deg, #6d492e 0%, #523520 50%, #684429 100%)',
    inlayColor: '#f3e5cf',
    fretColor: '#c9b79f',
    stringColor: 'rgba(246, 234, 214, 0.85)',
  },
  {
    id: 'mahogany',
    minXp: 10000,
    texture: './assets/woods/mahogany.webp',
    swatchBg: 'linear-gradient(135deg, #6d2e24 0%, #512018 52%, #682b21 100%)',
    inlayColor: '#f5e4d6',
    fretColor: '#ccb6a7',
    stringColor: 'rgba(247, 232, 220, 0.84)',
  },
  {
    id: 'maple',
    minXp: 18000,
    texture: './assets/woods/maple.webp',
    swatchBg: 'linear-gradient(135deg, #e3c693 0%, #cfa96e 52%, #dfc08b 100%)',
    inlayColor: '#3a2818',
    fretColor: '#84725a',
    stringColor: 'rgba(62, 47, 33, 0.78)',
  },
  {
    id: 'ebony',
    minXp: 28000,
    texture: './assets/woods/ebony.webp',
    swatchBg: 'linear-gradient(135deg, #2b292e 0%, #19181b 55%, #27252a 100%)',
    inlayColor: '#f3f0e8',
    fretColor: '#a8a29b',
    stringColor: 'rgba(236, 232, 224, 0.84)',
  },
  {
    id: 'koa',
    minXp: 40000,
    texture: './assets/woods/koa.webp',
    swatchBg: 'linear-gradient(135deg, #965c2c 0%, #73421d 48%, #8f5729 100%)',
    inlayColor: '#fbf1dc',
    fretColor: '#d8c5a9',
    stringColor: 'rgba(250, 240, 222, 0.88)',
  },
];

export const SOUNDBOARD_TEXTURE_URL = './assets/woods/spruce_top.webp?v=3';

const WOOD_MAP = new Map(WOOD_SKINS.map((w) => [w.id, w]));

export function getWoodSkin(woodId) {
  return WOOD_MAP.get(woodId) || WOOD_MAP.get(DEFAULT_WOOD_ID);
}

export function getWoodTextureUrl(woodId) {
  return getWoodSkin(woodId).texture || null;
}

export function getSoundboardTextureUrl(woodId) {
  return getWoodSkin(woodId).texture ? SOUNDBOARD_TEXTURE_URL : null;
}

export function getWoodPageIndex(woodId) {
  const idx = WOOD_SKINS.findIndex((w) => w.id === woodId);
  return idx >= 0 ? Math.floor(idx / WOODS_PER_PAGE) : 0;
}

export function formatXpNumber(n) {
  return Math.max(0, Math.floor(Number(n) || 0)).toLocaleString('en-US');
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

export function evaluateBadges({
  xp = 0,
  streakDays = 0,
  bestStreak = 0,
  totalSeconds = 0,
  maxDaySeconds = 0,
  totalByTab = {},
  goalMetDays = 0,
  instrumentSeconds = {},
  bestGameStreak = 0,
  noteEarCorrect = 0,
  chordEarCorrect = 0,
  progEarCorrect = 0,
  chordReadCorrect = 0,
  fretFindCorrect = 0,
  customChordCount = 0,
  woodsUsedCount = 1,
  nightSeconds = 0,
  morningSeconds = 0,
  weekendJam = false,
}) {
  const peakStreak = Math.max(streakDays, bestStreak);
  const fretboardSec = totalByTab.fretboard || 0;
  const metronomeSec = totalByTab.metronome || 0;
  const backingSec = totalByTab.practice || 0;
  const gamesSec = totalByTab.games || 0;
  const tunerSec = totalByTab.tuner || 0;
  const activeTabsCount = ['fretboard', 'metronome', 'practice', 'tuner', 'games'].filter(
    (k) => (totalByTab[k] || 0) >= 600
  ).length;
  const dualCount = ((instrumentSeconds.guitar || 0) >= 3600 ? 1 : 0) + ((instrumentSeconds.ukulele || 0) >= 3600 ? 1 : 0);
  const totalHours = Math.floor(totalSeconds / 3600);
  const maxDayMin = Math.floor(maxDaySeconds / 60);

  return [
    // Page 1 (12)
    {
      id: 'first_note',
      image: './assets/badges/first_note.webp',
      unlocked: xp >= 1 || totalSeconds >= 10,
      progress: null,
    },
    {
      id: 'daily_goal',
      image: './assets/badges/daily_goal.webp',
      unlocked: goalMetDays >= 1,
      progress: null,
    },
    {
      id: 'deep_session',
      image: './assets/badges/deep_session.webp',
      unlocked: maxDaySeconds >= 3600,
      progress: { cur: Math.min(60, maxDayMin), target: 60, unit: 'min' },
    },
    {
      id: 'streak_7',
      image: './assets/badges/streak_7.webp?v=2',
      unlocked: peakStreak >= 7,
      progress: { cur: Math.min(7, peakStreak), target: 7, unit: 'days' },
    },
    {
      id: 'streak_30',
      image: './assets/badges/streak_30.webp?v=2',
      unlocked: peakStreak >= 30,
      progress: { cur: Math.min(30, peakStreak), target: 30, unit: 'days' },
    },
    {
      id: 'streak_100',
      image: './assets/badges/streak_100.webp?v=4',
      unlocked: peakStreak >= 100,
      progress: { cur: Math.min(100, peakStreak), target: 100, unit: 'days' },
    },
    {
      id: 'goal_10',
      image: './assets/badges/goal_10.webp?v=2',
      unlocked: goalMetDays >= 10,
      progress: { cur: Math.min(10, goalMetDays), target: 10, unit: 'days' },
    },
    {
      id: 'goal_30',
      image: './assets/badges/goal_30.webp?v=2',
      unlocked: goalMetDays >= 30,
      progress: { cur: Math.min(30, goalMetDays), target: 30, unit: 'days' },
    },
    {
      id: 'hour_10',
      image: './assets/badges/hour_10.webp',
      unlocked: totalSeconds >= 36000,
      progress: { cur: Math.min(10, totalHours), target: 10, unit: 'hours' },
    },
    {
      id: 'hour_50',
      image: './assets/badges/hour_50.webp?v=5',
      unlocked: totalSeconds >= 180000,
      progress: { cur: Math.min(50, totalHours), target: 50, unit: 'hours' },
    },
    {
      id: 'hour_100',
      image: './assets/badges/hour_100.webp',
      unlocked: totalSeconds >= 360000,
      progress: { cur: Math.min(100, totalHours), target: 100, unit: 'hours' },
    },
    {
      id: 'fret_explorer',
      image: './assets/badges/fret_explorer.webp',
      unlocked: fretboardSec >= 3600,
      progress: { cur: Math.min(60, Math.floor(fretboardSec / 60)), target: 60, unit: 'min' },
    },

    // Page 2 (12)
    {
      id: 'fret_master',
      image: './assets/badges/fret_master.webp',
      unlocked: fretboardSec >= 36000,
      progress: { cur: Math.min(10, Math.floor(fretboardSec / 3600)), target: 10, unit: 'hours' },
    },
    {
      id: 'rhythm_steady',
      image: './assets/badges/rhythm_steady.webp',
      unlocked: metronomeSec >= 3600,
      progress: { cur: Math.min(60, Math.floor(metronomeSec / 60)), target: 60, unit: 'min' },
    },
    {
      id: 'metro_pro',
      image: './assets/badges/metro_pro.webp?v=2',
      unlocked: metronomeSec >= 36000,
      progress: { cur: Math.min(10, Math.floor(metronomeSec / 3600)), target: 10, unit: 'hours' },
    },
    {
      id: 'backing_pro',
      image: './assets/badges/backing_pro.webp?v=4',
      unlocked: backingSec >= 3600,
      progress: { cur: Math.min(60, Math.floor(backingSec / 60)), target: 60, unit: 'min' },
    },
    {
      id: 'backing_master',
      image: './assets/badges/backing_master.webp?v=2',
      unlocked: backingSec >= 36000,
      progress: { cur: Math.min(10, Math.floor(backingSec / 3600)), target: 10, unit: 'hours' },
    },
    {
      id: 'pitch_master',
      image: './assets/badges/pitch_master.webp',
      unlocked: tunerSec >= 1800,
      progress: { cur: Math.min(30, Math.floor(tunerSec / 60)), target: 30, unit: 'min' },
    },
    {
      id: 'chord_crafter',
      image: './assets/badges/chord_crafter.webp',
      unlocked: customChordCount >= 1,
      progress: null,
    },
    {
      id: 'chord_vault',
      image: './assets/badges/chord_vault.webp',
      unlocked: customChordCount >= 5,
      progress: { cur: Math.min(5, customChordCount), target: 5, unit: 'chords' },
    },
    {
      id: 'golden_ear',
      image: './assets/badges/golden_ear.webp?v=3',
      unlocked: gamesSec >= 36000,
      progress: { cur: Math.min(10, Math.floor(gamesSec / 3600)), target: 10, unit: 'hours' },
    },
    {
      id: 'game_streak_10',
      image: './assets/badges/game_streak_10.webp',
      unlocked: bestGameStreak >= 10,
      progress: { cur: Math.min(10, bestGameStreak), target: 10, unit: 'streak' },
    },
    {
      id: 'game_streak_25',
      image: './assets/badges/game_streak_25.webp',
      unlocked: bestGameStreak >= 100,
      progress: { cur: Math.min(100, bestGameStreak), target: 100, unit: 'streak' },
    },
    {
      id: 'pitch_game_ace',
      image: './assets/badges/pitch_game_ace.webp?v=2',
      unlocked: noteEarCorrect >= 100,
      progress: { cur: Math.min(100, noteEarCorrect), target: 100, unit: 'notes' },
    },

    // Page 3 (12)
    {
      id: 'chord_ear_50',
      image: './assets/badges/chord_ear_50.webp?v=2',
      unlocked: chordEarCorrect >= 100,
      progress: { cur: Math.min(100, chordEarCorrect), target: 100, unit: 'notes' },
    },
    {
      id: 'prog_ear_50',
      image: './assets/badges/prog_ear_50.webp?v=2',
      unlocked: progEarCorrect >= 100,
      progress: { cur: Math.min(100, progEarCorrect), target: 100, unit: 'notes' },
    },
    {
      id: 'chord_read_50',
      image: './assets/badges/chord_read_50.webp',
      unlocked: chordReadCorrect >= 100,
      progress: { cur: Math.min(100, chordReadCorrect), target: 100, unit: 'notes' },
    },
    {
      id: 'fret_find_50',
      image: './assets/badges/fret_find_50.webp?v=2',
      unlocked: fretFindCorrect >= 100,
      progress: { cur: Math.min(100, fretFindCorrect), target: 100, unit: 'notes' },
    },
    {
      id: 'all_rounder',
      image: './assets/badges/all_rounder.webp?v=2',
      unlocked: activeTabsCount >= 5,
      progress: { cur: activeTabsCount, target: 5, unit: 'modules' },
    },
    {
      id: 'dual_strings',
      image: './assets/badges/dual_strings.webp',
      unlocked: dualCount >= 2,
      progress: { cur: dualCount, target: 2, unit: 'instruments' },
    },
    {
      id: 'luthier_eye',
      image: './assets/badges/luthier_eye.webp',
      unlocked: woodsUsedCount >= 5,
      progress: { cur: Math.min(5, woodsUsedCount), target: 5, unit: 'skins' },
    },
    {
      id: 'early_bird',
      image: './assets/badges/early_bird.webp?v=2',
      unlocked: morningSeconds >= 600,
      progress: { cur: Math.min(10, Math.floor(morningSeconds / 60)), target: 10, unit: 'min' },
    },
    {
      id: 'night_owl',
      image: './assets/badges/night_owl.webp',
      unlocked: nightSeconds >= 600,
      progress: { cur: Math.min(10, Math.floor(nightSeconds / 60)), target: 10, unit: 'min' },
    },
    {
      id: 'weekend_jam',
      image: './assets/badges/weekend_jam.webp',
      unlocked: Boolean(weekendJam),
      progress: null,
    },
    {
      id: 'xp_5k',
      image: './assets/badges/xp_5k.webp',
      unlocked: xp >= 5000,
      progress: { cur: Math.min(5000, Math.floor(xp)), target: 5000, unit: 'xp' },
    },
    {
      id: 'xp_25k',
      image: './assets/badges/xp_25k.webp',
      unlocked: xp >= 25000,
      progress: { cur: Math.min(25000, Math.floor(xp)), target: 25000, unit: 'xp' },
    },
  ];
}
