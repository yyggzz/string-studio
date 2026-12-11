/**
 * Tab 2: Unified Rhythm, Chord-Switching & Jam Looper Studio
 * Redesigned around a clear, single-screen 3-step workflow:
 *   1. Quick-Start Preset Strip (4 tabs × strictly 1 row of 4 cards on desktop)
 *   2. Live Rhythm Stage (Time Signature 4/4·3/4·6/8·2/4, single-row visual arrow patterns,
 *      beat-grouped clickable strum slots showing whole-beat & half-beat structure,
 *      integrated Play/BPM controls, compact Current & Next chord previews)
 *   3. Visual Bar Chord Timeline (explicit 1 bar = 1 chord loop with inline chord picker & compact Save)
 */

import {
  CHORDS,
  DRILL_PRESETS,
  GROOVE_PRESETS,
  NOTE_NAMES,
  PICK_PATTERNS,
  PROGRESSION_PRESETS,
  STRUM_PATTERNS,
  TIME_SIGNATURES,
  findChord,
  getChordName,
  getChordRootStringNumber,
  getInstrumentTuning,
  loadSavedCustomChords,
} from '../data/musicData.js';
import { renderChordBoxSVG } from './chordDiagram.js';

const SAVED_LOOPS_KEY = 'fretflow_saved_loops_v1';
const SLOT_CYCLE = ['D', 'U', 'X', 'A', '-'];
const ALL_PATTERNS = [...STRUM_PATTERNS, ...PICK_PATTERNS];

// Clean monochrome SVG icons for the Mini Backing Band track pills
const BAND_ICONS = {
  drums: `<svg class="pt-track-ico" viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="10" cy="8" rx="6.5" ry="2.8"></ellipse><path d="M3.5 8v5.2c0 1.55 2.91 2.8 6.5 2.8s6.5-1.25 6.5-2.8V8"></path><path d="M6.2 3.5l3.6 3.5M13.8 3.5L10.2 7"></path></svg>`,
  bass: `<svg class="pt-track-ico" viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 13c1.8-4 3.5-4 5.3 0s3.5 4 5.3 0 2.2-2.2 2.4-2.5"></path><line x1="3" y1="6" x2="17" y2="6" stroke-dasharray="2 2.5"></line></svg>`,
  keys: `<svg class="pt-track-ico" viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="14" height="11" rx="2"></rect><line x1="7.5" y1="4.5" x2="7.5" y2="15.5"></line><line x1="12.5" y1="4.5" x2="12.5" y2="15.5"></line><rect x="6.1" y="4.5" width="2.8" height="6" fill="currentColor" stroke="none"></rect><rect x="11.1" y="4.5" width="2.8" height="6" fill="currentColor" stroke="none"></rect></svg>`,
  chord: `<svg class="pt-track-ico" viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g transform="rotate(45 10 10)"><path d="M8.6 1.8h2.8l-.45 2.4h-1.9z"></path><line x1="10" y1="4.2" x2="10" y2="9.4"></line><path d="M10 9.4C12.3 9.4 13.4 10.8 12.5 12.3c-.3.5-.2.9.6 1.5 1.4 1 1.2 4.3-3.1 4.3s-4.5-3.3-3.1-4.3c.8-.6.9-1 .6-1.5C6.6 10.8 7.7 9.4 10 9.4Z"></path><circle cx="10" cy="13.8" r="1.35" fill="currentColor" stroke="none"></circle></g></svg>`,
  metro: `<svg class="pt-track-ico" viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.5 16.5L8.6 3.5h2.8l3.1 13H5.5z"></path><line x1="10" y1="14" x2="14.5" y2="6.5"></line></svg>`,
};
const ICO_PLAY = `<svg class="btn-svg-ico" viewBox="0 0 16 16" width="12" height="12" fill="currentColor" aria-hidden="true"><path d="M4.2 2.8l8.8 5.2-8.8 5.2V2.8z"></path></svg>`;
const ICO_STOP = `<svg class="btn-svg-ico" viewBox="0 0 16 16" width="11" height="11" fill="currentColor" aria-hidden="true"><rect x="3" y="3" width="10" height="10" rx="1.6"></rect></svg>`;
const ICO_ROLL = `<svg class="arp-roll-ico" viewBox="0 0 18 24" width="18" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 2.5 C12.5 4.2, 5.5 6.2, 9 8 C12.5 9.8, 5.5 11.8, 9 13.6 C12.5 15.4, 6.4 17, 9 18.8"></path><path d="M5.4 16.3 L9 21 L12.6 16.3"></path></svg>`;
const ICO_ROLL_SM = `<svg class="arp-roll-ico-sm" viewBox="0 0 18 24" width="11" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 2.5 C12.5 4.2, 5.5 6.2, 9 8 C12.5 9.8, 5.5 11.8, 9 13.6 C12.5 15.4, 6.4 17, 9 18.8"></path><path d="M5.4 16.3 L9 21 L12.6 16.3"></path></svg>`;

