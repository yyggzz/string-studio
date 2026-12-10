/**
 * Tab 5: Ear-Training & Fretboard Mini-Games.
 * 10-question structured rounds with 3 distinct, zero-scroll modes:
 * 1) Ear Chord Quiz (4-choice + play-first guidance + top answer reveal with mini diagram & A/B compare)
 * 2) Chord Chart Quiz (desktop side-by-side chart + 4-choice + instant strum reveal)
 * 3) Fretboard Note Finder (3 tiers: 0–5 any 1 / 0–5 find ALL / 0–12 chromatic + top feedback & deduction tip)
 * Plus visual mistake review (mini chord diagrams & fret coordinates), persistent cross-round streak,
 * per-mode best scores, and zero-backend Wordle copy + Canvas PNG score card export.
 */

import {
  CHORDS,
  NOTE_NAMES,
  findChord,
  getChordName,
  getInstrumentTuning,
  loadSavedCustomChords,
  midiToNoteName,
} from '../data/musicData.js';
import { renderChordBoxSVG, renderHorizontalFretboardSVG } from './chordDiagram.js';

const LEGACY_STATS_KEY = 'fretflow_game_stats_v1';
const GAME_STATS_KEY = 'fretflow_game_stats_v2';
const GAME_CUSTOM_POOL_KEY = 'fretflow_game_custom_pool_v1';
const GAME_CUSTOM_PROG_KEY = 'fretflow_game_custom_prog_v1';
const GAME_CUSTOM_NOTES_KEY = 'fretflow_game_custom_notes_v1';
const SAVED_LOOPS_KEY = 'fretflow_saved_loops_v1';
const DEFAULT_CUSTOM_POOL = {
  guitar: ['C', 'Am', 'F', 'G'],
  ukulele: ['C', 'Am', 'F', 'G'],
};
const DEFAULT_CUSTOM_PROG_POOL = ['c_1564', 'c_1645', 'c_6415', 'c_4536'];
const DEFAULT_CUSTOM_NOTE_POOL = ['C4', 'D4', 'E4', 'F4', 'G4'];
const REF_C_MIDI = 60; // Always anchor Reference C on Middle C4
const ROUND_LENGTH = 10;

// Unified single-note pitch catalog sorted low-to-high (G3..G5):
// - Preset tiers use Middle C4..B4 (12 chromatic pitches)
// - Custom mode extends slightly below (G3..B3 on Guitar / Low-G Uke) and above (C5..E5 or C5..G5 on High-G Uke)
const SINGLE_NOTE_META = [
  // Low extension (Guitar & Low-G Ukulele)
  { id: 'G3', note: 'G', octave: 3, label: 'G', altLabel: '', midi: 55, deg: '5', intervalZh: 'C4 下方纯四度', intervalEn: 'P4 below C4', isSharp: false },
  { id: 'A3', note: 'A', octave: 3, label: 'A', altLabel: '', midi: 57, deg: '6', intervalZh: 'C4 下方小三度', intervalEn: 'm3 below C4', isSharp: false },
  { id: 'B3', note: 'B', octave: 3, label: 'B', altLabel: '', midi: 59, deg: '7', intervalZh: 'C4 下方小二度', intervalEn: 'm2 below C4', isSharp: false },
  // Middle octave core (C4..B4)
  { id: 'C4', note: 'C', octave: 4, label: 'C', altLabel: '', midi: 60, deg: '1', intervalZh: '同度 (基准音)', intervalEn: 'Unison (Root)', isSharp: false },
  { id: 'C#4', note: 'C#', octave: 4, label: 'C♯', altLabel: 'D♭', midi: 61, deg: '♯1', intervalZh: '小二度', intervalEn: 'Minor 2nd', isSharp: true },
  { id: 'D4', note: 'D', octave: 4, label: 'D', altLabel: '', midi: 62, deg: '2', intervalZh: '大二度', intervalEn: 'Major 2nd', isSharp: false },
  { id: 'D#4', note: 'D#', octave: 4, label: 'D♯', altLabel: 'E♭', midi: 63, deg: '♯2', intervalZh: '小三度', intervalEn: 'Minor 3rd', isSharp: true },
  { id: 'E4', note: 'E', octave: 4, label: 'E', altLabel: '', midi: 64, deg: '3', intervalZh: '大三度', intervalEn: 'Major 3rd', isSharp: false },
  { id: 'F4', note: 'F', octave: 4, label: 'F', altLabel: '', midi: 65, deg: '4', intervalZh: '纯四度', intervalEn: 'Perfect 4th', isSharp: false },
  { id: 'F#4', note: 'F#', octave: 4, label: 'F♯', altLabel: 'G♭', midi: 66, deg: '♯4', intervalZh: '增四度 / 三全音', intervalEn: 'Tritone', isSharp: true },
  { id: 'G4', note: 'G', octave: 4, label: 'G', altLabel: '', midi: 67, deg: '5', intervalZh: '纯五度', intervalEn: 'Perfect 5th', isSharp: false },
  { id: 'G#4', note: 'G#', octave: 4, label: 'G♯', altLabel: 'A♭', midi: 68, deg: '♯5', intervalZh: '小六度', intervalEn: 'Minor 6th', isSharp: true },
  { id: 'A4', note: 'A', octave: 4, label: 'A', altLabel: '', midi: 69, deg: '6', intervalZh: '大六度', intervalEn: 'Major 6th', isSharp: false },
  { id: 'A#4', note: 'A#', octave: 4, label: 'A♯', altLabel: 'B♭', midi: 70, deg: '♭7', intervalZh: '小七度', intervalEn: 'Minor 7th', isSharp: true },
  { id: 'B4', note: 'B', octave: 4, label: 'B', altLabel: '', midi: 71, deg: '7', intervalZh: '大七度', intervalEn: 'Major 7th', isSharp: false },
  // High extension (C5..E5 for Guitar / Low-G Uke; C5..G5 for standard High-G Uke)
  { id: 'C5', note: 'C', octave: 5, label: 'C', altLabel: '', midi: 72, deg: '1', intervalZh: '高八度 C5', intervalEn: 'Octave above C4', isSharp: false },
  { id: 'D5', note: 'D', octave: 5, label: 'D', altLabel: '', midi: 74, deg: '2', intervalZh: 'C5 上方大二度', intervalEn: 'M2 above C5', isSharp: false },
  { id: 'E5', note: 'E', octave: 5, label: 'E', altLabel: '', midi: 76, deg: '3', intervalZh: 'C5 上方大三度', intervalEn: 'M3 above C5', isSharp: false },
  { id: 'F5', note: 'F', octave: 5, label: 'F', altLabel: '', midi: 77, deg: '4', intervalZh: 'C5 上方纯四度', intervalEn: 'P4 above C5', isSharp: false },
  { id: 'G5', note: 'G', octave: 5, label: 'G', altLabel: '', midi: 79, deg: '5', intervalZh: 'C5 上方纯五度', intervalEn: 'P5 above C5', isSharp: false },
];

const SINGLE_NOTE_BY_ID = new Map(SINGLE_NOTE_META.map((m) => [m.id, m]));

const NOTE_EAR_TIERS = {
  easy: ['C4', 'D4', 'E4', 'G4', 'A4'],
  medium: ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4'],
  all: ['C4', 'C#4', 'D4', 'D#4', 'E4', 'F4', 'F#4', 'G4', 'G#4', 'A4', 'A#4', 'B4'],
};

function hasLowNoteExtension(inst, lowG) {
  return inst === 'guitar' || (inst === 'ukulele' && Boolean(lowG));
}

function getAvailableCustomNotes(inst, lowG) {
  if (hasLowNoteExtension(inst, lowG)) {
    // Guitar & Low-G Ukulele: G3..B3 + C4..B4 + C5..E5
    return SINGLE_NOTE_META.filter((m) => m.midi >= 55 && m.midi <= 76);
  }
  // Standard High-G Ukulele: C4..B4 + C5..G5
  return SINGLE_NOTE_META.filter((m) => m.midi >= 60 && m.midi <= 79);
}

function normalizePitchId(token) {
  if (typeof token !== 'string') return null;
  if (SINGLE_NOTE_BY_ID.has(token)) return token;
  // Migrate legacy pitch-class names like 'C' or 'F#' -> 'C4' / 'F#4'
  const mid = `${token}4`;
  return SINGLE_NOTE_BY_ID.has(mid) ? mid : null;
}

function loadCustomNotePool() {
  try {
    const raw = localStorage.getItem(GAME_CUSTOM_NOTES_KEY);
    if (!raw) return [...DEFAULT_CUSTOM_NOTE_POOL];
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.pitches)
        ? parsed.pitches
        : Array.isArray(parsed?.notes)
          ? parsed.notes
          : null;
    if (list) {
      const idSet = new Set(list.map(normalizePitchId).filter(Boolean));
      const clean = SINGLE_NOTE_META.map((m) => m.id).filter((id) => idSet.has(id));
      if (clean.length >= 2) return clean;
    }
  } catch {
    // ignore storage errors
  }
  return [...DEFAULT_CUSTOM_NOTE_POOL];
}

