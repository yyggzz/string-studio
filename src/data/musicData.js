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
    // Level 1: Essential 8 Open Triads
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
      fingers: [3, 2, 0, 0, 0, 4],
      tipZh: '推荐用 2-3-4 指（中指5弦2品、无名指6弦3品、小指1弦3品），腾出食指换 C/G7 最顺！纯新手也可先用 1-2-3 指过渡。',
      tipEn: 'Recommended 2-3-4 fingering (middle on 5th/2nd, ring on 6th/3rd, pinky on 1st/3rd) frees your index finger for fast switches to C & G7 (1-2-3 also works).',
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
      tipZh: '吉他最容易上手的和弦！推荐用中指+无名指按5、4弦2品（方便秒变 E 和弦），6根弦全部可扫。',
      tipEn: 'The easiest guitar chord! Use middle & ring on strings 5 & 4 so your index is ready for E major.',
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
      tipZh: '三根手指紧凑排在2品（1-2-3 指最直观，也可用 2-3-4 指或 2-1-3 夹心按法），保持1弦空弦通透。',
      tipEn: 'Tuck fingers 1-2-3 neatly into fret 2 (2-3-4 or 2-1-3 also work well) while keeping string 1 open.',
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
      level: 1,
      root: 'D',
      frets: [-1, -1, 0, 2, 3, 1],
      fingers: [0, 0, 0, 2, 3, 1],
      tipZh: '只扫4弦到1弦（无名指或小指按2弦3品皆可），带着淡淡的忧郁感，民谣必备。',
      tipEn: 'Strum strings 4–1 only (ring or pinky on 2nd/3rd). Warm melancholic tone for folk songs.',
    },
    {
      id: 'F',
      name: 'F (简易)',
      nameEn: 'F (Easy)',
      qualityZh: '入门小横按',
      qualityEn: 'Major (Easy)',
      level: 1,
      root: 'F',
      frets: [-1, -1, 3, 2, 1, 1],
      fingers: [0, 0, 3, 2, 1, 1],
      tipZh: '新手友好版 F 和弦！食指轻轻同时按住1、2弦1品，先不用大横按，只扫4到1弦。',
      tipEn: 'Beginner-friendly F! Mini-barre strings 1 & 2 with your index finger and strum strings 4–1.',
    },
    {
      id: 'Fmaj7',
      name: 'Fmaj7',
      qualityZh: '大七和弦',
      qualityEn: 'Major 7th',
      level: 1,
      root: 'F',
      frets: [-1, -1, 3, 2, 1, 0],
      fingers: [0, 0, 3, 2, 1, 0],
      tipZh: '不用横按！在简易 F 基础上松开1弦空弦，音色温柔高级，抒情民谣常用来替代 F。',
      tipEn: 'No barre needed! Like easy F with string 1 open—gorgeous warm substitute for F in ballads.',
    },
    // Level 2: Pop, 7th, Sus & Barre Essentials
    {
      id: 'F_barre',
      name: 'F (大横按)',
      nameEn: 'F (Barre)',
      qualityZh: '大横按大三',
      qualityEn: 'Major Barre',
      level: 2,
      root: 'F',
      frets: [1, 3, 3, 2, 1, 1],
      fingers: [1, 3, 4, 2, 1, 1],
      tipZh: '经典 E 型大横按！食指略微外侧滚转贴近1品品丝，大拇指抵在琴颈背面正中借力。',
      tipEn: 'Classic E-shape barre! Roll your index slightly onto its bony edge right behind fret 1.',
    },
    {
      id: 'Bm',
      name: 'Bm',
      qualityZh: '小横按/大横按',
      qualityEn: 'Minor Barre',
      level: 2,
      root: 'B',
      frets: [-1, 2, 4, 4, 3, 2],
      fingers: [0, 1, 3, 4, 2, 1],
      tipZh: 'D 调与 G 调流行歌高频和弦！食指横按 5–1 弦 2 品，其余三指呈 Am 指型。',
      tipEn: 'Essential for songs in D & G! Barre strings 5–1 at fret 2 with an Am shape above it.',
    },
    {
      id: 'Cadd9',
      name: 'Cadd9',
      qualityZh: '加九和弦',
      qualityEn: 'Add9',
      level: 2,
      root: 'C',
      frets: [-1, 3, 2, 0, 3, 3],
      fingers: [0, 2, 1, 0, 3, 4],
      tipZh: '现代流行民谣神器！无名指和小指稳稳锚定在1、2弦3品，与 G / Em7 / D 切换行云流水。',
      tipEn: 'Modern acoustic staple! Anchor ring & pinky on strings 2 & 1 (fret 3) for effortless G/D switches.',
    },
    {
      id: 'Cmaj7',
      name: 'Cmaj7',
      qualityZh: '大七和弦',
      qualityEn: 'Major 7th',
      level: 2,
      root: 'C',
      frets: [-1, 3, 2, 0, 0, 0],
      fingers: [0, 3, 2, 0, 0, 0],
      tipZh: '从 C 和弦抬起食指就是 Cmaj7！浪漫抒情和日系/Indie 流行曲超常用。',
      tipEn: 'Just lift your index finger from C! Effortless dreamy color for ballads and indie pop.',
    },
    {
      id: 'Am7',
      name: 'Am7',
      qualityZh: '小七和弦',
      qualityEn: 'Minor 7th',
      level: 2,
      root: 'A',
      frets: [-1, 0, 2, 0, 1, 0],
      fingers: [0, 0, 2, 0, 1, 0],
      tipZh: '从 Am 抬起无名指就是 Am7！只需 2 根手指，声音温柔治愈。',
      tipEn: 'Simply lift your ring finger off Am—only two fingers for a warm, dreamy minor 7th.',
    },
    {
      id: 'Em7',
      name: 'Em7',
      qualityZh: '小七和弦',
      qualityEn: 'Minor 7th',
      level: 2,
      root: 'E',
      frets: [0, 2, 2, 0, 3, 3],
      fingers: [0, 1, 2, 0, 3, 4],
      tipZh: '流行版 Em7，音色比普通 Em 更开阔晶莹，和 Cadd9、G 共用 3、4 指锚点！',
      tipEn: 'Lush pop voicing of Em7—shares your ring & pinky anchor on fret 3 with G and Cadd9.',
    },
    {
      id: 'Dsus4',
      name: 'Dsus4',
      qualityZh: '挂四和弦',
      qualityEn: 'Sus4',
      level: 2,
      root: 'D',
      frets: [-1, -1, 0, 2, 3, 3],
      fingers: [0, 0, 0, 1, 3, 4],
      tipZh: '在 D 和弦基础上把小指落在1弦3品即可，和 D / Dsus2 交替弹立刻有专业前奏感。',
      tipEn: 'Drop your pinky onto string 1, fret 3 from a D chord for instant acoustic shimmer.',
    },
    {
      id: 'Dsus2',
      name: 'Dsus2',
      qualityZh: '挂二和弦',
      qualityEn: 'Sus2',
      level: 2,
      root: 'D',
      frets: [-1, -1, 0, 2, 3, 0],
      fingers: [0, 0, 0, 1, 3, 0],
      tipZh: '从 D 和弦抬起中指、让1弦空弦发声！空灵清澈，与 D、Dsus4 搭配极佳。',
      tipEn: 'Lift your middle finger off D so string 1 rings open—airy and bright alongside D & Dsus4.',
    },
    {
      id: 'Asus2',
      name: 'Asus2',
      qualityZh: '挂二和弦',
      qualityEn: 'Sus2',
      level: 2,
      root: 'A',
      frets: [-1, 0, 2, 2, 0, 0],
      fingers: [0, 0, 2, 3, 0, 0],
      tipZh: '只需两根手指按4、3弦2品（推荐中指+无名指，方便直接落食指变 Am），空灵开阔！',
      tipEn: 'Just two fingers on strings 4 & 3 (middle & ring keep your index ready for Am)—super open sound.',
    },
    {
      id: 'Asus4',
      name: 'Asus4',
      qualityZh: '挂四和弦',
      qualityEn: 'Sus4',
      level: 2,
      root: 'A',
      frets: [-1, 0, 2, 2, 3, 0],
      fingers: [0, 0, 1, 2, 4, 0],
      tipZh: '在 Asus2 基础上加小指按2弦3品（或从 A 把无名指滑到3品），流行摇滚高频和弦！',
      tipEn: 'Add your pinky to string 2, fret 3 from Asus2—classic pop/rock tension resolving into A.',
    },
    {
      id: 'Dm7',
      name: 'Dm7',
      qualityZh: '小七和弦',
      qualityEn: 'Minor 7th',
      level: 2,
      root: 'D',
      frets: [-1, -1, 0, 2, 1, 1],
      fingers: [0, 0, 0, 2, 1, 1],
      tipZh: '食指小横按1、2弦1品 + 中指3弦2品，流行与爵士经典进行 Dm7 → G7 → Cmaj7 必备！',
      tipEn: 'Mini-barre strings 1 & 2 at fret 1 plus middle on 3rd/2nd—key to Dm7 → G7 → Cmaj7.',
    },
    {
      id: 'D_F#',
      name: 'D/F#',
      qualityZh: '转位和弦',
      qualityEn: 'D (F# Bass)',
      level: 2,
      root: 'D',
      frets: [2, 0, 0, 2, 3, 2],
      fingers: [1, 0, 0, 2, 4, 3],
      tipZh: 'G → D/F# → Em 经典低音下行桥段神器！食指（或大拇指）按6弦2品，其余三指按 D 指型。',
      tipEn: 'Iconic walking-bass bridge in G → D/F# → Em! Fret 6th/2nd with index (or thumb) over a D shape.',
    },
    {
      id: 'C_G',
      name: 'C/G',
      qualityZh: '转位和弦',
      qualityEn: 'C (G Bass)',
      level: 2,
      root: 'C',
      frets: [3, 3, 2, 0, 1, 0],
      fingers: [3, 4, 2, 0, 1, 0],
      tipZh: '饱满浑厚的 6 弦全扫版 C 和弦！无名指按6弦3品、小指按5弦3品，低音更稳重。',
      tipEn: 'Full 6-string folk C chord! Ring on 6th/3rd and pinky on 5th/3rd for a rich low-end foundation.',
    },
    {
      id: 'C7',
      name: 'C7',
      qualityZh: '属七和弦',
      qualityEn: 'Dominant 7th',
      level: 2,
      root: 'C',
      frets: [-1, 3, 2, 3, 1, 0],
      fingers: [0, 3, 2, 4, 1, 0],
      tipZh: '在标准 C 和弦基础上加小指按 3 弦 3 品即可！C → C7 → F 流行过渡与布鲁斯超常用。',
      tipEn: 'Add your pinky to string 3, fret 3 on a regular C chord—classic C → C7 → F pull and blues staple.',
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
      tipZh: '带有强烈的“想回到 C 和弦”的推进感；如果你 G 和弦用 2-3-4 指，换 G7 只需抬小指落食指！',
      tipEn: 'Strong pull back to C—if you play G with fingers 2-3-4, just swap pinky for index on 1st/1st!',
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
      level: 2,
      root: 'A',
      frets: [-1, 0, 2, 0, 2, 0],
      fingers: [0, 0, 2, 0, 3, 0],
      tipZh: '只需两根手指（2、3指或1、2指均可）！比 A 和弦更宽松，带有清脆蓝调味。',
      tipEn: 'Only two fingers needed! Gives an instant bluesy, bright color.',
    },
    {
      id: 'E7',
      name: 'E7',
      qualityZh: '属七和弦',
      qualityEn: 'Dominant 7th',
      level: 2,
      root: 'E',
      frets: [0, 2, 0, 1, 0, 0],
      fingers: [0, 2, 0, 1, 0, 0],
      tipZh: '在 E 和弦基础上抬起无名指即可！只要两根手指，蓝调和复古民谣神器。',
      tipEn: 'Lift your ring finger off E major—just two fingers for a classic blues/folk turnaround.',
    },
    {
      id: 'B7',
      name: 'B7',
      qualityZh: '属七和弦',
      qualityEn: 'Dominant 7th',
      level: 2,
      root: 'B',
      frets: [-1, 2, 1, 2, 0, 2],
      fingers: [0, 2, 1, 3, 0, 4],
      tipZh: 'E 调歌曲必学开放七和弦！2弦保持空弦，中指、无名指、小指分占5、3、1弦2品。',
      tipEn: 'Must-know open chord for songs in E—keep string 2 open while 2-3-4 sit on fret 2.',
    },
    {
      id: 'F#m',
      name: 'F#m',
      qualityZh: '大横按小三',
      qualityEn: 'Minor Barre',
      level: 2,
      root: 'F#',
      frets: [2, 4, 4, 2, 2, 2],
      fingers: [1, 3, 4, 1, 1, 1],
      tipZh: 'A 调与 D 调常用和弦！食指横按2品，无名指和小指按5、4弦4品（中指可轻压食指辅助发力）。',
      tipEn: 'Staple of A & D major songs—barre fret 2 and stack ring & pinky on strings 5 & 4 (fret 4).',
    },
  ],
  ukulele: [
    // Level 1: Essential Ukulele Chords (0-3 finger easy open chords)
    {
      id: 'C',
      name: 'C',
      qualityZh: '大三和弦',
      qualityEn: 'Major',
      level: 1,
      root: 'C',
      frets: [0, 0, 0, 3],
      fingers: [0, 0, 0, 3],
      tipZh: '尤克里里第一课！用无名指按1弦3品，留出食指和中指方便后续换 F、Am 和 G。',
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
      id: 'Fadd9',
      name: 'Fadd9',
      qualityZh: '加九和弦',
      qualityEn: 'Add9',
      level: 1,
      root: 'F',
      frets: [0, 0, 1, 0],
      fingers: [0, 0, 1, 0],
      tipZh: '超好按的「单指 F」！只用食指按2弦1品，其余三弦空弦，温柔通透。',
      tipEn: 'Effortless 1-finger F color! Just press string 2, fret 1 and let the other three strings ring.',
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
      tipZh: '经典小三角指型（食指3弦2品、中指1弦2品、无名指2弦3品），练熟它就能弹几百首流行歌！',
      tipEn: 'Classic triangle shape (index 3rd/2nd, middle 1st/2nd, ring 2nd/3rd)—unlocks hundreds of songs!',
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
      id: 'C7',
      name: 'C7',
      qualityZh: '属七和弦',
      qualityEn: 'Dominant 7th',
      level: 1,
      root: 'C',
      frets: [0, 0, 0, 1],
      fingers: [0, 0, 0, 1],
      tipZh: '只需食指按1弦1品！夏威夷风情和 C → C7 → F 过渡超常用。',
      tipEn: 'Just one index finger on 1st/1st! Iconic Hawaiian & C → C7 → F turnaround.',
    },
    {
      id: 'Em7',
      name: 'Em7',
      qualityZh: '小七和弦',
      qualityEn: 'Minor 7th',
      level: 1,
      root: 'E',
      frets: [0, 2, 0, 2],
      fingers: [0, 1, 0, 2],
      tipZh: '比 Em 简单太多！只需食指3弦2品、中指1弦2品，流行弹唱超实用替代和弦。',
      tipEn: 'Way easier than Em! Just two fingers on 3rd & 1st string (fret 2) for a breezy pop sound.',
    },
    // Level 2: Pop, 7th, Sus & Barre Ukulele Chords
    {
      id: 'D',
      name: 'D',
      qualityZh: '大三和弦',
      qualityEn: 'Major',
      level: 2,
      root: 'D',
      frets: [2, 2, 2, 0],
      fingers: [1, 2, 3, 0],
      tipZh: '三根手指并排按在4、3、2弦2品（或用2、3、4指），注意别碰到1弦空弦。',
      tipEn: 'Stack fingers 1-2-3 (or 2-3-4) on fret 2 across strings 4, 3, 2 while keeping string 1 open.',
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
      id: 'Cmaj7',
      name: 'Cmaj7',
      qualityZh: '大七和弦',
      qualityEn: 'Major 7th',
      level: 2,
      root: 'C',
      frets: [0, 0, 0, 2],
      fingers: [0, 0, 0, 2],
      tipZh: '只需中指按1弦2品！比 C 更柔和浪漫，非常适合抒情小清新歌曲。',
      tipEn: 'One finger on string 1, fret 2—instantly dreamy and mellow.',
    },
    {
      id: 'Am7',
      name: 'Am7',
      qualityZh: '小七和弦',
      qualityEn: 'Minor 7th',
      level: 2,
      root: 'A',
      frets: [0, 0, 0, 0],
      fingers: [0, 0, 0, 0],
      tipZh: '尤克里里专属福利：四根空弦全不按就是 Am7（同时也是 C6）！换弦喘息神器。',
      tipEn: 'All 4 open strings = Am7 (and C6)! Effortless dreamy color for transitions.',
    },
    {
      id: 'Dm7',
      name: 'Dm7',
      qualityZh: '小七和弦',
      qualityEn: 'Minor 7th',
      level: 2,
      root: 'D',
      frets: [2, 2, 1, 3],
      fingers: [2, 3, 1, 4],
      tipZh: '在 Dm 基础上加小指按1弦3品，瞬间拥有温柔爵士流行色彩！',
      tipEn: 'Add pinky on string 1, fret 3 to Dm for a lush pop/jazz turnaround.',
    },
    {
      id: 'Asus4',
      name: 'Asus4',
      qualityZh: '挂四和弦',
      qualityEn: 'Sus4',
      level: 2,
      root: 'A',
      frets: [2, 2, 0, 0],
      fingers: [1, 2, 0, 0],
      tipZh: '两指按4、3弦2品即可，与 A 和弦交替弹奏很有灵动感。',
      tipEn: 'Two fingers on strings 4 & 3 (fret 2)—sparkles cleanly when alternating with A.',
    },
    {
      id: 'Gsus4',
      name: 'Gsus4',
      qualityZh: '挂四和弦',
      qualityEn: 'Sus4',
      level: 2,
      root: 'G',
      frets: [0, 2, 3, 3],
      fingers: [0, 1, 3, 4],
      tipZh: '在 G 和弦基础上把小指落在1弦3品，流行民谣常见装饰挂留音。',
      tipEn: 'Drop pinky onto string 1, fret 3 from G for an expressive suspension.',
    },
    {
      id: 'A7',
      name: 'A7',
      qualityZh: '属七和弦',
      qualityEn: 'Dominant 7th',
      level: 2,
      root: 'A',
      frets: [0, 1, 0, 0],
      fingers: [0, 1, 0, 0],
      tipZh: '只需食指按3弦1品！D 调和复古爵士/民谣高频过渡和弦。',
      tipEn: 'Just one finger on string 3, fret 1—super handy for D-key and jazz turnarounds.',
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
      id: 'D7',
      name: 'D7',
      qualityZh: '属七和弦',
      qualityEn: 'Dominant 7th',
      level: 2,
      root: 'D',
      frets: [2, 2, 2, 3],
      fingers: [1, 1, 1, 2],
      tipZh: '食指横按2品 + 中指按1弦3品，G 调歌曲结尾回 G 和弦超有味道！',
      tipEn: 'Barre fret 2 with your index and add middle on 1st/3rd—classic pull back to G.',
    },
    {
      id: 'Fm',
      name: 'Fm',
      qualityZh: '小三和弦',
      qualityEn: 'Minor',
      level: 2,
      root: 'F',
      frets: [1, 0, 1, 3],
      fingers: [1, 0, 2, 4],
      tipZh: 'C 调歌曲超催泪的离调和弦（F → Fm → C）！食指4弦1品、中指2弦1品、小指1弦3品。',
      tipEn: 'Iconic emotional color (F → Fm → C)! Index 4th/1st, middle 2nd/1st, pinky 1st/3rd.',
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
    {
      id: 'Bm',
      name: 'Bm',
      qualityZh: '大横按小三',
      qualityEn: 'Minor Barre',
      level: 2,
      root: 'B',
      frets: [4, 2, 2, 2],
      fingers: [3, 1, 1, 1],
      tipZh: '食指横按2品 + 无名指按4弦4品，D 调与 G 调流行歌高频和弦。',
      tipEn: 'Barre fret 2 with index and place ring finger on string 4, fret 4.',
    },
  ],
};