export function createPracticeTrainer(app) {
  let stateByInstrument = {
    guitar: {
      bars: ['C', 'G', 'Am', 'F'],
      bpm: 88,
      patternId: 'island',
      customSlots: null,
      activePresetId: 'pop-axis',
      presetTab: 'songs',
    },
    ukulele: {
      bars: ['C', 'G', 'Am', 'F'],
      bpm: 94,
      patternId: 'island',
      customSlots: null,
      activePresetId: 'u-pop-axis',
      presetTab: 'songs',
    },
  };

  // Independent backing-band mixer tracks (toggled live without interrupting playback)
  let drumsOn = true;
  let bassOn = true;
  let keysOn = false;
  let chordAudioOn = true;
  let metronomeOn = false;
  let editingSlotIdx = null;
  let editingArpSlotIdx = null;
  let showSaveRow = false;
  let justSaved = false;

  // Scheduler state
  let isPlaying = false;
  let timerId = null;
  let nextSlotTime = 0;
  let currentSlot = 0;
  let currentBarIdx = 0;
  let barsCompleted = 0;
  let rootEl = null;

  function loadSavedLoops() {
    try {
      const raw = localStorage.getItem(SAVED_LOOPS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  function persistSavedLoops(list) {
    try {
      localStorage.setItem(SAVED_LOOPS_KEY, JSON.stringify(list));
    } catch {
      // ignore storage errors
    }
  }

  function getCfg() {
    return stateByInstrument[app.state.instrument];
  }

  function getPattern() {
    const cfg = getCfg();
    return ALL_PATTERNS.find((p) => p.id === cfg.patternId) || STRUM_PATTERNS[0];
  }

  function isArpeggioPattern(pattern) {
    return pattern?.kind === 'arpeggio';
  }

  function getPatternBaseSlots(pattern, inst = app.state.instrument) {
    if (isArpeggioPattern(pattern) && inst === 'ukulele' && Array.isArray(pattern.slotsUke)) {
      return pattern.slotsUke;
    }
    return pattern.slots;
  }

  function getPatternTitle(pattern, inst, lang) {
    if (inst === 'ukulele') {
      if (lang === 'zh' && pattern.nameUkeZh) return pattern.nameUkeZh;
      if (lang !== 'zh' && pattern.nameUkeEn) return pattern.nameUkeEn;
    }
    return lang === 'zh' ? pattern.nameZh : pattern.nameEn;
  }

  function getPatternDesc(pattern, inst, lang) {
    if (inst === 'ukulele') {
      if (lang === 'zh' && pattern.descUkeZh) return pattern.descUkeZh;
      if (lang !== 'zh' && pattern.descUkeEn) return pattern.descUkeEn;
    }
    return lang === 'zh' ? pattern.descZh : pattern.descEn;
  }

  function isValidSlotToken(tok, isArp, inst) {
    if (tok === '-' || tok === 'A' || tok === 'X') return true;
    if (isArp) {
      const maxStr = inst === 'ukulele' ? 4 : 6;
      const parts = String(tok || '').split('+');
      if (!parts.length) return false;
      return parts.every((part) => {
        if (part === 'R') return inst !== 'ukulele';
        const n = Number(part);
        return Number.isInteger(n) && n >= 1 && n <= maxStr;
      });
    }
    return tok === 'D' || tok === 'U';
  }

  function getActiveSlots(cfg, pattern, inst = app.state.instrument) {
    const base = getPatternBaseSlots(pattern, inst);
    const isArp = isArpeggioPattern(pattern);
    if (
      Array.isArray(cfg.customSlots) &&
      cfg.customSlots.length === base.length &&
      cfg.customSlots.every((tok) => isValidSlotToken(tok, isArp, inst))
    ) {
      return cfg.customSlots;
    }
    return base;
  }

  function slotsEqual(a, b) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]);
  }

  function formatArrows(slots, pattern) {
    if (isArpeggioPattern(pattern)) {
      return slots.map((tok) => (tok === '-' ? '·' : tok === 'A' ? '⤋' : tok === 'X' ? '×' : tok)).join(' ');
    }
    return slots
      .map((tok) => (tok === 'D' ? '↓' : tok === 'U' ? '↑' : tok === 'X' ? '×' : tok === 'A' ? '⤋' : '·'))
      .join('');
  }

  function resolveArpeggioStrings(tok, rootStrNum) {
    if (!tok || tok === '-') return [];
    return String(tok)
      .split('+')
      .map((part) => (part === 'R' ? rootStrNum : Number(part)))
      .filter((n) => Number.isInteger(n) && n >= 1);
  }

  function noteNameToPc(noteName) {
    if (!noteName) return 0;
    const flatMap = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#' };
    const norm = flatMap[noteName] || noteName;
    const idx = NOTE_NAMES.indexOf(norm);
    return idx >= 0 ? idx : 0;
  }

  // Returns { rootMidi, fifthMidi } in warm electric-bass register (D2=38 .. C#3=49), respecting slash chords
  function getChordBassPair(chord) {
    let bassNoteName = chord?.root || 'C';
    if (chord?.id && chord.id.includes('/')) {
      const slashPart = chord.id.split('/')[1];
      if (slashPart) bassNoteName = slashPart;
    }
    const pc = noteNameToPc(bassNoteName);
    // Keep bass in MIDI 38..49 (D2..C#3) so it stays deep yet audible on phone/laptop speakers
    let rootMidi = 36 + pc;
    if (rootMidi < 38) rootMidi += 12;
    const fifthMidi = rootMidi + 7 <= 53 ? rootMidi + 7 : rootMidi - 5;
    return { rootMidi, fifthMidi };
  }

  // Extracts a warm mid-register Rhodes chord voicing (MIDI 55..70) from the active chord's sounding tones
  function getChordKeysVoicing(chord, inst) {
    const tuning = getInstrumentTuning(inst, app.state.lowG);
    const pcs = new Set();
    if (chord?.frets) {
      chord.frets.forEach((f, sIdx) => {
        if (f >= 0 && tuning[sIdx]) {
          pcs.add((tuning[sIdx].midi + f) % 12);
        }
      });
    }
    if (pcs.size === 0) {
      const r = noteNameToPc(chord?.root || 'C');
      pcs.add(r);
      pcs.add((r + 4) % 12);
      pcs.add((r + 7) % 12);
    }
    const rootPc = noteNameToPc(chord?.root || 'C');
    const orderedPcs = [...pcs].sort((a, b) => ((a - rootPc + 12) % 12) - ((b - rootPc + 12) % 12));
    // Place root around G3..F#4 (55..66) and stack chord tones smoothly upward
    let baseRoot = 60 + rootPc;
    if (baseRoot > 66) baseRoot -= 12;
    const voicing = [baseRoot];
    orderedPcs.slice(1, 4).forEach((pc) => {
      let m = 60 + pc;
      while (m <= baseRoot) m += 12;
      while (m - baseRoot > 14) m -= 12;
      voicing.push(m);
    });
    return voicing.sort((a, b) => a - b);
  }

  function scheduleBandTracks(slotIdx, audioTime, pattern, chord, inst, slotDuration) {
    const sig = pattern.timeSig || '4/4';
    const pid = pattern.id || 'island';
    const isArp = isArpeggioPattern(pattern);

    // 1) Backing Drums: style-matched acoustic groove (softer rimshot/hat touch in arpeggio mode)
    if (drumsOn) {
      if (isArp) {
        if (sig === '3/4') {
          if (slotIdx === 0) app.synth.playDrumHit('kick', audioTime, 0.56);
          if (slotIdx === 2 || slotIdx === 4) app.synth.playDrumHit('rim', audioTime, 0.44);
          if (slotIdx % 2 === 0) app.synth.playDrumHit('hat', audioTime, slotIdx === 0 ? 0.36 : 0.24);
        } else if (sig === '6/8') {
          if (slotIdx === 0) app.synth.playDrumHit('kick', audioTime, 0.58);
          if (slotIdx === 3) app.synth.playDrumHit('rim', audioTime, 0.48);
          app.synth.playDrumHit('hat', audioTime, slotIdx === 0 || slotIdx === 3 ? 0.36 : 0.22);
        } else if (sig === '2/4') {
          if (slotIdx === 0) app.synth.playDrumHit('kick', audioTime, 0.56);
          if (slotIdx === 2) app.synth.playDrumHit('rim', audioTime, 0.46);
          app.synth.playDrumHit('hat', audioTime, slotIdx % 2 === 0 ? 0.34 : 0.22);
        } else {
          // Gentle 4/4 acoustic ballad drums for fingerpicking
          if (slotIdx === 0 || slotIdx === 4) {
            app.synth.playDrumHit('kick', audioTime, slotIdx === 0 ? 0.58 : 0.46);
          }
          if (slotIdx === 2 || slotIdx === 6) app.synth.playDrumHit('rim', audioTime, 0.48);
          app.synth.playDrumHit('hat', audioTime, slotIdx % 2 === 0 ? 0.34 : 0.2);
        }
      } else if (sig === '3/4') {
        if (slotIdx === 0) app.synth.playDrumHit('kick', audioTime, 0.84);
        if (slotIdx === 2 || slotIdx === 4) app.synth.playDrumHit('rim', audioTime, 0.66);
        if (slotIdx === 0 || slotIdx === 2 || slotIdx === 3 || slotIdx === 4 || slotIdx === 5) {
          app.synth.playDrumHit('hat', audioTime, slotIdx % 2 === 0 ? 0.56 : 0.36);
        }
      } else if (sig === '6/8') {
        if (slotIdx === 0) app.synth.playDrumHit('kick', audioTime, 0.86);
        if (slotIdx === 2) app.synth.playDrumHit('kick', audioTime, 0.52);
        if (slotIdx === 3) app.synth.playDrumHit('snare', audioTime, 0.78);
        app.synth.playDrumHit(slotIdx === 5 ? 'hatOpen' : 'hat', audioTime, slotIdx === 0 || slotIdx === 3 ? 0.62 : 0.4);
      } else if (sig === '2/4') {
        if (slotIdx === 0) app.synth.playDrumHit('kick', audioTime, 0.84);
        if (slotIdx === 2) app.synth.playDrumHit('snare', audioTime, 0.76);
        app.synth.playDrumHit('hat', audioTime, slotIdx % 2 === 0 ? 0.58 : 0.38);
      } else {
        // 4/4 patterns (8 slots: 0..7)
        if (pid === 'all-downs') {
          if (slotIdx === 0 || slotIdx === 4) app.synth.playDrumHit('kick', audioTime, 0.78);
          if (slotIdx === 2 || slotIdx === 6) app.synth.playDrumHit('rim', audioTime, 0.64);
          if (slotIdx % 2 === 0) app.synth.playDrumHit('hat', audioTime, slotIdx === 0 ? 0.58 : 0.44);
        } else if (pid === 'chuck') {
          if (slotIdx === 0 || slotIdx === 3 || slotIdx === 5) {
            app.synth.playDrumHit('kick', audioTime, slotIdx === 0 ? 0.88 : 0.68);
          }
          if (slotIdx === 2 || slotIdx === 6) app.synth.playDrumHit('snare', audioTime, 0.82);
          app.synth.playDrumHit(slotIdx === 7 ? 'hatOpen' : 'hat', audioTime, slotIdx % 2 === 0 ? 0.6 : 0.38);
        } else if (pid === 'folk') {
          if (slotIdx === 0 || slotIdx === 4) app.synth.playDrumHit('kick', audioTime, 0.82);
          if (slotIdx === 2 || slotIdx === 6) app.synth.playDrumHit('snare', audioTime, 0.74);
          app.synth.playDrumHit('hat', audioTime, slotIdx % 2 === 0 ? 0.56 : 0.36);
        } else {
          // Island Pop (default 4/4): syncopated kick on 1, 2&, 3 + crisp 2/4 snare + hi-hat groove
          if (slotIdx === 0 || slotIdx === 3 || slotIdx === 4) {
            app.synth.playDrumHit('kick', audioTime, slotIdx === 0 ? 0.88 : slotIdx === 4 ? 0.74 : 0.62);
          }
          if (slotIdx === 2 || slotIdx === 6) app.synth.playDrumHit('snare', audioTime, 0.78);
          app.synth.playDrumHit(slotIdx === 7 ? 'hatOpen' : 'hat', audioTime, slotIdx % 2 === 0 ? 0.58 : 0.38);
        }
      }
    }

    // 2) Chord-Aware Finger Bass locked to the kick groove
    if (bassOn) {
      const { rootMidi, fifthMidi } = getChordBassPair(chord);
      const bScale = isArp ? 0.8 : 1.0;
      if (sig === '3/4') {
        if (slotIdx === 0) app.synth.playBassNote(rootMidi, audioTime, slotDuration * 2.2, 0.76 * bScale);
        else if (slotIdx === 2) app.synth.playBassNote(fifthMidi, audioTime, slotDuration * 1.7, 0.58 * bScale);
        else if (slotIdx === 4) app.synth.playBassNote(fifthMidi, audioTime, slotDuration * 1.6, 0.52 * bScale);
      } else if (sig === '6/8') {
        if (slotIdx === 0) app.synth.playBassNote(rootMidi, audioTime, slotDuration * 2.7, 0.78 * bScale);
        else if (slotIdx === 3) app.synth.playBassNote(fifthMidi, audioTime, slotDuration * 2.7, 0.64 * bScale);
      } else if (sig === '2/4') {
        if (slotIdx === 0) app.synth.playBassNote(rootMidi, audioTime, slotDuration * 1.8, 0.76 * bScale);
        else if (slotIdx === 2) app.synth.playBassNote(fifthMidi, audioTime, slotDuration * 1.8, 0.62 * bScale);
      } else if (pid === 'island') {
        if (slotIdx === 0) app.synth.playBassNote(rootMidi, audioTime, slotDuration * 2.7, 0.78 * bScale);
        else if (slotIdx === 3) app.synth.playBassNote(rootMidi, audioTime, slotDuration * 0.95, 0.58 * bScale);
        else if (slotIdx === 4) app.synth.playBassNote(fifthMidi, audioTime, slotDuration * 3.4, 0.66 * bScale);
      } else if (pid === 'chuck') {
        if (slotIdx === 0) app.synth.playBassNote(rootMidi, audioTime, slotDuration * 2.5, 0.78 * bScale);
        else if (slotIdx === 3) app.synth.playBassNote(fifthMidi, audioTime, slotDuration * 1.8, 0.64 * bScale);
        else if (slotIdx === 5) app.synth.playBassNote(rootMidi, audioTime, slotDuration * 2.4, 0.66 * bScale);
      } else {
        if (slotIdx === 0) app.synth.playBassNote(rootMidi, audioTime, slotDuration * 3.5, 0.76 * bScale);
        else if (slotIdx === 4) app.synth.playBassNote(fifthMidi, audioTime, slotDuration * 3.5, 0.64 * bScale);
      }
    }

    // 3) Warm Mellow Rhodes Electric Piano Pad
    if (keysOn) {
      const voicing = getChordKeysVoicing(chord, inst);
      const kScale = isArp ? 0.82 : 1.0;
      if (slotIdx === 0) {
        const holdSlots = sig === '2/4' ? 3.8 : sig === '3/4' ? 5.6 : sig === '6/8' ? 2.9 : 3.9;
        app.synth.playKeysChord(voicing, audioTime, slotDuration * holdSlots, 0.44 * kScale);
      } else if ((sig === '4/4' && slotIdx === 4) || (sig === '6/8' && slotIdx === 3)) {
        const holdSlots = sig === '6/8' ? 2.8 : 3.8;
        app.synth.playKeysChord(voicing, audioTime, slotDuration * holdSlots, 0.3 * kScale);
      }
    }
  }

  let startSessionId = 0;

  function stop() {
    startSessionId++;
    isPlaying = false;
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
    app.syncWakeLock?.();
    if (rootEl) {
      updatePlaybackUI();
    }
  }

  function start() {
    if (isPlaying) return;
    app.synth.unlock();
    const ctx = app.synth.ensureContext();
    app.synth._notifyIfMuted?.(ctx);
    const sid = ++startSessionId;
    isPlaying = true;
    editingSlotIdx = null;
    currentSlot = 0;
    currentBarIdx = 0;
    barsCompleted = 0;
    app.syncWakeLock?.();
    updatePlaybackUI();

    const beginScheduler = () => {
      if (!isPlaying || startSessionId !== sid) return;
      nextSlotTime = ctx.currentTime + 0.06;
      const scheduleAhead = 0.12;
      timerId = setInterval(() => {
        if (!isPlaying || startSessionId !== sid) return;
        const cfg = getCfg();
        const pattern = getPattern();
        const slots = getActiveSlots(cfg, pattern, app.state.instrument);
        const slotDuration = 60 / cfg.bpm / pattern.subdivisions;

        while (nextSlotTime < ctx.currentTime + scheduleAhead) {
          scheduleSlot(currentSlot, currentBarIdx, nextSlotTime, pattern, slots, cfg, slotDuration, sid);
          nextSlotTime += slotDuration;
          currentSlot++;

          if (currentSlot >= slots.length) {
            const finishedChordId = cfg.bars[currentBarIdx];
            currentSlot = 0;
            currentBarIdx = (currentBarIdx + 1) % cfg.bars.length;
            barsCompleted++;
            app.trackDrillBar?.(finishedChordId, cfg.bpm);
          }
        }
      }, 25);
    };

    if (ctx.state !== 'running' && typeof ctx.resume === 'function') {
      ctx
        .resume()
        .then(beginScheduler)
        .catch(() => {
          if (startSessionId === sid) stop();
        });
    } else {
      beginScheduler();
    }
  }

  function scheduleSlot(slotIdx, barIdx, audioTime, pattern, slots, cfg, slotDuration, sid) {
    const inst = app.state.instrument;
    const chord = findChord(inst, cfg.bars[barIdx]);
    const token = slots[slotIdx];
    const clickEvery = pattern.clickEvery || pattern.subdivisions;
    const isBeatStart = slotIdx % clickEvery === 0;
    const isAccent = Array.isArray(pattern.accentSlots) ? pattern.accentSlots.includes(slotIdx) : slotIdx === 0;

    if (metronomeOn && isBeatStart) {
      app.synth.playClick(slotIdx === 0, audioTime, { gain: 1.3 });
    }

    scheduleBandTracks(slotIdx, audioTime, pattern, chord, inst, slotDuration);

    if (chordAudioOn && token !== '-') {
      const nextSlotIsRest = slots[(slotIdx + 1) % slots.length] === '-';
      if (token === 'A') {
        const maxRollDuration = nextSlotIsRest
          ? Math.min(0.2, slotDuration * 0.9)
          : Math.min(0.16, slotDuration * 0.6);
        app.synth.strumChord(chord, inst, {
          mode: 'roll',
          when: audioTime,
          lowG: app.state.lowG,
          velocity: isAccent ? 0.72 : 0.64,
          maxRollDuration,
        });
      } else if (isArpeggioPattern(pattern)) {
        if (token === 'X') {
          app.synth.playSlap(inst, audioTime, isAccent ? 0.78 : 0.7, chord, app.state.lowG);
        } else {
          const rootStrNum = getChordRootStringNumber(chord, inst, app.state.lowG);
          const strings = resolveArpeggioStrings(token, rootStrNum);
          const isPinch = strings.length > 1;
          const velocity = isAccent ? (isPinch ? 0.76 : 0.72) : isPinch ? 0.7 : 0.58;
          app.synth.pluckChordStrings(chord, inst, strings, {
            when: audioTime,
            lowG: app.state.lowG,
            velocity,
          });
        }
      } else {
        const mode = token === 'D' ? 'down' : token === 'U' ? 'up' : 'chuck';
        const velocity = token === 'X' ? 0.64 : isAccent ? 0.64 : token === 'U' ? 0.48 : 0.56;
        app.synth.strumChord(chord, inst, {
          mode,
          when: audioTime,
          lowG: app.state.lowG,
          velocity,
        });
      }
    }

    const delayMs = Math.max(0, (audioTime - app.synth.ctx.currentTime) * 1000);
    const barSnapshot = barsCompleted;
    const bpmSnapshot = cfg.bpm;
    const totalSlots = slots.length;
    setTimeout(() => {
      if (!isPlaying || startSessionId !== sid || !rootEl) return;
      highlightActiveStep(slotIdx, barIdx, barSnapshot, bpmSnapshot, totalSlots);
    }, delayMs);
  }

  function highlightActiveStep(slotIdx, barIdx, barCount, bpmVal, totalSlots) {
    if (!rootEl) return;
    const cfg = getCfg();
    const inst = app.state.instrument;
    const lang = app.state.lang;
    const t = app.t().practice;

    rootEl.querySelectorAll('.strum-slot').forEach((el, idx) => {
      el.classList.toggle('is-current', idx === slotIdx);
    });

    rootEl.querySelectorAll('.bar-slot').forEach((el, idx) => {
      el.classList.toggle('is-playing', idx === barIdx);
    });

    const curChord = findChord(inst, cfg.bars[barIdx]);
    const nextChord = findChord(inst, cfg.bars[(barIdx + 1) % cfg.bars.length]);
    const isAnticipating = slotIdx >= Math.max(1, totalSlots - 2);

    const curHost = rootEl.querySelector('#pt-current-card');
    const nextHost = rootEl.querySelector('#pt-next-card');
    if (curHost && curHost.dataset.chordId !== curChord.id) {
      curHost.dataset.chordId = curChord.id;
      curHost.querySelector('.pt-chord-name').textContent = getChordName(curChord, lang);
      curHost.querySelector('.pt-chord-svg').innerHTML = renderChordBoxSVG(curChord, inst, {
        lowG: app.state.lowG,
        compact: true,
        lang,
      });

      // Dynamically update root-string hint ('5弦' / '6弦' / '4弦') on arpeggio 'R' cells when chord changes
      const rootStrNum = getChordRootStringNumber(curChord, inst, app.state.lowG);
      rootEl.querySelectorAll('.strum-slot[data-arp-root]').forEach((el) => {
        const tok = el.dataset.arpRoot;
        const lbl = el.querySelector('.slot-label');
        if (!lbl) return;
        if (tok === 'R') {
          lbl.textContent = lang === 'zh' ? `${rootStrNum}${t.arpStringSuffix}` : `Str ${rootStrNum}`;
        } else if (tok.startsWith('R+')) {
          const rest = tok.slice(1);
          lbl.textContent = lang === 'zh' ? `${rootStrNum}${rest}${t.arpStringSuffix}` : `S${rootStrNum}${rest}`;
        }
      });
    }
    if (nextHost) {
      nextHost.classList.toggle('is-alert', isAnticipating);
      if (nextHost.dataset.chordId !== nextChord.id) {
        nextHost.dataset.chordId = nextChord.id;
        nextHost.querySelector('.pt-chord-name').textContent = getChordName(nextChord, lang);
        nextHost.querySelector('.pt-chord-svg').innerHTML = renderChordBoxSVG(nextChord, inst, {
          lowG: app.state.lowG,
          compact: true,
          lang,
        });
      }
    }

    const barEl = rootEl.querySelector('#pt-bar-count');
    if (barEl) barEl.textContent = String(barCount);

    const bpmReadout = rootEl.querySelector('#pt-bpm-val');
    const bpmSlider = rootEl.querySelector('#pt-bpm-slider');
    if (bpmReadout) bpmReadout.textContent = `${bpmVal} BPM`;
    if (bpmSlider && Number(bpmSlider.value) !== bpmVal) bpmSlider.value = String(bpmVal);
  }

  function updatePlaybackUI() {
    if (!rootEl) return;
    const t = app.t().practice;
    const toggleBtn = rootEl.querySelector('#pt-toggle-play');
    if (toggleBtn) {
      toggleBtn.innerHTML = `${isPlaying ? `${ICO_STOP} ${t.stop}` : `${ICO_PLAY} ${t.start}`} <kbd class="kbd-hint" aria-hidden="true">Space</kbd>`;
      toggleBtn.classList.toggle('is-stop', isPlaying);
    }
    if (!isPlaying) {
      rootEl.querySelectorAll('.strum-slot').forEach((el) => el.classList.remove('is-current'));
      rootEl.querySelectorAll('.bar-slot').forEach((el) => el.classList.remove('is-playing'));
      rootEl.querySelector('#pt-next-card')?.classList.remove('is-alert');
    }
  }

  function tokenSymbol(tok, t) {
    if (tok === 'D') return { arrow: '↓', label: t.down, cls: 'tok-d' };
    if (tok === 'U') return { arrow: '↑', label: t.up, cls: 'tok-u' };
    if (tok === 'X') return { arrow: '×', label: t.chuck, cls: 'tok-x' };
    if (tok === 'A') return { arrow: ICO_ROLL, label: t.roll, cls: 'tok-roll' };
    return { arrow: '·', label: t.rest, cls: 'tok-r' };
  }

  function arpeggioTokenSymbol(tok, rootStrNum, t, lang) {
    if (!tok || tok === '-') return { arrow: '·', label: t.rest, cls: 'tok-r', rootAttr: '' };
    const s = String(tok);
    if (s === 'A') return { arrow: ICO_ROLL, label: t.roll, cls: 'tok-roll', rootAttr: '' };
    if (s === 'X') return { arrow: '×', label: t.slap, cls: 'tok-x', rootAttr: '' };
    if (s === 'R') {
      return {
        arrow: t.arpRoot,
        label: lang === 'zh' ? `${rootStrNum}${t.arpStringSuffix}` : `Str ${rootStrNum}`,
        cls: 'tok-arp-root',
        rootAttr: 'R',
      };
    }
    if (s.startsWith('R+')) {
      const rest = s.slice(1);
      const compactCls = s.length >= 5 ? 'is-extra-compact-tok' : 'is-compact-tok';
      return {
        arrow: `${t.arpRoot}${rest}`,
        label: lang === 'zh' ? `${rootStrNum}${rest}${t.arpStringSuffix}` : `S${rootStrNum}${rest}`,
        cls: `tok-arp-root ${compactCls}`,
        rootAttr: s,
      };
    }
    if (s.includes('+')) {
      const compactCls = s.length >= 5 ? 'is-extra-compact-tok' : 'is-compact-tok';
      return {
        arrow: s,
        label: t.arpPinch,
        cls: `tok-arp-pinch ${compactCls}`,
        rootAttr: '',
      };
    }
    return {
      arrow: s,
      label: lang === 'zh' ? `${s}${t.arpStringSuffix}` : `Str ${s}`,
      cls: 'tok-arp-str',
      rootAttr: '',
    };
  }

  function setBarLength(len) {
    const cfg = getCfg();
    const cur = cfg.bars;
    if (len === cur.length) return;
    if (len < cur.length) {
      cfg.bars = cur.slice(0, len);
    } else {
      const next = [...cur];
      while (next.length < len) {
        next.push(cur[next.length % cur.length]);
      }
      cfg.bars = next;
    }
    cfg.activePresetId = null;
    if (editingSlotIdx !== null && editingSlotIdx >= cfg.bars.length) {
      editingSlotIdx = null;
    }
  }

  function buildBeatGroupsHtml(pattern, activeSlots, t, previewChord, inst, lang) {
    const groupSize = pattern.groupSize || 2;
    const is68 = pattern.timeSig === '6/8';
    const isArp = isArpeggioPattern(pattern);
    const rootStrNum = isArp ? getChordRootStringNumber(previewChord, inst, app.state.lowG) : 5;
    const numGroups = Math.ceil(activeSlots.length / groupSize);
    const groups = [];

    for (let g = 0; g < numGroups; g++) {
      const startIdx = g * groupSize;
      const endIdx = Math.min(activeSlots.length, startIdx + groupSize);
      const groupTitle = is68
        ? g === 0
          ? t.group68First
          : t.group68Second
        : `${t.beatGroupPrefix}${g + 1}${t.beatGroupSuffix}`;

      let slotsHtml = '';
      for (let idx = startIdx; idx < endIdx; idx++) {
        const tok = activeSlots[idx];
        const isFirstInGroup = idx === startIdx;
        if (isArp) {
          const info = arpeggioTokenSymbol(tok, rootStrNum, t, lang);
          const rootData = info.rootAttr ? ` data-arp-root="${info.rootAttr}"` : '';
          const isEditingThis = editingArpSlotIdx === idx;
          slotsHtml += `<button type="button" class="strum-slot is-arp ${info.cls} ${isFirstInGroup ? 'is-onbeat' : 'is-offbeat'}${isEditingThis ? ' is-editing' : ''}" data-slot-idx="${idx}"${rootData} aria-expanded="${isEditingThis}" title="${t.arpSlotTooltip}">
            <span class="slot-arrow">${info.arrow}</span>
            <span class="slot-label">${info.label}</span>
          </button>`;
        } else {
          const info = tokenSymbol(tok, t);
          slotsHtml += `<button type="button" class="strum-slot ${info.cls} ${isFirstInGroup ? 'is-onbeat' : 'is-offbeat'}" data-slot-idx="${idx}" title="${t.clickBeatTooltip}">
            <span class="slot-arrow">${info.arrow}</span>
            <span class="slot-label">${info.label}</span>
          </button>`;
        }
      }

      groups.push(`<div class="strum-beat-group ${g === 0 ? 'is-strong-group' : ''} ${is68 ? 'is-triplet-group' : ''}">
        <div class="beat-group-head">${groupTitle}</div>
        <div class="beat-group-cells">${slotsHtml}</div>
      </div>`);
    }

    return `<div class="strum-groups-track is-groups-${numGroups}">${groups.join('')}</div>`;
  }

  function buildArpEditorHtml(pattern, activeSlots, previewChord, inst, lang, t) {
    if (editingArpSlotIdx === null || editingArpSlotIdx < 0 || editingArpSlotIdx >= activeSlots.length) {
      return '';
    }
    const idx = editingArpSlotIdx;
    const curTok = activeSlots[idx] || '-';
    const is68 = pattern.timeSig === '6/8';
    const groupSize = pattern.groupSize || 2;
    const rootStrNum = getChordRootStringNumber(previewChord, inst, app.state.lowG);

    let beatDesc = '';
    if (is68) {
      beatDesc = `${t.beatGroupPrefix}${idx + 1}${t.beatGroupSuffix}`;
    } else {
      const beatNum = Math.floor(idx / groupSize) + 1;
      const subLabel = idx % groupSize === 0 ? t.beatDownLabel : t.beatHalfLabel;
      beatDesc = `${t.beatGroupPrefix}${beatNum}${t.beatGroupSuffix} · ${subLabel}`;
    }

    const singleItems =
      inst === 'ukulele'
        ? [
            { tok: '4', label: '4' },
            { tok: '3', label: '3' },
            { tok: '2', label: '2' },
            { tok: '1', label: '1' },
            { tok: '-', label: `· ${t.rest}`, cls: 'is-rest' },
          ]
        : [
            {
              tok: 'R',
              label: lang === 'zh' ? `${t.arpRoot} (${rootStrNum}弦)` : `${t.arpRoot} (Str ${rootStrNum})`,
              cls: 'is-root',
            },
            { tok: '6', label: '6' },
            { tok: '5', label: '5' },
            { tok: '4', label: '4' },
            { tok: '3', label: '3' },
            { tok: '2', label: '2' },
            { tok: '1', label: '1' },
            { tok: '-', label: `· ${t.rest}`, cls: 'is-rest' },
          ];

    const pinchItems =
      inst === 'ukulele'
        ? [
            { tok: '4+1', label: '4+1' },
            { tok: '4+2', label: '4+2' },
            { tok: '1+2', label: '1+2' },
            { tok: '2+3', label: '2+3' },
            { tok: '1+2+3', label: '1+2+3' },
          ]
        : [
            { tok: 'R+1', label: `${t.arpRoot}+1`, cls: 'is-root' },
            { tok: 'R+2', label: `${t.arpRoot}+2`, cls: 'is-root' },
            { tok: 'R+3', label: `${t.arpRoot}+3`, cls: 'is-root' },
            { tok: '1+2', label: '1+2' },
            { tok: '2+3', label: '2+3' },
            { tok: '1+2+3', label: '1+2+3' },
          ];

    const fxItems = [
      { tok: 'A', label: `${ICO_ROLL_SM}${t.roll}`, cls: 'is-roll' },
      { tok: 'X', label: `× ${t.slap}`, cls: 'is-slap' },
    ];

    const renderChips = (items) =>
      items
        .map(
          (item) => `<button type="button" class="pt-arp-chip ${item.cls || ''} ${curTok === item.tok ? 'is-active' : ''}" data-arp-pick="${item.tok}">${item.label}</button>`
        )
        .join('');

    return `<div class="pt-arp-editor" role="region" aria-label="${t.arpEditorPrefix} ${beatDesc}">
      <div class="pt-arp-editor-head">
        <span class="pt-arp-editor-title">${t.arpEditorPrefix} <strong>${beatDesc}</strong></span>
        <div class="pt-arp-editor-nav">
          <button type="button" class="btn-pill pt-arp-nav-btn" id="pt-arp-prev" title="${t.arpPrevSlot}" aria-label="${t.arpPrevSlot}">‹</button>
          <button type="button" class="btn-pill pt-arp-nav-btn" id="pt-arp-next" title="${t.arpNextSlot}" aria-label="${t.arpNextSlot}">›</button>
          <button type="button" class="btn-pill pt-arp-done-btn" id="pt-arp-done">${t.arpDone}</button>
        </div>
      </div>
      <div class="pt-arp-editor-row">
        <span class="pt-arp-row-label">${t.arpRowSingle}</span>
        <div class="pt-arp-chips">${renderChips(singleItems)}</div>
      </div>
      <div class="pt-arp-editor-row">
        <span class="pt-arp-row-label">${t.arpRowPinch}</span>
        <div class="pt-arp-chips">${renderChips(pinchItems)}</div>
      </div>
      <div class="pt-arp-editor-row">
        <span class="pt-arp-row-label">${t.arpRowFx}</span>
        <div class="pt-arp-chips">${renderChips(fxItems)}</div>
      </div>
    </div>`;
  }

  function render(container) {
    rootEl = container;
    const t = app.t().practice;
    const lang = app.state.lang;
    const inst = app.state.instrument;
    const cfg = getCfg();
    const pattern = getPattern();
    const isArpMode = isArpeggioPattern(pattern);
    const baseSlots = getPatternBaseSlots(pattern, inst);
    const activeSlots = getActiveSlots(cfg, pattern, inst);
    const isCustomPattern =
      Array.isArray(cfg.customSlots) &&
      cfg.customSlots.length === baseSlots.length &&
      !slotsEqual(cfg.customSlots, baseSlots);
    if (!isArpMode || (editingArpSlotIdx !== null && editingArpSlotIdx >= activeSlots.length)) {
      editingArpSlotIdx = null;
    }
    const allChords = CHORDS[inst];
    const customChords = loadSavedCustomChords(inst);
    const availableChords = [...allChords, ...customChords];
    const drillPresets = DRILL_PRESETS[inst];
    const songPresets = PROGRESSION_PRESETS[inst];
    const groovePresets = GROOVE_PRESETS[inst];
    const savedLoops = loadSavedLoops().filter((l) => l.instrument === inst);

    // Ensure valid chord IDs for active instrument (built-in + Tab 1 saved custom chords)
    cfg.bars = cfg.bars.map((cid) => (availableChords.some((c) => c.id === cid) ? cid : allChords[0].id));
    if (cfg.bars.length < 2) {
      cfg.bars = [allChords[0].id, allChords[1].id];
    }

    const previewIdx = editingSlotIdx ?? 0;
    const curChord = findChord(inst, cfg.bars[previewIdx]);
    const nextChord = findChord(inst, cfg.bars[(previewIdx + 1) % cfg.bars.length]);

    const gridModifier =
      cfg.bars.length === 2 ? 'is-two' : cfg.bars.length === 3 ? 'is-three' : cfg.bars.length === 8 ? 'is-eight' : '';

    const activeTimeSig = pattern.timeSig || '4/4';
    const patternPool = isArpMode ? PICK_PATTERNS : STRUM_PATTERNS;
    const patternsForTimeSig = patternPool.filter((p) => !p.hidden && (p.timeSig || '4/4') === activeTimeSig);
    const presetTab = cfg.presetTab || 'songs';
    const activePresets =
      presetTab === 'drills' ? drillPresets : presetTab === 'songs' ? songPresets : groovePresets;

    const escapeHtml = (str) =>
      String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    container.innerHTML = `
      <div class="section-header">
        <div>
          <h2 class="section-title">${t.title}</h2>
          <p class="section-subtitle">${t.subtitle}</p>
        </div>
      </div>

      <!-- 1. Compact Quick-Start Preset Strip (always 1 single row of 4 cards on desktop) -->
      <div class="card pt-preset-strip">
        <div class="pt-preset-head">
          <div class="pt-preset-tabs">
            <span class="pt-strip-label">${t.quickPresets}</span>
            <button type="button" class="btn-pill ${presetTab === 'drills' ? 'is-active' : ''}" data-preset-tab="drills">${t.presetDrills}</button>
            <button type="button" class="btn-pill ${presetTab === 'songs' ? 'is-active' : ''}" data-preset-tab="songs">${t.presetSongs}</button>
            <button type="button" class="btn-pill ${presetTab === 'grooves' ? 'is-active' : ''}" data-preset-tab="grooves">${t.presetGrooves}</button>
            <button type="button" class="btn-pill ${presetTab === 'saved' ? 'is-active' : ''}" data-preset-tab="saved">
              ${t.presetSaved}${savedLoops.length ? ` (${savedLoops.length})` : ''}
            </button>
          </div>
        </div>

        ${
          presetTab === 'saved'
            ? savedLoops.length
              ? `<div class="pt-preset-pills">
                  ${savedLoops
                    .map((sl) => {
                      const seqLabel = sl.chords.map((cid) => getChordName(findChord(inst, cid), lang)).join(' → ');
                      return `<div class="pt-saved-chip ${cfg.activePresetId === sl.id ? 'is-active' : ''}">
                        <button type="button" class="pt-saved-load" data-load-saved="${sl.id}">
                          <strong>${escapeHtml(sl.name)}</strong>
                          <span>${escapeHtml(seqLabel)} · ${sl.bpm} BPM</span>
                        </button>
                        <button type="button" class="pt-saved-del" data-del-saved="${sl.id}" title="${t.delete}" aria-label="${t.delete}">×</button>
                      </div>`;
                    })
                    .join('')}
                </div>`
              : `<p class="hint-text pt-empty-saved">${t.noSaved}</p>`
            : `<div class="pt-preset-pills">
                ${activePresets
                  .map((pr) => {
                    const prPat = ALL_PATTERNS.find((p) => p.id === pr.patternId);
                    const sigBadge = prPat ? prPat.timeSig : '4/4';
                    return `<button type="button" class="pt-preset-chip ${cfg.activePresetId === pr.id ? 'is-active' : ''}" data-preset-id="${pr.id}">
                      <span class="pt-preset-top">
                        <strong>${lang === 'zh' ? pr.nameZh : pr.nameEn}</strong>
                        <em class="pt-sig-mini">${sigBadge}</em>
                      </span>
                      <span class="pt-preset-meta">${pr.chords.join(' → ')} · ${pr.bpm} BPM</span>
                    </button>`;
                  })
                  .join('')}
              </div>`
        }
      </div>

      <!-- 2. Live Rhythm & Chord Stage -->
      <div class="practice-stage-grid">
        <div class="card pt-chord-card is-primary-card" id="pt-current-card" data-chord-id="${curChord.id}">
          <span class="badge-label">${t.currentChord}</span>
          <div class="pt-chord-name">${escapeHtml(getChordName(curChord, lang))}</div>
          <div class="pt-chord-svg">${renderChordBoxSVG(curChord, inst, { lowG: app.state.lowG, compact: true, lang })}</div>
        </div>

        <div class="card pt-center-panel">
          <!-- Step 1 & 2: Play Style + Time Signature + Single-Row Pattern Picker -->
          <div class="pt-rhythm-config">
            <div class="pt-config-row">
              <div class="pt-timesig-group">
                <span class="pt-row-tag pt-sig-tag">${t.timeSigLabel}</span>
                <div class="pt-timesig-pills">
                  ${TIME_SIGNATURES.map(
                    (sig) =>
                      `<button type="button" class="btn-pill pt-sig-btn ${sig === activeTimeSig ? 'is-active' : ''}" data-time-sig="${sig}">${sig}</button>`
                  ).join('')}
                </div>
              </div>
              ${
                isCustomPattern
                  ? `<div class="pt-custom-actions">
                      <span class="pt-custom-tag">${t.customPatternBadge}</span>
                      <button type="button" class="btn-pill pt-reset-btn" id="pt-reset-pattern">↺ ${t.resetPattern}</button>
                    </div>`
                  : ''
              }
            </div>

            <div class="pt-config-row is-pattern-row">
              <div class="pt-pattern-head">
                <span class="pt-row-tag">${t.patternLabel}</span>
                <div class="pt-style-switch" role="tablist" aria-label="${t.patternLabel}">
                  <button type="button" role="tab" class="pt-style-btn ${!isArpMode ? 'is-active' : ''}" data-play-style="strum" aria-selected="${!isArpMode}">${t.styleStrum}</button>
                  <button type="button" role="tab" class="pt-style-btn ${isArpMode ? 'is-active' : ''}" data-play-style="arpeggio" aria-selected="${isArpMode}">${t.styleArpeggio}</button>
                </div>
              </div>
              <div class="pt-pattern-row-grid is-pat-cols-${patternsForTimeSig.length}">
                ${patternsForTimeSig
                  .map(
                    (p) => `<button type="button" class="pt-pat-pill ${p.id === cfg.patternId && !isCustomPattern ? 'is-active' : ''}" data-pattern-id="${p.id}" title="${formatArrows(getPatternBaseSlots(p, inst), p)}">
                      <span class="pt-pat-name">${getPatternTitle(p, inst, lang)}</span>
                    </button>`
                  )
                  .join('')}
              </div>
            </div>
          </div>

          <!-- Interactive Beat-Grouped Strum / Arpeggio Track -->
          <div class="pt-track-section">
            ${buildBeatGroupsHtml(pattern, activeSlots, t, curChord, inst, lang)}
            ${isArpMode && editingArpSlotIdx !== null ? buildArpEditorHtml(pattern, activeSlots, curChord, inst, lang, t) : ''}
            <div class="pt-track-foot">
              <span class="pattern-desc">${isCustomPattern ? t.customPatternDesc : getPatternDesc(pattern, inst, lang)}</span>
              <span class="pt-edit-tip">${isArpMode ? (inst === 'ukulele' ? t.arpPreviewHintUke : t.arpPreviewHint) : t.clickBeatHint}</span>
            </div>
          </div>

          <!-- Integrated Play / Tempo / Options Bar -->
          <div class="practice-controls-row">
            <div class="pt-transport-group">
              <button type="button" class="btn-primary ${isPlaying ? 'is-stop' : ''}" id="pt-toggle-play" title="${t.start} / ${t.stop} (Space)">
                ${isPlaying ? `${ICO_STOP} ${t.stop}` : `${ICO_PLAY} ${t.start}`} <kbd class="kbd-hint" aria-hidden="true">Space</kbd>
              </button>
              <div class="pt-bars-counter">
                <span>${t.barCount}</span>
                <strong id="pt-bar-count">${barsCompleted}</strong>
              </div>
            </div>

            <label class="slider-control pt-bpm-inline">
              <span>${t.bpm} <strong id="pt-bpm-val">${cfg.bpm} BPM</strong></span>
              <input type="range" id="pt-bpm-slider" min="40" max="150" value="${cfg.bpm}" />
            </label>

            <div class="pt-band-mixer" role="group" aria-label="${t.bandLabel}">
              <span class="pt-band-label">${t.bandLabel}</span>
              <div class="pt-band-pills">
                <button type="button" class="pt-track-pill ${chordAudioOn ? 'is-active' : ''}" data-band-track="chord" aria-pressed="${chordAudioOn}">
                  <span class="pt-track-dot" aria-hidden="true"></span>${BAND_ICONS.chord}${
                    inst === 'ukulele'
                      ? `<span class="lbl-full">${t.instUke}</span><span class="lbl-short">${t.instUkeShort}</span>`
                      : `<span>${t.instGuitar}</span>`
                  }
                </button>
                <button type="button" class="pt-track-pill ${drumsOn ? 'is-active' : ''}" data-band-track="drums" aria-pressed="${drumsOn}">
                  <span class="pt-track-dot" aria-hidden="true"></span>${BAND_ICONS.drums}<span>${t.drums}</span>
                </button>
                <button type="button" class="pt-track-pill ${bassOn ? 'is-active' : ''}" data-band-track="bass" aria-pressed="${bassOn}">
                  <span class="pt-track-dot" aria-hidden="true"></span>${BAND_ICONS.bass}<span>${t.bass}</span>
                </button>
                <button type="button" class="pt-track-pill ${keysOn ? 'is-active' : ''}" data-band-track="keys" aria-pressed="${keysOn}">
                  <span class="pt-track-dot" aria-hidden="true"></span>${BAND_ICONS.keys}<span>${t.keys}</span>
                </button>
                <span class="pt-band-divider" aria-hidden="true"></span>
                <button type="button" class="pt-track-pill ${metronomeOn ? 'is-active' : ''}" data-band-track="metro" aria-pressed="${metronomeOn}">
                  <span class="pt-track-dot" aria-hidden="true"></span>${BAND_ICONS.metro}<span>${t.metronome}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <div class="card pt-chord-card is-next-card" id="pt-next-card" data-chord-id="${nextChord.id}">
          <span class="badge-label">${t.nextChord}</span>
          <div class="pt-chord-name">${escapeHtml(getChordName(nextChord, lang))}</div>
          <div class="pt-chord-svg">${renderChordBoxSVG(nextChord, inst, { lowG: app.state.lowG, compact: true, lang })}</div>
        </div>
      </div>

      <!-- 3. Visual Bar Chord Timeline (1 Bar = 1 Chord) -->
      <div class="card pt-bars-card">
        <div class="looper-bar-header">
          <div>
            <div class="pt-bars-title-row">
              <h3 class="pt-bars-heading">${t.barsTitle}</h3>
              <span class="pt-bars-sig-chip">${activeTimeSig} · ${cfg.bars.length}${lang === 'zh' ? '小节循环' : '-bar loop'}</span>
            </div>
            <span class="hint-text">${t.clickSlotHint}</span>
          </div>
          <div class="toolbar-pills">
            <button type="button" class="btn-pill ${cfg.bars.length === 2 ? 'is-active' : ''}" data-bar-len="2">${t.bars2}</button>
            <button type="button" class="btn-pill ${cfg.bars.length === 4 ? 'is-active' : ''}" data-bar-len="4">${t.bars4}</button>
            <button type="button" class="btn-pill ${cfg.bars.length === 8 ? 'is-active' : ''}" data-bar-len="8">${t.bars8}</button>
            <button type="button" class="btn-pill pt-save-trigger ${showSaveRow || justSaved ? 'is-active' : ''}" id="pt-toggle-save">
              ${justSaved ? t.savedToast : `★ ${t.saveTrigger}`}
            </button>
          </div>
        </div>

        ${
          showSaveRow
            ? `<div class="save-loop-row pt-inline-save">
                <input type="text" id="pt-loop-name" class="text-input" placeholder="${t.loopNamePlaceholder}" maxlength="32" />
                <button type="button" class="btn-primary" id="pt-save-loop">${t.saveLoop}</button>
                <button type="button" class="btn-secondary" id="pt-cancel-save">${t.cancelSave}</button>
              </div>`
            : ''
        }

        <div class="bar-slots-grid ${gridModifier}">
          ${cfg.bars
            .map((cid, idx) => {
              const c = findChord(inst, cid);
              const isLast = idx === cfg.bars.length - 1;
              const barTitle = `${t.barLabelPrefix}${idx + 1}${t.barLabelSuffix}`;
              return `<div class="bar-slot-wrap">
                <button type="button" class="bar-slot ${editingSlotIdx === idx ? 'is-editing' : ''}" data-bar-idx="${idx}">
                  <span class="bar-slot-top">
                    <span class="bar-num">${barTitle}</span>
                    <span class="bar-edit-icon" aria-hidden="true">✎</span>
                  </span>
                  <strong class="bar-chord">${escapeHtml(getChordName(c, lang))}</strong>
                  <span class="bar-sub">${lang === 'zh' ? c.qualityZh : c.qualityEn}</span>
                </button>
                ${
                  isLast
                    ? `<span class="bar-flow-badge is-loop" title="${t.loopBack}">↺</span>`
                    : `<span class="bar-flow-badge" aria-hidden="true">→</span>`
                }
              </div>`;
            })
            .join('')}
        </div>

        ${
          editingSlotIdx !== null
            ? `
              <div class="slot-picker-drawer">
                <div class="group-label">${t.pickingBarPrefix}${editingSlotIdx + 1}${t.pickingBarSuffix}</div>
                ${
                  customChords.length
                    ? `
                      <div class="pt-picker-sublabel">★ ${app.t().fretboard.myCustomChords}</div>
                      <div class="custom-chord-chips pt-picker-custom-row">
                        ${customChords
                          .map(
                            (c) =>
                              `<button type="button" class="btn-pill pt-custom-chord-pill ${cfg.bars[editingSlotIdx] === c.id ? 'is-active' : ''}" data-pick-chord="${c.id}">${escapeHtml(c.name)}</button>`
                          )
                          .join('')}
                      </div>
                    `
                    : ''
                }
                <div class="custom-chord-chips">
                  ${allChords
                    .map(
                      (c) =>
                        `<button type="button" class="btn-pill ${cfg.bars[editingSlotIdx] === c.id ? 'is-active' : ''}" data-pick-chord="${c.id}">${getChordName(c, lang)}</button>`
                    )
                    .join('')}
                </div>
              </div>
            `
            : ''
        }
      </div>
    `;

    // Playback toggle
    container.querySelector('#pt-toggle-play')?.addEventListener('click', () => {
      if (isPlaying) stop();
      else start();
    });

    // BPM slider
    container.querySelector('#pt-bpm-slider')?.addEventListener('input', (e) => {
      cfg.bpm = Number(e.target.value);
      const out = container.querySelector('#pt-bpm-val');
      if (out) out.textContent = `${cfg.bpm} BPM`;
    });

    // Live backing-band track toggles (works seamlessly mid-playback without restarting)
    container.querySelectorAll('[data-band-track]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const track = btn.dataset.bandTrack;
        let nextVal = false;
        if (track === 'drums') {
          drumsOn = !drumsOn;
          nextVal = drumsOn;
        } else if (track === 'bass') {
          bassOn = !bassOn;
          nextVal = bassOn;
        } else if (track === 'keys') {
          keysOn = !keysOn;
          nextVal = keysOn;
        } else if (track === 'chord') {
          chordAudioOn = !chordAudioOn;
          nextVal = chordAudioOn;
        } else if (track === 'metro') {
          metronomeOn = !metronomeOn;
          nextVal = metronomeOn;
        }
        btn.classList.toggle('is-active', nextVal);
        btn.setAttribute('aria-pressed', String(nextVal));
      });
    });

    // Play style switch (Strum vs Arpeggio) while preserving time signature, chords, BPM & band tracks
    container.querySelectorAll('[data-play-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextStyle = btn.dataset.playStyle;
        const currentlyArp = isArpeggioPattern(pattern);
        if ((nextStyle === 'arpeggio') === currentlyArp) return;
        const pool = nextStyle === 'arpeggio' ? PICK_PATTERNS : STRUM_PATTERNS;
        const sig = pattern.timeSig || '4/4';
        const candidates = pool.filter((p) => !p.hidden && (p.timeSig || '4/4') === sig);
        const preferred =
          nextStyle === 'arpeggio'
            ? candidates.find((p) => p.id === 'arp-classic') || candidates[0] || PICK_PATTERNS[0]
            : candidates.find((p) => p.id === 'island') || candidates[0] || STRUM_PATTERNS[0];
        const wasPlaying = isPlaying;
        stop();
        cfg.patternId = preferred.id;
        cfg.customSlots = null;
        cfg.activePresetId = null;
        editingArpSlotIdx = null;
        render(container);
        if (wasPlaying) start();
      });
    });

    // Time signature switch (4/4, 3/4, 6/8, 2/4) — stays in active style (Strum or Arpeggio)
    container.querySelectorAll('[data-time-sig]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sig = btn.dataset.timeSig;
        const pool = isArpeggioPattern(pattern) ? PICK_PATTERNS : STRUM_PATTERNS;
        const candidates = pool.filter((p) => !p.hidden && (p.timeSig || '4/4') === sig);
        if (!candidates.length) return;
        const wasPlaying = isPlaying;
        stop();
        const preferred =
          sig === '4/4'
            ? candidates.find((p) => p.id === (isArpeggioPattern(pattern) ? 'arp-classic' : 'island')) || candidates[0]
            : candidates[0];
        cfg.patternId = preferred.id;
        cfg.customSlots = null;
        cfg.activePresetId = null;
        editingArpSlotIdx = null;
        render(container);
        if (wasPlaying) start();
      });
    });

    // Pattern picker
    container.querySelectorAll('[data-pattern-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const wasPlaying = isPlaying;
        stop();
        cfg.patternId = btn.dataset.patternId;
        cfg.customSlots = null;
        cfg.activePresetId = null;
        editingArpSlotIdx = null;
        render(container);
        if (wasPlaying) start();
      });
    });

    // Reset custom strum/arpeggio pattern back to preset default
    container.querySelector('#pt-reset-pattern')?.addEventListener('click', () => {
      cfg.customSlots = null;
      editingArpSlotIdx = null;
      render(container);
    });

    const previewArpToken = (tok, velocity = 0.74) => {
      if (!tok || tok === '-') return;
      const previewChord = findChord(inst, cfg.bars[editingSlotIdx ?? 0]);
      if (tok === 'A') {
        app.synth.strumChord(previewChord, inst, {
          mode: 'roll',
          lowG: app.state.lowG,
          velocity,
        });
      } else if (tok === 'X') {
        app.synth.playSlap(inst, 0, velocity, previewChord, app.state.lowG);
      } else {
        const rootStrNum = getChordRootStringNumber(previewChord, inst, app.state.lowG);
        const strings = resolveArpeggioStrings(tok, rootStrNum);
        app.synth.pluckChordStrings(previewChord, inst, strings, {
          lowG: app.state.lowG,
          velocity,
        });
      }
    };

    // Click any beat slot: strum mode cycles D -> U -> X -> A -> - ; arpeggio mode opens inline string picker & previews beat
    container.querySelectorAll('[data-slot-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.slotIdx);
        if (isArpeggioPattern(pattern)) {
          const closing = editingArpSlotIdx === idx;
          editingArpSlotIdx = closing ? null : idx;
          if (!closing && !isPlaying) {
            const curSlots = getActiveSlots(cfg, pattern, inst);
            previewArpToken(curSlots[idx], 0.72);
          }
          render(container);
          return;
        }
        const curSlots = [...getActiveSlots(cfg, pattern, inst)];
        const curTok = curSlots[idx] || '-';
        const nextTok = SLOT_CYCLE[(SLOT_CYCLE.indexOf(curTok) + 1) % SLOT_CYCLE.length];
        curSlots[idx] = nextTok;
        cfg.customSlots = slotsEqual(curSlots, pattern.slots) ? null : curSlots;
        cfg.activePresetId = null;

        if (!isPlaying && nextTok !== '-') {
          const previewChord = findChord(inst, cfg.bars[editingSlotIdx ?? 0]);
          const mode = nextTok === 'D' ? 'down' : nextTok === 'U' ? 'up' : nextTok === 'A' ? 'roll' : 'chuck';
          app.synth.strumChord(previewChord, inst, {
            mode,
            lowG: app.state.lowG,
            velocity: nextTok === 'X' || nextTok === 'A' ? 0.72 : 0.65,
          });
        }
        render(container);
      });
    });

    // Inline arpeggio beat editor controls
    container.querySelectorAll('[data-arp-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!isArpeggioPattern(pattern) || editingArpSlotIdx === null) return;
        const nextTok = btn.dataset.arpPick;
        const base = getPatternBaseSlots(pattern, inst);
        const curSlots = [...getActiveSlots(cfg, pattern, inst)];
        curSlots[editingArpSlotIdx] = nextTok;
        cfg.customSlots = slotsEqual(curSlots, base) ? null : curSlots;
        cfg.activePresetId = null;

        if (!isPlaying && nextTok !== '-') {
          previewArpToken(nextTok, 0.74);
        }
        render(container);
      });
    });

    container.querySelector('#pt-arp-prev')?.addEventListener('click', () => {
      if (editingArpSlotIdx === null) return;
      const len = activeSlots.length;
      editingArpSlotIdx = (editingArpSlotIdx - 1 + len) % len;
      render(container);
    });

    container.querySelector('#pt-arp-next')?.addEventListener('click', () => {
      if (editingArpSlotIdx === null) return;
      const len = activeSlots.length;
      editingArpSlotIdx = (editingArpSlotIdx + 1) % len;
      render(container);
    });

    container.querySelector('#pt-arp-done')?.addEventListener('click', () => {
      editingArpSlotIdx = null;
      render(container);
    });

    // Bar length switch (2 / 4 / 8)
    container.querySelectorAll('[data-bar-len]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stop();
        setBarLength(Number(btn.dataset.barLen));
        render(container);
      });
    });

    // Bar slot edit
    container.querySelectorAll('[data-bar-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.barIdx);
        editingSlotIdx = editingSlotIdx === idx ? null : idx;
        render(container);
      });
    });

    // Pick chord for active bar slot
    container.querySelectorAll('[data-pick-chord]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (editingSlotIdx === null) return;
        const cid = btn.dataset.pickChord;
        cfg.bars[editingSlotIdx] = cid;
        cfg.activePresetId = null;
        const ch = findChord(inst, cid);
        app.synth.strumChord(ch, inst, { mode: 'down', lowG: app.state.lowG });
        render(container);
      });
    });

    // Preset tab switch: automatically load & highlight the first preset in the chosen category
    container.querySelectorAll('[data-preset-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.presetTab;
        if (nextTab === presetTab) return;
        cfg.presetTab = nextTab;
        const firstItem =
          nextTab === 'drills'
            ? drillPresets[0]
            : nextTab === 'songs'
              ? songPresets[0]
              : nextTab === 'grooves'
                ? groovePresets[0]
                : savedLoops[0];
        if (firstItem) {
          stop();
          cfg.bars = [...firstItem.chords];
          cfg.bpm = firstItem.bpm;
          cfg.patternId = firstItem.patternId;
          cfg.customSlots = Array.isArray(firstItem.customSlots) ? [...firstItem.customSlots] : null;
          cfg.activePresetId = firstItem.id;
          editingSlotIdx = null;
          editingArpSlotIdx = null;
        }
        render(container);
      });
    });

    // Load preset (drill, pop/folk, or groove)
    container.querySelectorAll('[data-preset-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pr = activePresets.find((p) => p.id === btn.dataset.presetId);
        if (!pr) return;
        stop();
        cfg.bars = [...pr.chords];
        cfg.bpm = pr.bpm;
        cfg.patternId = pr.patternId;
        cfg.customSlots = null;
        cfg.activePresetId = pr.id;
        editingSlotIdx = null;
        editingArpSlotIdx = null;
        render(container);
      });
    });

    // Toggle inline save form
    container.querySelector('#pt-toggle-save')?.addEventListener('click', () => {
      showSaveRow = !showSaveRow;
      render(container);
      if (showSaveRow) {
        container.querySelector('#pt-loop-name')?.focus();
      }
    });

    container.querySelector('#pt-cancel-save')?.addEventListener('click', () => {
      showSaveRow = false;
      render(container);
    });

    // Save custom progression locally
    container.querySelector('#pt-save-loop')?.addEventListener('click', () => {
      const input = container.querySelector('#pt-loop-name');
      const rawName = (input?.value || '').trim();
      const name = rawName || cfg.bars.map((cid) => getChordName(findChord(inst, cid), lang)).join(' - ');
      const list = loadSavedLoops();
      const newId = `loop_${Date.now()}`;
      list.unshift({
        id: newId,
        instrument: inst,
        name,
        chords: [...cfg.bars],
        bpm: cfg.bpm,
        patternId: cfg.patternId,
        customSlots: cfg.customSlots ? [...cfg.customSlots] : null,
      });
      persistSavedLoops(list.slice(0, 20));
      cfg.activePresetId = newId;
      showSaveRow = false;
      justSaved = true;
      render(container);
      setTimeout(() => {
        justSaved = false;
        if (rootEl) {
          const trig = rootEl.querySelector('#pt-toggle-save');
          if (trig) {
            trig.classList.remove('is-active');
            trig.textContent = `★ ${app.t().practice.saveTrigger}`;
          }
        }
      }, 1400);
    });

    // Load saved progression
    container.querySelectorAll('[data-load-saved]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = loadSavedLoops().find((x) => x.id === btn.dataset.loadSaved);
        if (!item) return;
        stop();
        cfg.bars = [...item.chords];
        cfg.bpm = item.bpm;
        cfg.patternId = item.patternId;
        cfg.customSlots = Array.isArray(item.customSlots) ? [...item.customSlots] : null;
        cfg.activePresetId = item.id;
        editingSlotIdx = null;
        editingArpSlotIdx = null;
        render(container);
      });
    });

    // Delete saved progression
    container.querySelectorAll('[data-del-saved]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.delSaved;
        const filtered = loadSavedLoops().filter((x) => x.id !== id);
        persistSavedLoops(filtered);
        if (cfg.activePresetId === id) cfg.activePresetId = null;
        render(container);
      });
    });
  }

  return {
    render,
    stop,
    isActive() {
      return isPlaying;
    },
    togglePlay() {
      if (isPlaying) stop();
      else start();
    },
    applyConfig({ chords, bars, bpm, patternId } = {}) {
      stop();
      const cfg = getCfg();
      const seq = bars || chords;
      if (seq && seq.length >= 2) cfg.bars = [...seq];
      if (bpm) cfg.bpm = bpm;
      if (patternId) cfg.patternId = patternId;
      cfg.customSlots = null;
      cfg.activePresetId = null;
      editingSlotIdx = null;
      editingArpSlotIdx = null;
    },
  };
}
