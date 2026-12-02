/**
 * AI Personal Practice Coach Engine (Hybrid: Zero-Config Local Intelligence + Optional Gemini API)
 *
 * Powers:
 * 1. Real-time practice telemetry & per-chord mastery tracking
 * 2. Biomechanical chord-transition analyzer (anchor fingers, guide slides, movement distance)
 * 3. Adaptive daily practice plan generator tailored to weak spots & time budget
 * 4. Hybrid Q&A Coach (rich telemetry-aware local engine + optional Gemini API integration)
 */

import { CHORDS, findChord, getChordName, getInstrumentTuning } from '../data/musicData.js';

const TELEMETRY_KEY = 'fretflow_telemetry_v1';
const GEMINI_CFG_KEY = 'fretflow_gemini_cfg_v1';

export function createEmptyTelemetry() {
  return {
    guitar: { chords: {}, noteMisses: {}, maxBpm: 65, totalBars: 0, slides: 0 },
    ukulele: { chords: {}, noteMisses: {}, maxBpm: 70, totalBars: 0, slides: 0 },
    completedPlanIds: {},
  };
}

export function loadTelemetry() {
  try {
    const raw = localStorage.getItem(TELEMETRY_KEY);
    if (!raw) return createEmptyTelemetry();
    const parsed = JSON.parse(raw);
    return {
      ...createEmptyTelemetry(),
      ...parsed,
      guitar: { ...createEmptyTelemetry().guitar, ...(parsed.guitar || {}) },
      ukulele: { ...createEmptyTelemetry().ukulele, ...(parsed.ukulele || {}) },
    };
  } catch {
    return createEmptyTelemetry();
  }
}

