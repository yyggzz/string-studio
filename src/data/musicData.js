/**
 * Core music theory helpers, instrument tunings, beginner chord voicings,
 * strumming patterns, drills, and famous starter progressions.
 */

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const INSTRUMENTS = {
  guitar: {
    id: 'guitar',
    nameZh: '吉他 (6弦)',
    nameEn: 'Guitar (6-String)',
    shortZh: '吉他',
    shortEn: 'Guitar',
    strings: 6,
    // Ordered from lowest-pitched string (top of standard tab? No: index 0 = thickest string 6 (E2), index 5 = thinnest string 1 (E4))
    // Standard chord diagrams display strings left-to-right from thickest (index 0) to thinnest (index N-1).
    // Horizontal fretboard displays thinnest string (string 1) at TOP and thickest (string 6) at BOTTOM, matching standard TAB!
    tuning: [
      { stringNum: 6, note: 'E', octave: 2, midi: 40, label: '6弦 E2', labelEn: 'String 6 · E2' },
      { stringNum: 5, note: 'A', octave: 2, midi: 45, label: '5弦 A2', labelEn: 'String 5 · A2' },
      { stringNum: 4, note: 'D', octave: 3, midi: 50, label: '4弦 D3', labelEn: 'String 4 · D3' },
      { stringNum: 3, note: 'G', octave: 3, midi: 55, label: '3弦 G3', labelEn: 'String 3 · G3' },
      { stringNum: 2, note: 'B', octave: 3, midi: 59, label: '2弦 B3', labelEn: 'String 2 · B3' },
      { stringNum: 1, note: 'E', octave: 4, midi: 64, label: '1弦 E4', labelEn: 'String 1 · E4' },
    ],
    bodyColor: 'steel',
  },
  ukulele: {
    id: 'ukulele',
    nameZh: '尤克里里 (4弦)',
    nameEn: 'Ukulele (4-String)',
    shortZh: '尤克里里',
    shortEn: 'Ukulele',
    strings: 4,
    // Standard re-entrant High-G tuning: G4, C4, E4, A4 (index 0 = top-facing string 4, index 3 = bottom-facing string 1)
    tuning: [
      { stringNum: 4, note: 'G', octave: 4, midi: 67, label: '4弦 G4', labelEn: 'String 4 · G4' },
      { stringNum: 3, note: 'C', octave: 4, midi: 60, label: '3弦 C4', labelEn: 'String 3 · C4' },
      { stringNum: 2, note: 'E', octave: 4, midi: 64, label: '2弦 E4', labelEn: 'String 2 · E4' },
      { stringNum: 1, note: 'A', octave: 4, midi: 69, label: '1弦 A4', labelEn: 'String 1 · A4' },
    ],
    lowGTuning: [
      { stringNum: 4, note: 'G', octave: 3, midi: 55, label: '4弦 G3 (Low-G)', labelEn: 'String 4 · G3 (Low-G)' },
      { stringNum: 3, note: 'C', octave: 4, midi: 60, label: '3弦 C4', labelEn: 'String 3 · C4' },
      { stringNum: 2, note: 'E', octave: 4, midi: 64, label: '2弦 E4', labelEn: 'String 2 · E4' },
      { stringNum: 1, note: 'A', octave: 4, midi: 69, label: '1弦 A4', labelEn: 'String 1 · A4' },
    ],
    bodyColor: 'nylon',
  },
};

export function getInstrumentTuning(instrumentId, lowG = false) {
  const inst = INSTRUMENTS[instrumentId];
  if (!inst) throw new Error(`Unknown instrument: ${instrumentId}`);
  if (instrumentId === 'ukulele' && lowG) {
    return inst.lowGTuning;
  }
  return inst.tuning;
}