/**
 * Strumming patterns on an 8-slot eighth-note grid (4/4: 1 & 2 & 3 & 4 &)
 * or 6-slot eighth-note grid (3/4: 1 & 2 & 3 &).
 * Token values: 'D' (down strum), 'U' (up strum), 'X' (muted percussive chuck), '-' (rest/skip)
 */
export const TIME_SIGNATURES = ['4/4', '3/4', '6/8', '2/4'];

export const STRUM_PATTERNS = [
  {
    id: 'all-downs',
    timeSig: '4/4',
    nameZh: '入门全下扫',
    nameEn: 'Quarter Downs',
    beatsPerBar: 4,
    subdivisions: 2,
    groupSize: 2,
    slots: ['D', '-', 'D', '-', 'D', '-', 'D', '-'],
    labels: ['1', '&', '2', '&', '3', '&', '4', '&'],
    descZh: '每拍向下扫一次，最适合零基础稳定节拍和练习换和弦。',
    descEn: 'One steady down-strum per beat—ideal for locking in timing and chord switches.',
  },
  {
    id: 'island',
    timeSig: '4/4',
    nameZh: '万能海岛扫',
    nameEn: 'Island Pop',
    beatsPerBar: 4,
    subdivisions: 2,
    groupSize: 2,
    slots: ['D', '-', 'D', 'U', '-', 'U', 'D', 'U'],
    labels: ['1', '&', '2', '&', '3', '&', '4', '&'],
    descZh: '吉他与尤克里里最经典万能节奏型！口诀：下、下上、上下上。',
    descEn: 'The most famous strum in guitar & ukulele: Down, Down-Up, (miss) Up-Down-Up.',
  },
  {
    id: 'folk',
    timeSig: '4/4',
    nameZh: '民谣轻快扫',
    nameEn: 'Campfire Folk',
    beatsPerBar: 4,
    subdivisions: 2,
    groupSize: 2,
    slots: ['D', '-', 'D', 'U', 'D', '-', 'D', 'U'],
    labels: ['1', '&', '2', '&', '3', '&', '4', '&'],
    descZh: '律动均匀明快，特别适合民谣弹唱和校园歌曲。',
    descEn: 'Even, upbeat pulse that fits almost any folk or acoustic singalong.',
  },
  {
    id: 'chuck',
    timeSig: '4/4',
    nameZh: '切音律动',
    nameEn: 'Pop Chuck',
    beatsPerBar: 4,
    subdivisions: 2,
    groupSize: 2,
    slots: ['D', '-', 'X', 'U', '-', 'U', 'X', 'U'],
    labels: ['1', '&', '2', '&', '3', '&', '4', '&'],
    descZh: '第 2、4 拍加入手掌轻触琴弦的切音 ×，自带鼓点律动。',
    descEn: 'Percussive muted chuck (×) on beats 2 & 4 for instant groove.',
  },
  {
    id: 'waltz',
    timeSig: '3/4',
    nameZh: '华尔兹摇摆',
    nameEn: 'Waltz Sway',
    beatsPerBar: 3,
    subdivisions: 2,
    groupSize: 2,
    slots: ['D', '-', 'D', 'U', 'D', 'U'],
    labels: ['1', '&', '2', '&', '3', '&'],
    descZh: '优雅的三拍摇摆感（强-弱-弱），适合抒情慢歌和童谣。',
    descEn: 'Graceful 3/4 sway (strong-weak-weak) for ballads and waltzes.',
  },
  {
    id: 'waltz-basic',
    timeSig: '3/4',
    nameZh: '基础下扫',
    nameEn: 'Basic Downs',
    beatsPerBar: 3,
    subdivisions: 2,
    groupSize: 2,
    slots: ['D', '-', 'D', '-', 'D', '-'],
    labels: ['1', '&', '2', '&', '3', '&'],
    descZh: '每拍一下（蓬-恰-恰），最容易找到三拍子重音律动。',
    descEn: 'Simple three down-strums per bar to internalize 3/4 time.',
  },
  {
    id: 'ballad-68',
    timeSig: '6/8',
    nameZh: '抒情摇摆',
    nameEn: 'Ballad Sway',
    beatsPerBar: 6,
    subdivisions: 2,
    groupSize: 3,
    clickEvery: 1,
    accentSlots: [0, 3],
    slots: ['D', '-', 'U', 'D', '-', 'U'],
    labels: ['1', '2', '3', '4', '5', '6'],
    descZh: '第 1 与第 4 拍为律动重心（强弱弱·次强弱弱），适合深情慢歌。',
    descEn: 'Compound 6/8 feel (strong-weak-weak, medium-weak-weak) for slow ballads.',
  },
  {
    id: 'slowrock-68',
    timeSig: '6/8',
    nameZh: '经典慢摇',
    nameEn: 'Slow Rock',
    beatsPerBar: 6,
    subdivisions: 2,
    groupSize: 3,
    clickEvery: 1,
    accentSlots: [0, 3],
    slots: ['D', 'D', 'U', 'D', 'D', 'U'],
    labels: ['1', '2', '3', '4', '5', '6'],
    descZh: '饱满流动的 6/8 扫弦，适合摇滚情歌与民谣大副歌。',
    descEn: 'Full, flowing 6/8 pulse ideal for slow rock and dramatic choruses.',
  },
  {
    id: 'march-24',
    timeSig: '2/4',
    nameZh: '轻快二拍',
    nameEn: 'Upbeat Bounce',
    beatsPerBar: 2,
    subdivisions: 2,
    groupSize: 2,
    slots: ['D', '-', 'D', 'U'],
    labels: ['1', '&', '2', '&'],
    descZh: '干净利落的二拍子（强-弱），适合欢快小曲、儿歌和快速换和弦。',
    descEn: 'Crisp two-beat bounce (strong-weak) for upbeat tunes and fast switches.',
  },
  {
    id: 'country-24',
    timeSig: '2/4',
    nameZh: '乡村切音',
    nameEn: 'Country Chuck',
    beatsPerBar: 2,
    subdivisions: 2,
    groupSize: 2,
    slots: ['D', 'U', 'X', 'U'],
    labels: ['1', '&', '2', '&'],
    descZh: '第 2 拍切音收束，节奏跳跃灵动，很有乡村与轻流行律动。',
    descEn: 'Bouncy country-pop feel with a percussive chuck on beat 2.',
  },
];

