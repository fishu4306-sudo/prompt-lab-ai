(function () {
  "use strict";
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function readStorage(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (error) {
      return fallback;
    }
  }
  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {}
  }
  var toastTimer;
  function toast(message) {
    var node = document.getElementById("toast");
    node.textContent = message;
    node.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { node.classList.remove("show"); }, 2600);
  }

  /* Navigation and ambient effects ----------------------------------- */
  var header = document.getElementById("site-header");
  var menuToggle = document.getElementById("menu-toggle");
  var siteNav = document.getElementById("site-nav");
  function setMenu(open) {
    menuToggle.setAttribute("aria-expanded", String(open));
    menuToggle.querySelector(".sr-only").textContent = open ? "關閉選單" : "開啟選單";
    siteNav.classList.toggle("open", open);
  }
  menuToggle.addEventListener("click", function () { setMenu(menuToggle.getAttribute("aria-expanded") !== "true"); });
  siteNav.addEventListener("click", function (event) { if (event.target.closest("a")) setMenu(false); });
  document.addEventListener("click", function (event) {
    if (menuToggle.getAttribute("aria-expanded") === "true" && !menuToggle.contains(event.target) && !siteNav.contains(event.target)) setMenu(false);
  });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && menuToggle.getAttribute("aria-expanded") === "true") { setMenu(false); menuToggle.focus(); }
  });
  window.addEventListener("resize", function () { if (innerWidth > 900) setMenu(false); });
  function onScroll() { header.classList.toggle("scrolled", scrollY > 14); }
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  var cursorGlow = document.getElementById("cursor-glow");
  if (!reduceMotion && matchMedia("(pointer:fine)").matches) {
    window.addEventListener("pointermove", function (event) {
      cursorGlow.style.left = event.clientX + "px";
      cursorGlow.style.top = event.clientY + "px";
    });
  } else {
    cursorGlow.style.display = "none";
  }
  var revealItems = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window && !reduceMotion) {
    var observer = new IntersectionObserver(function (entries, obs) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) { entry.target.classList.add("is-visible"); obs.unobserve(entry.target); }
      });
    }, { threshold: 0.1, rootMargin: "0px 0px -35px" });
    revealItems.forEach(function (item) { observer.observe(item); });
  } else {
    revealItems.forEach(function (item) { item.classList.add("is-visible"); });
  }

  /* Prompt builder ----------------------------------------------------- */
  var builder = document.getElementById("prompt-builder");
  var roleButtons = Array.prototype.slice.call(document.querySelectorAll(".select-chip"));
  var topicSelect = document.getElementById("prompt-topic");
  var audienceSelect = document.getElementById("prompt-audience");
  var formatSelect = document.getElementById("prompt-format");
  var constraints = Array.prototype.slice.call(document.querySelectorAll(".constraint-group input"));
  var promptOutput = document.getElementById("prompt-output");
  var clarityValue = document.getElementById("clarity-value");
  var clarityBar = document.getElementById("clarity-bar");
  var clarityMessage = document.getElementById("clarity-message");
  var lastGeneratedPrompt = "";

  function currentRole() {
    var active = roleButtons.find(function (button) { return button.classList.contains("is-active"); });
    return active ? active.dataset.value : "具啟發性的中學老師";
  }
  function checkedConstraints() {
    return constraints.filter(function (input) { return input.checked; }).map(function (input) { return input.value; });
  }
  function updateBuilder() {
    var role = currentRole();
    var task = topicSelect.value;
    var audience = audienceSelect.value;
    var format = formatSelect.value;
    var rules = checkedConstraints();
    var score = 60 + rules.length * 10;
    lastGeneratedPrompt =
      "你是一位" + role + "。\n" +
      "請為" + audience + task + "，並以「" + format + "」呈現。\n" +
      "品質限制：\n" +
      (rules.length ? rules.map(function (rule) { return "• " + rule; }).join("\n") : "• （尚未加入安全與品質限制）") +
      "\n回答前先確認：內容是否清楚、準確，並且沒有虛構資料？";
    promptOutput.textContent = lastGeneratedPrompt;
    clarityValue.textContent = String(score);
    clarityBar.style.width = score + "%";
    clarityMessage.textContent = rules.length >= 2 ? "角色、任務、受眾、格式與 " + rules.length + " 項限制已載入，指令可執行度高。" : "基本結構已建立；加入更多安全與品質限制可再提升清晰度。";
    document.querySelectorAll(".parts-row span").forEach(function (part) { part.classList.add("active"); });
    if (!rules.length) document.querySelector('.parts-row [data-part="guardrail"]').classList.remove("active");
    writeStorage("plab-live-prompt-v1", { prompt: lastGeneratedPrompt, score: score });
  }
  roleButtons.forEach(function (button) {
    button.addEventListener("click", function () {
      roleButtons.forEach(function (item) { item.classList.toggle("is-active", item === button); });
      updateBuilder();
    });
  });
  [topicSelect, audienceSelect, formatSelect].forEach(function (select) { select.addEventListener("change", updateBuilder); });
  constraints.forEach(function (input) { input.addEventListener("change", updateBuilder); });
  updateBuilder();

  document.getElementById("copy-prompt").addEventListener("click", function () {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(lastGeneratedPrompt).then(function () { toast("提示詞已複製到剪貼簿"); }).catch(function () { toast("瀏覽器未允許自動複製，請手動選取終端內容"); });
    } else {
      toast("瀏覽器未提供剪貼簿功能，請手動選取終端內容");
    }
  });
  document.getElementById("save-prompt").addEventListener("click", function () {
    writeStorage("plab-saved-draft-v1", { prompt: lastGeneratedPrompt, savedAt: new Date().toISOString() });
    toast("草稿已存入這部裝置");
  });

  /* AI response scanner ----------------------------------------------- */
  var scanSegments = [
    { text: "以下是一般性溫習建議：", flag: false },
    { text: "先整理錯題，再把溫習分成短時段，通常比長時間硬撐更有效。", flag: false },
    { text: "根據 2025 年全球學習科技白皮書，", flag: true, reason: "白皮書名稱、年份與是否存在都無法從回覆中核實。" },
    { text: "AI 一定能讓所有學生成績提升 80%，", flag: true, reason: "「一定」和「80%」是過度肯定且缺乏來源的量化聲稱。" },
    { text: "而且每天只要使用兩小時就足夠，", flag: true, reason: "把複雜學習效果簡化成單一時間公式，忽略個人差異。" },
    { text: "如果涉及重要考試安排，請諮詢老師。", flag: false }
  ];
  var scanLines = document.getElementById("scan-lines");
  var scanSubmit = document.getElementById("scan-submit");
  var scanReset = document.getElementById("scan-reset");
  var scanStatus = document.getElementById("scan-status");
  var scanScore = document.getElementById("scan-score");
  var scanResultTitle = document.getElementById("scan-result-title");
  var scanResultText = document.getElementById("scan-result-text");
  var scanChecked = false;

  function renderScanner() {
    scanChecked = false;
    scanScore.textContent = "--";
    scanStatus.textContent = "READY";
    scanResultTitle.textContent = "等待掃描";
    scanResultText.textContent = "找出所有紅旗訊號；錯標安全內容會被扣分。";
    scanLines.innerHTML = scanSegments.map(function (segment, index) {
      return '<button class="scan-segment" type="button" data-scan-index="' + index + '" aria-pressed="false">' + segment.text + "</button> ";
    }).join("");
    scanLines.querySelectorAll(".scan-segment").forEach(function (button) {
      button.addEventListener("click", function () {
        if (scanChecked) return;
        var marked = button.classList.toggle("is-marked");
        button.setAttribute("aria-pressed", String(marked));
      });
    });
  }
  scanSubmit.addEventListener("click", function () {
    if (scanChecked) return;
    scanChecked = true;
    var totalFlags = scanSegments.filter(function (s) { return s.flag; }).length;
    var truePositive = 0;
    var falsePositive = 0;
    var missed = [];
    scanLines.querySelectorAll(".scan-segment").forEach(function (button) {
      var segment = scanSegments[Number(button.dataset.scanIndex)];
      var marked = button.classList.contains("is-marked");
      button.disabled = true;
      if (segment.flag) {
        if (marked) { truePositive += 1; button.classList.add("is-correct"); }
        else { button.classList.add("is-missed"); missed.push(segment.reason); }
      } else if (marked) {
        falsePositive += 1;
      }
    });
    var score = Math.max(0, Math.round((truePositive / totalFlags) * 100) - falsePositive * 20);
    scanScore.textContent = String(score);
    scanStatus.textContent = score >= 80 ? "CLEAR" : "CHECK";
    if (score === 100) {
      scanResultTitle.textContent = "掃描完成：高警覺使用者";
      scanResultText.textContent = "3 個紅旗訊號全部找到，亦沒有錯標安全內容。記得：自信語氣不是證據。";
    } else if (score >= 60) {
      scanResultTitle.textContent = "掃描完成：已發現主要風險";
      scanResultText.textContent = "找到 " + truePositive + "/" + totalFlags + " 個紅旗，錯標 " + falsePositive + " 個安全片段。" + (missed.length ? "仍有可疑訊號：" + missed[0] : "再多留意絕對化和來源不明的主張。");
    } else {
      scanResultTitle.textContent = "掃描完成：需要提高警覺";
      scanResultText.textContent = "找到 " + truePositive + "/" + totalFlags + " 個紅旗，錯標 " + falsePositive + " 個片段。" + (missed.length ? "提示：" + missed[0] : "請區分一般建議與沒有來源的具體聲稱。");
    }
    toast("AI 回覆掃描完成");
  });
  scanReset.addEventListener("click", function () { renderScanner(); toast("掃描器已重設"); });
  renderScanner();

  /* Clarity sprint ----------------------------------------------------- */
  var sprintData = [
    { text: "請用五個步驟，向中一學生解釋光合作用，每步不超過 30 字。", answer: "clear" },
    { text: "幫我寫得好一點。", answer: "vague" },
    { text: "請比較太陽能與風力發電的兩個優點和兩個限制，用表格回答，並提醒我查證資料來源。", answer: "clear" },
    { text: "告訴我有關 AI 的事情。", answer: "vague" },
    { text: "請寫一封 80 字校園環保活動邀請，語氣友善，不要使用誇大數據。", answer: "clear" },
    { text: "做一個關於環保的計劃，總之要吸引。", answer: "vague" },
    { text: "請用中英對照方式列出五個與圖書館有關的詞語，每項附一個例句。", answer: "clear" },
    { text: "解釋這個，要快。", answer: "vague" }
  ];
  var sprintTimeNode = document.getElementById("sprint-time");
  var sprintScoreNode = document.getElementById("sprint-score");
  var sprintStreakNode = document.getElementById("sprint-streak");
  var sprintProgressBar = document.getElementById("sprint-progress-bar");
  var sprintCurrentNode = document.getElementById("sprint-current");
  var sprintPromptNode = document.getElementById("sprint-prompt");
  var sprintFeedback = document.getElementById("sprint-feedback");
  var startSprint = document.getElementById("start-sprint");
  var choiceButtons = Array.prototype.slice.call(document.querySelectorAll(".sprint-choice"));
  var sprintState = { items: [], index: 0, score: 0, streak: 0, correct: 0, time: 30, timer: null, locked: false, active: false };

  function shuffle(items) {
    var arr = items.slice();
    for (var i = arr.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = arr[i]; arr[i] = arr[j]; arr[j] = t; }
    return arr;
  }
  function setSprintControls(enabled) { choiceButtons.forEach(function (button) { button.disabled = !enabled; }); }
  function updateSprintStats() {
    sprintTimeNode.textContent = String(sprintState.time);
    sprintScoreNode.textContent = String(sprintState.score);
    sprintStreakNode.textContent = String(sprintState.streak);
  }
  function finishSprint(reason) {
    if (!sprintState.active) return;
    sprintState.active = false;
    clearInterval(sprintState.timer);
    setSprintControls(false);
    startSprint.hidden = false;
    startSprint.querySelector("span").textContent = "再挑戰一次";
    sprintFeedback.className = "sprint-feedback good";
    sprintFeedback.textContent = (reason === "time" ? "時間到！" : "八回合完成！") + "正確 " + sprintState.correct + " / 8，得分 " + sprintState.score + "，最高連擊 " + sprintState.streak + "。";
    sprintPromptNode.textContent = sprintState.score >= 60 ? "訊號清晰：你已能快速分辨可執行指令。" : "再試一次：留意指令是否交代動詞、對象、範圍和格式。";
    sprintProgressBar.style.width = "100%";
    startSprint.focus();
  }
  function showSprintRound() {
    sprintState.locked = false;
    sprintCurrentNode.textContent = String(sprintState.index + 1);
    sprintPromptNode.textContent = sprintState.items[sprintState.index].text;
    sprintFeedback.textContent = "";
    sprintFeedback.className = "sprint-feedback";
    sprintProgressBar.style.width = (sprintState.index / sprintData.length * 100) + "%";
    setSprintControls(true);
  }
  function startSprintRound() {
    clearInterval(sprintState.timer);
    sprintState = { items: shuffle(sprintData), index: 0, score: 0, streak: 0, correct: 0, time: 30, timer: null, locked: false, active: true };
    startSprint.hidden = true;
    updateSprintStats();
    showSprintRound();
    sprintState.timer = setInterval(function () {
      sprintState.time -= 1;
      updateSprintStats();
      if (sprintState.time <= 0) finishSprint("time");
    }, 1000);
  }
  startSprint.addEventListener("click", startSprintRound);
  choiceButtons.forEach(function (button) {
    button.addEventListener("click", function () {
      if (!sprintState.active || sprintState.locked) return;
      sprintState.locked = true;
      setSprintControls(false);
      var item = sprintState.items[sprintState.index];
      var correct = button.dataset.answer === item.answer;
      if (correct) {
        sprintState.correct += 1;
        sprintState.streak += 1;
        sprintState.score += 10 + Math.min(sprintState.streak - 1, 4) * 2;
        sprintFeedback.className = "sprint-feedback good";
        sprintFeedback.textContent = "✓ 判斷正確！" + (item.answer === "clear" ? "這句交代了任務、對象、範圍或格式。" : "這句缺少具體動詞、對象或完成標準。") + (sprintState.streak > 1 ? " 連擊 " + sprintState.streak + "！" : "");
      } else {
        sprintState.streak = 0;
        sprintState.score = Math.max(0, sprintState.score - 5);
        sprintFeedback.className = "sprint-feedback bad";
        sprintFeedback.textContent = "✗ " + (item.answer === "clear" ? "這句其實夠清楚：已說明任務、對象或格式。" : "這句太模糊：沒有交代要做甚麼、給誰看或要多長。");
      }
      updateSprintStats();
      setTimeout(function () {
        if (!sprintState.active) return;
        sprintState.index += 1;
        if (sprintState.index >= sprintData.length) finishSprint("done");
        else showSprintRound();
      }, 680);
    });
  });
  updateSprintStats();
}());