export function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function midiToNoteName(midi) {
  const note = NOTE_NAMES[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return { note, octave, full: `${note}${octave}` };
}

export function getStringFretMidi(instrumentId, stringIndex, fret, lowG = false) {
  const tuning = getInstrumentTuning(instrumentId, lowG);
  const str = tuning[stringIndex];
  if (!str) throw new Error(`Invalid string index ${stringIndex} for ${instrumentId}`);
  return str.midi + fret;
}

/**
 * Curated beginner chords.
 * `frets`: array from lowest-index string (guitar: 6th->1st; uke: 4th->1st). -1 = muted (X), 0 = open (O), >0 = fret number.
 * `fingers`: matching array of finger numbers (0 = open/none, 1=index, 2=middle, 3=ring, 4=pinky).
 */
export const CHORDS = {
  guitar: [
    {
      id: 'C',
      name: 'C',
      qualityZh: '大三和弦',
      qualityEn: 'Major',
      level: 1,
      root: 'C',
      frets: [-1, 3, 2, 0, 1, 0],
      fingers: [0, 3, 2, 0, 1, 0],
      tipZh: '手指立起来用指尖按弦，避免食指碰到1弦导致闷音；6弦不弹。',
      tipEn: 'Curl your fingertips vertically so string 1 rings cleanly; mute string 6.',
    },
    {
      id: 'G',
      name: 'G',
      qualityZh: '大三和弦',
      qualityEn: 'Major',
      level: 1,
      root: 'G',
      frets: [3, 2, 0, 0, 0, 3],
      fingers: [2, 1, 0, 0, 0, 3],
      tipZh: '中指按6弦3品、食指按5弦2品、无名指按1弦3品，手腕微微前探更轻松。',
      tipEn: 'Middle on 6th/3rd, index on 5th/2nd, ring on 1st/3rd. Keep middle strings open.',
    },
    {
      id: 'D',
      name: 'D',
      qualityZh: '大三和弦',
      qualityEn: 'Major',
      level: 1,
      root: 'D',
      frets: [-1, -1, 0, 2, 3, 2],
      fingers: [0, 0, 0, 1, 3, 2],
      tipZh: '呈现一个小三角形，只扫下面4根弦（4弦到1弦），音色最清亮。',
      tipEn: 'Forms a neat triangle on the top 3 strings. Strum from the open 4th string down.',
    },
    {
      id: 'Em',
      name: 'Em',
      qualityZh: '小三和弦',
      qualityEn: 'Minor',
      level: 1,
      root: 'E',
      frets: [0, 2, 2, 0, 0, 0],
      fingers: [0, 2, 3, 0, 0, 0],
      tipZh: '吉他最容易上手的和弦！只需2根手指按5、4弦2品，6根弦全部可扫。',
      tipEn: 'The easiest guitar chord! Just two fingers on strings 5 & 4, strum all 6 strings.',
    },
    {
      id: 'Am',
      name: 'Am',
      qualityZh: '小三和弦',
      qualityEn: 'Minor',
      level: 1,
      root: 'A',
      frets: [-1, 0, 2, 2, 1, 0],
      fingers: [0, 0, 2, 3, 1, 0],
      tipZh: '和 C 和弦很像！从 C 换到 Am 时，食指和中指不动，只需移动无名指。',
      tipEn: 'Super close to C! Keep your index and middle fingers anchored when switching C ↔ Am.',
    },
    {
      id: 'A',
      name: 'A',
      qualityZh: '大三和弦',
      qualityEn: 'Major',
      level: 1,
      root: 'A',
      frets: [-1, 0, 2, 2, 2, 0],
      fingers: [0, 0, 1, 2, 3, 0],
      tipZh: '三根手指紧凑排在2品，尽量靠近右侧品丝，不要挡住1弦空弦。',
      tipEn: 'Tuck three fingers neatly into fret 2, keeping string 1 ringing open.',
    },
    {
      id: 'E',
      name: 'E',
      qualityZh: '大三和弦',
      qualityEn: 'Major',
      level: 1,
      root: 'E',
      frets: [0, 2, 2, 1, 0, 0],
      fingers: [0, 2, 3, 1, 0, 0],
      tipZh: '指型和 Am 一模一样，只是整体往上移了一根弦！6根弦全扫很有力量。',
      tipEn: 'Exact same finger shape as Am, just shifted one string thicker. Strum all 6!',
    },
    {
      id: 'Dm',
      name: 'Dm',
      qualityZh: '小三和弦',
      qualityEn: 'Minor',
      level: 2,
      root: 'D',
      frets: [-1, -1, 0, 2, 3, 1],
      fingers: [0, 0, 0, 2, 3, 1],
      tipZh: '只扫4弦到1弦，带着淡淡的忧郁感，常见于民谣和流行慢歌。',
      tipEn: 'Strum strings 4–1 only. Warm melancholic tone used in countless folk songs.',
    },
    {
      id: 'F',
      name: 'F (简易)',
      nameEn: 'F (Easy)',
      qualityZh: '入门小横按',
      qualityEn: 'Major (Easy)',
      level: 2,
      root: 'F',
      frets: [-1, -1, 3, 2, 1, 1],
      fingers: [0, 0, 3, 2, 1, 1],
      tipZh: '新手友好版 F 和弦！食指轻轻同时按住1、2弦1品，先不用大横按。',
      tipEn: 'Beginner-friendly F! Mini-barre strings 1 & 2 with your index finger—no full barre needed yet.',
    },
    {
      id: 'G7',
      name: 'G7',
      qualityZh: '属七和弦',
      qualityEn: 'Dominant 7th',
      level: 2,
      root: 'G',
      frets: [3, 2, 0, 0, 0, 1],
      fingers: [3, 2, 0, 0, 0, 1],
      tipZh: '带有很强的“想回到 C 和弦”的推进感，常放在段落结尾过渡。',
      tipEn: 'Creates a strong musical pull back to C—great for turnarounds and endings.',
    },
    {
      id: 'D7',
      name: 'D7',
      qualityZh: '属七和弦',
      qualityEn: 'Dominant 7th',
      level: 2,
      root: 'D',
      frets: [-1, -1, 0, 2, 1, 2],
      fingers: [0, 0, 0, 2, 1, 3],
      tipZh: '倒过来的小三角！从 D 换到 D7 非常顺滑，适合民谣和布鲁斯。',
      tipEn: 'An inverted triangle shape—super comfy for folk and blues transitions.',
    },
    {
      id: 'A7',
      name: 'A7',
      qualityZh: '属七和弦',
      qualityEn: 'Dominant 7th',
      level: 1,
      root: 'A',
      frets: [-1, 0, 2, 0, 2, 0],
      fingers: [0, 0, 2, 0, 3, 0],
      tipZh: '只需两根手指！比 A 和弦更宽松，声音带有清脆的蓝调色彩。',
      tipEn: 'Only two fingers needed! Gives an instant bluesy, bright color.',
    },
  ],
  ukulele: [
    {
      id: 'C',
      name: 'C',
      qualityZh: '大三和弦',
      qualityEn: 'Major',
      level: 1,
      root: 'C',
      frets: [0, 0, 0, 3],
      fingers: [0, 0, 0, 3],
      tipZh: '尤克里里第一课！只用无名指按1弦3品，留出食指和中指方便后续换和弦。',
      tipEn: 'Your very first ukulele chord! Use your ring finger on 1st string/3rd fret for easy switches.',
    },
    {
      id: 'Am',
      name: 'Am',
      qualityZh: '小三和弦',
      qualityEn: 'Minor',
      level: 1,
      root: 'A',
      frets: [2, 0, 0, 0],
      fingers: [2, 0, 0, 0],
      tipZh: '同样只需一根手指！中指按4弦2品，注意不要碰到3弦空弦。',
      tipEn: 'Another 1-finger chord! Middle finger on string 4, fret 2—let the other 3 strings ring.',
    },
    {
      id: 'F',
      name: 'F',
      qualityZh: '大三和弦',
      qualityEn: 'Major',
      level: 1,
      root: 'F',
      frets: [2, 0, 1, 0],
      fingers: [2, 0, 1, 0],
      tipZh: '在 Am 的基础上，加上食指按2弦1品就是 F！C → Am → F 是黄金入门组合。',
      tipEn: 'Start from Am and simply drop your index finger onto string 2, fret 1!',
    },
    {
      id: 'G',
      name: 'G',
      qualityZh: '大三和弦',
      qualityEn: 'Major',
      level: 1,
      root: 'G',
      frets: [0, 2, 3, 2],
      fingers: [0, 1, 3, 2],
      tipZh: '经典小三角指型（和吉他 D 和弦形状相同），练熟它就能弹几百首流行歌！',
      tipEn: 'Classic triangle shape—master this and you unlock hundreds of pop songs!',
    },
    {
      id: 'Dm',
      name: 'Dm',
      qualityZh: '小三和弦',
      qualityEn: 'Minor',
      level: 1,
      root: 'D',
      frets: [2, 2, 1, 0],
      fingers: [2, 3, 1, 0],
      tipZh: '从 F 和弦出发，把无名指塞到中指下方（3弦2品）就是 Dm！',
      tipEn: 'Hold F, then tuck your ring finger right under your middle finger on string 3, fret 2.',
    },
    {
      id: 'G7',
      name: 'G7',
      qualityZh: '属七和弦',
      qualityEn: 'Dominant 7th',
      level: 1,
      root: 'G',
      frets: [0, 2, 1, 2],
      fingers: [0, 2, 1, 3],
      tipZh: '如果 G 和弦还不太顺，先用 G7 过渡超棒！食指在2弦1品不用抬就能和 F 互换。',
      tipEn: 'Great stepping stone to G! Share your index finger anchor on string 2/fret 1 with F.',
    },
    {
      id: 'A',
      name: 'A',
      qualityZh: '大三和弦',
      qualityEn: 'Major',
      level: 1,
      root: 'A',
      frets: [2, 1, 0, 0],
      fingers: [2, 1, 0, 0],
      tipZh: '中指按4弦2品、食指按3弦1品，轻松明快，1、2弦保持通透。',
      tipEn: 'Middle on 4th/2nd, index on 3rd/1st—bright and effortless.',
    },
    {
      id: 'D',
      name: 'D',
      qualityZh: '大三和弦',
      qualityEn: 'Major',
      level: 2,
      root: 'D',
      frets: [2, 2, 2, 0],
      fingers: [1, 2, 3, 0],
      tipZh: '三根手指并排按在4、3、2弦2品，注意别碰到最下面的1弦空弦。',
      tipEn: 'Stack fingers 1-2-3 on fret 2 across strings 4, 3, and 2 while keeping string 1 open.',
    },
    {
      id: 'Em',
      name: 'Em',
      qualityZh: '小三和弦',
      qualityEn: 'Minor',
      level: 2,
      root: 'E',
      frets: [0, 4, 3, 2],
      fingers: [0, 3, 2, 1],
      tipZh: '像走楼梯一样斜着排列（1弦2品 → 2弦3品 → 3弦4品），练几次就很自然。',
      tipEn: 'A neat diagonal staircase across frets 2, 3, and 4—feels natural after a few reps.',
    },
    {
      id: 'E7',
      name: 'E7',
      qualityZh: '属七和弦',
      qualityEn: 'Dominant 7th',
      level: 2,
      root: 'E',
      frets: [1, 2, 0, 2],
      fingers: [1, 2, 0, 3],
      tipZh: '比 E 大三和弦简单太多！夏威夷风情和复古流行歌超常用。',
      tipEn: 'Way easier than regular E major! Staple of Hawaiian and vintage pop grooves.',
    },
    {
      id: 'Bb',
      name: 'Bb (简易)',
      nameEn: 'Bb (Easy)',
      qualityZh: '大三和弦',
      qualityEn: 'Major (Easy)',
      level: 2,
      root: 'A#',
      frets: [3, 2, 1, 1],
      fingers: [3, 2, 1, 1],
      tipZh: '食指轻轻小横按1、2弦1品，搭配中指和无名指，F 调歌曲必学和弦。',
      tipEn: 'Mini-barre strings 1 & 2 at fret 1 with your index finger—key chord for songs in F.',
    },
  ],
};

/**
 * Strumming patterns on an 8-slot eighth-note grid (4/4: 1 & 2 & 3 & 4 &)
 * or 6-slot eighth-note grid (3/4: 1 & 2 & 3 &).
 * Token values: 'D' (down strum), 'U' (up strum), 'X' (muted percussive chuck), '-' (rest/skip)
 */
export const STRUM_PATTERNS = [
  {
    id: 'all-downs',
    nameZh: '入门全下扫 (4拍)',
    nameEn: 'Basic Quarter Downs',
    beatsPerBar: 4,
    subdivisions: 2, // 8 slots per bar
    slots: ['D', '-', 'D', '-', 'D', '-', 'D', '-'],
    labels: ['1', '&', '2', '&', '3', '&', '4', '&'],
    descZh: '每拍向下扫一次，最适合零基础稳定节拍和练习换和弦。',
    descEn: 'One steady down-strum per beat—ideal for locking in timing and chord switches.',
  },
  {
    id: 'island',
    nameZh: '万能海岛扫弦 (D-DU-UDU)',
    nameEn: 'Island / Pop Strum',
    beatsPerBar: 4,
    subdivisions: 2,
    slots: ['D', '-', 'D', 'U', '-', 'U', 'D', 'U'],
    labels: ['1', '&', '2', '&', '3', '&', '4', '&'],
    descZh: '吉他与尤克里里最经典万能节奏型！记住口诀：下、下上、上下上。',
    descEn: 'The most famous strum in guitar & ukulele! Down, Down-Up, (miss) Up-Down-Up.',
  },
  {
    id: 'folk',
    nameZh: '民谣轻快扫弦',
    nameEn: 'Campfire Folk',
    beatsPerBar: 4,
    subdivisions: 2,
    slots: ['D', '-', 'D', 'U', 'D', '-', 'D', 'U'],
    labels: ['1', '&', '2', '&', '3', '&', '4', '&'],
    descZh: '律动均匀明快，特别适合民谣弹唱和校园歌曲。',
    descEn: 'Even, upbeat pulse that fits almost any folk or acoustic singalong.',
  },
  {
    id: 'chuck',
    nameZh: '切音律动 (含闷音×)',
    nameEn: 'Pop Chuck Groove',
    beatsPerBar: 4,
    subdivisions: 2,
    slots: ['D', '-', 'X', 'U', '-', 'U', 'X', 'U'],
    labels: ['1', '&', '2', '&', '3', '&', '4', '&'],
    descZh: '在第2、4拍加入手掌轻触琴弦的“切音×”，立刻拥有打鼓般的节奏感。',
    descEn: 'Add a percussive muted chuck (×) on beats 2 and 4 for instant groove.',
  },
  {
    id: 'waltz',
    nameZh: '华尔兹三拍子 (3/4)',
    nameEn: 'Waltz 3/4 Time',
    beatsPerBar: 3,
    subdivisions: 2,
    slots: ['D', '-', 'D', 'U', 'D', 'U'],
    labels: ['1', '&', '2', '&', '3', '&'],
    descZh: '优雅的三拍摇摆感（强-弱-弱），适合抒情慢歌和童谣。',
    descEn: 'Graceful 3/4 sway (strong-weak-weak) for ballads and classic songs.',
  },
];

export const DRILL_PRESETS = {
  guitar: [
    {
      id: 'g-two-easy',
      nameZh: '新手双和弦热身 (Em → A)',
      nameEn: 'Two-Chord Warmup (Em → A)',
      chords: ['Em', 'A'],
      bpm: 65,
      patternId: 'all-downs',
    },
    {
      id: 'g-c-am',
      nameZh: '锚点手指练习 (C → Am)',
      nameEn: 'Anchor Finger Drill (C → Am)',
      chords: ['C', 'Am'],
      bpm: 72,
      patternId: 'all-downs',
    },
    {
      id: 'g-big3',
      nameZh: '民谣黄金三和弦 (G → C → D)',
      nameEn: 'Campfire Trio (G → C → D)',
      chords: ['G', 'C', 'D', 'G'],
      bpm: 75,
      patternId: 'folk',
    },
    {
      id: 'g-pop4',
      nameZh: '流行万能四和弦 (C → G → Am → Em)',
      nameEn: '4-Chord Pop Switch (C → G → Am → Em)',
      chords: ['C', 'G', 'Am', 'Em'],
      bpm: 80,
      patternId: 'island',
    },
  ],
  ukulele: [
    {
      id: 'u-onefinger',
      nameZh: '一指禅热身 (C → Am)',
      nameEn: 'One-Finger Warmup (C → Am)',
      chords: ['C', 'Am'],
      bpm: 70,
      patternId: 'all-downs',
    },
    {
      id: 'u-caf',
      nameZh: '经典三和弦 (C → Am → F → G7)',
      nameEn: 'Easy 4-Chord (C → Am → F → G7)',
      chords: ['C', 'Am', 'F', 'G7'],
      bpm: 75,
      patternId: 'all-downs',
    },
    {
      id: 'u-island4',
      nameZh: '海岛万能进行 (C → G → Am → F)',
      nameEn: 'Island Classic (C → G → Am → F)',
      chords: ['C', 'G', 'Am', 'F'],
      bpm: 85,
      patternId: 'island',
    },
    {
      id: 'u-folk',
      nameZh: '清新民谣练习 (F → C → Dm → G)',
      nameEn: 'Acoustic Flow (F → C → Dm → G)',
      chords: ['F', 'C', 'Dm', 'G'],
      bpm: 80,
      patternId: 'folk',
    },
  ],
};

export const PROGRESSION_PRESETS = {
  guitar: [
    {
      id: 'pop-axis',
      nameZh: '万能流行 4 和弦',
      nameEn: '4-Chord Pop Classic',
      chords: ['C', 'G', 'Am', 'F'],
      patternId: 'island',
      bpm: 88,
    },
    {
      id: 'campfire',
      nameZh: '篝火民谣进行',
      nameEn: 'Campfire Folk',
      chords: ['G', 'D', 'Em', 'C'],
      patternId: 'folk',
      bpm: 92,
    },
    {
      id: 'fifties',
      nameZh: '复古浪漫进行 (50s)',
      nameEn: '50s Doo-Wop',
      chords: ['C', 'Am', 'F', 'G7'],
      patternId: 'waltz',
      bpm: 84,
    },
    {
      id: 'blues8',
      nameZh: '8小节布鲁斯律动',
      nameEn: '8-Bar Blues',
      chords: ['A7', 'A7', 'D7', 'D7', 'A7', 'E', 'D7', 'A7'],
      patternId: 'chuck',
      bpm: 96,
    },
  ],
  ukulele: [
    {
      id: 'u-pop-axis',
      nameZh: '海岛流行万能 4 和弦',
      nameEn: 'Island 4-Chord Pop',
      chords: ['C', 'G', 'Am', 'F'],
      patternId: 'island',
      bpm: 94,
    },
    {
      id: 'u-sweet',
      nameZh: '甜蜜小清新进行',
      nameEn: 'Sweet Indie Groove',
      chords: ['C', 'Am', 'Dm', 'G7'],
      patternId: 'chuck',
      bpm: 96,
    },
    {
      id: 'u-sunny',
      nameZh: '阳光民谣 8 小节',
      nameEn: 'Sunny 8-Bar Jam',
      chords: ['C', 'G', 'Am', 'Em', 'F', 'C', 'Dm', 'G'],
      patternId: 'folk',
      bpm: 90,
    },
    {
      id: 'u-waltz',
      nameZh: '轻柔三拍抒情',
      nameEn: 'Gentle 3/4 Ballad',
      chords: ['F', 'C', 'G7', 'C'],
      patternId: 'waltz',
      bpm: 82,
    },
  ],
};

export function findChord(instrumentId, chordId) {
  const list = CHORDS[instrumentId] || [];
  return list.find((c) => c.id === chordId) || list[0];
}

export function getChordName(chord, lang = 'zh') {
  if (!chord) return '';
  return lang === 'en' && chord.nameEn ? chord.nameEn : chord.name;
}

export function getStringLabel(str, lang = 'zh') {
  if (!str) return '';
  return lang === 'en' && str.labelEn ? str.labelEn : str.label;
}