// Fingerpicking / Arpeggio patterns (Guitar uses 'R' auto-root bass string; Ukulele uses native 4-string slotsUke)
export const PICK_PATTERNS = [
  {
    id: 'arp-classic',
    kind: 'arpeggio',
    timeSig: '4/4',
    nameZh: '根3231323',
    nameEn: 'Classic Arp',
    nameUkeZh: '43231323',
    nameUkeEn: 'Classic 4323',
    beatsPerBar: 4,
    subdivisions: 2,
    groupSize: 2,
    accentSlots: [0, 4],
    slots: ['R', '3', '2', '3', '1', '3', '2', '3'],
    slotsUke: ['4', '3', '2', '3', '1', '3', '2', '3'],
    labels: ['1', '&', '2', '&', '3', '&', '4', '&'],
    descZh: '民谣与流行弹唱最经典的万能分解型，「根」随和弦自动匹配对应低音弦。',
    descEn: 'The classic ballad fingerpicking pattern — "R" automatically tracks each chord’s bass string.',
    descUkeZh: '尤克里里最经典的 4 弦分解节奏型（4-3-2-3-1-3-2-3），清脆流畅。',
    descUkeEn: 'Classic 4-string ukulele arpeggio (4-3-2-3-1-3-2-3) for smooth acoustic ballads.',
  },
  {
    id: 'arp-pinch',
    kind: 'arpeggio',
    timeSig: '4/4',
    nameZh: '民谣抓弦',
    nameEn: 'Folk Pinch',
    beatsPerBar: 4,
    subdivisions: 2,
    groupSize: 2,
    accentSlots: [0, 4],
    slots: ['R', '3', '1+2', '3', 'R', '3', '1+2', '3'],
    slotsUke: ['4', '3', '1+2', '3', '4', '3', '1+2', '3'],
    labels: ['1', '&', '2', '&', '3', '&', '4', '&'],
    descZh: '第 2、4 拍同时抓响 1+2 弦，自带弹跳民谣律动。',
    descEn: 'Pinch strings 1 & 2 together on beats 2 & 4 for a warm folk groove.',
  },
  {
    id: 'arp-slap',
    kind: 'arpeggio',
    timeSig: '4/4',
    nameZh: '拍弦分解',
    nameEn: 'Slap Groove',
    beatsPerBar: 4,
    subdivisions: 2,
    groupSize: 2,
    accentSlots: [0, 4],
    slots: ['R', '3', 'X', '3', '1', '3', 'X', '3'],
    slotsUke: ['4', '3', 'X', '3', '1', '3', 'X', '3'],
    labels: ['1', '&', '2', '&', '3', '&', '4', '&'],
    descZh: '第 2、4 拍加入拇指拍弦 ×，弹出流行民谣与指弹的打板律动感。',
    descEn: 'Percussive thumb slap (×) on beats 2 & 4 for instant acoustic groove.',
  },
  {
    id: 'arp-roll',
    kind: 'arpeggio',
    timeSig: '4/4',
    nameZh: '抒情琶音',
    nameEn: 'Ballad Roll',
    beatsPerBar: 4,
    subdivisions: 2,
    groupSize: 2,
    accentSlots: [0],
    slots: ['A', '-', '3', '2', '1', '3', '2', '3'],
    slotsUke: ['A', '-', '3', '2', '1', '3', '2', '3'],
    labels: ['1', '&', '2', '&', '3', '&', '4', '&'],
    descZh: '第 1 拍顺滑琶音滚响全部发声弦，延音后自然衔接分解，适合抒情慢歌。',
    descEn: 'Lush rolled chord sweep on beat 1 flowing smoothly into fingerpicking.',
  },
  {
    id: 'arp-ascend',
    kind: 'arpeggio',
    hidden: true,
    timeSig: '4/4',
    nameZh: '上行分解',
    nameEn: 'Rolling Arp',
    beatsPerBar: 4,
    subdivisions: 2,
    groupSize: 2,
    accentSlots: [0, 4],
    slots: ['R', '3', '2', '1', '2', '3', '2', '3'],
    slotsUke: ['4', '3', '2', '1', '2', '3', '2', '3'],
    labels: ['1', '&', '2', '&', '3', '&', '4', '&'],
    descZh: '由低到高依次拨响再折返，旋律流动感强，适合抒情主歌。',
    descEn: 'Smooth rolling ascent and return across the strings — great for gentle verses.',
  },
  {
    id: 'arp-double',
    kind: 'arpeggio',
    hidden: true,
    timeSig: '4/4',
    nameZh: '双音抒情',
    nameEn: 'Ballad Pinch',
    beatsPerBar: 4,
    subdivisions: 2,
    groupSize: 2,
    accentSlots: [0, 4],
    slots: ['R+1', '3', '2', '3', '1', '3', '2', '3'],
    slotsUke: ['4+1', '3', '2', '3', '1', '3', '2', '3'],
    labels: ['1', '&', '2', '&', '3', '&', '4', '&'],
    descZh: '第 1 拍低音与 1 弦同时抓响，副歌推进更有层次与情绪感。',
    descEn: 'Pinch bass and 1st string together on beat 1 for an expressive ballad lift.',
  },
  {
    id: 'arp-waltz',
    kind: 'arpeggio',
    timeSig: '3/4',
    nameZh: '华尔兹分解',
    nameEn: 'Waltz Arp',
    beatsPerBar: 3,
    subdivisions: 2,
    groupSize: 2,
    accentSlots: [0],
    slots: ['R', '3', '2', '1', '2', '3'],
    slotsUke: ['4', '3', '2', '1', '2', '3'],
    labels: ['1', '&', '2', '&', '3', '&'],
    descZh: '经典三拍子分解（根-3-2-1-2-3），舒缓优雅，适合慢速华尔兹与民谣。',
    descEn: 'Flowing 3/4 waltz arpeggio with a gentle strong-weak-weak lilt.',
  },
  {
    id: 'arp-waltz-pinch',
    kind: 'arpeggio',
    timeSig: '3/4',
    nameZh: '三拍抓弦',
    nameEn: 'Waltz Pinch',
    beatsPerBar: 3,
    subdivisions: 2,
    groupSize: 2,
    accentSlots: [0],
    slots: ['R', '-', '1+2', '-', '1+2', '-'],
    slotsUke: ['4', '-', '1+2', '-', '1+2', '-'],
    labels: ['1', '&', '2', '&', '3', '&'],
    descZh: '第 1 拍拨低音，第 2、3 拍轻抓高音双弦（蓬-恰-恰），简单好上手。',
    descEn: 'Classic oom-pah-pah fingerstyle: bass on beat 1, soft double-pinch on beats 2 & 3.',
  },
  {
    id: 'arp-68-ballad',
    kind: 'arpeggio',
    timeSig: '6/8',
    nameZh: '抒情 6/8 分解',
    nameEn: '6/8 Ballad',
    beatsPerBar: 6,
    subdivisions: 2,
    groupSize: 3,
    clickEvery: 1,
    accentSlots: [0, 3],
    slots: ['R', '3', '2', '1', '2', '3'],
    slotsUke: ['4', '3', '2', '1', '2', '3'],
    labels: ['1', '2', '3', '4', '5', '6'],
    descZh: '6/8 拍最经典的摇篮抒情分解，第 1 拍低音与第 4 拍 1 弦形成优雅起伏。',
    descEn: 'Classic 6/8 compound arpeggio with gentle rises on counts 1 and 4.',
  },
  {
    id: 'arp-68-pinch',
    kind: 'arpeggio',
    timeSig: '6/8',
    nameZh: '摇篮抓弦',
    nameEn: '6/8 Lullaby',
    beatsPerBar: 6,
    subdivisions: 2,
    groupSize: 3,
    clickEvery: 1,
    accentSlots: [0, 3],
    slots: ['R', '3', '2', '1+2', '3', '2'],
    slotsUke: ['4', '3', '2', '1+2', '3', '2'],
    labels: ['1', '2', '3', '4', '5', '6'],
    descZh: '第 4 拍用 1+2 双弦抓音呼应强拍重心，温暖有呼吸感。',
    descEn: 'Warm 6/8 lullaby with a soft two-string pinch on the secondary accent.',
  },
  {
    id: 'arp-24-basic',
    kind: 'arpeggio',
    timeSig: '2/4',
    nameZh: '二拍分解',
    nameEn: '2/4 Basic',
    beatsPerBar: 2,
    subdivisions: 2,
    groupSize: 2,
    accentSlots: [0],
    slots: ['R', '3', '2', '1'],
    slotsUke: ['4', '3', '2', '1'],
    labels: ['1', '&', '2', '&'],
    descZh: '干净利落的四音上行分解，适合轻快二拍小曲与换和弦练习。',
    descEn: 'Crisp four-note ascending arpeggio for light 2/4 tunes and chord switches.',
  },
  {
    id: 'arp-24-pinch',
    kind: 'arpeggio',
    timeSig: '2/4',
    nameZh: '二拍抓弦',
    nameEn: '2/4 Pinch',
    beatsPerBar: 2,
    subdivisions: 2,
    groupSize: 2,
    accentSlots: [0],
    slots: ['R', '3', '1+2', '3'],
    slotsUke: ['4', '3', '1+2', '3'],
    labels: ['1', '&', '2', '&'],
    descZh: '第 2 拍抓响双弦，节奏明快灵动，适合轻民谣与乡村小品。',
    descEn: 'Bouncy 2/4 fingerpicking with a bright pinch on beat 2.',
  },
];

