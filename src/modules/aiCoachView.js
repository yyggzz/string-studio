/**
 * Tab 6: AI Personal Practice Coach View (AI 私人教练)
 * Hybrid mode: Instant Zero-Config Local AI Engine + Optional Gemini API Key.
 */

import { CHORDS, getChordName } from '../data/musicData.js';
import {
  analyzeTransition,
  answerLocalCoachQuery,
  askGeminiCoach,
  askServerCoachProxy,
  diagnoseSkills,
  generateDailyPlan,
  loadGeminiConfig,
  saveGeminiConfig,
} from '../ai/coachEngine.js';

export function createAiCoachView(app) {
  let minutes = 10;
  let goal = 'beginner'; // 'beginner' | 'switching' | 'songs' | 'ear'
  let fromChordId = 'C';
  let toChordId = 'G';
  let showApiDrawer = false;
  let geminiCfg = loadGeminiConfig();
  let isAsking = false;

  const chatHistory = [
    {
      role: 'coach',
      source: 'local',
      textZh: '你好！我是你的 AI 私人练琴教练。我会实时追踪你在指板、扫弦和听音游戏里的表现，帮你生成今日专属训练清单。你可以直接点击下方快捷问题，或者随便问我任何换和弦、节奏和手势问题！',
      textEn: 'Hi! I am your AI Practice Coach. I track your progress across chords, strumming, and ear games to build personalized daily plans. Tap a quick prompt below or ask me anything!',
    },
  ];

  function render(container) {
    const t = app.t().coach;
    const lang = app.state.lang;
    const inst = app.state.instrument;
    const chords = CHORDS[inst];

    if (!chords.some((c) => c.id === fromChordId)) fromChordId = chords[0].id;
    if (!chords.some((c) => c.id === toChordId) || toChordId === fromChordId) {
      toChordId = chords.find((c) => c.id !== fromChordId)?.id || chords[0].id;
    }

    const plan = generateDailyPlan(app.telemetry, inst, { minutes, goal });
    const diag = plan.diagnosis;
    const transition = analyzeTransition(inst, fromChordId, toChordId);
    const hasApiKey = Boolean((geminiCfg.apiKey || '').trim());

    const diffBadge =
      transition.difficulty === 'easy'
        ? { label: t.diffEasy, cls: 'is-ok' }
        : transition.difficulty === 'medium'
          ? { label: t.diffMed, cls: 'is-warn' }
          : { label: t.diffHard, cls: 'is-err' };

    const quickPrompts =
      lang === 'zh'
        ? [
            '根据我的记录，今天应该重点练什么？',
            `${fromChordId} 换 ${toChordId} 怎么练最顺？`,
            '按弦老是闷音、手指痛怎么办？',
            '给我推荐一组适合新手的治愈和弦进行',
          ]
        : [
            'What should I focus on today based on my stats?',
            `How do I switch smoothly from ${fromChordId} to ${toChordId}?`,
            'How do I fix buzzing strings and sore fingers?',
            'Recommend a feel-good beginner chord progression',
          ];

    container.innerHTML = `
      <div class="section-header">
        <div>
          <h2 class="section-title">${t.title}</h2>
          <p class="section-subtitle">${t.subtitle}</p>
        </div>
        <div class="toolbar-pills">
          <span class="ai-mode-tag ${hasApiKey ? 'is-cloud' : ''}">
            ${hasApiKey ? t.modeGemini : t.modeLocal}
          </span>
          <button type="button" class="btn-secondary" id="ai-toggle-api">⚙️ ${t.apiSettings}</button>
        </div>
      </div>

      ${
        showApiDrawer
          ? `
            <div class="card ai-api-drawer">
              <div class="group-label">${t.apiTitle}</div>
              <p class="hint-text">${t.apiDesc}</p>
              <div class="ai-api-row">
                <input type="password" id="ai-api-key" class="text-input" value="${geminiCfg.apiKey || ''}" placeholder="AIza..." />
                <select id="ai-api-model" class="text-input ai-model-select">
                  <option value="gemini-2.5-flash" ${geminiCfg.model === 'gemini-2.5-flash' ? 'selected' : ''}>gemini-2.5-flash</option>
                  <option value="gemini-2.0-flash" ${geminiCfg.model === 'gemini-2.0-flash' ? 'selected' : ''}>gemini-2.0-flash</option>
                </select>
                <button type="button" class="btn-primary" id="ai-api-save">${t.saveKey}</button>
                <button type="button" class="btn-pill" id="ai-api-clear">${t.clearKey}</button>
              </div>
            </div>
          `
          : ''
      }

      <!-- 1. Skill Diagnosis & Weak-Spot Radar -->
      <div class="card ai-diag-card">
        <div class="ai-diag-top">
          <div>
            <div class="group-label">${t.diagTitle}</div>
            <p class="ai-diag-summary">${lang === 'zh' ? diag.summaryZh : diag.summaryEn}</p>
          </div>
          <div class="ai-weak-pills">
            <span class="hint-text">${t.weakLabel}</span>
            ${diag.weakChords
              .map(
                (w) => `<button type="button" class="btn-pill is-active" data-jump-chord="${w.chord.id}">
                  ${getChordName(w.chord, lang)} · ${w.mastery}%
                </button>`
              )
              .join('')}
          </div>
        </div>

        <div class="ai-metrics-grid">
          ${[
            [t.mChord, diag.metrics.chordMasteryPct],
            [t.mEar, diag.metrics.earPct],
            [t.mSpeed, diag.metrics.speedPct],
            [t.mNeck, diag.metrics.neckPct],
          ]
            .map(
              ([label, pct]) => `<div class="ai-metric-box">
                <div class="ai-metric-head"><span>${label}</span><strong>${pct}%</strong></div>
                <div class="ai-bar-track"><div class="ai-bar-fill" style="width:${pct}%"></div></div>
              </div>`
            )
            .join('')}
        </div>
      </div>

      <div class="ai-main-grid">
        <!-- 2. Adaptive Daily Practice Plan -->
        <div class="card ai-plan-card">
          <div class="ai-card-head">
            <div class="group-label">${t.planTitle} (${plan.totalMinutes} ${t.minUnit})</div>
            <div class="toolbar-pills">
              ${[5, 10, 15]
                .map((m) => `<button type="button" class="btn-pill ${minutes === m ? 'is-active' : ''}" data-plan-min="${m}">${m}${t.minUnit}</button>`)
                .join('')}
            </div>
          </div>

          <div class="toolbar-pills ai-goal-row">
            ${[
              ['beginner', t.goalBeginner],
              ['switching', t.goalSwitch],
              ['songs', t.goalSongs],
              ['ear', t.goalEar],
            ]
              .map(([gid, glbl]) => `<button type="button" class="btn-pill ${goal === gid ? 'is-active' : ''}" data-plan-goal="${gid}">${glbl}</button>`)
              .join('')}
          </div>

          <div class="ai-steps-list">
            ${plan.steps
              .map((step, idx) => {
                const done = Boolean(app.telemetry.completedPlanIds?.[step.id]);
                return `<div class="ai-step-item ${done ? 'is-done' : ''}">
                  <label class="ai-step-check">
                    <input type="checkbox" data-step-done="${step.id}" ${done ? 'checked' : ''} />
                    <span class="ai-step-num">${idx + 1}</span>
                  </label>
                  <div class="ai-step-body">
                    <div class="ai-step-title">
                      <strong>${lang === 'zh' ? step.titleZh : step.titleEn}</strong>
                      <span class="ai-step-min">${step.minutes}${t.minUnit}</span>
                    </div>
                    <p class="hint-text">${lang === 'zh' ? step.descZh : step.descEn}</p>
                  </div>
                  <button type="button" class="btn-primary ai-step-go" data-step-idx="${idx}">
                    ${lang === 'zh' ? step.actionLabelZh : step.actionLabelEn}
                  </button>
                </div>`;
              })
              .join('')}
          </div>
        </div>

        <!-- 3. Chord-Transition Biomechanical Analyzer -->
        <div class="card ai-trans-card">
          <div class="ai-card-head">
            <div class="group-label">${t.transTitle}</div>
            <span class="ai-diff-badge ${diffBadge.cls}">${diffBadge.label} · ${transition.suggestedBpm} BPM</span>
          </div>

          <div class="ai-trans-selectors">
            <select id="ai-from-chord" class="text-input">
              ${chords.map((c) => `<option value="${c.id}" ${c.id === fromChordId ? 'selected' : ''}>${getChordName(c, lang)}</option>`).join('')}
            </select>
            <span class="seq-arrow">→</span>
            <select id="ai-to-chord" class="text-input">
              ${chords.map((c) => `<option value="${c.id}" ${c.id === toChordId ? 'selected' : ''}>${getChordName(c, lang)}</option>`).join('')}
            </select>
            <button type="button" class="btn-secondary" id="ai-hear-pair">🔊 ${t.hearPair}</button>
          </div>

          <ul class="ai-tips-list">
            ${(lang === 'zh' ? transition.tipsZh : transition.tipsEn)
              .map((tip) => `<li>${tip}</li>`)
              .join('')}
          </ul>

          <button type="button" class="btn-primary" id="ai-drill-pair">
            🎯 ${t.drillPairBtn} (${getChordName(transition.from, lang)} → ${getChordName(transition.to, lang)})
          </button>
        </div>
      </div>

      <!-- 4. Hybrid AI Chat Coach -->
      <div class="card ai-chat-card">
        <div class="group-label">${t.chatTitle}</div>
        <div class="ai-quick-prompts">
          ${quickPrompts
            .map((p) => `<button type="button" class="btn-pill" data-quick-q="${p.replace(/"/g, '&quot;')}">${p}</button>`)
            .join('')}
        </div>

        <div class="ai-chat-log" id="ai-chat-log">
          ${chatHistory
            .map((msg) => {
              const text = msg.text || (lang === 'zh' ? msg.textZh : msg.textEn);
              const badge =
                msg.role === 'coach'
                  ? `<span class="ai-msg-src">${msg.source === 'gemini' ? 'Gemini AI' : t.localEngineTag}</span>`
                  : '';
              return `<div class="ai-msg ${msg.role === 'user' ? 'is-user' : 'is-coach'}">
                ${badge}
                <div class="ai-msg-text">${text.replace(/\n/g, '<br/>')}</div>
              </div>`;
            })
            .join('')}
          ${isAsking ? `<div class="ai-msg is-coach"><div class="ai-msg-text">${t.thinking}</div></div>` : ''}
        </div>

        <form class="ai-chat-form" id="ai-chat-form">
          <input type="text" id="ai-chat-input" class="text-input" placeholder="${t.chatPlaceholder}" ${isAsking ? 'disabled' : ''} />
          <button type="submit" class="btn-primary" ${isAsking ? 'disabled' : ''}>${t.send}</button>
        </form>
      </div>
    `;

    // Bind API Settings
    container.querySelector('#ai-toggle-api')?.addEventListener('click', () => {
      showApiDrawer = !showApiDrawer;
      render(container);
    });
    container.querySelector('#ai-api-save')?.addEventListener('click', () => {
      const key = (container.querySelector('#ai-api-key')?.value || '').trim();
      const model = container.querySelector('#ai-api-model')?.value || 'gemini-2.5-flash';
      geminiCfg = { apiKey: key, model };
      saveGeminiConfig(geminiCfg);
      showApiDrawer = false;
      render(container);
    });
    container.querySelector('#ai-api-clear')?.addEventListener('click', () => {
      geminiCfg = { apiKey: '', model: 'gemini-2.5-flash' };
      saveGeminiConfig(geminiCfg);
      render(container);
    });

    // Weak chord jump
    container.querySelectorAll('[data-jump-chord]').forEach((btn) => {
      btn.addEventListener('click', () => {
        app.launchAction({ tab: 'fretboard', chordId: btn.dataset.jumpChord });
      });
    });

    // Plan controls
    container.querySelectorAll('[data-plan-min]').forEach((btn) => {
      btn.addEventListener('click', () => {
        minutes = Number(btn.dataset.planMin);
        render(container);
      });
    });
    container.querySelectorAll('[data-plan-goal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        goal = btn.dataset.planGoal;
        render(container);
      });
    });
    container.querySelectorAll('[data-step-done]').forEach((chk) => {
      chk.addEventListener('change', (e) => {
        app.togglePlanStep(chk.dataset.stepDone, e.target.checked);
        render(container);
      });
    });
    container.querySelectorAll('[data-step-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const step = plan.steps[Number(btn.dataset.stepIdx)];
        if (step?.action) app.launchAction(step.action);
      });
    });

    // Transition analyzer controls
    container.querySelector('#ai-from-chord')?.addEventListener('change', (e) => {
      fromChordId = e.target.value;
      render(container);
    });
    container.querySelector('#ai-to-chord')?.addEventListener('change', (e) => {
      toChordId = e.target.value;
      render(container);
    });
    container.querySelector('#ai-hear-pair')?.addEventListener('click', () => {
      app.synth.strumChord(transition.from, inst, { mode: 'down', lowG: app.state.lowG });
      setTimeout(() => {
        app.synth.strumChord(transition.to, inst, { mode: 'down', lowG: app.state.lowG });
      }, 650);
    });
    container.querySelector('#ai-drill-pair')?.addEventListener('click', () => {
      app.launchAction({
        tab: 'practice',
        chords: [transition.from.id, transition.to.id],
        bpm: transition.suggestedBpm,
        patternId: 'all-downs',
        autoRamp: true,
      });
    });

    // Chat submit handler (Hybrid: Gemini API if key set, with automatic local fallback)
    async function submitQuestion(rawText) {
      const q = (rawText || '').trim();
      if (!q || isAsking) return;
      chatHistory.push({ role: 'user', text: q });
      isAsking = true;
      render(container);

      const logEl = container.querySelector('#ai-chat-log');
      if (logEl) logEl.scrollTop = logEl.scrollHeight;

      const key = (geminiCfg.apiKey || '').trim();
      if (key) {
        try {
          const reply = await askGeminiCoach(q, {
            apiKey: key,
            model: geminiCfg.model || 'gemini-2.5-flash',
            telemetry: app.telemetry,
            instrumentId: inst,
            lang,
          });
          chatHistory.push({ role: 'coach', source: 'gemini', text: reply });
          isAsking = false;
          render(container);
          return;
        } catch {
          const fallback = answerLocalCoachQuery(q, {
            telemetry: app.telemetry,
            instrumentId: inst,
            lang,
          });
          const note =
            lang === 'zh'
              ? '（当前环境暂无法直连 Gemini API，已自动切换本地智能教练为你解答）\n'
              : '(Could not reach Gemini API from this environment — answered with Local AI Coach)\n';
          chatHistory.push({ role: 'coach', source: 'local', text: note + fallback });
          isAsking = false;
          render(container);
          return;
        }
      }

      // If no personal API key is set, transparently try Cloudflare Pages Function (/api/coach) if hosted over http/https
      if (window.location.protocol.startsWith('http')) {
        try {
          const reply = await askServerCoachProxy(q, {
            model: geminiCfg.model || 'gemini-2.5-flash',
            telemetry: app.telemetry,
            instrumentId: inst,
            lang,
          });
          chatHistory.push({ role: 'coach', source: 'gemini', text: reply });
          isAsking = false;
          render(container);
          const logAfter = container.querySelector('#ai-chat-log');
          if (logAfter) logAfter.scrollTop = logAfter.scrollHeight;
          return;
        } catch {
          // Server proxy not configured — silently fall back to built-in local AI Coach
        }
      }

      // Built-in local intelligent coach
      setTimeout(() => {
        const reply = answerLocalCoachQuery(q, {
          telemetry: app.telemetry,
          instrumentId: inst,
          lang,
        });
        chatHistory.push({ role: 'coach', source: 'local', text: reply });
        isAsking = false;
        render(container);
        const logAfter = container.querySelector('#ai-chat-log');
        if (logAfter) logAfter.scrollTop = logAfter.scrollHeight;
      }, 220);
    }

    container.querySelectorAll('[data-quick-q]').forEach((btn) => {
      btn.addEventListener('click', () => submitQuestion(btn.dataset.quickQ));
    });

    container.querySelector('#ai-chat-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = container.querySelector('#ai-chat-input');
      if (input) {
        const val = input.value;
        input.value = '';
        submitQuestion(val);
      }
    });
  }

  return {
    render,
    stop() {},
  };
}