function saveCustomNotePool(pitches) {
  try {
    localStorage.setItem(GAME_CUSTOM_NOTES_KEY, JSON.stringify({ pitches }));
  } catch {
    // ignore storage errors
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function loadCustomPools() {
  const fallback = {
    guitar: [...DEFAULT_CUSTOM_POOL.guitar],
    ukulele: [...DEFAULT_CUSTOM_POOL.ukulele],
  };
  try {
    const raw = localStorage.getItem(GAME_CUSTOM_POOL_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    for (const inst of ['guitar', 'ukulele']) {
      const validIds = new Set([...loadSavedCustomChords(inst), ...(CHORDS[inst] || [])].map((c) => c.id));
      if (Array.isArray(parsed?.[inst])) {
        const clean = [...new Set(parsed[inst].filter((id) => validIds.has(id)))];
        if (clean.length >= 2) fallback[inst] = clean;
      }
    }
    return fallback;
  } catch {
    return fallback;
  }
}

function saveCustomPools(pools) {
  try {
    localStorage.setItem(GAME_CUSTOM_POOL_KEY, JSON.stringify(pools));
  } catch {
    // ignore storage errors
  }
}

function loadCustomProgPools() {
  const fallback = {
    guitar: [...DEFAULT_CUSTOM_PROG_POOL],
    ukulele: [...DEFAULT_CUSTOM_PROG_POOL],
  };
  try {
    const raw = localStorage.getItem(GAME_CUSTOM_PROG_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    const builtInIds = PROGRESSION_QUIZ_BANK.map((p) => p.id);
    for (const inst of ['guitar', 'ukulele']) {
      if (Array.isArray(parsed?.[inst])) {
        const validIds = new Set([...builtInIds, ...loadSaved4BarLoopsForInst(inst).map((p) => p.id)]);
        const clean = [...new Set(parsed[inst].filter((id) => typeof id === 'string' && validIds.has(id)))];
        if (clean.length >= 2) fallback[inst] = clean;
      }
    }
    return fallback;
  } catch {
    return fallback;
  }
}

function saveCustomProgPools(pools) {
  try {
    localStorage.setItem(GAME_CUSTOM_PROG_KEY, JSON.stringify(pools));
  } catch {
    // ignore storage errors
  }
}

function loadSaved4BarLoopsForInst(inst) {
  try {
    const raw = localStorage.getItem(SAVED_LOOPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const fallbackDistractors = ['C', 'G', 'Am', 'F', 'Dm', 'Em'];
    return parsed
      .filter((l) => l && l.instrument === inst && Array.isArray(l.chords) && l.chords.length === 4)
      .map((l) => {
        const chords = l.chords.map((cid) => findChord(inst, cid)?.id || 'C');
        const distractors = [...new Set([...chords, ...fallbackDistractors])].slice(0, 6);
        return {
          id: `saved_${l.id}`,
          tier: 'saved',
          isSavedLoop: true,
          key: '',
          chords,
          degrees: ['', '', '', ''],
          nameZh: l.name || chords.join(' - '),
          nameEn: l.name || chords.join(' - '),
          distractors,
        };
      });
  } catch {
    return [];
  }
}

// Monochrome currentColor inline SVGs for crisp contrast on both copper primary and neutral secondary buttons
const ICO_PLAY = `<svg class="btn-svg-ico" viewBox="0 0 16 16" width="12" height="12" fill="currentColor" aria-hidden="true"><path d="M4.2 2.8l8.8 5.2-8.8 5.2V2.8z"></path></svg>`;
const ICO_SPEAKER = `<svg class="btn-svg-ico" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="3.5 7.5 7.5 7.5 11.5 4.2 11.5 15.8 7.5 12.5 3.5 12.5" fill="currentColor" stroke="none"></polygon><path d="M14.2 7.2a3.8 3.8 0 0 1 0 5.6"></path><path d="M16.6 4.8a7 7 0 0 1 0 10.4"></path></svg>`;
const ICO_TARGET = `<svg class="btn-svg-ico" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="10" r="6.8"></circle><circle cx="10" cy="10" r="3.4"></circle><circle cx="10" cy="10" r="1.1" fill="currentColor" stroke="none"></circle></svg>`;
const ICO_NOTES = `<svg class="btn-svg-ico" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 14.5V5.5l8-1.5v9"></path><circle cx="6" cy="14.5" r="2"></circle><circle cx="14" cy="13" r="2"></circle></svg>`;
const ICO_SINGLE_NOTE = `<svg class="btn-svg-ico" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.5 14.2V4.8c1.9.7 3.6 1.8 3.9 3.8"></path><ellipse cx="8.1" cy="14.5" rx="2.5" ry="1.85" transform="rotate(-18 8.1 14.5)"></ellipse></svg>`;
const makeSoftSingleNoteSvg = (gradId, cls, size) => `<svg class="${cls}" viewBox="0 0 32 32" width="${size}" height="${size}" fill="none" aria-hidden="true"><defs><linearGradient id="${gradId}" x1="8" y1="6" x2="23" y2="26" gradientUnits="userSpaceOnUse"><stop offset="0%" style="stop-color:var(--sn-top)"/><stop offset="100%" style="stop-color:var(--sn-bot)"/></linearGradient></defs><path d="M15.8 6.4c.8 0 1.7.4 2.8 1.1 2.2 1.4 4.1 3.4 4.4 6.2.1 1.4-.3 2.7-1.1 3.6-.3.3-.9.1-.8-.4.2-1.3 0-2.6-.8-3.6-.7-.8-1.6-1.4-2.8-1.7v10.5c0 2.1-2.1 3.9-4.7 3.9-2.5 0-4.5-1.5-4.5-3.6s2.1-3.8 4.7-3.8c.8 0 1.6.2 2.2.5V7.1c0-.4.3-.7.6-.7Z" fill="url(#${gradId})"/></svg>`;
const ICO_SINGLE_NOTE_CARD = makeSoftSingleNoteSvg('snCardGrad', 'single-note-card-ico', 19);
const ICO_SINGLE_NOTE_STAGE = makeSoftSingleNoteSvg('snStageGrad', 'single-note-stage-ico', 24);
const ICO_TIMBRE_STRINGS = `<svg class="game-timbre-ico" viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g transform="rotate(45 10 10)"><path d="M8.6 1.8h2.8l-.45 2.4h-1.9z"></path><line x1="10" y1="4.2" x2="10" y2="9.4"></line><path d="M10 9.4C12.3 9.4 13.4 10.8 12.5 12.3c-.3.5-.2.9.6 1.5 1.4 1 1.2 4.3-3.1 4.3s-4.5-3.3-3.1-4.3c.8-.6.9-1 .6-1.5C6.6 10.8 7.7 9.4 10 9.4Z"></path><circle cx="10" cy="13.8" r="1.35" fill="currentColor" stroke="none"></circle></g></svg>`;
const ICO_PIANO = `<svg class="game-timbre-ico" viewBox="0 0 20 20" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="14" height="11" rx="2"></rect><line x1="7.5" y1="4.5" x2="7.5" y2="15.5"></line><line x1="12.5" y1="4.5" x2="12.5" y2="15.5"></line><rect x="6.1" y="4.5" width="2.8" height="6" fill="currentColor" stroke="none"></rect><rect x="11.1" y="4.5" width="2.8" height="6" fill="currentColor" stroke="none"></rect></svg>`;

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

// Curated 4-bar chord progressions (all chord IDs exist in both Guitar & Ukulele libraries)
const PROGRESSION_QUIZ_BANK = [
  // Tier 1: Key of C essentials (6 progressions)
  {
    id: 'c_1564',
    tier: 'easy',
    key: 'C',
    chords: ['C', 'G', 'Am', 'F'],
    degrees: ['I', 'V', 'vi', 'IV'],
    nameZh: '1-5-6-4 万能流行四和弦',
    nameEn: 'I–V–vi–IV Pop Axis',
    distractors: ['C', 'G', 'Am', 'F', 'Dm', 'Em'],
  },
  {
    id: 'c_1645',
    tier: 'easy',
    key: 'C',
    chords: ['C', 'Am', 'F', 'G'],
    degrees: ['I', 'vi', 'IV', 'V'],
    nameZh: '1-6-4-5 经典情歌进行',
    nameEn: 'I–vi–IV–V Classic 50s',
    distractors: ['C', 'G', 'Am', 'F', 'Dm', 'Em'],
  },
  {
    id: 'c_6415',
    tier: 'easy',
    key: 'C',
    chords: ['Am', 'F', 'C', 'G'],
    degrees: ['vi', 'IV', 'I', 'V'],
    nameZh: '6-4-1-5 流行副歌进行',
    nameEn: 'vi–IV–I–V Emotional Chorus',
    distractors: ['C', 'G', 'Am', 'F', 'Dm', 'Em'],
  },
  {
    id: 'c_4536',
    tier: 'easy',
    key: 'C',
    chords: ['F', 'G', 'Em', 'Am'],
    degrees: ['IV', 'V', 'iii', 'vi'],
    nameZh: '4-5-3-6 王道抒情进行',
    nameEn: 'IV–V–iii–vi Royal Road Ballad',
    distractors: ['C', 'G', 'Am', 'F', 'Dm', 'Em'],
  },
  {
    id: 'c_1563',
    tier: 'easy',
    key: 'C',
    chords: ['C', 'G', 'Am', 'Em'],
    degrees: ['I', 'V', 'vi', 'iii'],
    nameZh: '1-5-6-3 卡农经典前半段',
    nameEn: 'I–V–vi–iii Canon Opening',
    distractors: ['C', 'G', 'Am', 'F', 'Dm', 'Em'],
  },
  {
    id: 'c_2516',
    tier: 'easy',
    key: 'C',
    chords: ['Dm', 'G', 'C', 'Am'],
    degrees: ['ii', 'V', 'I', 'vi'],
    nameZh: '2-5-1-6 温暖民谣循环',
    nameEn: 'ii–V–I–vi Warm Folk Turnaround',
    distractors: ['C', 'G', 'Am', 'F', 'Dm', 'Em'],
  },
  // Tier 2: Common C & G Keys (+6 progressions)
  {
    id: 'g_1564',
    tier: 'medium',
    key: 'G',
    chords: ['G', 'D', 'Em', 'C'],
    degrees: ['I', 'V', 'vi', 'IV'],
    nameZh: 'G 调 1-5-6-4 流行民谣',
    nameEn: 'Key of G · I–V–vi–IV Pop',
    distractors: ['G', 'D', 'Em', 'C', 'Am', 'Bm'],
  },
  {
    id: 'g_1645',
    tier: 'medium',
    key: 'G',
    chords: ['G', 'Em', 'C', 'D'],
    degrees: ['I', 'vi', 'IV', 'V'],
    nameZh: 'G 调 1-6-4-5 复古弹唱',
    nameEn: 'Key of G · I–vi–IV–V Classic',
    distractors: ['G', 'D', 'Em', 'C', 'Am', 'Bm'],
  },
  {
    id: 'g_6415',
    tier: 'medium',
    key: 'G',
    chords: ['Em', 'C', 'G', 'D'],
    degrees: ['vi', 'IV', 'I', 'V'],
    nameZh: 'G 调 6-4-1-5 摇滚副歌',
    nameEn: 'Key of G · vi–IV–I–V Anthem',
    distractors: ['G', 'D', 'Em', 'C', 'Am', 'Bm'],
  },
  {
    id: 'c_1451',
    tier: 'medium',
    key: 'C',
    chords: ['C', 'F', 'G', 'C'],
    degrees: ['I', 'IV', 'V', 'I'],
    nameZh: '1-4-5-1 经典正格终止',
    nameEn: 'I–IV–V–I Authentic Cadence',
    distractors: ['C', 'F', 'G', 'Am', 'Dm', 'Em'],
  },
  {
    id: 'g_1451',
    tier: 'medium',
    key: 'G',
    chords: ['G', 'C', 'D', 'G'],
    degrees: ['I', 'IV', 'V', 'I'],
    nameZh: 'G 调 1-4-5-1 乡村民谣',
    nameEn: 'Key of G · I–IV–V–I Folk',
    distractors: ['G', 'C', 'D', 'Em', 'Am', 'D7'],
  },
  {
    id: 'c_6251',
    tier: 'medium',
    key: 'C',
    chords: ['Am', 'Dm', 'G', 'C'],
    degrees: ['vi', 'ii', 'V', 'I'],
    nameZh: '6-2-5-1 五度圈顺滑下行',
    nameEn: 'vi–ii–V–I Circle Progression',
    distractors: ['C', 'G', 'Am', 'F', 'Dm', 'Em'],
  },
  // Tier 3: Color, 7th & D-Key Progressions (+6 progressions)
  {
    id: 'c_11745',
    tier: 'all',
    key: 'C',
    chords: ['C', 'G7', 'Am', 'F'],
    degrees: ['I', 'V7', 'vi', 'IV'],
    nameZh: '1-5₇-6-4 属七推进感',
    nameEn: 'I–V7–vi–IV Dominant Pull',
    distractors: ['C', 'G', 'G7', 'Am', 'F', 'Dm'],
  },
  {
    id: 'c_2571m7',
    tier: 'all',
    key: 'C',
    chords: ['Dm', 'G7', 'C', 'Cmaj7'],
    degrees: ['ii', 'V7', 'I', 'Imaj7'],
    nameZh: '2-5₇-1-1maj7 复古爵士抒情',
    nameEn: 'ii–V7–I–Imaj7 Lush Jazz Ballad',
    distractors: ['Dm', 'G7', 'C', 'Cmaj7', 'Am7', 'F'],
  },
  {
    id: 'am_andalusian',
    tier: 'all',
    key: 'Am',
    chords: ['Am', 'G', 'F', 'E7'],
    degrees: ['i', 'VII', 'VI', 'V7'],
    nameZh: '6-5-4-3₇ 小调安达卢西亚下行',
    nameEn: 'i–VII–VI–V7 Andalusian Descent',
    distractors: ['Am', 'G', 'F', 'E7', 'Dm', 'C'],
  },
  {
    id: 'd_1564',
    tier: 'all',
    key: 'D',
    chords: ['D', 'A', 'Bm', 'G'],
    degrees: ['I', 'V', 'vi', 'IV'],
    nameZh: 'D 调 1-5-6-4 明亮流行',
    nameEn: 'Key of D · I–V–vi–IV Bright Pop',
    distractors: ['D', 'A', 'Bm', 'G', 'A7', 'Em'],
  },
  {
    id: 'c_4573m6m',
    tier: 'all',
    key: 'C',
    chords: ['F', 'G7', 'Em7', 'Am7'],
    degrees: ['IV', 'V7', 'iii7', 'vi7'],
    nameZh: '4-5₇-3m7-6m7 现代温柔七和弦',
    nameEn: 'IV–V7–iii7–vi7 Smooth 7th Ballad',
    distractors: ['F', 'G7', 'Em7', 'Am7', 'Cmaj7', 'Dm'],
  },
  {
    id: 'g_15657',
    tier: 'all',
    key: 'G',
    chords: ['G', 'D', 'Em', 'D7'],
    degrees: ['I', 'V', 'vi', 'V7'],
    nameZh: 'G 调 1-5-6-5₇ 属七回旋',
    nameEn: 'Key of G · I–V–vi–V7 Turnaround',
    distractors: ['G', 'D', 'Em', 'D7', 'C', 'Am'],
  },
];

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
        noteEarCorrect: Math.max(0, Math.floor(Number(parsed.noteEarCorrect) || 0)),
        chordReadCorrect: Math.max(0, Math.floor(Number(parsed.chordReadCorrect) || 0)),
        fretFindCorrect: Math.max(0, Math.floor(Number(parsed.fretFindCorrect) || 0)),
        currentEarStreak: Math.max(0, Math.floor(Number(parsed.currentEarStreak) || 0)),
        bestEarStreak: Math.max(0, Math.floor(Number(parsed.bestEarStreak) || 0)),
        currentProgStreak: Math.max(0, Math.floor(Number(parsed.currentProgStreak) || 0)),
        bestProgStreak: Math.max(0, Math.floor(Number(parsed.bestProgStreak) || 0)),
        bestByMode: parsed.bestByMode && typeof parsed.bestByMode === 'object' ? parsed.bestByMode : {},
      };
    }
    const legacyBest = Number(localStorage.getItem(LEGACY_STATS_KEY) || 0);
    return {
      currentStreak: 0,
      bestStreak: legacyBest,
      noteEarCorrect: 0,
      chordReadCorrect: 0,
      fretFindCorrect: 0,
      currentEarStreak: 0,
      bestEarStreak: 0,
      currentProgStreak: 0,
      bestProgStreak: 0,
      bestByMode: {},
    };
  } catch {
    return {
      currentStreak: 0,
      bestStreak: 0,
      noteEarCorrect: 0,
      chordReadCorrect: 0,
      fretFindCorrect: 0,
      currentEarStreak: 0,
      bestEarStreak: 0,
      currentProgStreak: 0,
      bestProgStreak: 0,
      bestByMode: {},
    };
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
  let mode = 'noteEar'; // 'noteEar' | 'ear' | 'progression' | 'chordRead' | 'fretFind'
  let noteTier = 'easy'; // 'easy' (5) | 'medium' (7) | 'all' (12) | 'custom'
  let poolSize = 'easy'; // 'easy' (4) | 'medium' (8) | 'all' | 'custom'
  let progTier = 'easy'; // 'easy' (Key C) | 'medium' (C & G) | 'all' (All + 7ths) | 'custom'
  let fretTier = 'easy5'; // 'easy5' | 'all5' | 'all12'
  let quizTimbre = 'instrument'; // 'instrument' (Guitar/Ukulele) | 'piano' (Acoustic Piano)

  const stats = loadGameStats();
  let customNotePool = loadCustomNotePool();
  let customNoteDraft = null; // Array<string> of pitch IDs while editing inside the custom note drawer
  let lastNoteEnvKey = `${app.state.instrument}:${app.state.lowG ? 1 : 0}`;
  const customPoolsByInst = loadCustomPools();
  let customPoolDraft = null; // Array<string> while user is editing inside the custom chord drawer
  const customProgPoolsByInst = loadCustomProgPools();
  let customProgDraft = null; // Array<string> while user is editing inside the custom progression drawer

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
  let sameTargetRun = 0;
  let hasPlayed = false;
  let answered = false;
  let lastResult = null;
  let saveCardFeedback = false;
  let shareModalDataUrl = null;
  let savedFretScrollRatio = 0;
  let poolDrawerOpen = false;

  // Progression playback timer tracking (cleanly cancelled on stop/next/switch)
  let progTimers = [];
  let isPlayingProg = false;
  let activeHost = null;

  function usePianoTimbre() {
    return (mode === 'noteEar' || mode === 'ear' || mode === 'progression') && quizTimbre === 'piano';
  }

  function playSingleNoteAudio(midi, inst) {
    stopPlayback();
    if (usePianoTimbre()) {
      app.synth.playPianoNote(midi, 0, 1.55, 0.88);
    } else {
      app.synth.playNoteMidi(midi, inst, 0, 0.92);
    }
  }

  function formatNoteDisplay(m, showOctave) {
    return showOctave ? `${m.label}${m.octave}` : m.label;
  }

  function formatNoteSubLabel(m, showOctave, t) {
    const base = m.isSharp ? m.altLabel : m.deg;
    if (!showOctave) return base;
    const reg = m.octave < 4 ? t.noteRegLow : m.octave > 4 ? t.noteRegHigh : t.noteRegMid;
    return `${reg} ${base}`;
  }

  function playQuizChord(chord, inst, { strumMode = 'down' } = {}) {
    if (!chord) return;
    if (usePianoTimbre()) {
      app.synth.playPianoChord(chord, inst, { mode: strumMode, lowG: app.state.lowG });
    } else {
      app.synth.strumChord(chord, inst, { mode: strumMode, lowG: app.state.lowG });
    }
  }

  function stopPlayback() {
    progTimers.forEach((id) => clearTimeout(id));
    progTimers = [];
    isPlayingProg = false;
    if (activeHost) {
      activeHost.querySelectorAll('[data-prog-step]').forEach((el) => el.classList.remove('is-playing'));
      const playBtn = activeHost.querySelector('#game-play-prog');
      if (playBtn) {
        const t = app.t().games;
        playBtn.classList.remove('is-playing');
        playBtn.innerHTML = hasPlayed ? `${ICO_SPEAKER} ${t.replayProg}` : `${ICO_PLAY} ${t.playProg}`;
      }
    }
  }

  function resolveChordById(inst, chordId) {
    return findChord(inst, chordId);
  }

  function playProgressionSequence(chordIds, container, { highlightSteps = true } = {}) {
    stopPlayback();
    const inst = app.state.instrument;
    const stepMs = 820;
    isPlayingProg = true;

    const host = container || activeHost;
    if (highlightSteps && host) {
      const playBtn = host.querySelector('#game-play-prog');
      if (playBtn) {
        playBtn.classList.remove('is-pulse');
        playBtn.classList.add('is-playing');
        playBtn.innerHTML = `${ICO_SPEAKER} ${app.t().games.playingProg}`;
      }
    }

    chordIds.forEach((cid, idx) => {
      const tid = setTimeout(() => {
        const chord = resolveChordById(inst, cid);
        if (chord) {
          playQuizChord(chord, inst, { strumMode: 'down' });
        }
        if (highlightSteps && host) {
          host.querySelectorAll('[data-prog-step]').forEach((el) => {
            el.classList.toggle('is-playing', Number(el.dataset.progStep) === idx);
          });
        }
      }, idx * stepMs);
      progTimers.push(tid);
    });

    const endTid = setTimeout(() => {
      isPlayingProg = false;
      progTimers = [];
      if (highlightSteps && host) {
        host.querySelectorAll('[data-prog-step]').forEach((el) => el.classList.remove('is-playing'));
        const playBtn = host.querySelector('#game-play-prog');
        if (playBtn) {
          playBtn.classList.remove('is-playing');
          playBtn.innerHTML = `${ICO_SPEAKER} ${app.t().games.replayProg}`;
        }
      }
    }, chordIds.length * stepMs + 120);
    progTimers.push(endTid);
  }

  function getFretRange() {
    return fretTier === 'all12' ? 12 : 5;
  }

  function isFindAllTier() {
    return fretTier === 'all5' || fretTier === 'all12';
  }

  function getAllSelectableChords(inst = app.state.instrument) {
    return [...loadSavedCustomChords(inst), ...(CHORDS[inst] || [])];
  }

  function getCustomPoolIds(inst) {
    const all = getAllSelectableChords(inst);
    const validIds = new Set(all.map((c) => c.id));
    const saved = (customPoolsByInst[inst] || []).filter((id) => validIds.has(id));
    if (saved.length >= 2) return saved;
    const fallback = (DEFAULT_CUSTOM_POOL[inst] || []).filter((id) => validIds.has(id));
    return fallback.length >= 2 ? fallback : (CHORDS[inst] || []).slice(0, 4).map((c) => c.id);
  }

  function getChordPool() {
    const inst = app.state.instrument;
    const all = CHORDS[inst] || [];
    if (poolSize === 'all') return all;
    if (poolSize === 'custom') {
      const selectable = getAllSelectableChords(inst);
      const byId = new Map(selectable.map((c) => [c.id, c]));
      const picked = getCustomPoolIds(inst).map((id) => byId.get(id)).filter(Boolean);
      if (picked.length >= 2) return picked;
    }
    const ids = CURATED_POOLS[inst]?.[poolSize];
    if (ids?.length) {
      const byId = new Map(all.map((c) => [c.id, c]));
      const picked = ids.map((id) => byId.get(id)).filter(Boolean);
      if (picked.length >= 4) return picked;
    }
    return poolSize === 'easy' ? all.slice(0, 4) : all.slice(0, Math.min(8, all.length));
  }

  function getAllAvailableProgressions(inst = app.state.instrument) {
    return [...loadSaved4BarLoopsForInst(inst), ...PROGRESSION_QUIZ_BANK];
  }

  function getCustomProgIds(inst = app.state.instrument) {
    const all = getAllAvailableProgressions(inst);
    const validIds = new Set(all.map((p) => p.id));
    const saved = (customProgPoolsByInst[inst] || []).filter((id) => validIds.has(id));
    if (saved.length >= 2) return saved;
    return [...DEFAULT_CUSTOM_PROG_POOL];
  }

  function getProgressionPool() {
    if (progTier === 'easy') return PROGRESSION_QUIZ_BANK.filter((p) => p.tier === 'easy');
    if (progTier === 'medium') return PROGRESSION_QUIZ_BANK.filter((p) => p.tier === 'easy' || p.tier === 'medium');
    if (progTier === 'custom') {
      const inst = app.state.instrument;
      const all = getAllAvailableProgressions(inst);
      const byId = new Map(all.map((p) => [p.id, p]));
      const picked = getCustomProgIds(inst).map((id) => byId.get(id)).filter(Boolean);
      if (picked.length >= 2) return picked;
    }
    return PROGRESSION_QUIZ_BANK;
  }

  function getCustomNotePoolIds() {
    const avail = getAvailableCustomNotes(app.state.instrument, app.state.lowG);
    const clean = avail.map((m) => m.id).filter((id) => customNotePool.includes(id));
    return clean.length >= 2 ? clean : [...DEFAULT_CUSTOM_NOTE_POOL];
  }

  function getNoteEarPool() {
    const ids = noteTier === 'custom' ? getCustomNotePoolIds() : NOTE_EAR_TIERS[noteTier] || NOTE_EAR_TIERS.easy;
    return ids.map((id) => SINGLE_NOTE_BY_ID.get(id)).filter(Boolean);
  }

  function getPoolPreviewText(t, lang) {
    if (mode === 'noteEar') {
      if (noteTier === 'custom') {
        const list = getNoteEarPool();
        const hasExt = list.some((m) => m.octave !== 4);
        if (hasExt && list.length > 8) {
          const from = formatNoteDisplay(list[0], true);
          const to = formatNoteDisplay(list[list.length - 1], true);
          return `${t.poolPreviewPrefix}${t.noteCustomRangeSummary
            .replace('{n}', String(list.length))
            .replace('{from}', from)
            .replace('{to}', to)}`;
        }
        return `${t.poolPreviewPrefix}${list
          .map((m) =>
            hasExt ? formatNoteDisplay(m, true) : m.isSharp ? m.label : `${m.label} (${m.deg})`
          )
          .join(' · ')}`;
      }
      const desc =
        noteTier === 'all'
          ? t.noteAllPreview
          : noteTier === 'medium'
            ? t.noteMediumPreview
            : t.noteEasyPreview;
      return `${t.poolPreviewPrefix}${desc}`;
    }
    if (mode === 'fretFind') {
      const desc =
        fretTier === 'all5'
          ? t.rangeAll5Preview
          : fretTier === 'all12'
            ? t.rangeAll12Preview
            : t.rangeEasyPreview;
      return `${t.poolPreviewPrefix}${desc}`;
    }
    if (mode === 'progression') {
      if (progTier === 'custom') {
        const picked = getProgressionPool();
        const names = picked.slice(0, 3).map((p) => (lang === 'zh' ? p.nameZh : p.nameEn));
        const suffix = picked.length > 3 ? ` · ${t.progCustomPreview.replace('{n}', String(picked.length))}` : '';
        return `${t.poolPreviewPrefix}${escapeHtml(names.join(' / '))}${suffix}`;
      }
      const desc =
        progTier === 'all'
          ? t.progAllPreview
          : progTier === 'medium'
            ? t.progMediumPreview
            : t.progEasyPreview;
      return `${t.poolPreviewPrefix}${desc}`;
    }
    const pool = getChordPool();
    if (poolSize === 'all') {
      return `${t.poolPreviewPrefix}${t.poolAllSummary.replace('{n}', String(pool.length))}`;
    }
    return `${t.poolPreviewPrefix}${escapeHtml(pool.map((c) => getChordName(c, lang)).join(' · '))}`;
  }

  function getModeLabel(m, t) {
    if (m === 'noteEar') return t.modeNoteEar;
    if (m === 'ear') return t.modeEar;
    if (m === 'progression') return t.modeProg;
    if (m === 'chordRead') return t.modeChordRead;
    return t.modeFretFind;
  }

  function getDiffLabel(t) {
    if (mode === 'noteEar') {
      if (noteTier === 'medium') return t.noteMedium;
      if (noteTier === 'all') return t.noteAll;
      if (noteTier === 'custom') return `${t.noteCustom} (${getNoteEarPool().length})`;
      return t.noteEasy;
    }
    if (mode === 'fretFind') {
      if (fretTier === 'all5') return t.rangeAll5;
      if (fretTier === 'all12') return t.rangeAll12;
      return t.rangeEasy;
    }
    if (mode === 'progression') {
      if (progTier === 'medium') return t.progMedium;
      if (progTier === 'all') return t.progAll;
      if (progTier === 'custom') return `${t.progCustom} (${getProgressionPool().length})`;
      return t.progEasy;
    }
    if (poolSize === 'easy') return t.poolEasy;
    if (poolSize === 'medium') return t.poolMedium;
    if (poolSize === 'custom') return `${t.poolCustom} (${getChordPool().length})`;
    return t.poolAll;
  }

  function getRankTitle(pct, t) {
    const isHard =
      mode === 'noteEar'
        ? noteTier === 'all'
        : mode === 'fretFind'
          ? fretTier !== 'easy5'
          : mode === 'progression'
            ? progTier === 'all'
            : poolSize === 'all';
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
    // In custom mode (e.g. 2-chord F vs G or 3-chord C/F/G drill), stay strictly inside the user's picked pool
    const candidates = pool.length >= 2 ? pool : fallback;
    const maxOthers = Math.min(3, Math.max(1, candidates.length - 1));
    const others = shuffle(candidates.filter((c) => c.id !== target.id)).slice(0, maxOthers);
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
    stopPlayback();
    reviewQueue = drillMistakes && drillMistakes.length ? [...drillMistakes] : null;
    roundTotal = reviewQueue ? reviewQueue.length : ROUND_LENGTH;
    roundIndex = 0;
    roundResults = [];
    roundComplete = false;
    roundMistakes = [];
    lastTargetKey = null;
    sameTargetRun = 0;
    saveCardFeedback = false;
    shareModalDataUrl = null;
    prepareQuestion(autoPlay);
  }

  function prepareQuestion(autoPlay = false) {
    stopPlayback();
    answered = false;
    lastResult = null;
    hasPlayed = false;
    savedFretScrollRatio = 0;

    const inst = app.state.instrument;
    const lowG = app.state.lowG;

    if (mode === 'noteEar') {
      const pool = getNoteEarPool();
      let target;
      if (reviewQueue && reviewQueue[roundIndex]?.noteMeta) {
        target = reviewQueue[roundIndex].noteMeta;
      } else if (pool.length === 2) {
        const candidates = sameTargetRun >= 3 ? pool.filter((m) => m.id !== lastTargetKey) : pool;
        target = candidates[Math.floor(Math.random() * candidates.length)];
      } else {
        const filtered = pool.length > 1 ? pool.filter((m) => m.id !== lastTargetKey) : pool;
        target = filtered[Math.floor(Math.random() * filtered.length)];
      }
      const choices = pool.some((m) => m.id === target.id)
        ? pool
        : [...pool, target].sort((a, b) => a.midi - b.midi);
      const showOctave = choices.some((m) => m.octave !== 4);
      sameTargetRun = target.id === lastTargetKey ? sameTargetRun + 1 : 1;
      lastTargetKey = target.id;
      currentQuestion = {
        type: 'noteEar',
        target,
        showOctave,
        choices,
        chosenId: null,
        chosenMeta: null,
      };
      if (autoPlay) {
        hasPlayed = true;
        playSingleNoteAudio(target.midi, inst);
      }
    } else if (mode === 'ear' || mode === 'chordRead') {
      const pool = getChordPool();
      let target;
      if (reviewQueue && reviewQueue[roundIndex]?.chord) {
        target = reviewQueue[roundIndex].chord;
      } else if (pool.length === 2) {
        // Keep 2-chord blind drills genuinely unpredictable (allow repeats, cap identical streak at 3)
        const candidates = sameTargetRun >= 3 ? pool.filter((c) => c.id !== lastTargetKey) : pool;
        target = candidates[Math.floor(Math.random() * candidates.length)];
      } else {
        const filtered = pool.length > 1 ? pool.filter((c) => c.id !== lastTargetKey) : pool;
        target = filtered[Math.floor(Math.random() * filtered.length)];
      }
      sameTargetRun = target.id === lastTargetKey ? sameTargetRun + 1 : 1;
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
        playQuizChord(target, inst, { strumMode: 'down' });
      }
    } else if (mode === 'progression') {
      const bank = getProgressionPool();
      let prog;
      let blankIdx;
      if (reviewQueue && reviewQueue[roundIndex]?.prog) {
        prog = reviewQueue[roundIndex].prog;
        blankIdx = reviewQueue[roundIndex].blankIdx;
      } else if (bank.length === 2) {
        // Keep 2-progression drills genuinely unpredictable (allow repeats, cap identical streak at 3)
        const candidates = sameTargetRun >= 3 ? bank.filter((p) => p.id !== lastTargetKey) : bank;
        prog = candidates[Math.floor(Math.random() * candidates.length)];
        blankIdx = 1 + Math.floor(Math.random() * 3);
      } else {
        const filtered = bank.length > 1 ? bank.filter((p) => p.id !== lastTargetKey) : bank;
        prog = filtered[Math.floor(Math.random() * filtered.length)];
        // Hide bar 2, 3, or 4 (indices 1..3) so bar 1 always anchors the key center for the ear
        blankIdx = 1 + Math.floor(Math.random() * 3);
      }
      sameTargetRun = prog.id === lastTargetKey ? sameTargetRun + 1 : 1;
      lastTargetKey = prog.id;

      const allChords = CHORDS[inst] || [];
      const chords = prog.chords.map((cid) => findChord(inst, cid));
      const target = chords[blankIdx];
      const diatonicPool = prog.distractors
        .map((cid) => findChord(inst, cid))
        .filter((c, idx, arr) => c && arr.findIndex((x) => x.id === c.id) === idx);
      const choices = buildChordChoices(target, diatonicPool.length >= 4 ? diatonicPool : allChords);

      currentQuestion = {
        type: 'progression',
        prog,
        chords,
        blankIdx,
        target,
        choices,
        chosenId: null,
        chosenChord: null,
      };
      if (autoPlay) {
        hasPlayed = true;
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
      if (mode === 'noteEar') {
        stats.noteEarCorrect = (stats.noteEarCorrect || 0) + 1;
      } else if (mode === 'chordRead') {
        stats.chordReadCorrect = (stats.chordReadCorrect || 0) + 1;
      } else if (mode === 'fretFind') {
        stats.fretFindCorrect = (stats.fretFindCorrect || 0) + 1;
      } else if (mode === 'ear') {
        stats.currentEarStreak = (stats.currentEarStreak || 0) + 1;
        if (stats.currentEarStreak > (stats.bestEarStreak || 0)) {
          stats.bestEarStreak = stats.currentEarStreak;
        }
      } else if (mode === 'progression') {
        stats.currentProgStreak = (stats.currentProgStreak || 0) + 1;
        if (stats.currentProgStreak > (stats.bestProgStreak || 0)) {
          stats.bestProgStreak = stats.currentProgStreak;
        }
      }
      saveGameStats(stats);
      app.recordPractice(1);
    } else {
      stats.currentStreak = 0;
      if (mode === 'ear') {
        stats.currentEarStreak = 0;
      } else if (mode === 'progression') {
        stats.currentProgStreak = 0;
      }
      saveGameStats(stats);
    }
  }

  function submitChordAnswer(chosenId, container) {
    if (answered || !currentQuestion?.target) return;
    stopPlayback();
    answered = true;
    const target = currentQuestion.target;
    const chosenChord = currentQuestion.choices.find((c) => c.id === chosenId) || null;
    currentQuestion.chosenId = chosenId;
    currentQuestion.chosenChord = chosenChord;

    const isCorrect = chosenId === target.id;
    roundResults.push(isCorrect ? 'ok' : 'err');
    applyOutcomeStats(isCorrect);

    if (!isCorrect) {
      if (mode === 'progression') {
        recordMistake({
          key: `${currentQuestion.prog.id}:${currentQuestion.blankIdx}`,
          kind: 'progression',
          prog: currentQuestion.prog,
          blankIdx: currentQuestion.blankIdx,
          chord: target,
          chosenChord,
        });
      } else {
        recordMistake({ key: target.id, kind: 'chord', chord: target, chosenChord });
      }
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

  function submitNoteEarAnswer(chosenId, container) {
    if (answered || !currentQuestion?.target) return;
    stopPlayback();
    answered = true;
    const target = currentQuestion.target;
    const chosenMeta = SINGLE_NOTE_BY_ID.get(chosenId) || null;
    currentQuestion.chosenId = chosenId;
    currentQuestion.chosenMeta = chosenMeta;

    const isCorrect = chosenId === target.id;
    roundResults.push(isCorrect ? 'ok' : 'err');
    applyOutcomeStats(isCorrect);

    if (!isCorrect) {
      recordMistake({
        key: target.id,
        kind: 'noteEar',
        noteMeta: target,
        showOctave: Boolean(currentQuestion.showOctave),
        chosenMeta,
      });
    }

    const t = app.t().games;
    const dispLabel = formatNoteDisplay(target, currentQuestion.showOctave);
    const subLabel = formatNoteSubLabel(target, currentQuestion.showOctave, t);
    lastResult = {
      correct: isCorrect,
      answerLabel: `${dispLabel} (${subLabel})`,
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
    stopPlayback();
    if (roundIndex + 1 >= roundTotal) {
      roundComplete = true;
      recordRoundCompletion();
      render(container);
    } else {
      roundIndex++;
      prepareQuestion(true);
      render(container);
      if (mode === 'progression' && currentQuestion?.prog) {
        playProgressionSequence(currentQuestion.prog.chords, container);
      }
    }
  }

  function canNativeSharePng() {
    try {
      if (typeof navigator === 'undefined' || !navigator.share || !navigator.canShare) return false;
      const testFile = new File([''], 'card.png', { type: 'image/png' });
      return navigator.canShare({ files: [testFile] });
    } catch {
      return false;
    }
  }

  function dataUrlToPngFile(dataUrl, filename) {
    const parts = dataUrl.split(',');
    const byteStr = atob(parts[1] || '');
    const bytes = new Uint8Array(byteStr.length);
    for (let i = 0; i < byteStr.length; i++) {
      bytes[i] = byteStr.charCodeAt(i);
    }
    return new File([bytes], filename, { type: 'image/png' });
  }

  function generateScoreCardDataUrl() {
    const tAll = app.t();
    const t = tAll.games;
    const baseInstName = app.state.instrument === 'guitar' ? tAll.guitar : tAll.ukulele;
    const instName =
      app.state.instrument === 'ukulele' && app.state.lowG ? `${baseInstName} · Low-G` : baseInstName;
    const correctCount = roundResults.filter((r) => r === 'ok').length;
    const pct = roundTotal ? Math.round((correctCount / roundTotal) * 100) : 0;
    const rank = getRankTitle(pct, t);
    const streakDays = Number(app.state.progress?.streakDays) || 1;
    const totalXp = Number(app.state.progress?.xp) || 0;
    const now = new Date();
    const dateStamp = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;

    const W = 900;
    const H = 1080;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const fontStack = "'PingFang SC', 'Hiragino Sans GB', 'Noto Sans SC', -apple-system, BlinkMacSystemFont, sans-serif";

    ctx.fillStyle = '#f6f2eb';
    ctx.fillRect(0, 0, W, H);

    const bgGlow = ctx.createRadialGradient(W * 0.82, H * 0.12, 20, W * 0.82, H * 0.12, 420);
    bgGlow.addColorStop(0, 'rgba(184, 92, 40, 0.13)');
    bgGlow.addColorStop(1, 'rgba(184, 92, 40, 0)');
    ctx.fillStyle = bgGlow;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.shadowColor = 'rgba(31, 27, 24, 0.08)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 12;
    drawRoundedRect(ctx, 52, 52, W - 104, H - 104, 36);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    drawRoundedRect(ctx, 52, 52, W - 104, H - 104, 36);
    ctx.strokeStyle = '#e6ddd1';
    ctx.lineWidth = 2;
    ctx.stroke();

    drawBrandLogo(ctx, 98, 98, 76);

    ctx.fillStyle = '#25201d';
    ctx.font = `800 35px ${fontStack}`;
    ctx.textAlign = 'left';
    ctx.fillText(tAll.appName, 192, 132);

    ctx.fillStyle = '#746a62';
    ctx.font = `500 22px ${fontStack}`;
    ctx.fillText(instName, 192, 166);

    // Date check-in stamp top-right
    ctx.fillStyle = '#8d8278';
    ctx.font = `600 20px ${fontStack}`;
    ctx.textAlign = 'right';
    ctx.fillText(dateStamp, W - 98, 132);

    const timbreSuffix =
      (mode === 'noteEar' || mode === 'ear' || mode === 'progression') && usePianoTimbre()
        ? `  ·  ${t.timbrePiano}`
        : '';
    const pillText = `${getModeLabel(mode, t)}  ·  ${getDiffLabel(t)}${timbreSuffix}`;
    ctx.font = `700 21px ${fontStack}`;
    const pillW = Math.min(W - 180, ctx.measureText(pillText).width + 52);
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
    ctx.fillText(`${correctCount} / ${roundTotal}`, W / 2, 422);

    const rankLabel = `🏆  ${rank}  ·  ${pct}%`;
    ctx.font = `700 28px ${fontStack}`;
    const rankW = Math.min(W - 180, ctx.measureText(rankLabel).width + 64);
    drawRoundedRect(ctx, (W - rankW) / 2, 464, rankW, 60, 30);
    ctx.fillStyle = '#b85c28';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(rankLabel, W / 2, 504);

    const count = roundResults.length || roundTotal;
    const dotR = 20;
    const dotGap = 18;
    const stripW = count * (dotR * 2) + (count - 1) * dotGap;
    const startX = (W - stripW) / 2 + dotR;
    const dotY = 598;
    for (let i = 0; i < count; i++) {
      const cx = startX + i * (dotR * 2 + dotGap);
      ctx.beginPath();
      ctx.arc(cx, dotY, dotR, 0, Math.PI * 2);
      ctx.fillStyle = roundResults[i] === 'ok' ? '#2d8653' : '#c43d2e';
      ctx.fill();
    }

    // 3-column Practice Milestones: Best Streak · Practice Days · Total XP
    const boxGap = 16;
    const totalBoxW = W - 196; // 704px inside card
    const boxW = Math.floor((totalBoxW - boxGap * 2) / 3);
    const boxH = 122;
    const boxY = 674;
    const boxStartX = Math.round((W - (boxW * 3 + boxGap * 2)) / 2);
    const boxes = [
      { label: t.cardBestStreak, value: `🏆 ${stats.bestStreak}` },
      { label: t.cardPracticeDays, value: `🔥 ${t.cardDaysVal.replace('{n}', String(streakDays))}` },
      { label: t.cardTotalXp, value: `⭐ ${totalXp}` },
    ];
    boxes.forEach((b, idx) => {
      const bx = boxStartX + idx * (boxW + boxGap);
      drawRoundedRect(ctx, bx, boxY, boxW, boxH, 20);
      ctx.fillStyle = '#faf7f2';
      ctx.fill();
      ctx.strokeStyle = '#e6ddd1';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#746a62';
      ctx.font = `600 20px ${fontStack}`;
      ctx.textAlign = 'center';
      ctx.fillText(b.label, bx + boxW / 2, boxY + 42);

      ctx.fillStyle = '#25201d';
      ctx.font = `800 32px ${fontStack}`;
      ctx.fillText(b.value, bx + boxW / 2, boxY + 92);
    });

    ctx.strokeStyle = '#ece4d9';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(98, 862);
    ctx.lineTo(W - 98, 862);
    ctx.stroke();

    ctx.fillStyle = '#25201d';
    ctx.font = `700 25px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.fillText('stringstudio.app', W / 2, 922);

    ctx.fillStyle = '#8d8278';
    ctx.font = `500 19px ${fontStack}`;
    ctx.fillText(tAll.appSubtitle, W / 2, 960);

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
                ? `<button type="button" class="btn-secondary btn-sm" id="game-drill-mistakes">${ICO_TARGET} ${t.practiceMistakes} (${roundMistakes.length})</button>`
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
                      if (m.kind === 'progression' && m.prog) {
                        const cleanName = (ch) =>
                          ch.id === 'F' ? 'F' : getChordName(ch, lang).replace(/\s*\([^)]*\)$/, '');
                        const seqHtml = m.prog.chords
                          .map((cid, idx) => {
                            const lbl = escapeHtml(cleanName(resolveChordById(inst, cid)));
                            return idx === m.blankIdx ? `<mark class="game-mistake-mark">${lbl}</mark>` : lbl;
                          })
                          .join(' → ');
                        const pTitle = escapeHtml(lang === 'zh' ? m.prog.nameZh : m.prog.nameEn);
                        return `<div class="game-mistake-card is-prog-card">
                          <div class="game-mistake-diagram">
                            ${renderChordBoxSVG(m.chord, inst, { compact: true, lowG, lang })}
                          </div>
                          <div class="game-mistake-meta">
                            <div class="game-mistake-prog-seq">${seqHtml}</div>
                            <div class="game-mistake-tip">🎼 ${pTitle}</div>
                            <button type="button" class="btn-secondary btn-sm" data-hear-prog="${m.prog.id}">${ICO_SPEAKER} ${t.listenProgBtn}</button>
                          </div>
                        </div>`;
                      }
                      if (m.kind === 'noteEar' && m.noteMeta) {
                        const nm = m.noteMeta;
                        const intervalText = lang === 'zh' ? nm.intervalZh : nm.intervalEn;
                        const dispNote = formatNoteDisplay(nm, m.showOctave);
                        const subTag = formatNoteSubLabel(nm, m.showOctave, t);
                        const subLine = `${subTag} · ${intervalText}`;
                        return `<div class="game-mistake-card is-note-card">
                          <div class="game-mistake-note-badge">${dispNote}</div>
                          <div class="game-mistake-meta">
                            <div class="game-mistake-pos"><strong>${dispNote}</strong></div>
                            <div class="game-mistake-tip">${subLine}</div>
                          </div>
                          <button type="button" class="btn-secondary btn-sm" data-hear-note-ear="${nm.midi}">${ICO_SPEAKER} ${t.listenBtn}</button>
                        </div>`;
                      }
                      if (m.kind === 'chord') {
                        return `<div class="game-mistake-card">
                          <div class="game-mistake-diagram">
                            ${renderChordBoxSVG(m.chord, inst, { compact: true, lowG, lang })}
                          </div>
                          <div class="game-mistake-meta">
                            <div class="game-mistake-name">
                              <strong>${escapeHtml(getChordName(m.chord, lang))}</strong>
                              <span>${lang === 'zh' ? m.chord.qualityZh : m.chord.qualityEn}</span>
                            </div>
                            <button type="button" class="btn-secondary btn-sm" data-hear-chord="${m.chord.id}">${ICO_SPEAKER} ${t.listenBtn}</button>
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
                        <button type="button" class="btn-secondary btn-sm" data-hear-midi="${sampleMidi}">${ICO_SPEAKER} ${t.listenBtn}</button>
                      </div>`;
                    })
                    .join('')}
                </div>`
          }
        </div>

        ${(() => {
          const tAll = app.t();
          const instLabel = inst === 'guitar' ? tAll.practice.instGuitar : tAll.practice.instUke;
          const lowGTag = inst === 'ukulele' && lowG ? ' Low-G' : '';
          const streakDays = Number(app.state.progress?.streakDays) || 1;
          const totalXp = Number(app.state.progress?.xp) || 0;
          const daysStr = t.cardDaysVal.replace('{n}', String(streakDays));
          return `
            <div class="game-summary-stamp">
              <span class="game-stamp-brand"><strong>${tAll.appName}</strong> · stringstudio.app</span>
              <span class="game-stamp-meta">${instLabel}${lowGTag} · ${getModeLabel(mode, t)} · ${getDiffLabel(t)} · 🔥 ${t.cardPracticeDays} ${daysStr} · ⭐ ${totalXp} ${tAll.xpUnit}</span>
            </div>
          `;
        })()}
      </div>

      ${
        shareModalDataUrl
          ? (() => {
              const nativeShareOk = canNativeSharePng();
              return `
                <div class="share-modal-backdrop" id="game-share-modal" role="dialog" aria-modal="true" aria-label="${t.shareModalTitle}">
                  <div class="share-modal-card">
                    <div class="share-modal-head">
                      <h4 class="share-modal-title">${t.shareModalTitle}</h4>
                      <button type="button" class="share-modal-close" id="game-share-close" aria-label="${t.shareCloseBtn}">×</button>
                    </div>
                    <div class="share-modal-body">
                      <img class="share-modal-img" src="${shareModalDataUrl}" alt="${t.shareModalTitle}" />
                      <p class="share-modal-tip">📱 ${t.shareLongPressTip}</p>
                    </div>
                    <div class="share-modal-actions">
                      ${
                        nativeShareOk
                          ? `<button type="button" class="btn-primary btn-sm" id="game-share-native">📤 ${t.shareNativeBtn}</button>
                             <button type="button" class="btn-secondary btn-sm" id="game-share-download">⬇ ${saveCardFeedback ? t.savedCard : t.shareDownloadBtn}</button>`
                          : `<button type="button" class="btn-primary btn-sm" id="game-share-download">⬇ ${saveCardFeedback ? t.savedCard : t.shareDownloadBtn}</button>
                             <button type="button" class="btn-secondary btn-sm" id="game-share-close-btn">${t.shareCloseBtn}</button>`
                      }
                    </div>
                  </div>
                </div>
              `;
            })()
          : ''
      }
    `;
  }

  function renderStageBody(t, inst, lang) {
    if (roundComplete) {
      return renderSummary(t, inst, lang);
    }

    const lowG = app.state.lowG;
    const isLast = roundIndex + 1 >= roundTotal;
    const nextLabel = isLast ? `${t.viewSummary} →` : `${t.nextQuestion} →`;

    if (mode === 'noteEar') {
      const q = currentQuestion;
      const target = q.target;
      const dispTarget = formatNoteDisplay(target, q.showOctave);
      const subTarget = formatNoteSubLabel(target, q.showOctave, t);
      const intervalText = lang === 'zh' ? target.intervalZh : target.intervalEn;
      const revealSub = `${subTarget} · ${intervalText}`;
      const playMainLabel = hasPlayed ? t.replayNoteSolo : t.playNoteSolo;
      const nCount = q.choices.length;
      const gridCls =
        nCount <= 2
          ? 'is-note-cols-2'
          : nCount === 3
            ? 'is-note-cols-3'
            : nCount === 4
              ? 'is-note-cols-4'
              : nCount === 5
                ? 'is-note-cols-5'
                : nCount <= 8
                  ? 'is-note-cols-4'
                  : nCount <= 12
                    ? 'is-note-cols-4 is-note-dense'
                    : nCount <= 15
                      ? 'is-note-cols-5 is-note-dense'
                      : 'is-note-cols-6 is-note-dense';

      return `
        <div class="game-split-stage">
          <div class="game-side-box game-ear-box ${answered ? (lastResult?.correct ? 'is-ok' : 'is-err') : ''}">
            ${
              answered
                ? `
                  <div class="note-ear-revealed">
                    <div class="note-ear-big-badge">${dispTarget}</div>
                    <div class="note-ear-reveal-sub">${revealSub}</div>
                  </div>
                `
                : `
                  <div class="game-ear-mystery">
                    <div class="game-ear-qmark is-single-note" aria-hidden="true">${ICO_SINGLE_NOTE_STAGE}</div>
                    <button type="button" class="btn-primary btn-sm ${!hasPlayed ? 'is-pulse' : ''}" id="game-play-note">
                      ${hasPlayed ? `${ICO_SPEAKER} ${playMainLabel}` : `${ICO_PLAY} ${playMainLabel}`}
                    </button>
                    <button type="button" class="btn-secondary btn-sm" id="game-play-note-alt">
                      ${ICO_SINGLE_NOTE} ${q.showOctave ? t.hearRefC4Only : t.hearRefCOnly}
                    </button>
                  </div>
                `
            }
          </div>

          <div class="game-split-right">
            <p class="game-prompt">${t.notePromptSolo}</p>
            <div class="note-ear-grid ${gridCls}">
              ${q.choices
                .map((m) => {
                  let cls = m.isSharp ? 'is-sharp' : '';
                  if (answered) {
                    if (m.id === target.id) cls += ' is-correct';
                    else if (m.id === q.chosenId) cls += ' is-wrong';
                  }
                  const btnMain = formatNoteDisplay(m, q.showOctave);
                  const btnSub = formatNoteSubLabel(m, q.showOctave, t);
                  return `<button type="button" class="quiz-option-btn note-ear-btn ${cls}" data-note-ear-guess="${m.id}" ${answered ? 'disabled' : ''}>
                    <span class="quiz-opt-name">${btnMain}</span>
                    <span class="quiz-opt-sub note-deg-num">${btnSub}</span>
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
                    ${
                      lastResult.correct
                        ? `✓ ${t.correctMsg} <strong>${dispTarget}</strong> (${subTarget})`
                        : `✕ ${t.wrongMsg} <strong>${dispTarget}</strong> (${subTarget})`
                    }
                  </div>
                </div>
                <div class="game-fb-btns">
                  ${
                    !lastResult.correct && q.chosenMeta
                      ? `<button type="button" class="btn-secondary btn-sm" id="game-note-compare-yours">${ICO_SPEAKER} ${t.compareYours} ${formatNoteDisplay(q.chosenMeta, q.showOctave)}</button>
                         <button type="button" class="btn-secondary btn-sm" id="game-note-compare-correct">${ICO_SPEAKER} ${t.compareCorrect} ${dispTarget}</button>`
                      : `<button type="button" class="btn-secondary btn-sm" id="game-note-compare-correct">${ICO_SPEAKER} ${t.replayChord} ${dispTarget}</button>`
                  }
                  <button type="button" class="btn-primary btn-sm" id="game-next-btn">${nextLabel}</button>
                </div>
              `
              : `<span class="game-footer-idle">${t.noteFooterIdle}</span>`
          }
        </div>
      `;
    }

    if (mode === 'progression') {
      const q = currentQuestion;
      const cleanName = (ch) => (ch.id === 'F' ? 'F' : getChordName(ch, lang).replace(/\s*\([^)]*\)$/, ''));
      const cleanQuality = (ch) =>
        ch.id === 'F' ? (lang === 'zh' ? '大三和弦' : 'Major') : lang === 'zh' ? ch.qualityZh : ch.qualityEn;
      const progTitle = escapeHtml(lang === 'zh' ? q.prog.nameZh : q.prog.nameEn);
      const fullSeqText = escapeHtml(q.chords.map((c) => cleanName(c)).join(' → '));
      return `
        <div class="prog-stage-wrap">
          <div class="prog-top-row">
            <p class="game-prompt">${t.progPrompt}</p>
            <div class="prog-transport-btns">
              <button type="button" class="btn-primary btn-sm ${!hasPlayed && !answered ? 'is-pulse' : ''}" id="game-play-prog">
                ${hasPlayed || answered ? `${ICO_SPEAKER} ${t.replayProg}` : `${ICO_PLAY} ${t.playProg}`}
              </button>
              <button type="button" class="btn-secondary btn-sm" id="game-hear-blank">
                ${ICO_TARGET} ${t.hearBlankOnly}
              </button>
            </div>
          </div>

          <div class="prog-seq-row" role="list" aria-label="4-bar chord progression">
            ${q.chords
              .map((ch, idx) => {
                const isBlank = idx === q.blankIdx;
                const deg = q.prog.degrees?.[idx] || '';
                let cardCls = 'prog-bar-card';
                if (isBlank && !answered) cardCls += ' is-blank';
                if (isBlank && answered) cardCls += lastResult?.correct ? ' is-revealed-ok' : ' is-revealed-err';
                const chordDisplay = isBlank && !answered ? '?' : escapeHtml(cleanName(ch));
                const subDisplay =
                  isBlank && !answered
                    ? lang === 'zh'
                      ? '待猜和弦'
                      : 'Mystery'
                    : answered
                      ? deg || cleanQuality(ch)
                      : cleanQuality(ch);
                return `
                  <div class="${cardCls}" role="listitem" data-prog-step="${idx}">
                    <strong class="prog-bar-chord">${chordDisplay}</strong>
                    <span class="prog-bar-sub">${subDisplay}</span>
                  </div>
                  ${idx < q.chords.length - 1 ? '<span class="prog-bar-arrow" aria-hidden="true">→</span>' : ''}
                `;
              })
              .join('')}
          </div>

          <div class="quiz-options-grid prog-options-grid">
            ${q.choices
              .map((c) => {
                let cls = '';
                if (answered) {
                  if (c.id === q.target.id) cls = 'is-correct';
                  else if (c.id === q.chosenId) cls = 'is-wrong';
                }
                return `<button type="button" class="quiz-option-btn ${cls}" data-chord-guess="${c.id}" ${answered ? 'disabled' : ''}>
                  <span class="quiz-opt-name">${escapeHtml(cleanName(c))}</span>
                  <span class="quiz-opt-sub">${cleanQuality(c)}</span>
                </button>`;
              })
              .join('')}
          </div>
        </div>

        <div class="game-footer-slot ${answered && lastResult ? (lastResult.correct ? 'is-ok' : 'is-err') : 'is-idle'}">
          ${
            answered && lastResult
              ? `
                <div class="game-fb-text">
                  <div class="game-fb-headline">
                    ${lastResult.correct ? `✓ ${t.correctMsg}` : `✕ ${t.wrongMsg} <strong>${escapeHtml(cleanName(q.target))}</strong>`}
                  </div>
                  <div class="game-fb-tip">💡 ${t.progTipPrefix}<strong>${progTitle}</strong>${lang === 'zh' ? `（${fullSeqText}）` : ` (${fullSeqText})`}</div>
                </div>
                <div class="game-fb-btns">
                  ${
                    !lastResult.correct && q.chosenChord
                      ? `<button type="button" class="btn-secondary btn-sm" id="game-compare-yours">${ICO_SPEAKER} ${t.compareYours} ${escapeHtml(cleanName(q.chosenChord))}</button>
                         <button type="button" class="btn-secondary btn-sm" id="game-compare-correct">${ICO_SPEAKER} ${t.compareCorrect} ${escapeHtml(cleanName(q.target))}</button>`
                      : `<button type="button" class="btn-secondary btn-sm" id="game-compare-correct">${ICO_SPEAKER} ${t.replayChord} ${escapeHtml(cleanName(q.target))}</button>`
                  }
                  <button type="button" class="btn-primary btn-sm" id="game-next-btn">${nextLabel}</button>
                </div>
              `
              : `<span class="game-footer-idle">${t.progFooterIdle}</span>`
          }
        </div>
      `;
    }

    if (mode === 'ear') {
      const q = currentQuestion;
      const quality = lang === 'zh' ? q.target.qualityZh : q.target.qualityEn;
      const isPiano = usePianoTimbre();
      const replayLabel = isPiano ? t.replayPiano : t.replayStrum;
      const promptText = hasPlayed || answered
        ? isPiano
          ? t.earPromptReadyPiano
          : t.earPromptReady
        : isPiano
          ? t.earPromptPiano
          : t.earPrompt;
      return `
        <div class="game-split-stage">
          <div class="game-side-box game-ear-box ${answered ? (lastResult?.correct ? 'is-ok' : 'is-err') : ''}">
            ${
              answered
                ? `
                  <div class="game-ear-revealed">
                    ${renderChordBoxSVG(q.target, inst, { compact: true, lowG, lang })}
                    <div class="game-ear-reveal-name">${escapeHtml(getChordName(q.target, lang))} · ${quality}</div>
                  </div>
                `
                : `
                  <div class="game-ear-mystery">
                    <div class="game-ear-qmark" aria-hidden="true">🎧</div>
                    <button type="button" class="btn-primary btn-sm ${!hasPlayed ? 'is-pulse' : ''}" id="game-play-ear">
                      ${hasPlayed ? `${ICO_SPEAKER} ${replayLabel}` : `${ICO_PLAY} ${t.playFirst}`}
                    </button>
                    ${
                      hasPlayed
                        ? `<button type="button" class="btn-secondary btn-sm" id="game-hint-arp">${ICO_NOTES} ${t.hintArp}</button>`
                        : ''
                    }
                  </div>
                `
            }
          </div>

          <div class="game-split-right">
            <p class="game-prompt">${promptText}</p>
            <div class="quiz-options-grid ${q.choices.length === 3 ? 'is-opts-3' : ''}">
              ${q.choices
                .map((c) => {
                  let cls = '';
                  if (answered) {
                    if (c.id === q.target.id) cls = 'is-correct';
                    else if (c.id === q.chosenId) cls = 'is-wrong';
                  }
                  return `<button type="button" class="quiz-option-btn ${cls}" data-chord-guess="${c.id}" ${answered ? 'disabled' : ''}>
                    <span class="quiz-opt-name">${escapeHtml(getChordName(c, lang))}</span>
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
                    ${lastResult.correct ? `✓ ${t.correctMsg}` : `✕ ${t.wrongMsg} <strong>${escapeHtml(lastResult.answerLabel)}</strong>`}
                  </div>
                </div>
                <div class="game-fb-btns">
                  ${
                    !lastResult.correct && q.chosenChord
                      ? `<button type="button" class="btn-secondary btn-sm" id="game-compare-yours">${ICO_SPEAKER} ${t.compareYours} ${escapeHtml(getChordName(q.chosenChord, lang))}</button>
                         <button type="button" class="btn-secondary btn-sm" id="game-compare-correct">${ICO_SPEAKER} ${t.compareCorrect} ${escapeHtml(getChordName(q.target, lang))}</button>`
                      : `<button type="button" class="btn-secondary btn-sm" id="game-compare-correct">${ICO_SPEAKER} ${t.replayChord}</button>`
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
            <div class="quiz-options-grid ${q.choices.length === 3 ? 'is-opts-3' : ''}">
              ${q.choices
                .map((c) => {
                  let cls = '';
                  if (answered) {
                    if (c.id === q.target.id) cls = 'is-correct';
                    else if (c.id === q.chosenId) cls = 'is-wrong';
                  }
                  return `<button type="button" class="quiz-option-btn ${cls}" data-chord-guess="${c.id}" ${answered ? 'disabled' : ''}>
                    <span class="quiz-opt-name">${escapeHtml(getChordName(c, lang))}</span>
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
                  <button type="button" class="btn-secondary btn-sm" id="game-compare-correct">${ICO_SPEAKER} ${t.replayChord}</button>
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

  function getPoolCount() {
    if (mode === 'noteEar') return getNoteEarPool().length;
    if (mode === 'fretFind') return getFretRange() === 12 ? 12 : 7;
    if (mode === 'progression') return getProgressionPool().length;
    return getChordPool().length;
  }

  function renderPoolDrawer(t, inst, lang) {
    if (mode === 'noteEar' && noteTier === 'custom') {
      const lowG = app.state.lowG;
      const avail = getAvailableCustomNotes(inst, lowG);
      const availIdSet = new Set(avail.map((m) => m.id));
      const draftIds = (Array.isArray(customNoteDraft) ? customNoteDraft : getCustomNotePoolIds()).filter((id) =>
        availIdSet.has(id)
      );
      const selectedSet = new Set(draftIds);
      const count = selectedSet.size;
      const canApply = count >= 2;
      const statusText = (canApply ? t.noteCustomSelected : t.noteCustomNeedMin).replace('{n}', String(count));
      const lows = avail.filter((m) => m.octave === 3);
      const midNaturals = avail.filter((m) => m.octave === 4 && !m.isSharp);
      const midSharps = avail.filter((m) => m.octave === 4 && m.isSharp);
      const highs = avail.filter((m) => m.octave === 5);
      const highGroupTitle = hasLowNoteExtension(inst, lowG) ? t.noteGroupHighGuitar : t.noteGroupHighUke;

      const renderNoteChip = (m) => {
        const isOn = selectedSet.has(m.id);
        const sub =
          m.octave === 3
            ? `${t.noteRegLowShort}${m.deg}`
            : m.octave === 5
              ? `${t.noteRegHighShort}${m.deg}`
              : m.isSharp
                ? m.altLabel
                : m.deg;
        return `<button type="button" class="pool-pick-chip ${isOn ? 'is-selected' : ''}" data-pick-pool-note="${m.id}" aria-pressed="${isOn}">
          ${isOn ? '<span class="pool-pick-check" aria-hidden="true">✓</span>' : ''}
          <span>${m.label}${m.octave}</span>
          <small class="pool-note-solfege">${sub}</small>
        </button>`;
      };

      return `
        <div class="game-pool-drawer is-custom-picker" id="game-pool-drawer">
          <div class="pool-custom-head">
            <span class="pool-custom-status ${canApply ? '' : 'is-warn'}">${statusText}</span>
            <div class="pool-custom-actions">
              <button type="button" class="pool-custom-action-btn" id="pool-note-nat">${t.noteCustomSelectNat}</button>
              <button type="button" class="pool-custom-action-btn" id="pool-note-wide">${t.noteCustomSelectWide}</button>
              <button type="button" class="pool-custom-action-btn" id="pool-note-clear">${t.customPoolClear}</button>
              <button type="button" class="btn-primary btn-sm pool-custom-apply-btn" id="pool-note-apply" ${canApply ? '' : 'disabled'}>${t.customPoolApply}</button>
            </div>
          </div>
          <div class="pool-custom-groups">
            ${
              lows.length
                ? `<div class="pool-custom-group">
                    <div class="pool-custom-group-title">${t.noteGroupLow}</div>
                    <div class="pool-chip-grid">${lows.map(renderNoteChip).join('')}</div>
                  </div>`
                : ''
            }
            <div class="pool-custom-group">
              <div class="pool-custom-group-title">${t.noteGroupNatural}</div>
              <div class="pool-chip-grid">${midNaturals.map(renderNoteChip).join('')}</div>
            </div>
            <div class="pool-custom-group">
              <div class="pool-custom-group-title">${t.noteGroupSharp}</div>
              <div class="pool-chip-grid">${midSharps.map(renderNoteChip).join('')}</div>
            </div>
            <div class="pool-custom-group">
              <div class="pool-custom-group-title">${highGroupTitle}</div>
              <div class="pool-chip-grid">${highs.map(renderNoteChip).join('')}</div>
            </div>
          </div>
        </div>
      `;
    }

    if (mode === 'noteEar') {
      const list = getNoteEarPool();
      return `
        <div class="game-pool-drawer" id="game-pool-drawer">
          <div class="pool-chip-grid">
            ${list
              .map(
                (m) => `
                  <span class="pool-chord-chip">
                    <strong>${m.label}</strong>
                    <span>${m.isSharp ? m.altLabel : m.deg}</span>
                  </span>
                `
              )
              .join('')}
          </div>
        </div>
      `;
    }

    if (mode === 'progression' && progTier === 'custom') {
      const savedLoops = loadSaved4BarLoopsForInst(inst);
      const easyList = PROGRESSION_QUIZ_BANK.filter((p) => p.tier === 'easy');
      const medList = PROGRESSION_QUIZ_BANK.filter((p) => p.tier === 'medium');
      const allList = PROGRESSION_QUIZ_BANK.filter((p) => p.tier === 'all');
      const draftIds = Array.isArray(customProgDraft) ? customProgDraft : getCustomProgIds(inst);
      const selectedSet = new Set(draftIds);
      const count = selectedSet.size;
      const canApply = count >= 2;
      const statusText = (canApply ? t.progCustomSelected : t.progCustomNeedMin).replace('{n}', String(count));

      const formatChordSeq = (chords) =>
        chords.map((cid) => getChordName(findChord(inst, cid), lang).replace(/\s*\([^)]*\)$/, '')).join(' → ');

      const renderProgCard = (p) => {
        const isOn = selectedSet.has(p.id);
        const title = escapeHtml(lang === 'zh' ? p.nameZh : p.nameEn);
        const keyLbl = p.isSavedLoop
          ? t.progSavedKeyBadge
          : lang === 'zh'
            ? `${p.key} 调`
            : `Key of ${p.key}`;
        const degText = (p.degrees || []).filter(Boolean).join(' · ');
        return `
          <button type="button" class="pool-prog-item pool-prog-pick ${isOn ? 'is-selected' : ''}" data-pick-pool-prog="${p.id}" aria-pressed="${isOn}">
            <div class="pool-prog-head">
              <span class="pool-prog-name">${isOn ? '<span class="pool-pick-check" aria-hidden="true">✓</span> ' : ''}${title}</span>
              <span class="pool-prog-key">${keyLbl}</span>
            </div>
            <div class="pool-prog-meta">
              <span class="pool-prog-chords">${escapeHtml(formatChordSeq(p.chords))}</span>
              ${degText ? `<span class="pool-prog-deg">${degText}</span>` : ''}
            </div>
          </button>
        `;
      };

      return `
        <div class="game-pool-drawer is-custom-picker" id="game-pool-drawer">
          <div class="pool-custom-head">
            <span class="pool-custom-status ${canApply ? '' : 'is-warn'}">${statusText}</span>
            <div class="pool-custom-actions">
              <button type="button" class="pool-custom-action-btn" id="pool-prog-c">${t.progCustomSelectC}</button>
              <button type="button" class="pool-custom-action-btn" id="pool-prog-clear">${t.customPoolClear}</button>
              <button type="button" class="btn-primary btn-sm pool-custom-apply-btn" id="pool-prog-apply" ${canApply ? '' : 'disabled'}>${t.customPoolApply}</button>
            </div>
          </div>
          <div class="pool-custom-groups">
            ${
              savedLoops.length
                ? `<div class="pool-custom-group">
                    <div class="pool-custom-group-title">${t.progCustomGroupSaved}</div>
                    <div class="pool-prog-grid">${savedLoops.map(renderProgCard).join('')}</div>
                  </div>`
                : ''
            }
            <div class="pool-custom-group">
              <div class="pool-custom-group-title">${t.progCustomGroupEasy}</div>
              <div class="pool-prog-grid">${easyList.map(renderProgCard).join('')}</div>
            </div>
            <div class="pool-custom-group">
              <div class="pool-custom-group-title">${t.progCustomGroupMedium}</div>
              <div class="pool-prog-grid">${medList.map(renderProgCard).join('')}</div>
            </div>
            <div class="pool-custom-group">
              <div class="pool-custom-group-title">${t.progCustomGroupAll}</div>
              <div class="pool-prog-grid">${allList.map(renderProgCard).join('')}</div>
            </div>
          </div>
        </div>
      `;
    }

    if (mode === 'progression') {
      const list = getProgressionPool();
      return `
        <div class="game-pool-drawer" id="game-pool-drawer">
          <div class="pool-prog-grid">
            ${list
              .map((p) => {
                const title = escapeHtml(lang === 'zh' ? p.nameZh : p.nameEn);
                const keyLbl = p.isSavedLoop
                  ? t.progSavedKeyBadge
                  : lang === 'zh'
                    ? `${p.key} 调`
                    : `Key of ${p.key}`;
                const degText = (p.degrees || []).filter(Boolean).join(' · ');
                return `
                  <div class="pool-prog-item">
                    <div class="pool-prog-head">
                      <span class="pool-prog-name">${title}</span>
                      <span class="pool-prog-key">${keyLbl}</span>
                    </div>
                    <div class="pool-prog-meta">
                      <span class="pool-prog-chords">${escapeHtml(p.chords.map((cid) => getChordName(findChord(inst, cid), lang).replace(/\s*\([^)]*\)$/, '')).join(' → '))}</span>
                      ${degText ? `<span class="pool-prog-deg">${degText}</span>` : ''}
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      `;
    }

    if (mode === 'fretFind') {
      const notes = getFretRange() === 12 ? NOTE_NAMES : ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
      return `
        <div class="game-pool-drawer" id="game-pool-drawer">
          <div class="pool-chip-grid">
            ${notes.map((n) => `<span class="pool-note-chip">${n}</span>`).join('')}
          </div>
        </div>
      `;
    }

    if ((mode === 'ear' || mode === 'chordRead') && poolSize === 'custom') {
      const savedCustom = loadSavedCustomChords(inst);
      const allChords = CHORDS[inst] || [];
      const lvl1 = allChords.filter((c) => c.level === 1);
      const lvl2 = allChords.filter((c) => c.level === 2);
      const draftIds = Array.isArray(customPoolDraft) ? customPoolDraft : getCustomPoolIds(inst);
      const selectedSet = new Set(draftIds);
      const count = selectedSet.size;
      const canApply = count >= 2;
      const statusText = (canApply ? t.customPoolSelected : t.customPoolNeedMin).replace('{n}', String(count));
      const fbT = app.t().fretboard;

      const renderChip = (c) => {
        const isOn = selectedSet.has(c.id);
        return `<button type="button" class="pool-pick-chip ${isOn ? 'is-selected' : ''}" data-pick-pool-chord="${c.id}" aria-pressed="${isOn}">
          ${isOn ? '<span class="pool-pick-check" aria-hidden="true">✓</span>' : ''}
          <span>${escapeHtml(getChordName(c, lang))}</span>
        </button>`;
      };

      return `
        <div class="game-pool-drawer is-custom-picker" id="game-pool-drawer">
          <div class="pool-custom-head">
            <span class="pool-custom-status ${canApply ? '' : 'is-warn'}">${statusText}</span>
            <div class="pool-custom-actions">
              <button type="button" class="pool-custom-action-btn" id="pool-custom-l1">${t.customPoolSelectL1}</button>
              <button type="button" class="pool-custom-action-btn" id="pool-custom-clear">${t.customPoolClear}</button>
              <button type="button" class="btn-primary btn-sm pool-custom-apply-btn" id="pool-custom-apply" ${canApply ? '' : 'disabled'}>${t.customPoolApply}</button>
            </div>
          </div>
          <div class="pool-custom-groups">
            ${
              savedCustom.length
                ? `<div class="pool-custom-group">
                    <div class="pool-custom-group-title">★ ${fbT.myCustomChords}</div>
                    <div class="pool-chip-grid">${savedCustom.map(renderChip).join('')}</div>
                  </div>`
                : ''
            }
            <div class="pool-custom-group">
              <div class="pool-custom-group-title">${fbT.level1}</div>
              <div class="pool-chip-grid">${lvl1.map(renderChip).join('')}</div>
            </div>
            <div class="pool-custom-group">
              <div class="pool-custom-group-title">${fbT.level2}</div>
              <div class="pool-chip-grid">${lvl2.map(renderChip).join('')}</div>
            </div>
          </div>
        </div>
      `;
    }

    const pool = getChordPool();
    return `
      <div class="game-pool-drawer" id="game-pool-drawer">
        <div class="pool-chip-grid">
          ${pool
            .map(
              (c) => `
                <span class="pool-chord-chip">
                  <strong>${escapeHtml(getChordName(c, lang))}</strong>
                  <span>${lang === 'zh' ? c.qualityZh : c.qualityEn}</span>
                </span>
              `
            )
            .join('')}
        </div>
      </div>
    `;
  }

  function pruneStaleCustomState(inst) {
    const validChordIds = new Set(getAllSelectableChords(inst).map((c) => c.id));
    const validProgIds = new Set(getAllAvailableProgressions(inst).map((p) => p.id));

    if (Array.isArray(customPoolDraft)) {
      customPoolDraft = customPoolDraft.filter((id) => validChordIds.has(id));
    }
    if (Array.isArray(customProgDraft)) {
      customProgDraft = customProgDraft.filter((id) => validProgIds.has(id));
    }

    const savedChords = customPoolsByInst[inst];
    if (Array.isArray(savedChords) && savedChords.some((id) => !validChordIds.has(id))) {
      customPoolsByInst[inst] = getCustomPoolIds(inst);
      saveCustomPools(customPoolsByInst);
    }

    const savedProgs = customProgPoolsByInst[inst];
    if (Array.isArray(savedProgs) && savedProgs.some((id) => !validProgIds.has(id))) {
      customProgPoolsByInst[inst] = getCustomProgIds(inst);
      saveCustomProgPools(customProgPoolsByInst);
    }

    if (!roundComplete && currentQuestion && currentQuestion.type === mode) {
      if (mode === 'ear' || mode === 'chordRead') {
        const hasDeleted =
          !validChordIds.has(currentQuestion.target?.id) ||
          (currentQuestion.choices || []).some((c) => !validChordIds.has(c?.id));
        if (hasDeleted) {
          prepareQuestion(false);
        }
      } else if (mode === 'progression') {
        const hasDeleted =
          !validProgIds.has(currentQuestion.prog?.id) ||
          (currentQuestion.chords || []).some((c) => !validChordIds.has(c?.id)) ||
          (currentQuestion.choices || []).some((c) => !validChordIds.has(c?.id));
        if (hasDeleted) {
          prepareQuestion(false);
        }
      }
    }
  }

  function render(container) {
    activeHost = container;
    const t = app.t().games;
    const inst = app.state.instrument;
    const lang = app.state.lang;
    const envKey = `${inst}:${app.state.lowG ? 1 : 0}`;

    if (envKey !== lastNoteEnvKey) {
      lastNoteEnvKey = envKey;
      if (mode === 'noteEar' && noteTier === 'custom') {
        customNoteDraft = poolDrawerOpen ? [...getCustomNotePoolIds()] : null;
        currentQuestion = null;
      }
    }

    pruneStaleCustomState(inst);

    if (!currentQuestion || currentQuestion.type !== mode) {
      startNewRound({ autoPlay: false });
    }

    const correctSoFar = roundResults.filter((r) => r === 'ok').length;
    const poolPreview = getPoolPreviewText(t, lang);
    const poolCount = getPoolCount();
    const isCustomNoteMode = mode === 'noteEar' && noteTier === 'custom';
    const isCustomChordMode = (mode === 'ear' || mode === 'chordRead') && poolSize === 'custom';
    const isCustomProgMode = mode === 'progression' && progTier === 'custom';
    const isCustomPoolMode = isCustomNoteMode || isCustomChordMode || isCustomProgMode;
    const toggleLabel = isCustomPoolMode
      ? poolDrawerOpen
        ? t.hideCustomPool
        : t.editCustomPool.replace('{n}', String(poolCount))
      : poolDrawerOpen
        ? t.hidePoolList
        : t.viewPoolList.replace('{n}', String(poolCount));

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

      <!-- 5 Progressive Game Mode Selector Cards (5-col desktop; 3 Ear + 2 Fretboard balanced mobile grid) -->
      <div class="game-mode-grid is-5-modes" role="tablist" aria-label="Game Modes">
        <button type="button" role="tab" aria-selected="${mode === 'noteEar'}" class="game-mode-card is-ear-card ${mode === 'noteEar' ? 'is-active' : ''}" data-gmode="noteEar">
          <span class="game-mode-icon is-single-note" aria-hidden="true">${ICO_SINGLE_NOTE_CARD}</span>
          <span class="game-mode-copy">
            <strong>${t.modeNoteEar}</strong>
            <span>${t.modeNoteEarDesc}</span>
          </span>
        </button>
        <button type="button" role="tab" aria-selected="${mode === 'ear'}" class="game-mode-card is-ear-card ${mode === 'ear' ? 'is-active' : ''}" data-gmode="ear">
          <span class="game-mode-icon" aria-hidden="true">🎧</span>
          <span class="game-mode-copy">
            <strong>${t.modeEar}</strong>
            <span>${t.modeEarDesc}</span>
          </span>
        </button>
        <button type="button" role="tab" aria-selected="${mode === 'progression'}" class="game-mode-card is-ear-card ${mode === 'progression' ? 'is-active' : ''}" data-gmode="progression">
          <span class="game-mode-icon" aria-hidden="true">🎼</span>
          <span class="game-mode-copy">
            <strong>${t.modeProg}</strong>
            <span>${t.modeProgDesc}</span>
          </span>
        </button>
        <button type="button" role="tab" aria-selected="${mode === 'chordRead'}" class="game-mode-card is-neck-card ${mode === 'chordRead' ? 'is-active' : ''}" data-gmode="chordRead">
          <span class="game-mode-icon" aria-hidden="true">🎸</span>
          <span class="game-mode-copy">
            <strong>${t.modeChordRead}</strong>
            <span>${t.modeChordReadDesc}</span>
          </span>
        </button>
        <button type="button" role="tab" aria-selected="${mode === 'fretFind'}" class="game-mode-card is-neck-card ${mode === 'fretFind' ? 'is-active' : ''}" data-gmode="fretFind">
          <span class="game-mode-icon" aria-hidden="true">🎯</span>
          <span class="game-mode-copy">
            <strong>${t.modeFretFind}</strong>
            <span>${t.modeFretFindDesc}</span>
          </span>
        </button>
      </div>

      <!-- Unified Compact Game Stage Card -->
      <div class="card game-stage-card">
        <div class="game-hud-bar">
          <div class="game-hud-controls">
            <div class="game-diff-group">
              <span class="game-diff-label">${mode === 'fretFind' ? t.rangeLabel : t.diffLabel}</span>
              <div class="game-diff-pills">
                ${
                  mode === 'noteEar'
                    ? `
                      <button type="button" class="game-diff-btn ${noteTier === 'easy' ? 'is-active' : ''}" data-ntier="easy">${t.noteEasy}</button>
                      <button type="button" class="game-diff-btn ${noteTier === 'medium' ? 'is-active' : ''}" data-ntier="medium">${t.noteMedium}</button>
                      <button type="button" class="game-diff-btn ${noteTier === 'all' ? 'is-active' : ''}" data-ntier="all">${t.noteAll}</button>
                      <button type="button" class="game-diff-btn ${noteTier === 'custom' ? 'is-active' : ''}" data-ntier="custom">${t.noteCustom}</button>
                    `
                    : mode === 'fretFind'
                      ? `
                        <button type="button" class="game-diff-btn ${fretTier === 'easy5' ? 'is-active' : ''}" data-ftier="easy5">${t.rangeEasy}</button>
                        <button type="button" class="game-diff-btn ${fretTier === 'all5' ? 'is-active' : ''}" data-ftier="all5">${t.rangeAll5}</button>
                        <button type="button" class="game-diff-btn ${fretTier === 'all12' ? 'is-active' : ''}" data-ftier="all12">${t.rangeAll12}</button>
                      `
                      : mode === 'progression'
                        ? `
                          <button type="button" class="game-diff-btn ${progTier === 'easy' ? 'is-active' : ''}" data-ptier="easy">${t.progEasy}</button>
                          <button type="button" class="game-diff-btn ${progTier === 'medium' ? 'is-active' : ''}" data-ptier="medium">${t.progMedium}</button>
                          <button type="button" class="game-diff-btn ${progTier === 'all' ? 'is-active' : ''}" data-ptier="all">${t.progAll}</button>
                          <button type="button" class="game-diff-btn ${progTier === 'custom' ? 'is-active' : ''}" data-ptier="custom">${t.progCustom}</button>
                        `
                        : `
                          <button type="button" class="game-diff-btn ${poolSize === 'easy' ? 'is-active' : ''}" data-pool="easy">${t.poolEasy}</button>
                          <button type="button" class="game-diff-btn ${poolSize === 'medium' ? 'is-active' : ''}" data-pool="medium">${t.poolMedium}</button>
                          <button type="button" class="game-diff-btn ${poolSize === 'all' ? 'is-active' : ''}" data-pool="all">${t.poolAll}</button>
                          <button type="button" class="game-diff-btn ${poolSize === 'custom' ? 'is-active' : ''}" data-pool="custom">${t.poolCustom}</button>
                        `
                }
              </div>
            </div>

            ${
              mode === 'noteEar' || mode === 'ear' || mode === 'progression'
                ? `
                  <div class="game-diff-group game-timbre-group">
                    <span class="game-diff-label">${t.timbreLabel}</span>
                    <div class="game-diff-pills" role="group" aria-label="${t.timbreLabel}">
                      <button type="button" class="game-diff-btn ${quizTimbre === 'instrument' ? 'is-active' : ''}" data-quiz-timbre="instrument" aria-pressed="${quizTimbre === 'instrument'}">${ICO_TIMBRE_STRINGS}<span>${inst === 'ukulele' ? app.t().practice.instUke : app.t().practice.instGuitar}</span></button>
                      <button type="button" class="game-diff-btn ${quizTimbre === 'piano' ? 'is-active' : ''}" data-quiz-timbre="piano" aria-pressed="${quizTimbre === 'piano'}">${ICO_PIANO}<span>${t.timbrePiano}</span></button>
                    </div>
                  </div>
                `
                : ''
            }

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

        <div class="game-pool-strip">
          <span class="game-pool-summary">${poolPreview}</span>
          <button type="button" class="game-pool-toggle ${poolDrawerOpen ? 'is-open' : ''}" id="game-pool-toggle" aria-expanded="${poolDrawerOpen}">
            <span>${toggleLabel}</span>
            <span class="game-pool-caret" aria-hidden="true">${poolDrawerOpen ? '▴' : '▾'}</span>
          </button>
        </div>
        ${poolDrawerOpen ? renderPoolDrawer(t, inst, lang) : ''}

        <div class="game-stage-body">
          ${renderStageBody(t, inst, lang)}
        </div>
      </div>
    `;

    // Pool list / custom editor drawer toggle
    container.querySelector('#game-pool-toggle')?.addEventListener('click', () => {
      poolDrawerOpen = !poolDrawerOpen;
      if (poolDrawerOpen && isCustomNoteMode) {
        customNoteDraft = [...getCustomNotePoolIds()];
      } else if (poolDrawerOpen && isCustomChordMode) {
        customPoolDraft = [...getCustomPoolIds(inst)];
      } else if (poolDrawerOpen && isCustomProgMode) {
        customProgDraft = [...getCustomProgIds(inst)];
      } else if (!poolDrawerOpen) {
        customNoteDraft = null;
        customPoolDraft = null;
        customProgDraft = null;
      }
      render(container);
    });

    // Custom single-note pool picker handlers
    container.querySelectorAll('[data-pick-pool-note]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pitchId = btn.dataset.pickPoolNote;
        const avail = getAvailableCustomNotes(inst, app.state.lowG);
        const next = new Set(Array.isArray(customNoteDraft) ? customNoteDraft : getCustomNotePoolIds());
        if (next.has(pitchId)) next.delete(pitchId);
        else next.add(pitchId);
        customNoteDraft = avail.map((m) => m.id).filter((id) => next.has(id));
        render(container);
      });
    });

    container.querySelector('#pool-note-nat')?.addEventListener('click', () => {
      customNoteDraft = [...NOTE_EAR_TIERS.medium];
      render(container);
    });

    container.querySelector('#pool-note-wide')?.addEventListener('click', () => {
      customNoteDraft = getAvailableCustomNotes(inst, app.state.lowG)
        .filter((m) => !m.isSharp)
        .map((m) => m.id);
      render(container);
    });

    container.querySelector('#pool-note-clear')?.addEventListener('click', () => {
      customNoteDraft = [];
      render(container);
    });

    container.querySelector('#pool-note-apply')?.addEventListener('click', () => {
      const avail = getAvailableCustomNotes(inst, app.state.lowG);
      const availSet = new Set(avail.map((m) => m.id));
      const picked = (Array.isArray(customNoteDraft) ? customNoteDraft : getCustomNotePoolIds()).filter((id) =>
        availSet.has(id)
      );
      if (picked.length < 2) return;
      customNotePool = [...picked];
      saveCustomNotePool(customNotePool);
      customNoteDraft = null;
      poolDrawerOpen = false;
      startNewRound({ autoPlay: true });
      render(container);
    });

    // Custom progression pool picker handlers
    container.querySelectorAll('[data-pick-pool-prog]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.dataset.pickPoolProg;
        const next = new Set(Array.isArray(customProgDraft) ? customProgDraft : getCustomProgIds(inst));
        if (next.has(pid)) next.delete(pid);
        else next.add(pid);
        customProgDraft = getAllAvailableProgressions(inst)
          .map((p) => p.id)
          .filter((id) => next.has(id));
        render(container);
      });
    });

    container.querySelector('#pool-prog-c')?.addEventListener('click', () => {
      customProgDraft = PROGRESSION_QUIZ_BANK.filter((p) => p.tier === 'easy').map((p) => p.id);
      render(container);
    });

    container.querySelector('#pool-prog-clear')?.addEventListener('click', () => {
      customProgDraft = [];
      render(container);
    });

    container.querySelector('#pool-prog-apply')?.addEventListener('click', () => {
      const picked = Array.isArray(customProgDraft) ? customProgDraft : getCustomProgIds(inst);
      if (picked.length < 2) return;
      customProgPoolsByInst[inst] = [...picked];
      saveCustomProgPools(customProgPoolsByInst);
      customProgDraft = null;
      poolDrawerOpen = false;
      startNewRound({ autoPlay: true });
      render(container);
      if (currentQuestion?.prog) {
        playProgressionSequence(currentQuestion.prog.chords, container);
      }
    });

    // Custom pool chord picker handlers
    container.querySelectorAll('[data-pick-pool-chord]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = btn.dataset.pickPoolChord;
        const next = new Set(Array.isArray(customPoolDraft) ? customPoolDraft : getCustomPoolIds(inst));
        if (next.has(cid)) next.delete(cid);
        else next.add(cid);
        // Keep order aligned with custom + library order for clean summary display
        customPoolDraft = getAllSelectableChords(inst).map((c) => c.id).filter((id) => next.has(id));
        render(container);
      });
    });

    container.querySelector('#pool-custom-l1')?.addEventListener('click', () => {
      customPoolDraft = (CHORDS[inst] || []).filter((c) => c.level === 1).map((c) => c.id);
      render(container);
    });

    container.querySelector('#pool-custom-clear')?.addEventListener('click', () => {
      customPoolDraft = [];
      render(container);
    });

    container.querySelector('#pool-custom-apply')?.addEventListener('click', () => {
      const picked = Array.isArray(customPoolDraft) ? customPoolDraft : getCustomPoolIds(inst);
      if (picked.length < 2) return;
      customPoolsByInst[inst] = [...picked];
      saveCustomPools(customPoolsByInst);
      customPoolDraft = null;
      poolDrawerOpen = false;
      startNewRound({ autoPlay: mode === 'ear' });
      render(container);
    });

    // Live quiz timbre toggle (Guitar/Ukulele vs Acoustic Piano — switches cleanly mid-question)
    container.querySelectorAll('[data-quiz-timbre]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTimbre = btn.dataset.quizTimbre;
        if (nextTimbre === quizTimbre) return;
        stopPlayback();
        quizTimbre = nextTimbre;
        if (!roundComplete && currentQuestion) {
          hasPlayed = true;
          render(container);
          if (mode === 'noteEar' && currentQuestion.target) {
            playSingleNoteAudio(currentQuestion.target.midi, inst);
          } else if (mode === 'ear' && currentQuestion.target) {
            playQuizChord(currentQuestion.target, inst, { strumMode: 'down' });
          } else if (mode === 'progression' && currentQuestion.prog) {
            playProgressionSequence(currentQuestion.prog.chords, container);
          }
        } else {
          render(container);
        }
      });
    });

    // Mode switching
    container.querySelectorAll('[data-gmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.gmode;
        if (nextMode === mode && !roundComplete) return;
        mode = nextMode;
        poolDrawerOpen = false;
        customNoteDraft = null;
        customPoolDraft = null;
        customProgDraft = null;
        startNewRound({ autoPlay: nextMode === 'noteEar' || nextMode === 'ear' || nextMode === 'progression' });
        render(container);
        if (nextMode === 'progression' && currentQuestion?.prog) {
          playProgressionSequence(currentQuestion.prog.chords, container);
        }
      });
    });

    // Single-Note Ear tier switching
    container.querySelectorAll('[data-ntier]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTier = btn.dataset.ntier;
        if (nextTier === 'custom') {
          if (noteTier === 'custom') {
            poolDrawerOpen = !poolDrawerOpen;
            customNoteDraft = poolDrawerOpen ? [...getCustomNotePoolIds()] : null;
            render(container);
            return;
          }
          noteTier = 'custom';
          customNoteDraft = [...getCustomNotePoolIds()];
          poolDrawerOpen = true;
          startNewRound({ autoPlay: false });
          render(container);
          return;
        }
        if (nextTier === noteTier && !roundComplete) return;
        noteTier = nextTier;
        poolDrawerOpen = false;
        customNoteDraft = null;
        startNewRound({ autoPlay: true });
        render(container);
      });
    });

    // Difficulty / progression / fret tier switching
    container.querySelectorAll('[data-pool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextPool = btn.dataset.pool;
        if (nextPool === 'custom') {
          if (poolSize === 'custom') {
            poolDrawerOpen = !poolDrawerOpen;
            customPoolDraft = poolDrawerOpen ? [...getCustomPoolIds(inst)] : null;
            render(container);
            return;
          }
          poolSize = 'custom';
          customPoolDraft = [...getCustomPoolIds(inst)];
          poolDrawerOpen = true;
          startNewRound({ autoPlay: false });
          render(container);
          return;
        }
        if (nextPool === poolSize && !roundComplete) return;
        poolSize = nextPool;
        poolDrawerOpen = false;
        customPoolDraft = null;
        startNewRound({ autoPlay: mode === 'ear' });
        render(container);
      });
    });

    container.querySelectorAll('[data-ptier]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTier = btn.dataset.ptier;
        if (nextTier === 'custom') {
          if (progTier === 'custom') {
            poolDrawerOpen = !poolDrawerOpen;
            customProgDraft = poolDrawerOpen ? [...getCustomProgIds(inst)] : null;
            render(container);
            return;
          }
          progTier = 'custom';
          customProgDraft = [...getCustomProgIds(inst)];
          poolDrawerOpen = true;
          startNewRound({ autoPlay: false });
          render(container);
          return;
        }
        if (nextTier === progTier && !roundComplete) return;
        progTier = nextTier;
        poolDrawerOpen = false;
        customProgDraft = null;
        startNewRound({ autoPlay: true });
        render(container);
        if (currentQuestion?.prog) {
          playProgressionSequence(currentQuestion.prog.chords, container);
        }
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
      startNewRound({ autoPlay: mode === 'noteEar' || mode === 'ear' || mode === 'progression' });
      render(container);
      if (mode === 'progression' && currentQuestion?.prog) {
        playProgressionSequence(currentQuestion.prog.chords, container);
      }
    });

    // Single-Note Ear playback, guess & compare
    container.querySelector('#game-play-note')?.addEventListener('click', () => {
      if (!currentQuestion?.target) return;
      const wasUnplayed = !hasPlayed;
      hasPlayed = true;
      playSingleNoteAudio(currentQuestion.target.midi, inst);
      if (wasUnplayed) render(container);
    });

    container.querySelector('#game-play-note-alt')?.addEventListener('click', () => {
      playSingleNoteAudio(REF_C_MIDI, inst);
    });

    container.querySelectorAll('[data-note-ear-guess]').forEach((btn) => {
      btn.addEventListener('click', () => {
        submitNoteEarAnswer(btn.dataset.noteEarGuess, container);
      });
    });

    container.querySelector('#game-note-compare-yours')?.addEventListener('click', () => {
      if (currentQuestion?.chosenMeta) {
        playSingleNoteAudio(currentQuestion.chosenMeta.midi, inst);
      }
    });

    container.querySelector('#game-note-compare-correct')?.addEventListener('click', () => {
      if (currentQuestion?.target) {
        playSingleNoteAudio(currentQuestion.target.midi, inst);
      }
    });

    // Ear playback
    container.querySelector('#game-play-ear')?.addEventListener('click', () => {
      if (!currentQuestion?.target) return;
      const wasUnplayed = !hasPlayed;
      hasPlayed = true;
      playQuizChord(currentQuestion.target, inst, { strumMode: 'down' });
      if (wasUnplayed) render(container);
    });

    container.querySelector('#game-hint-arp')?.addEventListener('click', () => {
      if (!currentQuestion?.target) return;
      hasPlayed = true;
      playQuizChord(currentQuestion.target, inst, { strumMode: 'arpeggio' });
    });

    // Progression playback controls
    container.querySelector('#game-play-prog')?.addEventListener('click', () => {
      if (!currentQuestion?.prog) return;
      hasPlayed = true;
      playProgressionSequence(currentQuestion.prog.chords, container);
    });

    container.querySelector('#game-hear-blank')?.addEventListener('click', () => {
      if (!currentQuestion?.target) return;
      stopPlayback();
      hasPlayed = true;
      playQuizChord(currentQuestion.target, inst, { strumMode: 'down' });
      const blankCard = container.querySelector(`[data-prog-step="${currentQuestion.blankIdx}"]`);
      if (blankCard) {
        blankCard.classList.add('is-playing');
        const tid = setTimeout(() => blankCard.classList.remove('is-playing'), 650);
        progTimers.push(tid);
      }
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
        stopPlayback();
        playQuizChord(currentQuestion.chosenChord, inst, { strumMode: 'down' });
      }
    });

    container.querySelector('#game-compare-correct')?.addEventListener('click', () => {
      if (currentQuestion?.target) {
        stopPlayback();
        playQuizChord(currentQuestion.target, inst, { strumMode: 'down' });
        if (mode === 'progression' && typeof currentQuestion.blankIdx === 'number') {
          const blankCard = container.querySelector(`[data-prog-step="${currentQuestion.blankIdx}"]`);
          if (blankCard) {
            blankCard.classList.add('is-playing');
            const tid = setTimeout(() => blankCard.classList.remove('is-playing'), 650);
            progTimers.push(tid);
          }
        }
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
      startNewRound({ autoPlay: mode === 'noteEar' || mode === 'ear' || mode === 'progression' });
      render(container);
      if (mode === 'progression' && currentQuestion?.prog) {
        playProgressionSequence(currentQuestion.prog.chords, container);
      }
    });

    container.querySelector('#game-drill-mistakes')?.addEventListener('click', () => {
      startNewRound({
        autoPlay: mode === 'noteEar' || mode === 'ear' || mode === 'progression',
        drillMistakes: roundMistakes,
      });
      render(container);
      if (mode === 'progression' && currentQuestion?.prog) {
        playProgressionSequence(currentQuestion.prog.chords, container);
      }
    });

    container.querySelector('#game-save-card')?.addEventListener('click', () => {
      try {
        shareModalDataUrl = generateScoreCardDataUrl();
        saveCardFeedback = false;
        render(container);
      } catch {
        // ignore canvas error
      }
    });

    const closeShareModal = () => {
      if (!shareModalDataUrl) return;
      shareModalDataUrl = null;
      render(container);
    };

    container.querySelector('#game-share-close')?.addEventListener('click', closeShareModal);
    container.querySelector('#game-share-close-btn')?.addEventListener('click', closeShareModal);
    container.querySelector('#game-share-modal')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeShareModal();
    });

    container.querySelector('#game-share-native')?.addEventListener('click', async () => {
      if (!shareModalDataUrl) return;
      try {
        const filename = `stringstudio-${app.state.instrument}-${mode}.png`;
        const file = dataUrlToPngFile(shareModalDataUrl, filename);
        await navigator.share({
          files: [file],
          title: `${app.t().appName} · ${getModeLabel(mode, t)}`,
        });
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        // Fallback to direct download if native share fails unexpectedly
        const a = document.createElement('a');
        a.href = shareModalDataUrl;
        a.download = `stringstudio-${app.state.instrument}-${mode}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        saveCardFeedback = true;
        render(container);
      }
    });

    container.querySelector('#game-share-download')?.addEventListener('click', () => {
      if (!shareModalDataUrl) return;
      try {
        const a = document.createElement('a');
        a.href = shareModalDataUrl;
        a.download = `stringstudio-${app.state.instrument}-${mode}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        saveCardFeedback = true;
        render(container);
      } catch {
        // ignore download error
      }
    });

    container.querySelectorAll('[data-hear-chord]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stopPlayback();
        const chordId = btn.dataset.hearChord;
        const chord = findChord(inst, chordId);
        if (chord) {
          playQuizChord(chord, inst, { strumMode: 'down' });
        }
      });
    });

    container.querySelectorAll('[data-hear-prog]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const prog = getAllAvailableProgressions(inst).find((p) => p.id === btn.dataset.hearProg);
        if (prog) {
          playProgressionSequence(prog.chords, container, { highlightSteps: false });
        }
      });
    });

    container.querySelectorAll('[data-hear-note-ear]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const midi = Number(btn.dataset.hearNoteEar);
        if (midi) playSingleNoteAudio(midi, inst);
      });
    });

    container.querySelectorAll('[data-hear-midi]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stopPlayback();
        const midi = Number(btn.dataset.hearMidi);
        if (midi) app.synth.playNoteMidi(midi, inst, 0, 0.88);
      });
    });
  }

  return {
    render,
    stop: stopPlayback,
    setMode(nextMode) {
      if (nextMode) {
        stopPlayback();
        mode = nextMode;
        currentQuestion = null;
        shareModalDataUrl = null;
      }
    },
    resetOnInstrumentChange() {
      stopPlayback();
      currentQuestion = null;
      roundComplete = false;
      reviewQueue = null;
      customNoteDraft = null;
      customPoolDraft = null;
      customProgDraft = null;
      poolDrawerOpen = false;
      shareModalDataUrl = null;
    },
  };
}