/**
 * Resolves the 1-based bass/root string number for a chord (6=low E .. 1=high e on guitar; 4..1 on ukulele).
 * Matches the chord's bass note (including slash chords like C/G) on lower strings first,
 * falling back to the lowest sounding non-muted string.
 */
export function getChordRootStringNumber(chord, instrumentId = 'guitar', lowG = false) {
  const tuning = getInstrumentTuning(instrumentId, lowG);
  const count = tuning.length;
  const frets = Array.isArray(chord?.frets) ? chord.frets : [];
  const flatMap = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#' };
  let bassName = chord?.root || '';
  const nameOrId = chord?.name || chord?.id || '';
  if (nameOrId.includes('/')) {
    const slashPart = nameOrId.split('/')[1]?.trim() || '';
    const m = slashPart.match(/^([A-G][#b]?)/);
    if (m) bassName = m[1];
  } else if (!bassName && nameOrId) {
    const m = nameOrId.match(/^([A-G][#b]?)/);
    if (m) bassName = m[1];
  }
  const norm = flatMap[bassName] || bassName;
  const bassPc = NOTE_NAMES.indexOf(norm);

  // Check lower bass strings first (strings 6, 5, 4 on guitar; strings 4, 3 on ukulele)
  const bassMaxIdx = instrumentId === 'ukulele' ? 1 : 2;
  if (bassPc >= 0) {
    for (let idx = 0; idx <= bassMaxIdx && idx < count; idx++) {
      const f = frets[idx];
      if (typeof f === 'number' && f >= 0 && tuning[idx]) {
        if ((tuning[idx].midi + f) % 12 === bassPc) {
          return count - idx;
        }
      }
    }
  }

  for (let idx = 0; idx < count; idx++) {
    const f = frets[idx];
    if (typeof f === 'number' && f >= 0) {
      return count - idx;
    }
  }
  return instrumentId === 'ukulele' ? 4 : 5;
}

export const DRILL_PRESETS = {
  guitar: [
    {
      id: 'g-two-easy',
      nameZh: '零基础双和弦热身',
      nameEn: 'Easiest 2-Chord Warmup',
      chords: ['Em', 'Am'],
      bpm: 65,
      patternId: 'all-downs',
    },
    {
      id: 'g-c-am',
      nameZh: '锚点手指练习',
      nameEn: 'Anchor Finger Drill',
      chords: ['C', 'Am'],
      bpm: 70,
      patternId: 'all-downs',
    },
    {
      id: 'g-big3',
      nameZh: '民谣黄金三和弦',
      nameEn: 'Campfire Trio',
      chords: ['G', 'C', 'D', 'G'],
      bpm: 75,
      patternId: 'folk',
    },
    {
      id: 'g-pop4',
      nameZh: '无横按入门四和弦',
      nameEn: 'No-Barre 4-Chord',
      chords: ['C', 'G', 'Am', 'Em'],
      bpm: 80,
      patternId: 'island',
    },
  ],
  ukulele: [
    {
      id: 'u-onefinger',
      nameZh: '一指禅热身',
      nameEn: 'One-Finger Warmup',
      chords: ['C', 'Am'],
      bpm: 70,
      patternId: 'all-downs',
    },
    {
      id: 'u-caf',
      nameZh: '经典四和弦入门',
      nameEn: 'Easy 4-Chord',
      chords: ['C', 'Am', 'F', 'G7'],
      bpm: 75,
      patternId: 'all-downs',
    },
    {
      id: 'u-island4',
      nameZh: '海岛万能进行',
      nameEn: 'Island Classic',
      chords: ['C', 'G', 'Am', 'F'],
      bpm: 84,
      patternId: 'island',
    },
    {
      id: 'u-folk',
      nameZh: '清新民谣练习',
      nameEn: 'Acoustic Flow',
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
      nameZh: '万能流行 1564',
      nameEn: '4-Chord Pop Classic',
      chords: ['C', 'G', 'Am', 'F'],
      patternId: 'island',
      bpm: 88,
    },
    {
      id: 'campfire',
      nameZh: '篝火民谣 1564',
      nameEn: 'Campfire Folk 1-5-6-4',
      chords: ['G', 'D', 'Em', 'C'],
      patternId: 'folk',
      bpm: 92,
    },
    {
      id: 'g-4536',
      nameZh: '日系清新 4536',
      nameEn: 'Emotional 4-5-3-6',
      chords: ['F', 'G', 'Em', 'Am'],
      patternId: 'island',
      bpm: 84,
    },
    {
      id: 'g-canon8',
      nameZh: '经典卡农 8 小节',
      nameEn: '8-Bar Canon Pop',
      chords: ['C', 'G', 'Am', 'Em', 'F', 'C', 'F', 'G'],
      patternId: 'folk',
      bpm: 86,
    },
  ],
  ukulele: [
    {
      id: 'u-pop-axis',
      nameZh: '海岛流行 1564',
      nameEn: 'Island 4-Chord Pop',
      chords: ['C', 'G', 'Am', 'F'],
      patternId: 'island',
      bpm: 94,
    },
    {
      id: 'u-sweet',
      nameZh: '甜蜜切音 1625',
      nameEn: 'Sweet Indie 1-6-2-5',
      chords: ['C', 'Am', 'Dm', 'G7'],
      patternId: 'chuck',
      bpm: 96,
    },
    {
      id: 'u-4536',
      nameZh: '浪漫清新 4536',
      nameEn: 'Melodic 4-5-3-6',
      chords: ['F', 'G', 'Em', 'Am'],
      patternId: 'island',
      bpm: 86,
    },
    {
      id: 'u-sunny',
      nameZh: '阳光民谣 8 小节',
      nameEn: 'Sunny 8-Bar Jam',
      chords: ['C', 'G', 'Am', 'Em', 'F', 'C', 'Dm', 'G'],
      patternId: 'folk',
      bpm: 90,
    },
  ],
};

export const GROOVE_PRESETS = {
  guitar: [
    {
      id: 'fifties',
      nameZh: '复古华尔兹',
      nameEn: 'Classic Waltz',
      chords: ['C', 'Am', 'F', 'G7'],
      patternId: 'waltz',
      bpm: 84,
    },
    {
      id: 'g-slow68',
      nameZh: '深情慢摇',
      nameEn: 'Slow Ballad',
      chords: ['G', 'Em', 'C', 'D'],
      patternId: 'ballad-68',
      bpm: 76,
    },
    {
      id: 'g-country24',
      nameZh: '乡村轻快',
      nameEn: 'Country Bounce',
      chords: ['G', 'C', 'G', 'D'],
      patternId: 'march-24',
      bpm: 92,
    },
    {
      id: 'blues8',
      nameZh: '布鲁斯切音 8 小节',
      nameEn: '8-Bar Blues Chuck',
      chords: ['A7', 'A7', 'D7', 'D7', 'A7', 'E', 'D7', 'A7'],
      patternId: 'chuck',
      bpm: 96,
    },
  ],
  ukulele: [
    {
      id: 'u-waltz',
      nameZh: '轻柔华尔兹',
      nameEn: 'Gentle Waltz',
      chords: ['F', 'C', 'G7', 'C'],
      patternId: 'waltz',
      bpm: 82,
    },
    {
      id: 'u-slow68',
      nameZh: '深情摇摆',
      nameEn: 'Emotional Sway',
      chords: ['C', 'Am', 'F', 'G'],
      patternId: 'ballad-68',
      bpm: 74,
    },
    {
      id: 'u-march24',
      nameZh: '欢快小曲',
      nameEn: 'Cheerful Strums',
      chords: ['C', 'F', 'G7', 'C'],
      patternId: 'march-24',
      bpm: 94,
    },
    {
      id: 'u-country24',
      nameZh: '轻快切音',
      nameEn: 'Upbeat Chuck',
      chords: ['C', 'G', 'Am', 'F'],
      patternId: 'country-24',
      bpm: 92,
    },
  ],
};

export function loadSavedCustomChords(instrumentId) {
  const expectedStrings = instrumentId === 'ukulele' ? 4 : 6;
  const isValid = (c) =>
    c &&
    typeof c === 'object' &&
    c.instrument === instrumentId &&
    Array.isArray(c.frets) &&
    c.frets.length === expectedStrings;
  try {
    const rawV2 = localStorage.getItem('fretflow_custom_chords_v2');
    if (rawV2) {
      const parsed = JSON.parse(rawV2);
      const list = Array.isArray(parsed?.[instrumentId]) ? parsed[instrumentId] : [];
      return list.filter(isValid);
    }
    const rawV1 = localStorage.getItem('fretflow_custom_chords_v1');
    if (rawV1) {
      const legacy = JSON.parse(rawV1);
      if (Array.isArray(legacy)) return legacy.filter(isValid).slice(0, 30);
    }
    return [];
  } catch {
    return [];
  }
}

export function findChord(instrumentId, chordId) {
  const list = CHORDS[instrumentId] || [];
  const builtIn = list.find((c) => c.id === chordId);
  if (builtIn) return builtIn;
  const custom = loadSavedCustomChords(instrumentId).find((c) => c.id === chordId);
  return custom || list[0];
}

export function getChordName(chord, lang = 'zh') {
  if (!chord) return '';
  return lang === 'en' && chord.nameEn ? chord.nameEn : chord.name;
}

export function getStringLabel(str, lang = 'zh') {
  if (!str) return '';
  return lang === 'en' && str.labelEn ? str.labelEn : str.label;
}

const CHORD_FORMULAS = [
  // Triads & Power
  { suffix: '', qualityZh: '大三和弦', qualityEn: 'Major', intervals: [0, 4, 7], priority: 1 },
  { suffix: 'm', qualityZh: '小三和弦', qualityEn: 'Minor', intervals: [0, 3, 7], priority: 1 },
  { suffix: '5', qualityZh: '强力五和弦', qualityEn: 'Power Chord', intervals: [0, 7], priority: 2 },
  { suffix: 'sus2', qualityZh: '挂二和弦', qualityEn: 'Suspended 2nd', intervals: [0, 2, 7], priority: 2 },
  { suffix: 'sus4', qualityZh: '挂四和弦', qualityEn: 'Suspended 4th', intervals: [0, 5, 7], priority: 2 },
  { suffix: 'dim', qualityZh: '减三和弦', qualityEn: 'Diminished', intervals: [0, 3, 6], priority: 3 },
  { suffix: 'aug', qualityZh: '增三和弦', qualityEn: 'Augmented', intervals: [0, 4, 8], priority: 3 },
  // 7th, 6th, Add9
  { suffix: '7', qualityZh: '属七和弦', qualityEn: 'Dominant 7th', intervals: [0, 4, 7, 10], priority: 2 },
  { suffix: 'maj7', qualityZh: '大七和弦', qualityEn: 'Major 7th', intervals: [0, 4, 7, 11], priority: 2 },
  { suffix: 'm7', qualityZh: '小七和弦', qualityEn: 'Minor 7th', intervals: [0, 3, 7, 10], priority: 2 },
  { suffix: 'add9', qualityZh: '加九和弦', qualityEn: 'Add9', intervals: [0, 2, 4, 7], priority: 3 },
  { suffix: 'madd9', qualityZh: '小加九和弦', qualityEn: 'Minor Add9', intervals: [0, 2, 3, 7], priority: 3 },
  { suffix: '6', qualityZh: '大六和弦', qualityEn: 'Major 6th', intervals: [0, 4, 7, 9], priority: 3 },
  { suffix: 'm6', qualityZh: '小六和弦', qualityEn: 'Minor 6th', intervals: [0, 3, 7, 9], priority: 3 },
  { suffix: '7sus4', qualityZh: '属七挂四', qualityEn: '7sus4', intervals: [0, 5, 7, 10], priority: 3 },
  { suffix: 'mMaj7', qualityZh: '小大七和弦', qualityEn: 'Minor Major 7th', intervals: [0, 3, 7, 11], priority: 4 },
  { suffix: 'm7b5', qualityZh: '半减七和弦', qualityEn: 'Half-Diminished 7th', intervals: [0, 3, 6, 10], priority: 4 },
  { suffix: 'dim7', qualityZh: '减七和弦', qualityEn: 'Diminished 7th', intervals: [0, 3, 6, 9], priority: 4 },
  // 9th chords
  { suffix: '9', qualityZh: '属九和弦', qualityEn: 'Dominant 9th', intervals: [0, 2, 4, 7, 10], priority: 4 },
  { suffix: 'maj9', qualityZh: '大九和弦', qualityEn: 'Major 9th', intervals: [0, 2, 4, 7, 11], priority: 4 },
  { suffix: 'm9', qualityZh: '小九和弦', qualityEn: 'Minor 9th', intervals: [0, 2, 3, 7, 10], priority: 4 },
  // Common shell (no-5) 7th voicings on guitar & 4-string ukulele
  { suffix: 'maj7', qualityZh: '大七和弦 (省五音)', qualityEn: 'Major 7th (no5)', intervals: [0, 4, 11], priority: 5 },
  { suffix: '7', qualityZh: '属七和弦 (省五音)', qualityEn: 'Dominant 7th (no5)', intervals: [0, 4, 10], priority: 5 },
  { suffix: 'm7', qualityZh: '小七和弦 (省五音)', qualityEn: 'Minor 7th (no5)', intervals: [0, 3, 10], priority: 5 },
];

/**
 * Automatically identifies a chord name, root, bass note, and constituent notes
 * from an arbitrary frets array (e.g. [-1, 3, 2, 0, 0, 0] -> Cmaj7).
 */
export function identifyChord(frets, instrumentId, lowG = false) {
  const tuning = getInstrumentTuning(instrumentId, lowG);
  const midis = [];
  frets.forEach((f, idx) => {
    if (f >= 0 && tuning[idx]) {
      midis.push(tuning[idx].midi + f);
    }
  });

  if (midis.length === 0) {
    return {
      matched: false,
      empty: true,
      name: '—',
      root: '',
      bass: '',
      notes: [],
      qualityZh: '全部闷音',
      qualityEn: 'All Muted',
    };
  }

  midis.sort((a, b) => a - b);
  const bassPc = ((midis[0] % 12) + 12) % 12;
  const bassNote = NOTE_NAMES[bassPc];

  const uniquePcs = [];
  for (const m of midis) {
    const pc = ((m % 12) + 12) % 12;
    if (!uniquePcs.includes(pc)) uniquePcs.push(pc);
  }
  const notes = uniquePcs.map((pc) => NOTE_NAMES[pc]);

  if (uniquePcs.length === 1) {
    return {
      matched: true,
      empty: false,
      name: bassNote,
      root: bassNote,
      bass: bassNote,
      notes,
      qualityZh: '单音 / 八度',
      qualityEn: 'Single Note / Octave',
    };
  }

  const useSlashBass = !(instrumentId === 'ukulele' && !lowG);

  let best = null;
  for (const candidateRoot of uniquePcs) {
    const relSet = uniquePcs
      .map((pc) => (pc - candidateRoot + 12) % 12)
      .sort((a, b) => a - b);
    const relKey = relSet.join(',');

    for (const form of CHORD_FORMULAS) {
      if (form.intervals.join(',') === relKey) {
        const isRootBass = candidateRoot === bassPc;
        // Prefer exact root-in-bass voicings and simpler chord types
        const score = form.priority * 10 + (isRootBass ? 0 : useSlashBass ? 18 : 4);
        if (!best || score < best.score) {
          const rootName = NOTE_NAMES[candidateRoot];
          const baseName = `${rootName}${form.suffix}`;
          const isSlash = useSlashBass && !isRootBass;
          best = {
            score,
            matched: true,
            empty: false,
            name: isSlash ? `${baseName}/${bassNote}` : baseName,
            root: rootName,
            bass: bassNote,
            notes,
            qualityZh: isSlash ? `${form.qualityZh} · ${bassNote} 低音转位` : form.qualityZh,
            qualityEn: isSlash ? `${form.qualityEn} (${bassNote} Bass)` : form.qualityEn,
          };
        }
      }
    }
  }

  if (best) return best;

  return {
    matched: false,
    empty: false,
    name: notes.join(' · '),
    root: bassNote,
    bass: bassNote,
    notes,
    qualityZh: '自定义自由和声',
    qualityEn: 'Custom Voicing',
  };
}
