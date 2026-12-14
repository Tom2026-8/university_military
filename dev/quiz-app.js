"use strict";

(() => {
  const bank = JSON.parse(document.getElementById("bank-data").textContent);
  const main = document.getElementById("app-main");
  const manageProgressButton = document.getElementById("manage-progress");
  const manageTime = document.getElementById("manage-time");
  const progressDialog = document.getElementById("progress-dialog");
  const welcomeDialog = document.getElementById("welcome-dialog");
  const mobileLayout = window.matchMedia("(max-width: 760px)");
  const progressFile = document.getElementById("progress-file");
  const confirmation = document.getElementById("progress-confirmation");
  const progressNotice = document.getElementById("progress-notice");
  const typeNames = { single: "单选题", multiple: "多选题", judgment: "判断题" };
  const modeNames = { ordered: "顺序模式", shuffled: "乱序模式" };
  const typeSymbols = { single: "A", multiple: "A+B", judgment: "✓×" };
  const countFormat = new Intl.NumberFormat("zh-CN");
  const accuracyFormat = new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 1 });
  const escapeChars = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const escape = value => String(value).replace(/[&<>"']/g, character => escapeChars[character]);
  const formatCount = value => countFormat.format(value).replaceAll(",", " ");
  const levelName = level => level ? `错题集 V${level}` : "全部题库";
  const gradeKeys = letters => letters.join("、");
  const isConcept = question => question.options.length === 0;
  const gradesOnTap = question => !isConcept(question) && question.kind !== "multiple";

  const storage = QuizProgress.create(() => window.localStorage);
  let stored = storage.read();
  let quiz = QuizCore.create(bank.questions, stored.state);
  let state = quiz.state;
  const view = { screen: state.active ? "practice" : "home", level: 0, kind: null, run: state.runs[state.active] ?? null };
  let pendingChange = null;
  let correctFeedback = null;

  function setStorageStatus(snapshot, writeFailed = false) {
    const available = !writeFailed && ["empty", "ready"].includes(snapshot.status);
    const saved = new Date(snapshot.savedAt);
    manageProgressButton.dataset.available = String(available);
    manageProgressButton.textContent = available ? "进度管理" : "进度异常";
    if (snapshot.status === "invalid") {
      manageTime.textContent = "旧进度待恢复";
    } else if (!available) {
      manageTime.textContent = "进度暂未保存，可导出备份。";
    } else if (Number.isFinite(saved.getTime())) {
      manageTime.textContent = "上次保存 " + saved.toLocaleString("zh-CN");
    } else {
      manageTime.textContent = snapshot.status === "ready" ? "已读取原有的本地进度" : "选择答案后会自动保存";
    }
  }

  function save() {
    const result = storage.save(state, stored);
    if (result.outcome === "changed") {
      loadProgress(result.snapshot);
      return false;
    }
    if (result.outcome === "saved") stored = result.snapshot;
    setStorageStatus(result.snapshot, result.outcome === "blocked");
    return true;
  }

  function stopCorrectFeedback() {
    clearTimeout(correctFeedback?.timer);
    correctFeedback = null;
  }

  function loadProgress(snapshot) {
    stopCorrectFeedback();
    stored = snapshot;
    quiz = QuizCore.create(bank.questions, stored.state);
    state = quiz.state;
    view.run = state.runs[state.active] ?? null;
    view.screen = view.run ? "practice" : "home";
    view.level = view.run?.level ?? 0;
    view.kind = view.run?.kind ?? null;
    setStorageStatus(stored);
    render(progressDialog.open ? null : "page");
  }

  function describeProgress(value) {
    const sets = value.reviewSets.map((ids, index) => `V${index + 1} ${formatCount(ids.length)} 题`);
    return `已答 ${formatCount(value.seen.length)} 题 · ${sets.join(" · ")}`;
  }

  function cancelProgressChange() {
    pendingChange = null;
    confirmation.hidden = true;
  }

  function openProgressDialog() {
    cancelProgressChange();
    progressNotice.textContent = stored.status === "invalid"
      ? "浏览器里的原记录仍在。可以导入备份恢复。"
      : "";
    progressDialog.showModal();
  }

  function exportProgress() {
    const url = URL.createObjectURL(new Blob([QuizProgress.encodeBackup(state)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "大学军事-练习进度.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    progressNotice.textContent = "已发起下载，备份文件包含本题库的练习进度。";
  }

  function prepareProgressChange(kind, nextState) {
    const resetting = kind === "reset";
    pendingChange = { kind, state: nextState, expected: stored };
    progressNotice.textContent = "";
    document.getElementById("progress-confirm-title").textContent = resetting ? "确认重置全部进度？" : "确认恢复备份？";
    const summary = document.getElementById("progress-confirm-summary");
    summary.hidden = resetting;
    summary.textContent = resetting
      ? ""
      : describeProgress(nextState) + "。恢复将替换这份题库的当前练习记录。";
    const action = document.getElementById("confirm-progress-change");
    action.textContent = resetting ? "确认重置" : "确认恢复";
    action.classList.toggle("danger", resetting);
    confirmation.hidden = false;
    document.getElementById("cancel-progress-change").focus();
  }

  async function prepareBackupImport(file) {
    if (!file) return;
    try {
      const restored = QuizProgress.decodeBackup(await file.text(), raw => QuizCore.create(bank.questions, raw).state);
      if (progressDialog.open) prepareProgressChange("import", restored);
    } catch (error) {
      cancelProgressChange();
      progressNotice.textContent = error instanceof SyntaxError ? "备份文件无法读取，请选择有效的 JSON 文件。" : error.message;
    }
  }

  function confirmProgressChange() {
    if (!pendingChange) return;
    const change = pendingChange;
    const result = storage.replace(change.state, change.expected);
    cancelProgressChange();
    if (result.outcome === "saved") {
      loadProgress(result.snapshot);
      progressNotice.textContent = change.kind === "reset" ? "进度已重置。" : "进度已从备份恢复。";
    } else if (result.outcome === "changed") {
      loadProgress(result.snapshot);
      progressNotice.textContent = "进度已在其他标签更新，请重新确认。";
    } else {
      setStorageStatus(result.snapshot, true);
      progressNotice.textContent = "浏览器暂时无法保存这次更改，原记录仍保留。";
    }
    document.getElementById("close-progress").focus();
  }

  function progress(value, total, label) {
    const percentage = total ? value / total * 100 : 0;
    return `<div class="progress-track" role="progressbar" aria-label="${escape(label)}" aria-valuemin="0"
      aria-valuemax="${total}" aria-valuenow="${value}"><span style="width: ${percentage}%"></span></div>`;
  }

  function arrow(direction, className = "") {
    return `<span class="ui-arrow arrow-${direction}${className ? " " + className : ""}" aria-hidden="true"></span>`;
  }

  function shortcuts() {
    return `<div class="key-guide">
      <span class="key-guide-label">键盘操作</span>
      <span class="key-command"><span class="letter-keys"><kbd>A</kbd><kbd>B</kbd><kbd>C</kbd><kbd>D</kbd></span><span>选择选项</span></span>
      <span class="key-command"><kbd>Enter</kbd><span>提交 / 下一题</span></span>
    </div>`;
  }

  function homeScreen() {
    const practiced = new Set(state.seen);
    let answered = 0;
    let correct = 0;
    for (const run of Object.values(state.runs)) {
      const counts = QuizCore.counts(run);
      answered += counts.answered;
      correct += counts.correct;
    }
    const accuracyRate = answered ? Math.round(1000 * correct / answered) / 1000 : null;
    const accuracy = accuracyRate === null ? "—" : accuracyFormat.format(accuracyRate);
    const accuracyBand = accuracyRate === null ? "" : accuracyRate >= 0.6 ? "high" : accuracyRate >= 0.5 ? "medium" : "low";
    const totals = QuizCore.KINDS.map(kind => {
      const ids = quiz.idsFor(0, kind);
      const seen = ids.filter(id => practiced.has(id)).length;
      return `<div><dt>${typeNames[kind]}</dt><dd>${formatCount(seen)}<span> / ${formatCount(ids.length)}</span></dd></div>`;
    }).join("");
    const reviewCards = state.reviewSets.map((ids, index) => {
      const level = index + 1;
      return `<button class="review-card" type="button" data-action="types" data-level="${level}" ${ids.length ? "" : "disabled"}>
        <span class="review-card-head"><span class="level-tag">V${level}</span>${arrow("diagonal", "card-arrow")}</span>
        <span class="review-card-count">${formatCount(ids.length)}<small>题</small></span>
      </button>`;
    }).join("");

    return `<section class="home-hero" aria-labelledby="home-title">
      <div class="home-copy">
        <h1 id="home-title" tabindex="-1" data-focus>
          <span class="home-title-name">《大学军事》</span>
          <span class="home-title-count">${formatCount(bank.questions.length)}题</span>
        </h1>
        <div class="hero-actions">
          <button class="button primary hero-button" type="button" data-action="types" data-level="0">
            开始闯关 ${arrow("right")}
          </button>
          <button class="button neutral" type="button" data-action="resume-menu">继续练习</button>
        </div>
      </div>
      <section class="bank-progress" aria-labelledby="progress-title">
        <div class="bank-progress-head">
          <div>
            <h2 id="progress-title">复习进度</h2>
            <div class="bank-progress-number"><strong>${formatCount(practiced.size)}</strong><span> / ${formatCount(bank.questions.length)}</span></div>
          </div>
          <div class="bank-accuracy" title="按当前保存的已判分作答记录统计">
            <span>正确率</span>
            <strong data-band="${accuracyBand}" aria-label="${answered ? "正确率 " + accuracy : "暂无已判分记录"}">${accuracy}</strong>
          </div>
        </div>
        ${progress(practiced.size, bank.questions.length, "全部题库进度")}
        <dl class="type-tallies">${totals}</dl>
      </section>
    </section>
    <section class="review-section" aria-labelledby="review-title">
      <div class="section-heading">
        <h2 id="review-title">错题集</h2>
        <p>每一级收录上一层练习中答错的题</p>
      </div>
      <div class="review-grid">${reviewCards}</div>
    </section>`;
  }

  function selectionScreen() {
    const choosingType = view.screen === "types";
    const total = quiz.idsFor(view.level, choosingType ? null : view.kind).length;
    const options = choosingType
      ? QuizCore.KINDS.map(kind => {
        const size = quiz.idsFor(view.level, kind).length;
        return `<button class="selection-card" type="button" data-action="modes" data-kind="${kind}" ${size ? "" : "disabled"}>
          <span class="route-icon" aria-hidden="true">${typeSymbols[kind]}</span>
          <span class="selection-label"><strong>${typeNames[kind]}练习</strong></span>
          <span class="selection-state">${formatCount(size)} 题</span>${arrow("right", "card-arrow")}
        </button>`;
      })
      : QuizCore.MODES.map(mode => {
        const last = state.runs[QuizCore.runKey(view.level, view.kind, mode)];
        let detail = mode === "ordered" ? "按题库题号依次练习" : "每轮打乱出题顺序";
        if (last) {
          const count = QuizCore.counts(last);
          detail = last.position === last.order.length ? "上一轮已完成" : `上次已答 ${count.answered} / ${count.total} 题`;
        }
        const modeIcon = mode === "ordered"
          ? arrow("down")
          : `<span class="mode-arrows">${arrow("right")}${arrow("left")}</span>`;
        return `<button class="selection-card" type="button" data-action="start" data-mode="${mode}">
          <span class="route-icon" aria-hidden="true">${modeIcon}</span>
          <span class="selection-label"><strong>${modeNames[mode]}</strong><small>${detail}</small></span>
          ${arrow("right", "card-arrow")}
        </button>`;
      });
    return `<section class="selection-page">
      <button class="back-button" type="button" data-action="${choosingType ? "home" : "back-types"}">${arrow("left")}${choosingType ? "题库首页" : "返回题型"}</button>
      <p class="page-context">${levelName(view.level)}${choosingType ? "" : ` · ${typeNames[view.kind]}`} · ${formatCount(total)} 题</p>
      <h1 tabindex="-1" data-focus>${choosingType ? "选择题型" : "选择练习顺序"}</h1>
      <div class="selection-list">${options.join("")}</div>
    </section>`;
  }

  function resumeScreen() {
    const ranges = Array.from({ length: QuizCore.MAX_REVIEW_LEVEL + 1 }, (_, level) =>
      `<option value="${level}" ${level === view.level ? "selected" : ""}>${levelName(level)}</option>`
    ).join("");
    const groups = QuizCore.KINDS.map(kind => {
      const modes = QuizCore.MODES.map(mode => {
        const key = QuizCore.runKey(view.level, kind, mode);
        const run = state.runs[key];
        let detail = "暂无记录";
        if (run) {
          const total = formatCount(run.order.length);
          detail = run.position < run.order.length
            ? `第 ${formatCount(run.position + 1)} / ${total} 题`
            : `已完成 · ${total} 题`;
        }
        return `<button class="selection-card resume-mode" type="button" data-action="resume" data-run="${key}" ${run ? "" : "disabled"}>
          <span class="selection-label"><strong>${modeNames[mode]}</strong><small>${detail}</small></span>
          ${run ? arrow("right", "card-arrow") : ""}
        </button>`;
      }).join("");
      return `<section class="resume-group" aria-labelledby="resume-${kind}">
        <h2 id="resume-${kind}">${typeNames[kind]}</h2>
        <div class="resume-modes">${modes}</div>
      </section>`;
    }).join("");
    return `<section class="selection-page">
      <button class="back-button" type="button" data-action="home">${arrow("left")}题库首页</button>
      <div class="resume-heading">
        <h1 tabindex="-1" data-focus>继续练习</h1>
        <label class="resume-range">练习范围<select id="resume-level">${ranges}</select></label>
      </div>
      <div class="resume-groups">${groups}</div>
    </section>`;
  }

  function formatExplanation(value) {
    return escape(value).replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  }

  function sources(question) {
    if (!question.sources.length) return "";
    const references = question.sources.map(source => `<p>${escape(source.label)}</p>`).join("");
    return `<div class="analysis-sources">${references}</div>`;
  }

  function reasonList(entries, correct = [], incorrect = []) {
    const rows = entries.map(option => {
      const result = correct.includes(option.key) ? "right" : incorrect.includes(option.key) ? "wrong" : "";
      return `<li><span class="reason-letter" data-result="${result}">${option.key}</span><span>${formatExplanation(option.reason)}</span></li>`;
    });
    return `<ul class="reason-list">${rows.join("")}</ul>`;
  }

  function fullExplanations(question, incorrect = []) {
    return `<details class="full-explanation">
      <summary><span class="desktop-explanation-label">展开</span><span class="mobile-explanation-label">全部解析</span></summary>
      <div>
        ${reasonList(question.options, question.correct, incorrect)}
        ${sources(question)}
      </div>
    </details>`;
  }

  function selectionText(question, letters) {
    if (letters.length === 1) {
      const option = question.options.find(item => item.key === letters[0]);
      return option ? `${option.key} · ${escape(option.text)}` : gradeKeys(letters);
    }
    return gradeKeys(letters);
  }

  function roundPanel(counts, detail = "") {
    return `<aside class="side-card" aria-label="本轮练习进度">
      <h2>本轮进度</h2>
      <div class="round-count"><strong>${counts.answered}</strong><span> / ${counts.total} 题已答</span></div>
      ${progress(counts.answered, counts.total, "本轮已答题数")}
      <dl class="round-tallies"><div><dt>答对</dt><dd>${counts.correct}</dd></div><div><dt>答错</dt><dd>${counts.wrong}</dd></div></dl>
      ${detail}
      ${shortcuts()}
    </aside>`;
  }

  function wrongPanel(question, run, picked) {
    const comparison = QuizCore.compare(question, picked);
    const highlights = [
      comparison.missing.length ? `漏选 ${gradeKeys(comparison.missing)}` : "",
      comparison.extra.length ? `误选 ${gradeKeys(comparison.extra)}` : "",
    ].filter(Boolean).join(" · ");
    const errorReason = comparison.incorrectReasons.length
      ? reasonList(comparison.incorrectReasons, [], comparison.extra)
      : "";
    const reviewTag = run.level < QuizCore.MAX_REVIEW_LEVEL
      ? `<span class="feedback-tag">收入 V${run.level + 1}</span>` : "";
    return `<aside class="feedback-card" aria-labelledby="feedback-title">
      <div class="feedback-head">
        <h2 id="feedback-title" tabindex="-1" data-feedback-focus><span class="result-symbol" aria-hidden="true">×</span>本题答错</h2>
        ${reviewTag}
      </div>
      <dl class="answer-pair">
        <div><dt>你的选择</dt><dd class="answer-wrong">${selectionText(question, picked)}</dd></div>
        <div><dt>正确答案</dt><dd class="answer-right">${selectionText(question, question.correct)}</dd></div>
      </dl>
      <div class="reason-group"><h3>选项解析</h3>${reasonList(comparison.correctReasons, question.correct)}</div>
      <div class="reason-group"><h3>易错点</h3>
        ${question.kind === "multiple" && highlights ? `<p class="error-label">${highlights}</p>` : ""}
        ${errorReason}
      </div>
      ${fullExplanations(question, comparison.extra)}
    </aside>`;
  }

  function renderChoice(option, picked, graded, correct, assessment = false) {
    const pressed = picked.includes(option.key);
    let status = "";
    let marker = option.key;
    let resultLabel = "";
    if (assessment && graded && pressed) {
      status = "self-assessed";
      resultLabel = "自评结果";
    } else if (!assessment && graded && correct.includes(option.key)) {
      status = "right";
      marker = "✓";
      resultLabel = pressed ? "正确" : "正确，漏选";
    } else if (graded && pressed) {
      status = "wrong";
      marker = "×";
      resultLabel = "误选";
    }
    const label = [option.key, option.text, resultLabel].filter(Boolean).join("，");
    const explanation = !correctFeedback && (status === "right" || status === "wrong")
      ? `<p class="option-explanation">${formatExplanation(option.reason)}</p>`
      : "";
    return `<div class="question-option">
      <button class="question-choice" type="button" data-action="pick" data-letter="${option.key}"
        data-result="${status}" aria-label="${escape(label)}" aria-keyshortcuts="${option.key}" aria-pressed="${pressed}" ${graded ? "disabled" : ""}>
        <span class="option-key" aria-hidden="true">${marker}</span>
        <span class="option-text">${escape(option.text)}</span>
      </button>
      ${explanation}
    </div>`;
  }

  function conceptContents(question, run, picked, graded) {
    if (!run.revealed.includes(question.id)) return "<p class=\"concept-instruction\">先想一遍，再揭晓答案并自评。</p>";
    const answers = [{ key: "A", text: "已掌握" }, { key: "B", text: "待复习" }];
    return `<div class="concept-answer" tabindex="-1" data-feedback-focus>
      <h2>复习要点</h2>
      <p>${formatExplanation(question.answer)}</p>
      ${sources(question)}
    </div>
    <div class="question-choices" role="group" aria-label="自评选项">
      ${answers.map(option => renderChoice(option, picked, graded, [], true)).join("")}
    </div>`;
  }

  function practiceScreen() {
    const run = view.run;
    const question = correctFeedback?.question ?? quiz.current(run);
    const position = correctFeedback?.position ?? run.position;
    if (!question) return completeScreen();
    const counts = QuizCore.counts(run);
    const picked = run.picks[question.id] ?? [];
    const graded = Object.hasOwn(run.results, question.id);
    const wrong = graded && !run.results[question.id];
    const concept = isConcept(question);
    const revealed = run.revealed.includes(question.id);
    const instruction = question.kind === "multiple" ? "选择所有正确项" : "选择一项";
    const primaryLabel = graded ? "下一题" : concept && !revealed ? "揭晓答案" : "提交答案";
    const showDisabledNext = gradesOnTap(question) && (!graded || correctFeedback);
    let details = graded && !wrong && !concept && !correctFeedback
      ? `<div class="correct-review"><p>本题答对</p>${fullExplanations(question)}</div>` : "";
    if (wrong && concept) {
      const destination = run.level < QuizCore.MAX_REVIEW_LEVEL ? `，已收入 V${run.level + 1}` : "";
      details = `<p class="concept-review">本题标为待复习${destination}。</p>`;
    }
    const aside = wrong && !concept ? wrongPanel(question, run, picked) : roundPanel(counts, details);
    return `<div class="practice-page">
      <div class="practice-navigation">
        <div class="run-heading">
          <div>
            <button class="back-button" type="button" data-action="back-modes">${arrow("left")}练习设置</button>
            <p class="run-context">${levelName(run.level)}<span>·</span>${typeNames[run.kind]}<span>·</span>${modeNames[run.mode]}</p>
          </div>
          <div class="position-count" aria-label="第 ${position + 1} 题，共 ${run.order.length} 题"><strong>${position + 1}</strong><span> / ${run.order.length}</span></div>
        </div>
        ${progress(position + 1, run.order.length, "当前位置")}
      </div>
      <div class="quiz-grid">
        <article class="question-card" aria-labelledby="question-title">
          <div class="question-meta">
            <span class="question-number">第 ${question.id} 题</span>
          </div>
          <h1 id="question-title" tabindex="-1" data-focus>${escape(question.stem)}</h1>
          ${concept
            ? conceptContents(question, run, picked, graded)
            : `<div class="question-choices" role="group" aria-label="${instruction}">
                ${question.options.map(option => renderChoice(option, picked, graded, question.correct)).join("")}
              </div>`}
          <div class="question-actions">
            <button class="button neutral previous-button" type="button" data-action="previous" ${position === 0 || correctFeedback ? "disabled" : ""}>${arrow("left")}上一题</button>
            <span id="choice-message" class="choice-message" role="status"></span>
            <button class="button primary advance-button${showDisabledNext ? " instant-submit" : ""}" type="button" data-action="advance"
              aria-keyshortcuts="Enter" ${correctFeedback ? "disabled" : ""}>${primaryLabel}</button>
            ${showDisabledNext ? '<button class="button neutral advance-button mobile-next-button" type="button" disabled>下一题</button>' : ""}
          </div>
        </article>
        ${aside}
      </div>
    </div>`;
  }

  function completeScreen() {
    const run = view.run;
    const counts = QuizCore.counts(run);
    const nextLevel = run.level + 1;
    const accuracy = Math.round(counts.correct / counts.total * 100);
    const review = counts.wrong && run.level < QuizCore.MAX_REVIEW_LEVEL
      ? `<button class="button primary" type="button" data-action="types" data-level="${nextLevel}">复练错题集 V${nextLevel} ${arrow("right")}</button>` : "";
    return `<section class="completion-page">
      <p class="page-context">${levelName(run.level)} · ${typeNames[run.kind]} · ${modeNames[run.mode]}</p>
      <h1 tabindex="-1" data-focus>本轮练习完成</h1>
      <dl class="completion-stats">
        <div><dt>已答题数</dt><dd>${counts.answered}</dd></div><div><dt>答对率</dt><dd>${accuracy}%</dd></div>
        <div><dt>答错题数</dt><dd>${counts.wrong}</dd></div>
      </dl>
      <div class="completion-actions">${review}
        <button class="button ${review ? "neutral" : "primary"}" type="button" data-action="restart">重新练习</button>
        <button class="button neutral" type="button" data-action="home">题库首页</button>
      </div>
    </section>`;
  }

  function render(focusTarget = null) {
    main.dataset.screen = view.screen;
    if (view.screen === "home") main.innerHTML = homeScreen();
    else if (view.screen === "practice") main.innerHTML = practiceScreen();
    else if (view.screen === "resume") main.innerHTML = resumeScreen();
    else main.innerHTML = selectionScreen();
    if (!focusTarget) return;
    if (focusTarget === "feedback") {
      const feedback = main.querySelector("[data-feedback-focus]");
      if (feedback) {
        feedback.focus({ preventScroll: true });
        feedback.scrollIntoView({ block: "nearest" });
      }
    } else {
      window.scrollTo(0, 0);
      main.querySelector("[data-focus]")?.focus({ preventScroll: true });
    }
  }

  function go(screen) {
    stopCorrectFeedback();
    view.screen = screen;
    if (screen !== "practice" && state.active) {
      state.active = null;
      if (!save()) return;
    }
    render("page");
  }

  function begin(run) {
    if (!run) return;
    view.run = run;
    view.level = run.level;
    view.kind = run.kind;
    if (!save()) return;
    go("practice");
  }

  function pick(letter) {
    if (!quiz.pick(view.run, letter)) return;
    const question = quiz.current(view.run);
    if (mobileLayout.matches && gradesOnTap(question)) {
      advance(true);
      return;
    }
    const selected = view.run.picks[question.id];
    for (const option of main.querySelectorAll("[data-letter]")) {
      option.setAttribute("aria-pressed", String(selected.includes(option.dataset.letter)));
    }
    document.getElementById("choice-message").textContent = "";
    save();
  }

  function advance(showCorrect = false) {
    const run = view.run;
    const question = quiz.current(run);
    if (!showCorrect && mobileLayout.matches && question && gradesOnTap(question) &&
      !Object.hasOwn(run.results, question.id)) return;
    const position = run.position;
    const result = quiz.advance(run);
    if (result === "empty") {
      document.getElementById("choice-message").textContent = isConcept(question) ? "请先选择自评结果" : "请先选择答案";
      return;
    }
    if (result === "complete") return;
    if (!save()) return;
    if (result === "advance" && showCorrect) {
      // The next position is already saved, even if the page closes during feedback.
      correctFeedback = { question, position };
      render();
      correctFeedback.timer = setTimeout(() => {
        correctFeedback = null;
        render(progressDialog.open || welcomeDialog.open ? null : "page");
      }, 500);
      return;
    }
    if (result === "wrong" && mobileLayout.matches && !isConcept(question)) {
      render();
      main.querySelector(".advance-button").focus({ preventScroll: true });
      return;
    }
    render(result === "wrong" || result === "reveal" ? "feedback" : "page");
  }

  function dispatch(action, data) {
    if (correctFeedback && ["pick", "advance", "previous"].includes(action)) return;
    switch (action) {
      case "home": go("home"); break;
      case "types": view.level = Number(data.level); go("types"); break;
      case "modes": view.kind = data.kind; go("modes"); break;
      case "back-types": go("types"); break;
      case "back-modes":
        view.level = view.run.level;
        view.kind = view.run.kind;
        go("modes");
        break;
      case "resume-menu":
        view.level = state.runs[state.last]?.level ?? 0;
        go("resume");
        break;
      case "resume": begin(quiz.open(data.run)); break;
      case "start": begin(quiz.start(view.level, view.kind, data.mode)); break;
      case "restart": begin(quiz.start(view.run.level, view.run.kind, view.run.mode, true)); break;
      case "pick": pick(data.letter); break;
      case "advance": advance(); break;
      case "previous":
        if (quiz.previous(view.run) && save()) {
          render("page");
        }
        break;
    }
  }

  for (const button of document.querySelectorAll("[data-page-home]")) {
    button.addEventListener("click", () => go("home"));
  }
  manageProgressButton.addEventListener("click", openProgressDialog);
  document.getElementById("close-progress").addEventListener("click", () => progressDialog.close());
  document.getElementById("export-progress").addEventListener("click", exportProgress);
  document.getElementById("import-progress").addEventListener("click", () => progressFile.click());
  document.getElementById("reset-progress").addEventListener("click", () => {
    prepareProgressChange("reset", QuizCore.create(bank.questions).state);
  });
  document.getElementById("cancel-progress-change").addEventListener("click", cancelProgressChange);
  document.getElementById("confirm-progress-change").addEventListener("click", confirmProgressChange);
  progressDialog.addEventListener("close", cancelProgressChange);
  progressFile.addEventListener("change", () => {
    const file = progressFile.files[0];
    progressFile.value = "";
    prepareBackupImport(file);
  });
  window.addEventListener("pageshow", () => {
    if (!welcomeDialog.open) welcomeDialog.showModal();
  });
  window.addEventListener("storage", event => {
    if (!QuizProgress.isProgressKey(event.key)) return;
    const updated = storage.read();
    if (QuizProgress.sameSnapshot(stored, updated) || updated.status === "unavailable") return;
    cancelProgressChange();
    loadProgress(updated);
    if (progressDialog.open) progressNotice.textContent = "已同步其他标签的进度。";
  });
  main.addEventListener("change", event => {
    if (event.target.id !== "resume-level") return;
    view.level = Number(event.target.value);
    render();
    main.querySelector("#resume-level").focus({ preventScroll: true });
  });
  main.addEventListener("click", event => {
    const button = event.target.closest("button[data-action]");
    if (button && !button.disabled) dispatch(button.dataset.action, button.dataset);
  });
  document.addEventListener("keydown", event => {
    if (welcomeDialog.open) {
      event.preventDefault();
      welcomeDialog.close();
      return;
    }
    if (progressDialog.open || view.screen !== "practice" || !quiz.current(view.run)) return;
    const intent = QuizCore.keyboardIntent(event);
    if (!intent || event.defaultPrevented) return;
    if (intent.action === "advance" && event.target instanceof Element &&
      event.target.closest('summary, a, [data-page-home], button[data-action="previous"], button[data-action="back-modes"]')) return;
    event.preventDefault();
    if (!event.repeat) dispatch(intent.action, intent);
  });

  setStorageStatus(stored);
  render();
})();