export function saveTelemetry(data) {
  try {
    localStorage.setItem(TELEMETRY_KEY, JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
}

export function loadGeminiConfig() {
  try {
    const raw = localStorage.getItem(GEMINI_CFG_KEY);
    return raw ? JSON.parse(raw) : { apiKey: '', model: 'gemini-2.5-flash' };
  } catch {
    return { apiKey: '', model: 'gemini-2.5-flash' };
  }
}

export function saveGeminiConfig(cfg) {
  try {
    localStorage.setItem(GEMINI_CFG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export function ensureChordStat(telemetry, instrumentId, chordId) {
  const bucket = telemetry[instrumentId];
  if (!bucket.chords[chordId]) {
    bucket.chords[chordId] = {
      strums: 0,
      drillBars: 0,
      earAttempts: 0,
      earCorrect: 0,
      lastTs: 0,
    };
  }
  return bucket.chords[chordId];
}

/**
 * Analyzes biomechanical finger transitions between two chords (A -> B).
 * Computes exact anchor fingers (same string & fret), same-string slide fingers,
 * total finger travel cost, difficulty level, and personalized Chinese/English tips.
 */
export function analyzeTransition(instrumentId, fromChordId, toChordId) {
  const from = findChord(instrumentId, fromChordId);
  const to = findChord(instrumentId, toChordId);
  const tuning = getInstrumentTuning(instrumentId, false);
  const numStrings = tuning.length;

  const anchors = [];
  const guideSlides = [];
  let moveCost = 0;

  // Map finger number -> positions in from & to
  const fromByFinger = new Map();
  const toByFinger = new Map();

  for (let s = 0; s < numStrings; s++) {
    const f1 = from.frets[s];
    const f2 = to.frets[s];
    const g1 = from.fingers[s];
    const g2 = to.fingers[s];
    const displayStr = numStrings - s;

    if (f1 > 0 && g1 > 0 && !fromByFinger.has(g1)) {
      fromByFinger.set(g1, { stringIdx: s, displayStr, fret: f1 });
    }
    if (f2 > 0 && g2 > 0 && !toByFinger.has(g2)) {
      toByFinger.set(g2, { stringIdx: s, displayStr, fret: f2 });
    }

    if (f1 > 0 && f1 === f2 && g1 > 0 && g1 === g2) {
      anchors.push({ finger: g1, displayStr, fret: f1 });
    }
  }

  for (const [finger, pos2] of toByFinger.entries()) {
    const pos1 = fromByFinger.get(finger);
    if (!pos1) {
      moveCost += 2;
      continue;
    }
    const strDiff = Math.abs(pos2.stringIdx - pos1.stringIdx);
    const fretDiff = Math.abs(pos2.fret - pos1.fret);

    if (strDiff === 0 && fretDiff === 0) {
      // Already counted as anchor
      continue;
    } else if (strDiff === 0 && fretDiff > 0) {
      guideSlides.push({
        finger,
        displayStr: pos1.displayStr,
        fromFret: pos1.fret,
        toFret: pos2.fret,
      });
      moveCost += 1 + fretDiff * 0.5;
    } else {
      moveCost += strDiff * 1.3 + fretDiff * 0.8 + 1;
    }
  }

  const fingerNameZh = (n) => ['', '食指(1)', '中指(2)', '无名指(3)', '小指(4)'][n] || `${n}指`;
  const fingerNameEn = (n) => ['', 'Index (1)', 'Middle (2)', 'Ring (3)', 'Pinky (4)'][n] || `Finger ${n}`;

  const effectiveCost = Math.max(0, moveCost - anchors.length * 0.8);
  const difficulty =
    effectiveCost <= 3.8 ? 'easy' : effectiveCost <= 7.4 ? 'medium' : 'hard';
  const suggestedBpm = difficulty === 'easy' ? 76 : difficulty === 'medium' ? 66 : 56;

  const tipsZh = [];
  const tipsEn = [];

  if (anchors.length > 0) {
    const descZh = anchors.map((a) => `${fingerNameZh(a.finger)}按住 ${a.displayStr}弦${a.fret}品 不要抬起`).join('、');
    const descEn = anchors.map((a) => `keep ${fingerNameEn(a.finger)} anchored on string ${a.displayStr}, fret ${a.fret}`).join(' and ');
    tipsZh.push(`发现「锚点手指」：${descZh}，其余手指围绕它旋转落位，换弦速度能直接翻倍！`);
    tipsEn.push(`Anchor finger trick: ${descEn} while pivoting the remaining fingers into place.`);
  }

  if (guideSlides.length > 0) {
    const descZh = guideSlides.map((g) => `${fingerNameZh(g.finger)}贴着 ${g.displayStr}弦从 ${g.fromFret}品滑到 ${g.toFret}品`).join('、');
    const descEn = guideSlides.map((g) => `slide ${fingerNameEn(g.finger)} along string ${g.displayStr} from fret ${g.fromFret} to ${g.toFret}`).join(', ');
    tipsZh.push(`使用「引导滑指」：${descZh}，手指不离开琴弦定位最稳。`);
    tipsEn.push(`Guide finger slide: ${descEn} without lifting off the string.`);
  }

  if (anchors.length === 0 && guideSlides.length === 0) {
    tipsZh.push(`这组切换没有共同按位，建议采用「先落低音根音手指、其余手指随后成型」的方法，并先用 ${suggestedBpm} BPM 练 1 分钟纯左手空换（不扫弦）。`);
    tipsEn.push(`No shared anchor fingers here—land your lowest bass-string finger first, let the rest follow, and do 60 seconds of silent left-hand switches at ${suggestedBpm} BPM.`);
  }

  tipsZh.push(`拍尾技巧：在第 4 拍后半拍（"&"）提前松手准备下一个和弦，保证下一小节第 1 拍稳稳落在拍点上。`);
  tipsEn.push(`Timing tip: lift slightly on the "and" of beat 4 so your new chord lands squarely on beat 1.`);

  return {
    from,
    to,
    anchors,
    guideSlides,
    moveCost: Number(moveCost.toFixed(1)),
    difficulty,
    suggestedBpm,
    tipsZh,
    tipsEn,
  };
}

/**
 * Diagnoses the user's current skill profile from live telemetry.
 */
export function diagnoseSkills(telemetry, instrumentId) {
  const bucket = telemetry[instrumentId] || createEmptyTelemetry()[instrumentId];
  const chords = CHORDS[instrumentId];
  const coreChords = chords.filter((c) => c.level === 1);

  let practicedCoreCount = 0;
  let earAttemptsTotal = 0;
  let earCorrectTotal = 0;

  const chordScores = chords.map((c) => {
    const st = bucket.chords[c.id] || { strums: 0, drillBars: 0, earAttempts: 0, earCorrect: 0 };
    const earAcc = st.earAttempts > 0 ? st.earCorrect / st.earAttempts : null;
    if (c.level === 1 && (st.strums > 0 || st.drillBars > 0 || st.earAttempts > 0)) {
      practicedCoreCount++;
    }
    earAttemptsTotal += st.earAttempts;
    earCorrectTotal += st.earCorrect;

    // Composite mastery 0..100
    const exposureScore = Math.min(45, st.strums * 5 + st.drillBars * 6);
    const earScore = earAcc !== null ? Math.round(earAcc * 55) : Math.min(25, st.drillBars * 4);
    const mastery = Math.min(100, exposureScore + earScore);
    const earMisses = Math.max(0, st.earAttempts - st.earCorrect);

    return {
      chord: c,
      mastery,
      strums: st.strums,
      drillBars: st.drillBars,
      earAttempts: st.earAttempts,
      earCorrect: st.earCorrect,
      earMisses,
    };
  });

  // Weak chords: prioritize chords with ear misses, then lowest-mastery Level 1 chords
  const weakChords = [...chordScores]
    .sort((a, b) => {
      if (b.earMisses !== a.earMisses) return b.earMisses - a.earMisses;
      if (a.chord.level !== b.chord.level) return a.chord.level - b.chord.level;
      return a.mastery - b.mastery;
    })
    .slice(0, 3);

  const missedNotes = Object.entries(bucket.noteMisses || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([note, count]) => ({ note, count }));

  const chordMasteryPct = Math.round((practicedCoreCount / Math.max(1, coreChords.length)) * 100);
  const earPct = earAttemptsTotal > 0 ? Math.round((earCorrectTotal / earAttemptsTotal) * 100) : 0;
  const speedPct = Math.min(100, Math.round(((bucket.maxBpm - 50) / 70) * 100 + Math.min(35, bucket.totalBars * 2)));
  const neckPct = Math.min(100, Math.round(bucket.slides * 10 + practicedCoreCount * 8));

  const summaryZh =
    earAttemptsTotal === 0 && bucket.totalBars === 0
      ? `你刚开始使用「${instrumentId === 'guitar' ? '吉他' : '尤克里里'}」模式！AI 教练已为你定制零基础首日启蒙计划，重点攻克 ${weakChords.map((w) => w.chord.name).join('、')} 三个核心入门和弦。`
      : `已完成 ${bucket.totalBars} 小节节拍练习（最高 ${bucket.maxBpm} BPM）${earAttemptsTotal > 0 ? `，听音辨识正确率 ${earPct}%` : ''}。当前最值得优先巩固的和弦是 ${weakChords.slice(0, 2).map((w) => w.chord.name).join(' 与 ')}。`;

  const summaryEn =
    earAttemptsTotal === 0 && bucket.totalBars === 0
      ? `Welcome to ${instrumentId === 'guitar' ? 'Guitar' : 'Ukulele'} mode! Your AI Coach built a Day-1 starter plan focusing on ${weakChords.map((w) => getChordName(w.chord, 'en')).join(', ')}.`
      : `You've played ${bucket.totalBars} rhythm bars (up to ${bucket.maxBpm} BPM)${earAttemptsTotal > 0 ? ` with ${earPct}% ear accuracy` : ''}. Top chords to reinforce next: ${weakChords.slice(0, 2).map((w) => getChordName(w.chord, 'en')).join(' & ')}.`;

  return {
    metrics: {
      chordMasteryPct,
      earPct,
      speedPct: Math.max(10, speedPct),
      neckPct: Math.max(10, neckPct),
    },
    weakChords,
    missedNotes,
    totalBars: bucket.totalBars,
    maxBpm: bucket.maxBpm,
    earAttemptsTotal,
    summaryZh,
    summaryEn,
  };
}

/**
 * Generates an actionable personalized daily practice plan with 1-click studio launch targets.
 */
export function generateDailyPlan(telemetry, instrumentId, { minutes = 10, goal = 'beginner' } = {}) {
  const diag = diagnoseSkills(telemetry, instrumentId);
  const weakIds = diag.weakChords.map((w) => w.chord.id);
  const fallbackCore = instrumentId === 'guitar' ? ['Em', 'C', 'G', 'D'] : ['C', 'Am', 'F', 'G'];
  const focusChord = weakIds[0] || fallbackCore[0];
  const focusChordObj = findChord(instrumentId, focusChord);
  const pairChords = Array.from(new Set([...weakIds.slice(0, 2), ...fallbackCore])).slice(0, goal === 'switching' ? 2 : 4);
  const targetBpm = Math.max(60, Math.min(105, diag.maxBpm));
  const patternId = goal === 'songs' ? 'island' : goal === 'switching' ? 'all-downs' : 'folk';

  const steps = [
    {
      id: `step-chord-${focusChord}`,
      minutes: minutes === 5 ? 1 : 2,
      titleZh: `指法体检：逐弦检查 ${focusChordObj.name} 和弦`,
      titleEn: `Clean Fingering Check: ${getChordName(focusChordObj, 'en')}`,
      descZh: `打开指板点击「分解和弦」，听清楚每根弦是否通透无闷音，重点记住新手按弦贴士。`,
      descEn: `Open Fretboard and tap Arpeggio to verify every string rings cleanly without buzz.`,
      actionLabelZh: `去练 ${focusChordObj.name} →`,
      actionLabelEn: `Practice ${getChordName(focusChordObj, 'en')} →`,
      action: { tab: 'fretboard', chordId: focusChord },
    },
    {
      id: `step-switch-${pairChords.join('-')}`,
      minutes: minutes === 5 ? 2 : minutes === 10 ? 4 : 6,
      titleZh: `AI 定制换弦：${pairChords.join(' → ')} (${targetBpm} BPM)`,
      titleEn: `AI Switch Drill: ${pairChords.join(' → ')} (${targetBpm} BPM)`,
      descZh: `已结合你的当前速度自动设定节奏型与自动加速，跟着拍尾预告提前准备左手！`,
      descEn: `Pre-configured to your current tempo with next-chord look-ahead and auto-ramp.`,
      actionLabelZh: '一键启动此训练 →',
      actionLabelEn: 'Launch Drill →',
      action: {
        tab: 'practice',
        chords: pairChords,
        bpm: targetBpm,
        patternId,
        autoRamp: goal !== 'beginner',
      },
    },
    {
      id: `step-ear-${goal}`,
      minutes: minutes === 5 ? 2 : 3,
      titleZh: goal === 'ear' ? '听音 + 指板双项闯关（连胜 5 题）' : '听音辨和弦热身（连胜 3 题）',
      titleEn: goal === 'ear' ? 'Ear + Fretboard Double Challenge (5 Streak)' : 'Chord Ear Warmup (3 Streak)',
      descZh: `训练耳朵直接听出大三/小三和弦色彩，答错的和弦会自动回传给 AI 教练重点安排复习。`,
      descEn: `Train your ear to recognize chord colors; any misses feed back into your AI Coach.`,
      actionLabelZh: '开始听音挑战 →',
      actionLabelEn: 'Start Ear Quiz →',
      action: { tab: 'games', mode: goal === 'ear' && diag.missedNotes.length ? 'fretRead' : 'ear' },
    },
  ];

  if (minutes >= 15 || goal === 'songs') {
    const jamChords = instrumentId === 'guitar' ? ['C', 'G', 'Am', 'F'] : ['C', 'G', 'Am', 'F'];
    steps.push({
      id: 'step-jam-pop',
      minutes: minutes >= 15 ? 4 : 3,
      titleZh: `流行弹唱实战：万能 4 和弦循环伴奏`,
      titleEn: `Song Jam: 4-Chord Pop Looper`,
      descZh: `把刚练熟的和弦放进真实律动里循环跟弹，尝试加入轻柔的下扫与海岛扫弦！`,
      descEn: `Put your chords into a real 4-bar groove and play along with the backing looper.`,
      actionLabelZh: '进入伴奏跟弹 →',
      actionLabelEn: 'Open Jam Looper →',
      action: { tab: 'looper', bars: jamChords, bpm: Math.min(92, targetBpm + 6), patternId: 'island' },
    });
  }

  return {
    totalMinutes: steps.reduce((s, x) => s + x.minutes, 0),
    steps,
    diagnosis: diag,
  };
}

/**
 * Rich local AI tutor response generator that reads live telemetry and music data.
 */
export function answerLocalCoachQuery(question, { telemetry, instrumentId, lang = 'zh' }) {
  const q = (question || '').trim();
  const qLower = q.toLowerCase();
  const diag = diagnoseSkills(telemetry, instrumentId);
  const instZh = instrumentId === 'guitar' ? '吉他' : '尤克里里';

  // 1. Detect two chord names in question (e.g. "C换G", "C到Am", "F和Dm")
  const allChords = CHORDS[instrumentId];
  const mentioned = [];
  for (const c of allChords) {
    const re = new RegExp(`(^|[^A-Za-z0-9#])${c.id.replace('#', '\\#')}([^A-Za-z0-9#]|$)`, 'i');
    if (re.test(q)) {
      mentioned.push(c.id);
    }
  }
  if (mentioned.length >= 2) {
    const analysis = analyzeTransition(instrumentId, mentioned[0], mentioned[1]);
    if (lang === 'zh') {
      return `【AI 换弦诊断：${analysis.from.name} → ${analysis.to.name}】\n` +
        `• 难度评估：${analysis.difficulty === 'easy' ? '轻松入门' : analysis.difficulty === 'medium' ? '中等进阶' : '重点攻克'}（建议先从 ${analysis.suggestedBpm} BPM 开始）\n` +
        analysis.tipsZh.map((tip) => `• ${tip}`).join('\n') +
        `\n👉 你可以在上方「换和弦指法诊断器」里直接点「去练这组换弦」启动专项节拍训练！`;
    }
    return `[AI Transition Diagnosis: ${getChordName(analysis.from, 'en')} → ${getChordName(analysis.to, 'en')}]\n` +
      `• Suggested start tempo: ${analysis.suggestedBpm} BPM\n` +
      analysis.tipsEn.map((tip) => `• ${tip}`).join('\n');
  }

  // 2. Pain / buzzing / muted strings
  if (/闷音|不响|杂音|打品|手痛|按不动|指尖|buzz|mute|hurt|pain/.test(qLower)) {
    return lang === 'zh'
      ? `【AI 解决按弦闷音 & 手指痛指南（${instZh}）】\n` +
          `1. 靠近右侧品丝：手指不要按在品格正中间，尽量贴近靠近琴身那侧的金属品丝，只需一半力气就能按实不打品！\n` +
          `2. 指尖垂直立起：第一指节尽量垂直指板，避免指腹碰到下一根空弦导致闷音。\n` +
          `3. 大拇指位置：大拇指轻轻抵在琴颈背面中线（不要整个手掌死死握住琴颈），手腕自然微弯。\n` +
          `4. 少量多次：新手每天练 10–15 分钟即可，休息一晚指尖就会慢慢起茧，2 周后就不痛了！`
      : `[AI Buzz & Finger Comfort Guide]\n1. Place fingertips right behind the fret wire (needs half the pressure).\n2. Curl knuckles vertically so adjacent strings stay clear.\n3. Rest your thumb near the back center of the neck.\n4. Practice 10–15 mins daily—calluses build fast in 2 weeks!`;
  }

  // 3. Today's recommendation / diagnosis
  if (/今天|练什么|计划|薄弱|弱项|进度|诊断|plan|today|weak|progress/.test(qLower)) {
    const weakNames = diag.weakChords.map((w) => getChordName(w.chord, lang)).join(lang === 'zh' ? '、' : ', ');
    return lang === 'zh'
      ? `【AI 专属复盘与今日建议（${instZh}）】\n` +
          `• ${diag.summaryZh}\n` +
          `• 当前最需要巩固的和弦：${weakNames}\n` +
          `• 建议今天按「2分钟分解体检 → 4分钟 ${diag.maxBpm} BPM 换弦 → 3分钟听音闯关」推进，上方「今日 AI 练习清单」已经帮你配好一键直达按钮！`
      : `[AI Progress Review]\n• ${diag.summaryEn}\n• Focus chords: ${weakNames}\n• Follow your personalized steps in the Daily Plan card above!`;
  }

  // 4. Strumming / rhythm
  if (/扫弦|节奏|节拍|海岛|切音|strum|rhythm|tempo|bpm/.test(qLower)) {
    return lang === 'zh'
      ? `【AI 扫弦入门秘籍】\n` +
          `1. 先稳住右手「钟摆」：即使遇到空拍（-），右手也要保持「下上下上」均匀摆动，只是空拍不碰琴弦！\n` +
          `2. 必背万能口诀（海岛扫弦）：下 — 下上 — 上下上（D - D U - U D U），学会它就能弹唱 70% 的流行和民谣歌曲。\n` +
          `3. 放松手腕：扫弦主要靠手腕轻轻甩动，而不是整条僵硬的手臂上下砸。\n` +
          `👉 推荐去「换和弦与扫弦」标签选择「万能海岛扫弦」从 65 BPM 跟着绿色游标练起！`
      : `[AI Strumming Guide]\n1. Keep your strumming hand moving like a steady pendulum—miss the strings on rests.\n2. Master the Island Strum (D - D U - U D U) to unlock 70% of pop/folk songs.\n3. Strum from a relaxed wrist, not a stiff elbow.`;
  }

  // 5. Slide / techniques
  if (/滑弦|击弦|勾弦|揉弦|技巧|slide|hammer|pull/.test(qLower)) {
    return lang === 'zh'
      ? `【AI 滑弦（Slide）上手技巧】\n` +
          `1. 保持恒定压力：拨响起始品（如 4弦1品）后，滑动过程中手指不要松力，否则声音会中途断掉。\n` +
          `2. 眼睛先看目标品：滑动前视线先盯住终点品（如 4品），手指就会像装了导航一样精准停住！\n` +
          `3. 你可以在第 1 个标签「指板和弦库」里按住任意品格左右拖动，或点击「滑弦示范 (1→4品)」听标准滑音效果。`
      : `[AI Slide Technique Tip]\n1. Maintain steady fingertip pressure throughout the slide so sustain doesn't cut out.\n2. Look at the target fret before sliding—your hand naturally stops where your eyes aim!\n3. Try dragging horizontally on any string in Tab 1.`;
  }

  // 6. Song progression / mood composition
  if (/歌曲|推荐|和弦进行|作曲|治愈|流行|民谣|悲伤|欢快|song|chord progression|pop|mood/.test(qLower)) {
    const isSad = /悲伤|忧郁|伤感|sad/.test(qLower);
    const isHappy = /欢快|海边|夏日|happy|summer|sunny|feel-good/.test(qLower);
    const progZh = isSad
      ? instrumentId === 'guitar'
        ? 'Am → F → C → G（温柔抒情/微忧郁）'
        : 'Am → F → Dm → E7（细腻忧郁感）'
      : isHappy
        ? 'C → G → Am → F（经典阳光治愈万能4和弦）'
        : 'G → D → Em → C（经典民谣弹唱进行）';
    const progEn = isSad
      ? instrumentId === 'guitar'
        ? 'Am → F → C → G (Warm & Emotional Ballad)'
        : 'Am → F → Dm → E7 (Gentle Melancholy)'
      : isHappy
        ? 'C → G → Am → F (Classic Sunny 4-Chord Pop)'
        : 'G → D → Em → C (Classic Acoustic Folk)';
    return lang === 'zh'
      ? `【AI 灵感和弦推荐（${instZh}）】\n` +
          `为你推荐一组最适合新手出效果的走向：\n` +
          `🎵 ${progZh}\n` +
          `• 建议速度：82–90 BPM · 节奏型：万能海岛扫弦 (D-DU-UDU)\n` +
          `👉 可以去「和弦进行伴奏」标签一键载入并循环跟弹，超有成就感！`
      : `[AI Progression Idea]\n🎵 ${progEn}\n• Try 84–90 BPM with the Island Strum in the Progression Looper tab!`;
  }

  // Default helpful coach response referencing their current stats
  return lang === 'zh'
    ? `收到你的问题啦！我是你的 ${instZh} AI 私人教练。根据你当前的记录（已练 ${diag.totalBars} 小节，当前重点巩固：${diag.weakChords.slice(0, 2).map((w) => w.chord.name).join('、')}），我可以帮你：\n` +
        `• 直接输入任意两个和弦（例如「C 换 G 怎么练？」），我为你做精准手指锚点诊断\n` +
        `• 问我「按弦闷音怎么办」「海岛扫弦怎么练」「给我推荐一组治愈和弦」\n` +
        `• 如需深度开放问答或歌词自动配和弦，也可点击右上角「Gemini API 设置」接入大模型！`
    : `Got it! As your ${instrumentId} AI Coach (tracking ${diag.totalBars} bars played), ask me about any chord switch (e.g. "How to switch C to G?"), buzzing fixes, strumming grooves, or connect your Gemini API key above for open-ended song arrangement!`;
}

export function buildCoachSystemContext({ telemetry, instrumentId, lang = 'zh' }) {
  const diag = diagnoseSkills(telemetry, instrumentId);
  return lang === 'zh'
    ? `你是「弦律工坊」里的专业、温暖、鼓励式的吉他与尤克里里私人教练，面向零基础学习者。请用简洁清晰的简体中文回答（分点、实用、不超过250字）。当前用户乐器：${instrumentId === 'guitar' ? '6弦吉他' : '4弦尤克里里'}；已练小节：${diag.totalBars}；最高BPM：${diag.maxBpm}；薄弱和弦：${diag.weakChords.map((w) => w.chord.name).join('、')}；听音正确率：${diag.metrics.earPct}%。`
    : `You are a friendly, practical Guitar & Ukulele Coach for a complete beginner. Keep answers concise and actionable (<180 words). Active instrument: ${instrumentId}; bars played: ${diag.totalBars}; max BPM: ${diag.maxBpm}; weak chords: ${diag.weakChords.map((w) => getChordName(w.chord, 'en')).join(', ')}.`;
}

/**
 * Calls optional Cloudflare Pages Function (/api/coach) if deployed with server-side GEMINI_API_KEY.
 */
export async function askServerCoachProxy(question, { model = 'gemini-2.5-flash', telemetry, instrumentId, lang = 'zh' }) {
  const systemContext = buildCoachSystemContext({ telemetry, instrumentId, lang });
  const res = await fetch('/api/coach', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, systemContext, model }),
  });
  if (!res.ok) throw new Error(`Proxy HTTP ${res.status}`);
  const data = await res.json();
  if (!data?.reply) throw new Error('Empty proxy reply');
  return data.reply;
}

/**
 * Calls Google Gemini REST API directly when the user provides their own API key.
 * Gracefully throws on network/CSP errors so callers can fall back to the local AI Coach.
 */
export async function askGeminiCoach(question, { apiKey, model = 'gemini-2.5-flash', telemetry, instrumentId, lang = 'zh' }) {
  const systemContext = buildCoachSystemContext({ telemetry, instrumentId, lang });

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [{ text: `${systemContext}\n\n用户提问：${question}` }],
        },
      ],
      generationConfig: {
        temperature: 0.65,
        maxOutputTokens: 512,
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`Gemini API HTTP ${res.status}`);
  }
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
  if (!text.trim()) throw new Error('Empty Gemini response');
  return text.trim();
}
