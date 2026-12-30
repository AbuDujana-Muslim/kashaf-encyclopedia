/* =========================================
   موسوعة الكشاف التفاعلية - المنطق الرئيسي وإدارة البيانات
   إعداد: القائد محمود أبو ياسين
   ========================================= */

(function () {
  "use strict";

  const STORAGE_KEY = "kashaf_encyclopedia_state_v2";
  const DB_NAME = "KashafLessonsDB";
  const DB_STORE = "lessons";
  const LETTERS = ["أ", "ب", "ج", "د"];
  const VALID_THEMES = new Set(["fire", "scout", "islamic", "all"]);
  const PDF_WORKER_URL = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  const PDF_CMAP_URL = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/cmaps/";
  const PDF_STANDARD_FONTS_URL = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/standard_fonts/";

  const JSON_TEMPLATE = JSON.stringify(
    {
      title: "عنوان المسابقة أو القسم",
      icon: "⚜️",
      theme: "scout",
      questions: [
        {
          question: "نص السؤال هنا؟",
          options: ["الخيار الأول", "الخيار الثاني", "الخيار الثالث", "الخيار الرابع"],
          correctIndex: 0,
          explanation: "شرح مختصر للإجابة الصحيحة (اختياري)"
        }
      ]
    },
    null,
    2
  );

  /* =========================================
     1. الحالة العامة والتخزين (LocalStorage + IndexedDB)
     ========================================= */
  const defaults = window.KASHAF_DEFAULT_DATA || {
    adminPassword: "4869",
    defaultPatrols: ["طليعة الصقور", "طليعة الأسود", "طليعة النسور", "طليعة الفرسان"],
    categories: [],
    lessons: [],
    questions: []
  };

  let state = loadState();
  let customLessons = [];
  let activeBlobUrl = null;
  let adminUnlocked = false;
  let selectedJsonTarget = "new";
  let adminFilterCategoryId = "all";
  let replacingLessonId = null;

  /* حالة عارض PDF.js */
  let pdfDoc = null;
  let pdfPageNum = 1;
  let pdfZoomFactor = 1;
  let pdfRenderTask = null;
  let pdfUsingFallback = false;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          adminPassword: parsed.adminPassword || defaults.adminPassword,
          categories: Array.isArray(parsed.categories) && parsed.categories.length
            ? parsed.categories
            : JSON.parse(JSON.stringify(defaults.categories)),
          questions: Array.isArray(parsed.questions) && parsed.questions.length
            ? parsed.questions
            : JSON.parse(JSON.stringify(defaults.questions)),
          theme: parsed.theme === "light" ? "light" : "dark",
          soundEnabled: parsed.soundEnabled !== false
        };
      }
    } catch (e) {
      console.error("تعذر قراءة البيانات المحفوظة:", e);
    }
    return {
      adminPassword: defaults.adminPassword,
      categories: JSON.parse(JSON.stringify(defaults.categories)),
      questions: JSON.parse(JSON.stringify(defaults.questions)),
      theme: "dark",
      soundEnabled: true
    };
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      showToast("تعذر حفظ البيانات في المتصفح", true);
    }
  }

  /* IndexedDB لحفظ ملفات الدروس (PDF) محلياً */
  function openLessonsDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(DB_STORE)) {
          db.createObjectStore(DB_STORE, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function dbGetAllLessons() {
    try {
      const db = await openLessonsDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(DB_STORE, "readonly");
        const store = tx.objectStore(DB_STORE);
        const req = store.getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return [];
    }
  }

  async function dbPutLesson(lessonObj) {
    const db = await openLessonsDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readwrite");
      tx.objectStore(DB_STORE).put(lessonObj);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function dbDeleteLesson(id) {
    const db = await openLessonsDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readwrite");
      tx.objectStore(DB_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  /* =========================================
     2. المؤثرات الصوتية (Web Audio API)
     ========================================= */
  let audioCtx = null;

  function getAudioCtx() {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) audioCtx = new AudioContextClass();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(freq, duration, type = "sine", volume = 0.12, delay = 0) {
    if (!state.soundEnabled) return;
    const ctx = getAudioCtx();
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);

    gain.gain.setValueAtTime(volume, ctx.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + delay);
    osc.stop(ctx.currentTime + delay + duration);
  }

  function playSound(name) {
    if (!state.soundEnabled) return;
    switch (name) {
      case "click":
        playTone(520, 0.06, "triangle", 0.08);
        break;
      case "tick":
        playTone(760, 0.03, "sine", 0.05);
        break;
      case "correct":
        playTone(523.25, 0.12, "sine", 0.12, 0);
        playTone(659.25, 0.18, "sine", 0.12, 0.1);
        break;
      case "wrong":
        playTone(260, 0.16, "sawtooth", 0.08, 0);
        playTone(195, 0.22, "sawtooth", 0.08, 0.12);
        break;
      case "timeout":
        playTone(340, 0.14, "square", 0.08, 0);
        playTone(280, 0.14, "square", 0.08, 0.15);
        playTone(220, 0.25, "square", 0.08, 0.3);
        break;
      case "win":
        playTone(523.25, 0.12, "triangle", 0.13, 0);
        playTone(659.25, 0.12, "triangle", 0.13, 0.1);
        playTone(783.99, 0.14, "triangle", 0.13, 0.2);
        playTone(1046.5, 0.3, "triangle", 0.14, 0.32);
        break;
    }
  }

  /* =========================================
     3. الإشعارات السريعة (Toasts)
     ========================================= */
  function showToast(message, isError = false) {
    const container = document.getElementById("toast-container");
    if (!container) return;
    const toast = document.createElement("div");
    toast.className = "toast" + (isError ? " error" : "");
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 3200);
  }

  /* =========================================
     4. المظهر، الصوت، ملء الشاشة، والنوافذ
     ========================================= */
  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", state.theme === "dark" ? "#101912" : "#eef2ec");
    }

    const sunIcon = document.getElementById("icon-sun");
    const moonIcon = document.getElementById("icon-moon");
    if (!sunIcon || !moonIcon) return;

    const isDark = state.theme === "dark";
    sunIcon.classList.toggle("hidden", !isDark);
    moonIcon.classList.toggle("hidden", isDark);
  }

  function applySoundIcon() {
    const onIcon = document.getElementById("icon-sound-on");
    const offIcon = document.getElementById("icon-sound-off");
    if (!onIcon || !offIcon) return;

    onIcon.classList.toggle("hidden", !state.soundEnabled);
    offIcon.classList.toggle("hidden", state.soundEnabled);
  }

  function getFullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  function exitAnyFullscreen() {
    if (document.exitFullscreen) {
      return document.exitFullscreen().catch(() => {});
    }
    if (document.webkitExitFullscreen) {
      document.webkitExitFullscreen();
    }
    return Promise.resolve();
  }

  function toggleFullscreen() {
    if (!getFullscreenElement()) {
      const root = document.documentElement;
      if (root.requestFullscreen) {
        root.requestFullscreen().catch(() => {});
      } else if (root.webkitRequestFullscreen) {
        root.webkitRequestFullscreen();
      }
    } else {
      exitAnyFullscreen();
    }
  }

  function togglePdfFullscreen() {
    const viewerCard = document.getElementById("lesson-viewer-card");
    if (!viewerCard) return;

    if (getFullscreenElement() === viewerCard) {
      exitAnyFullscreen();
      return;
    }

    if (viewerCard.requestFullscreen) {
      viewerCard.requestFullscreen().catch(() => {});
    } else if (viewerCard.webkitRequestFullscreen) {
      viewerCard.webkitRequestFullscreen();
    }
  }

  function syncFullscreenUI() {
    const fsEl = getFullscreenElement();
    const viewerCard = document.getElementById("lesson-viewer-card");

    const enterIcon = document.getElementById("icon-fs-enter");
    const exitIcon = document.getElementById("icon-fs-exit");
    const isPageFs = Boolean(fsEl);
    enterIcon?.classList.toggle("hidden", isPageFs);
    exitIcon?.classList.toggle("hidden", !isPageFs);

    const isPdfFs = Boolean(viewerCard && fsEl === viewerCard);
    document.getElementById("pdf-fs-enter")?.classList.toggle("hidden", isPdfFs);
    document.getElementById("pdf-fs-exit")?.classList.toggle("hidden", !isPdfFs);
    const pdfFsLabel = document.getElementById("pdf-fs-label");
    if (pdfFsLabel) {
      pdfFsLabel.textContent = isPdfFs ? "إنهاء العرض" : "ملء الشاشة";
    }

    if (pdfDoc && !pdfUsingFallback) {
      setTimeout(() => renderPdfPage(pdfPageNum), 120);
    }
  }

  document.addEventListener("fullscreenchange", syncFullscreenUI);
  document.addEventListener("webkitfullscreenchange", syncFullscreenUI);

  function openModal(id) {
    const modal = document.getElementById(id);
    if (modal) modal.classList.remove("hidden");
  }

  function cleanupPdfViewer() {
    if (pdfRenderTask) {
      try {
        pdfRenderTask.cancel();
      } catch {}
      pdfRenderTask = null;
    }
    if (pdfDoc) {
      pdfDoc.destroy().catch(() => {});
      pdfDoc = null;
    }
    pdfPageNum = 1;
    pdfZoomFactor = 1;
    pdfUsingFallback = false;

    const frame = document.getElementById("pdf-viewer-frame");
    if (frame) {
      frame.src = "about:blank";
      frame.classList.add("hidden");
    }
    const canvas = document.getElementById("pdf-canvas");
    if (canvas) {
      const ctx = canvas.getContext("2d");
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    document.getElementById("pdf-loading")?.classList.add("hidden");

    if (activeBlobUrl) {
      URL.revokeObjectURL(activeBlobUrl);
      activeBlobUrl = null;
    }
  }

  function closeModal(id) {
    const modal = document.getElementById(id);
    if (id === "lesson-viewer-modal") {
      const viewerCard = document.getElementById("lesson-viewer-card");
      if (viewerCard && getFullscreenElement() === viewerCard) {
        exitAnyFullscreen();
      }
      cleanupPdfViewer();
    }
    if (modal) modal.classList.add("hidden");
  }

  /* =========================================
     5. التنقل بين الأقسام وإحصائيات الرئيسية
     ========================================= */
  function formatArabicCount(count, singular, dual, plural, accusative) {
    if (count === 0) return `0 ${plural}`;
    if (count === 1) return singular;
    if (count === 2) return dual;
    if (count >= 3 && count <= 10) return `${count} ${plural}`;
    return `${count} ${accusative}`;
  }

  function formatLessonsStat(count) {
    if (count === 0) return "لا توجد دروس";
    return `${formatArabicCount(count, "درس واحد", "درسان", "دروس", "درساً")} PDF`;
  }

  function formatFileSize(bytes) {
    if (!bytes) return "";
    if (bytes < 1024 * 1024) {
      return `${Math.max(1, Math.round(bytes / 1024))} ك.ب`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(1)} م.ب`;
  }

  function updateLessonFilePickerUI(file) {
    const picker = document.getElementById("lesson-file-picker");
    const nameEl = document.getElementById("lesson-file-name");
    if (!picker || !nameEl) return;

    if (file) {
      picker.classList.add("has-file");
      const sizeText = formatFileSize(file.size);
      nameEl.textContent = sizeText ? `${file.name} (${sizeText})` : file.name;
    } else {
      picker.classList.remove("has-file");
      nameEl.textContent = "اسحب الملف هنا أو اضغط للاختيار";
    }
  }

  async function updateHomeStats() {
    const quizStat = document.getElementById("stat-quiz-count");
    const lessonsStat = document.getElementById("stat-lessons-count");
    if (quizStat) {
      const qLabel = formatArabicCount(state.questions.length, "سؤال واحد", "سؤالان", "أسئلة", "سؤالاً");
      const cLabel = formatArabicCount(state.categories.length, "قسم واحد", "قسمان", "أقسام", "قسماً");
      quizStat.textContent = `${qLabel} • ${cLabel}`;
    }
    if (lessonsStat) {
      const allLessons = await loadAllLessons();
      lessonsStat.textContent = formatLessonsStat(allLessons.length);
    }
  }

  function resetGamesStage() {
    if (window.KashafGames) window.KashafGames.cleanup();
    document.getElementById("game-stage-wrapper")?.classList.add("hidden");
    document.getElementById("games-hub")?.classList.remove("hidden");
    document.getElementById("games-hub-header")?.classList.remove("hidden");
  }

  function resetQuizStage() {
    stopQuizTimer();
    document.getElementById("quiz-arena")?.classList.add("hidden");
    document.getElementById("quiz-results")?.classList.add("hidden");
    document.getElementById("quiz-setup")?.classList.remove("hidden");
  }

  function openGameStage(gameId, shouldPlayClick = true) {
    if (shouldPlayClick) playSound("click");
    const hub = document.getElementById("games-hub");
    const header = document.getElementById("games-hub-header");
    const stage = document.getElementById("game-stage-wrapper");
    const mount = document.getElementById("game-mount");
    const title = document.getElementById("active-game-title");

    if (!hub || !stage || !mount || !title) return;
    hub.classList.add("hidden");
    header?.classList.add("hidden");
    stage.classList.remove("hidden");

    if (window.KashafGames) {
      window.KashafGames.openGame(gameId, mount, title, playSound);
    }
  }

  function navigateTo(viewName) {
    playSound("click");
    resetGamesStage();
    resetQuizStage();

    document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
    const target = document.getElementById(`view-${viewName}`);
    if (target) target.classList.add("active");

    const bottomNav = document.getElementById("bottom-nav");
    const isHome = viewName === "home";
    bottomNav?.classList.toggle("hidden", isHome);
    document.body.classList.toggle("has-bottom-nav", !isHome);

    document.querySelectorAll(".bnav-btn, .top-nav-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.nav === viewName);
    });

    if (viewName === "home") {
      updateHomeStats();
    } else if (viewName === "quiz") {
      renderQuizCategoryCards();
    } else if (viewName === "lessons") {
      renderLessonsGrid();
    } else if (viewName === "admin") {
      renderAdminView();
    }

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* =========================================
     6. قسم بنك الأسئلة والتحديات (بطاقات تفاعلية)
     ========================================= */
  let selectedCategoryId = "all";
  let selectedQuizCount = "20";
  let selectedQuizTimer = 30;
  let quizMode = "solo";
  let patrolNames = [...defaults.defaultPatrols];
  let quizSession = null;
  let quizTimerId = null;

  function safeThemeName(theme) {
    const clean = String(theme || "").trim().toLowerCase();
    return VALID_THEMES.has(clean) ? clean : "scout";
  }

  function renderQuizCategoryCards() {
    const grid = document.getElementById("quiz-categories-grid");
    if (!grid) return;
    grid.innerHTML = "";

    const cardsData = [
      {
        id: "all",
        name: "اختبار شامل (جميع الأقسام)",
        icon: "⚜️",
        theme: "all",
        count: state.questions.length
      },
      ...state.categories.map((cat) => ({
        id: cat.id,
        name: cat.name,
        icon: cat.icon || "📘",
        theme: safeThemeName(cat.theme || "islamic"),
        count: state.questions.filter((q) => q.categoryId === cat.id).length
      }))
    ];

    if (!cardsData.some((c) => c.id === selectedCategoryId)) {
      selectedCategoryId = "all";
    }

    cardsData.forEach((item) => {
      const card = document.createElement("button");
      card.type = "button";
      const isSelected = item.id === selectedCategoryId;
      card.className = `cat-card theme-${item.theme}${isSelected ? " selected" : ""}`;
      card.innerHTML = `
        <div class="cat-card-top">
          <span class="cat-card-icon">${escapeHtml(item.icon)}</span>
          <span class="cat-card-count">${item.count} سؤال</span>
        </div>
        <h4>${escapeHtml(item.name)}</h4>
        <div class="cat-card-footer">
          <span>${isSelected ? "✓ محدد للبدء" : "اضغط للاختيار"}</span>
          <span>←</span>
        </div>
      `;
      card.addEventListener("click", () => {
        playSound("click");
        selectedCategoryId = item.id;
        renderQuizCategoryCards();
      });
      grid.appendChild(card);
    });
  }

  function renderPatrolInputs() {
    const list = document.getElementById("patrol-inputs-list");
    if (!list) return;
    list.innerHTML = "";
    patrolNames.forEach((name, idx) => {
      const input = document.createElement("input");
      input.type = "text";
      input.className = "input-field";
      input.value = name;
      input.placeholder = `اسم الطليعة ${idx + 1}`;
      input.addEventListener("input", (e) => {
        patrolNames[idx] = e.target.value;
      });
      list.appendChild(input);
    });
  }

  function shuffleArray(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function buildBalancedAnswerSlots(totalQuestions) {
    const slots = [];
    const base = [0, 1, 2, 3];
    while (slots.length < totalQuestions) {
      slots.push(...shuffleArray(base));
    }
    const result = slots.slice(0, totalQuestions);

    for (let i = 2; i < result.length; i++) {
      if (result[i] === result[i - 1] && result[i] === result[i - 2]) {
        const swapIdx = result.findIndex((val, idx) => idx > i && val !== result[i]);
        if (swapIdx !== -1) {
          [result[i], result[swapIdx]] = [result[swapIdx], result[i]];
        } else {
          result[i] = (result[i] + 1) % 4;
        }
      }
    }
    return result;
  }

  function getCorrectAnswerIndex(q) {
    const rawIdx = q.answerIndex ?? q.correctIndex ?? 0;
    const idx = Number(rawIdx);
    if (!Number.isInteger(idx) || idx < 0 || idx >= q.options.length) return 0;
    return idx;
  }

  function prepareQuizQuestions(rawQuestions) {
    const shuffledQuestions = shuffleArray(rawQuestions);
    const mcCount = shuffledQuestions.filter((q) => q.options.length > 2).length;
    const targetSlots = buildBalancedAnswerSlots(mcCount);
    let mcSlotIdx = 0;

    return shuffledQuestions.map((q) => {
      const answerIdx = getCorrectAnswerIndex(q);
      const explanation = q.explanation || "";
      const isTrueFalse =
        q.options.length === 2 &&
        q.options.includes("صح") &&
        q.options.includes("خطأ");

      if (isTrueFalse || q.options.length <= 2) {
        return {
          question: q.question,
          options: [...q.options],
          correctIndex: answerIdx,
          explanation
        };
      }

      const correctText = q.options[answerIdx];
      const distractors = q.options.filter((_, i) => i !== answerIdx);
      const shuffledDistractors = shuffleArray(distractors);

      const targetIndex = targetSlots[mcSlotIdx++] % q.options.length;
      const finalOptions = [];
      let dIdx = 0;

      for (let i = 0; i < q.options.length; i++) {
        if (i === targetIndex) {
          finalOptions.push(correctText);
        } else {
          finalOptions.push(shuffledDistractors[dIdx++]);
        }
      }

      return {
        question: q.question,
        options: finalOptions,
        correctIndex: targetIndex,
        explanation
      };
    });
  }

  function stopQuizTimer() {
    if (quizTimerId) {
      clearInterval(quizTimerId);
      quizTimerId = null;
    }
  }

  function startQuiz() {
    const categoryId = selectedCategoryId;
    const countVal = selectedQuizCount;
    const timerSeconds = Number(selectedQuizTimer);

    const pool = categoryId === "all"
      ? state.questions
      : state.questions.filter((q) => q.categoryId === categoryId);

    if (!pool.length) {
      showToast("لا توجد أسئلة في هذا القسم بعد", true);
      return;
    }

    const desiredCount = countVal === "all" ? pool.length : Math.min(Number(countVal), pool.length);
    const prepared = prepareQuizQuestions(pool).slice(0, desiredCount);

    const cleanPatrols = patrolNames
      .map((n, i) => (n.trim() ? n.trim() : `طليعة ${i + 1}`))
      .map((name) => ({ name, score: 0 }));

    quizSession = {
      mode: quizMode,
      questions: prepared,
      currentIndex: 0,
      soloScore: 0,
      patrols: cleanPatrols,
      turnIndex: 0,
      timerSeconds,
      answered: false
    };

    document.getElementById("quiz-setup")?.classList.add("hidden");
    document.getElementById("quiz-results")?.classList.add("hidden");
    document.getElementById("quiz-arena")?.classList.remove("hidden");

    playSound("click");
    renderCurrentQuestion();
  }

  function renderScoreboardStrip() {
    const strip = document.getElementById("quiz-scoreboard-strip");
    if (!strip || !quizSession) return;
    if (quizSession.mode !== "patrols") {
      strip.classList.add("hidden");
      return;
    }
    strip.classList.remove("hidden");
    strip.innerHTML = "";
    quizSession.patrols.forEach((p, idx) => {
      const pill = document.createElement("div");
      pill.className = "score-pill" + (idx === quizSession.turnIndex ? " active-turn" : "");
      pill.innerHTML = `<span>${escapeHtml(p.name)}</span><strong>${p.score}</strong>`;
      strip.appendChild(pill);
    });
  }

  function renderCurrentQuestion() {
    stopQuizTimer();
    quizSession.answered = false;

    const total = quizSession.questions.length;
    const idx = quizSession.currentIndex;
    const q = quizSession.questions[idx];

    document.getElementById("quiz-question-counter").textContent = `السؤال ${idx + 1} من ${total}`;
    document.getElementById("quiz-progress-fill").style.width = `${((idx + 1) / total) * 100}%`;

    const turnBadge = document.getElementById("quiz-turn-badge");
    if (quizSession.mode === "patrols") {
      const activePatrol = quizSession.patrols[quizSession.turnIndex];
      turnBadge.textContent = `دور: ${activePatrol.name}`;
      turnBadge.classList.remove("hidden");
    } else {
      turnBadge.classList.add("hidden");
    }

    renderScoreboardStrip();

    document.getElementById("quiz-question-text").textContent = q.question;
    const optionsGrid = document.getElementById("quiz-options-grid");
    optionsGrid.innerHTML = "";

    q.options.forEach((optText, optIdx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "option-btn";
      btn.innerHTML = `
        <span class="option-letter">${LETTERS[optIdx] || optIdx + 1}</span>
        <span>${escapeHtml(optText)}</span>
      `;
      btn.addEventListener("click", () => handleAnswer(optIdx));
      optionsGrid.appendChild(btn);
    });

    const feedbackBar = document.getElementById("quiz-feedback-bar");
    feedbackBar.classList.add("hidden");
    feedbackBar.classList.remove("correct", "wrong");

    const nextBtn = document.getElementById("btn-next-question");
    nextBtn.textContent = idx + 1 === total ? "عرض النتيجة النهائية" : "السؤال التالي";

    const timerBadge = document.getElementById("quiz-timer-badge");
    if (quizSession.timerSeconds > 0) {
      let left = quizSession.timerSeconds;
      timerBadge.textContent = `${left} ث`;
      timerBadge.classList.remove("hidden", "warning");

      quizTimerId = setInterval(() => {
        left -= 1;
        timerBadge.textContent = `${left} ث`;
        if (left <= 5 && left > 0) {
          timerBadge.classList.add("warning");
          playSound("tick");
        }
        if (left <= 0) {
          stopQuizTimer();
          handleAnswer(-1);
        }
      }, 1000);
    } else {
      timerBadge.classList.add("hidden");
    }
  }

  function handleAnswer(selectedIndex) {
    if (!quizSession || quizSession.answered) return;
    quizSession.answered = true;
    stopQuizTimer();

    const q = quizSession.questions[quizSession.currentIndex];
    const isCorrect = selectedIndex === q.correctIndex;
    const buttons = document.querySelectorAll("#quiz-options-grid .option-btn");

    buttons.forEach((btn, i) => {
      btn.disabled = true;
      if (i === q.correctIndex) {
        btn.classList.add("correct");
      } else if (i === selectedIndex) {
        btn.classList.add("wrong");
      } else {
        btn.classList.add("dimmed");
      }
    });

    const feedbackBar = document.getElementById("quiz-feedback-bar");
    const feedbackText = document.getElementById("quiz-feedback-text");
    const explanationHtml = q.explanation
      ? `<br><small style="display:block;margin-top:0.35rem;font-weight:600;opacity:0.92;">${escapeHtml(q.explanation)}</small>`
      : "";

    if (isCorrect) {
      playSound("correct");
      feedbackBar.classList.add("correct");
      if (quizSession.mode === "solo") {
        quizSession.soloScore += 1;
        feedbackText.innerHTML = "إجابة صحيحة! أحسنت." + explanationHtml;
      } else {
        const patrol = quizSession.patrols[quizSession.turnIndex];
        patrol.score += 1;
        feedbackText.innerHTML = `إجابة صحيحة! نقطة لصالح ${escapeHtml(patrol.name)}.` + explanationHtml;
        renderScoreboardStrip();
      }
    } else {
      playSound(selectedIndex === -1 ? "timeout" : "wrong");
      feedbackBar.classList.add("wrong");
      const correctLetter = LETTERS[q.correctIndex] || "";
      const msg = selectedIndex === -1
        ? `انتهى الوقت! الإجابة الصحيحة هي (${correctLetter}): ${escapeHtml(q.options[q.correctIndex])}`
        : `إجابة غير صحيحة! الصحيح هو (${correctLetter}): ${escapeHtml(q.options[q.correctIndex])}`;
      feedbackText.innerHTML = msg + explanationHtml;
    }

    feedbackBar.classList.remove("hidden");
  }

  function nextQuestionOrFinish() {
    if (!quizSession) return;
    playSound("click");
    quizSession.currentIndex += 1;

    if (quizSession.currentIndex >= quizSession.questions.length) {
      showQuizResults();
      return;
    }

    if (quizSession.mode === "patrols") {
      quizSession.turnIndex = (quizSession.turnIndex + 1) % quizSession.patrols.length;
    }
    renderCurrentQuestion();
  }

  function showQuizResults() {
    stopQuizTimer();
    playSound("win");
    document.getElementById("quiz-arena")?.classList.add("hidden");
    document.getElementById("quiz-results")?.classList.remove("hidden");

    const container = document.getElementById("results-content");

    if (quizSession.mode === "solo") {
      const total = quizSession.questions.length;
      const score = quizSession.soloScore;
      const percent = Math.round((score / total) * 100);
      container.innerHTML = `
        <div class="solo-score-card">
          <h3>الدرجة النهائية</h3>
          <div class="solo-score-big">${score} / ${total}</div>
          <p class="hint-text">نسبة الإجابات الصحيحة: <strong>${percent}%</strong></p>
        </div>
      `;
    } else {
      const ranked = [...quizSession.patrols].sort((a, b) => b.score - a.score);
      const topScore = ranked[0].score;
      const winners = ranked.filter((p) => p.score === topScore);
      const winnerTitle = winners.length > 1
        ? `تعادل في المركز الأول: ${winners.map((w) => escapeHtml(w.name)).join(" و ")}`
        : `الطليعة الفائزة: ${escapeHtml(winners[0].name)}`;

      const rankLabels = ["المركز الأول", "المركز الثاني", "المركز الثالث", "المركز الرابع", "المركز الخامس", "المركز السادس"];

      const listHtml = ranked.map((p, idx) => `
        <div class="rank-item ${idx === 0 ? "rank-1" : ""}">
          <span class="rank-badge">
            <span>${idx === 0 ? "🏆" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : "•"}</span>
            <span>${rankLabels[idx] || `المركز ${idx + 1}`}: ${escapeHtml(p.name)}</span>
          </span>
          <span class="rank-points">${p.score} نقطة</span>
        </div>
      `).join("");

      container.innerHTML = `
        <div class="winner-banner">
          <h3>${winnerTitle}</h3>
          <p>بمجموع ${topScore} نقطة</p>
        </div>
        <div class="ranking-list">${listHtml}</div>
      `;
    }
  }

  /* =========================================
     7. قسم مكتبة الدروس وعارض PDF.js (بدون ملفات مدمجة)
     ========================================= */
  async function loadAllLessons() {
    customLessons = await dbGetAllLessons();
    customLessons.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    return customLessons;
  }

  async function renderLessonsGrid() {
    const grid = document.getElementById("lessons-grid");
    if (!grid) return;
    const allLessons = await loadAllLessons();
    grid.innerHTML = "";

    if (!allLessons.length) {
      grid.innerHTML = `
        <div class="panel" style="grid-column: 1 / -1; text-align: center;">
          <p class="hint-text" style="margin-bottom: 1rem;">لا توجد دروس مضافة حالياً. يمكنك رفع ملفات الدروس من لوحة الإدارة.</p>
          <button type="button" class="btn btn-primary btn-sm" id="btn-go-admin-lessons">الانتقال للوحة الإدارة</button>
        </div>
      `;
      document.getElementById("btn-go-admin-lessons")?.addEventListener("click", () => navigateTo("admin"));
      return;
    }

    allLessons.forEach((lesson) => {
      const card = document.createElement("article");
      card.className = "lesson-card";
      card.innerHTML = `
        <div>
          <div class="lesson-card-top">
            <span class="lesson-badge">ملف PDF</span>
          </div>
          <h3>${escapeHtml(lesson.title)}</h3>
          <p>${escapeHtml(lesson.description || "عرض ملف الدرس الكشفي مباشرة على الشاشة.")}</p>
        </div>
        <div class="lesson-card-footer">
          <button type="button" class="btn btn-primary btn-sm">عرض الملف</button>
        </div>
      `;
      card.querySelector("button").addEventListener("click", () => openLessonViewer(lesson));
      grid.appendChild(card);
    });
  }

  function updatePdfToolbarState() {
    const indicator = document.getElementById("pdf-page-indicator");
    const prevBtn = document.getElementById("btn-pdf-prev");
    const nextBtn = document.getElementById("btn-pdf-next");
    const zoomFitBtn = document.getElementById("btn-pdf-zoom-fit");

    const total = pdfDoc ? pdfDoc.numPages : 1;
    if (indicator) indicator.textContent = `${pdfPageNum} / ${total}`;
    if (prevBtn) prevBtn.disabled = !pdfDoc || pdfPageNum <= 1;
    if (nextBtn) nextBtn.disabled = !pdfDoc || pdfPageNum >= total;
    if (zoomFitBtn) zoomFitBtn.textContent = `${Math.round(pdfZoomFactor * 100)}%`;
  }

  async function renderPdfPage(num) {
    if (!pdfDoc) return;
    const canvas = document.getElementById("pdf-canvas");
    const stage = document.getElementById("pdf-canvas-stage");
    if (!canvas || !stage) return;

    if (pdfRenderTask) {
      try {
        pdfRenderTask.cancel();
      } catch {}
      pdfRenderTask = null;
    }

    try {
      const page = await pdfDoc.getPage(num);
      const baseViewport = page.getViewport({ scale: 1 });
      const viewerCard = document.getElementById("lesson-viewer-card");
      const pad = viewerCard && getFullscreenElement() === viewerCard ? 16 : 32;
      const availableW = Math.max(stage.clientWidth - pad, 260);
      const availableH = Math.max(stage.clientHeight - pad, 260);

      const fitScale = Math.min(availableW / baseViewport.width, availableH / baseViewport.height);
      const cssScale = Math.max(fitScale, 0.4) * pdfZoomFactor;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      const viewport = page.getViewport({ scale: cssScale * dpr });
      canvas.setAttribute("dir", "ltr");
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.style.width = `${Math.floor(viewport.width / dpr)}px`;
      canvas.style.height = `${Math.floor(viewport.height / dpr)}px`;

      const ctx = canvas.getContext("2d");
      ctx.direction = "ltr";

      pdfRenderTask = page.render({ canvasContext: ctx, viewport });
      await pdfRenderTask.promise;
      pdfRenderTask = null;
      updatePdfToolbarState();
    } catch (err) {
      if (err?.name !== "RenderingCancelledException") {
        console.error("خطأ في عرض صفحة PDF:", err);
      }
    }
  }

  function showPdfFallback(url) {
    pdfUsingFallback = true;
    document.getElementById("pdf-toolbar")?.classList.add("hidden");
    document.getElementById("pdf-canvas-stage")?.classList.add("hidden");
    document.getElementById("pdf-loading")?.classList.add("hidden");

    const frame = document.getElementById("pdf-viewer-frame");
    if (frame) {
      frame.src = url;
      frame.classList.remove("hidden");
    }
  }

  async function openLessonViewer(lesson) {
    playSound("click");
    cleanupPdfViewer();

    const titleEl = document.getElementById("viewer-lesson-title");
    const extLink = document.getElementById("viewer-open-external");
    const toolbar = document.getElementById("pdf-toolbar");
    const stage = document.getElementById("pdf-canvas-stage");
    const loading = document.getElementById("pdf-loading");

    let url = "";
    if (lesson.fileBlob) {
      activeBlobUrl = URL.createObjectURL(lesson.fileBlob);
      url = activeBlobUrl;
    } else if (lesson.dataUrl) {
      url = lesson.dataUrl;
    } else if (lesson.filePath) {
      url = lesson.filePath;
    }

    if (!url) {
      showToast("تعذر العثور على ملف هذا الدرس", true);
      return;
    }

    titleEl.textContent = lesson.title;
    extLink.href = url;
    openModal("lesson-viewer-modal");
    syncFullscreenUI();

    if (!window.pdfjsLib) {
      showPdfFallback(url);
      return;
    }

    try {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER_URL;
      toolbar?.classList.remove("hidden");
      stage?.classList.remove("hidden");
      loading?.classList.remove("hidden");

      const pdfOptions = {
        cMapUrl: PDF_CMAP_URL,
        cMapPacked: true,
        standardFontDataUrl: PDF_STANDARD_FONTS_URL
      };

      const loadSource = lesson.fileBlob
        ? { ...pdfOptions, data: await lesson.fileBlob.arrayBuffer() }
        : { ...pdfOptions, url };

      pdfDoc = await window.pdfjsLib.getDocument(loadSource).promise;
      pdfPageNum = 1;
      pdfZoomFactor = 1;
      loading?.classList.add("hidden");
      await renderPdfPage(pdfPageNum);
    } catch (err) {
      console.warn("تعذر العرض عبر PDF.js، التحويل للعارض الاحتياطي:", err);
      showPdfFallback(url);
    }
  }

  /* =========================================
     8. قسم لوحة الإدارة والتحكم (JSON + الدروس + النسخ الاحتياطي)
     ========================================= */
  function renderAdminView() {
    const lockScreen = document.getElementById("admin-lock-screen");
    const dashboard = document.getElementById("admin-dashboard");

    if (!adminUnlocked) {
      lockScreen?.classList.remove("hidden");
      dashboard?.classList.add("hidden");
      document.getElementById("admin-password-input")?.focus();
      return;
    }

    lockScreen?.classList.add("hidden");
    dashboard?.classList.remove("hidden");
    refreshAdminUI();
  }

  function refreshAdminUI() {
    renderJsonTargetGroup();
    renderAdminCategoriesList();
    renderAdminFilterPills();
    renderAdminQuestionsList();
    renderAdminLessonsList();
  }

  function renderJsonTargetGroup() {
    const group = document.getElementById("json-target-group");
    const metaRow = document.getElementById("json-new-cat-row");
    if (!group) return;

    if (
      selectedJsonTarget !== "new" &&
      !state.categories.some((c) => c.id === selectedJsonTarget)
    ) {
      selectedJsonTarget = "new";
    }

    group.innerHTML = "";

    const newBtn = document.createElement("button");
    newBtn.type = "button";
    newBtn.className = "pill-btn" + (selectedJsonTarget === "new" ? " active" : "");
    newBtn.textContent = "+ قسم جديد";
    newBtn.addEventListener("click", () => {
      playSound("click");
      selectedJsonTarget = "new";
      renderJsonTargetGroup();
    });
    group.appendChild(newBtn);

    state.categories.forEach((cat) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pill-btn" + (selectedJsonTarget === cat.id ? " active" : "");
      btn.textContent = `${cat.icon || "📘"} ${cat.name}`;
      btn.addEventListener("click", () => {
        playSound("click");
        selectedJsonTarget = cat.id;
        renderJsonTargetGroup();
      });
      group.appendChild(btn);
    });

    if (metaRow) {
      metaRow.classList.toggle("hidden", selectedJsonTarget !== "new");
    }
  }

  function stripCodeFences(rawText) {
    return String(rawText || "")
      .replace(/^\uFEFF/, "")
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
  }

  function normalizeImportedQuestions(rawList, categoryId) {
    const normalized = [];
    const stamp = Date.now();

    rawList.forEach((item, idx) => {
      if (!item || typeof item !== "object") return;
      const questionText = String(item.question ?? item.text ?? item.q ?? "").trim();
      const rawOptions = Array.isArray(item.options)
        ? item.options.map((o) => String(o ?? "").trim()).filter(Boolean)
        : [];

      if (!questionText || rawOptions.length < 2) return;

      let answerIdx = item.correctIndex ?? item.answerIndex;
      if (answerIdx === undefined && typeof item.correctAnswer === "string") {
        const foundIdx = rawOptions.indexOf(item.correctAnswer.trim());
        answerIdx = foundIdx !== -1 ? foundIdx : 0;
      }
      answerIdx = Number(answerIdx);
      if (!Number.isInteger(answerIdx) || answerIdx < 0 || answerIdx >= rawOptions.length) {
        answerIdx = 0;
      }

      normalized.push({
        id: `q-${stamp}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        categoryId,
        question: questionText,
        options: rawOptions,
        answerIndex: answerIdx,
        explanation: String(item.explanation ?? "").trim()
      });
    });

    return normalized;
  }

  function handleJsonImport() {
    const textarea = document.getElementById("json-questions-input");
    const titleInput = document.getElementById("json-cat-title");
    const iconInput = document.getElementById("json-cat-icon");

    const cleaned = stripCodeFences(textarea?.value);
    if (!cleaned) {
      showToast("الصق كود JSON أو ارفع ملفاً أولاً", true);
      return;
    }

    let parsed;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      showToast("صيغة كود JSON غير صحيحة، تحقق من الأقواس والفواصل", true);
      playSound("wrong");
      return;
    }

    const rawQuestions = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.questions)
        ? parsed.questions
        : Array.isArray(parsed?.items)
          ? parsed.items
          : null;

    if (!rawQuestions || !rawQuestions.length) {
      showToast("لم يتم العثور على قائمة أسئلة صالحة (questions) داخل JSON", true);
      playSound("wrong");
      return;
    }

    if (selectedJsonTarget === "new") {
      const metaTitle = !Array.isArray(parsed)
        ? String(parsed.title ?? parsed.name ?? parsed.category ?? "").trim()
        : "";
      const metaIcon = !Array.isArray(parsed)
        ? String(parsed.icon ?? "").trim()
        : "";
      const metaTheme = !Array.isArray(parsed)
        ? safeThemeName(parsed.theme)
        : "scout";

      const catTitle = (titleInput?.value || "").trim() || metaTitle;
      if (!catTitle) {
        showToast("أدخل اسم القسم أو أضف حقل title داخل كود JSON", true);
        playSound("wrong");
        return;
      }

      const inputIcon = (iconInput?.value || "").trim();
      const catIcon = inputIcon && (inputIcon !== "⚜️" || !metaIcon)
        ? inputIcon
        : (metaIcon || "⚜️");

      const newCat = {
        id: "cat-" + Date.now(),
        name: catTitle,
        icon: catIcon,
        theme: metaTheme
      };

      const validQuestions = normalizeImportedQuestions(rawQuestions, newCat.id);
      if (!validQuestions.length) {
        showToast("كل الأسئلة في الملف غير مكتملة (يلزم نص سؤال وخياران على الأقل)", true);
        playSound("wrong");
        return;
      }

      state.categories.push(newCat);
      state.questions.push(...validQuestions);
      adminFilterCategoryId = newCat.id;

      saveState();
      if (textarea) textarea.value = "";
      if (titleInput) titleInput.value = "";
      if (iconInput) iconInput.value = "⚜️";
      refreshAdminUI();
      renderQuizCategoryCards();
      updateHomeStats();
      showToast(`تم إنشاء قسم «${catTitle}» وإضافة ${validQuestions.length} سؤالاً`);
      playSound("correct");
      return;
    }

    const existingCat = state.categories.find((c) => c.id === selectedJsonTarget);
    if (!existingCat) {
      showToast("القسم المحدد غير موجود", true);
      return;
    }

    const validQuestions = normalizeImportedQuestions(rawQuestions, existingCat.id);
    if (!validQuestions.length) {
      showToast("كل الأسئلة في الكود غير مكتملة", true);
      playSound("wrong");
      return;
    }

    state.questions.push(...validQuestions);
    adminFilterCategoryId = existingCat.id;
    saveState();
    if (textarea) textarea.value = "";
    refreshAdminUI();
    renderQuizCategoryCards();
    updateHomeStats();
    showToast(`تمت إضافة ${validQuestions.length} سؤالاً إلى قسم «${existingCat.name}»`);
    playSound("correct");
  }

  function exportCategoryJson(cat) {
    const catQuestions = state.questions
      .filter((q) => q.categoryId === cat.id)
      .map((q) => ({
        question: q.question,
        options: q.options,
        correctIndex: getCorrectAnswerIndex(q),
        explanation: q.explanation || ""
      }));

    const payload = {
      title: cat.name,
      icon: cat.icon || "⚜️",
      theme: safeThemeName(cat.theme),
      questions: catQuestions
    };

    const safeFileName = String(cat.id || "category").replace(/[^a-zA-Z0-9_-]/g, "_");
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${safeFileName}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`تم تصدير قسم «${cat.name}»`);
  }

  function renderAdminCategoriesList() {
    const listEl = document.getElementById("admin-categories-list");
    if (!listEl) return;
    listEl.innerHTML = "";

    if (!state.categories.length) {
      listEl.innerHTML = `<p class="hint-text">لا توجد أقسام محفوظة حالياً.</p>`;
      return;
    }

    state.categories.forEach((cat) => {
      const count = state.questions.filter((q) => q.categoryId === cat.id).length;
      const row = document.createElement("div");
      row.className = "admin-list-item";
      row.innerHTML = `
        <div class="admin-item-info">
          <strong>${escapeHtml(cat.icon || "📘")} ${escapeHtml(cat.name)}</strong>
          <small>عدد الأسئلة: ${count}</small>
        </div>
        <div class="admin-item-actions">
          <button type="button" class="btn btn-sm btn-outline" data-action="export">تصدير JSON</button>
          <button type="button" class="btn btn-sm btn-danger-outline" data-action="delete">حذف</button>
        </div>
      `;

      row.querySelector('[data-action="export"]').addEventListener("click", () => {
        playSound("click");
        exportCategoryJson(cat);
      });

      row.querySelector('[data-action="delete"]').addEventListener("click", () => {
        if (!window.confirm(`هل تريد حذف قسم «${cat.name}» مع جميع أسئلته (${count})؟`)) return;
        state.categories = state.categories.filter((c) => c.id !== cat.id);
        state.questions = state.questions.filter((q) => q.categoryId !== cat.id);
        if (selectedJsonTarget === cat.id) selectedJsonTarget = "new";
        if (adminFilterCategoryId === cat.id) adminFilterCategoryId = "all";
        if (selectedCategoryId === cat.id) selectedCategoryId = "all";
        saveState();
        refreshAdminUI();
        renderQuizCategoryCards();
        updateHomeStats();
        showToast("تم حذف القسم وأسئلته");
      });

      listEl.appendChild(row);
    });
  }

  function renderAdminFilterPills() {
    const container = document.getElementById("admin-filter-pills");
    if (!container) return;

    if (
      adminFilterCategoryId !== "all" &&
      !state.categories.some((c) => c.id === adminFilterCategoryId)
    ) {
      adminFilterCategoryId = "all";
    }

    container.innerHTML = "";

    const allBtn = document.createElement("button");
    allBtn.type = "button";
    allBtn.className = "pill-btn" + (adminFilterCategoryId === "all" ? " active" : "");
    allBtn.textContent = `الكل (${state.questions.length})`;
    allBtn.addEventListener("click", () => {
      playSound("click");
      adminFilterCategoryId = "all";
      renderAdminFilterPills();
      renderAdminQuestionsList();
    });
    container.appendChild(allBtn);

    state.categories.forEach((cat) => {
      const count = state.questions.filter((q) => q.categoryId === cat.id).length;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pill-btn" + (adminFilterCategoryId === cat.id ? " active" : "");
      btn.textContent = `${cat.name} (${count})`;
      btn.addEventListener("click", () => {
        playSound("click");
        adminFilterCategoryId = cat.id;
        renderAdminFilterPills();
        renderAdminQuestionsList();
      });
      container.appendChild(btn);
    });
  }

  function renderAdminQuestionsList() {
    const listEl = document.getElementById("admin-questions-list");
    if (!listEl) return;

    const items = adminFilterCategoryId === "all"
      ? state.questions
      : state.questions.filter((q) => q.categoryId === adminFilterCategoryId);

    listEl.innerHTML = "";
    if (!items.length) {
      listEl.innerHTML = `<p class="hint-text">لا توجد أسئلة في هذا القسم.</p>`;
      return;
    }

    items.forEach((q) => {
      const cat = state.categories.find((c) => c.id === q.categoryId);
      const ansIdx = getCorrectAnswerIndex(q);
      const row = document.createElement("div");
      row.className = "admin-list-item";
      row.innerHTML = `
        <div class="admin-item-info">
          <strong>${escapeHtml(q.question)}</strong>
          <small>القسم: ${escapeHtml(cat ? cat.name : "عام")} — الإجابة الصحيحة: ${escapeHtml(q.options[ansIdx] ?? "")}</small>
        </div>
        <button type="button" class="btn btn-sm btn-danger-outline">حذف</button>
      `;
      row.querySelector("button").addEventListener("click", () => {
        state.questions = state.questions.filter((item) => item.id !== q.id);
        saveState();
        refreshAdminUI();
        renderQuizCategoryCards();
        updateHomeStats();
        showToast("تم حذف السؤال");
      });
      listEl.appendChild(row);
    });
  }

  async function renderAdminLessonsList() {
    const listEl = document.getElementById("admin-lessons-list");
    if (!listEl) return;
    const allLessons = await loadAllLessons();
    listEl.innerHTML = "";

    if (!allLessons.length) {
      listEl.innerHTML = `<p class="hint-text">لا توجد دروس محفوظة حالياً. أضف أول درس من النموذج أعلاه.</p>`;
      return;
    }

    allLessons.forEach((lesson) => {
      const sizeStr = lesson.fileBlob?.size ? ` • ${formatFileSize(lesson.fileBlob.size)}` : "";
      const metaText = lesson.fileName ? `${lesson.fileName}${sizeStr}` : `ملف PDF محفوظ${sizeStr}`;

      const row = document.createElement("div");
      row.className = "admin-list-item";
      row.innerHTML = `
        <div class="admin-item-info">
          <strong>${escapeHtml(lesson.title)}</strong>
          <small>${escapeHtml(metaText)}</small>
        </div>
        <div class="admin-item-actions">
          <button type="button" class="btn btn-sm btn-outline" data-action="replace">استبدال PDF</button>
          <button type="button" class="btn btn-sm btn-danger-outline" data-action="delete">حذف</button>
        </div>
      `;

      row.querySelector('[data-action="replace"]').addEventListener("click", () => {
        playSound("click");
        replacingLessonId = lesson.id;
        document.getElementById("input-replace-lesson-file")?.click();
      });

      row.querySelector('[data-action="delete"]').addEventListener("click", async () => {
        if (!window.confirm(`هل تريد حذف درس «${lesson.title}»؟`)) return;
        await dbDeleteLesson(lesson.id);
        await renderAdminLessonsList();
        await renderLessonsGrid();
        await updateHomeStats();
        showToast("تم حذف الدرس");
      });

      listEl.appendChild(row);
    });
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  function dataUrlToBlob(dataUrl) {
    const parts = String(dataUrl).split(",");
    if (parts.length < 2) throw new Error("صيغة ملف غير صالحة");
    const mimeMatch = parts[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : "application/pdf";
    const binary = atob(parts[1]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  }

  async function exportBackup() {
    try {
      const savedLessons = await dbGetAllLessons();
      const serializedLessons = [];
      for (const l of savedLessons) {
        const dataUrl = l.fileBlob ? await blobToBase64(l.fileBlob) : (l.dataUrl || "");
        serializedLessons.push({
          id: l.id,
          title: l.title,
          description: l.description,
          fileName: l.fileName || "",
          createdAt: l.createdAt || Date.now(),
          dataUrl
        });
      }

      const payload = {
        version: 1,
        exportedAt: new Date().toISOString(),
        state,
        customLessons: serializedLessons
      };

      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `kashaf-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast("تم تصدير النسخة الاحتياطية بنجاح");
    } catch {
      showToast("حدث خطأ أثناء تصدير النسخة الاحتياطية", true);
    }
  }

  async function importBackup(file) {
    try {
      const text = stripCodeFences(await file.text());
      const data = JSON.parse(text);
      if (!data.state || !Array.isArray(data.state.categories) || !Array.isArray(data.state.questions)) {
        throw new Error("ملف غير صالح");
      }

      state = {
        ...state,
        adminPassword: data.state.adminPassword || state.adminPassword,
        categories: data.state.categories,
        questions: data.state.questions
      };
      saveState();

      if (Array.isArray(data.customLessons)) {
        for (const l of data.customLessons) {
          if (l.id && l.title && l.dataUrl) {
            const fileBlob = dataUrlToBlob(l.dataUrl);
            await dbPutLesson({
              id: l.id,
              title: l.title,
              description: l.description || "",
              fileName: l.fileName || "",
              createdAt: l.createdAt || Date.now(),
              fileBlob
            });
          }
        }
      }

      refreshAdminUI();
      renderQuizCategoryCards();
      renderLessonsGrid();
      updateHomeStats();
      showToast("تم استيراد النسخة الاحتياطية بنجاح");
    } catch {
      showToast("تعذر استيراد الملف، تأكد أنه ملف نسخة احتياطية صالح", true);
    }
  }

  function copyTextToClipboard(text) {
    if (navigator.clipboard?.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise((resolve, reject) => {
      try {
        const temp = document.createElement("textarea");
        temp.value = text;
        temp.style.position = "fixed";
        temp.style.opacity = "0";
        document.body.appendChild(temp);
        temp.select();
        document.execCommand("copy");
        temp.remove();
        resolve();
      } catch (err) {
        reject(err);
      }
    });
  }

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = String(str ?? "");
    return div.innerHTML;
  }

  /* =========================================
     9. ربط الأحداث وتهيئة التطبيق
     ========================================= */
  function bindEvents() {
    document.getElementById("btn-brand-home")?.addEventListener("click", () => navigateTo("home"));
    document.getElementById("btn-about")?.addEventListener("click", () => {
      playSound("click");
      openModal("about-modal");
    });

    document.getElementById("btn-theme")?.addEventListener("click", () => {
      state.theme = state.theme === "dark" ? "light" : "dark";
      saveState();
      applyTheme();
      playSound("click");
    });

    document.getElementById("btn-sound")?.addEventListener("click", () => {
      state.soundEnabled = !state.soundEnabled;
      saveState();
      applySoundIcon();
      if (state.soundEnabled) playSound("click");
    });

    document.getElementById("btn-fullscreen")?.addEventListener("click", () => {
      playSound("click");
      toggleFullscreen();
    });

    document.querySelectorAll("[data-close-modal]").forEach((el) => {
      el.addEventListener("click", () => closeModal(el.dataset.closeModal));
    });

    /* أزرار عارض PDF.js */
    document.getElementById("btn-pdf-fullscreen")?.addEventListener("click", () => {
      playSound("click");
      togglePdfFullscreen();
    });

    document.getElementById("btn-pdf-prev")?.addEventListener("click", () => {
      if (!pdfDoc || pdfPageNum <= 1) return;
      playSound("click");
      pdfPageNum -= 1;
      renderPdfPage(pdfPageNum);
    });

    document.getElementById("btn-pdf-next")?.addEventListener("click", () => {
      if (!pdfDoc || pdfPageNum >= pdfDoc.numPages) return;
      playSound("click");
      pdfPageNum += 1;
      renderPdfPage(pdfPageNum);
    });

    document.getElementById("btn-pdf-zoom-in")?.addEventListener("click", () => {
      if (!pdfDoc || pdfZoomFactor >= 2.5) return;
      playSound("click");
      pdfZoomFactor = Math.min(2.5, Number((pdfZoomFactor + 0.25).toFixed(2)));
      renderPdfPage(pdfPageNum);
    });

    document.getElementById("btn-pdf-zoom-out")?.addEventListener("click", () => {
      if (!pdfDoc || pdfZoomFactor <= 0.5) return;
      playSound("click");
      pdfZoomFactor = Math.max(0.5, Number((pdfZoomFactor - 0.25).toFixed(2)));
      renderPdfPage(pdfPageNum);
    });

    document.getElementById("btn-pdf-zoom-fit")?.addEventListener("click", () => {
      if (!pdfDoc) return;
      playSound("click");
      pdfZoomFactor = 1;
      renderPdfPage(pdfPageNum);
    });

    let resizeTimer = null;
    window.addEventListener("resize", () => {
      if (!pdfDoc || pdfUsingFallback) return;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => renderPdfPage(pdfPageNum), 180);
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (getFullscreenElement()) return;
        document.querySelectorAll(".modal:not(.hidden)").forEach((modal) => {
          closeModal(modal.id);
        });
        return;
      }

      const viewerOpen = !document.getElementById("lesson-viewer-modal")?.classList.contains("hidden");
      if (!viewerOpen) return;

      const activeTag = document.activeElement?.tagName;
      if (activeTag === "INPUT" || activeTag === "TEXTAREA") return;

      if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        togglePdfFullscreen();
        return;
      }

      if (pdfDoc && !pdfUsingFallback) {
        if ((e.key === "ArrowLeft" || e.key === "PageDown" || e.key === " ") && pdfPageNum < pdfDoc.numPages) {
          e.preventDefault();
          pdfPageNum += 1;
          renderPdfPage(pdfPageNum);
        } else if ((e.key === "ArrowRight" || e.key === "PageUp") && pdfPageNum > 1) {
          e.preventDefault();
          pdfPageNum -= 1;
          renderPdfPage(pdfPageNum);
        }
      }
    });

    document.querySelectorAll("[data-nav]").forEach((el) => {
      el.addEventListener("click", () => {
        const targetNav = el.dataset.nav;
        const quickGameId = el.dataset.quickGame;
        navigateTo(targetNav);
        if (targetNav === "games" && quickGameId) {
          openGameStage(quickGameId, false);
        }
      });
    });

    document.querySelectorAll("#quiz-count-group .pill-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        playSound("click");
        selectedQuizCount = btn.dataset.count;
        document.querySelectorAll("#quiz-count-group .pill-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
      });
    });

    document.querySelectorAll("#quiz-timer-group .pill-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        playSound("click");
        selectedQuizTimer = Number(btn.dataset.timer);
        document.querySelectorAll("#quiz-timer-group .pill-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
      });
    });

    document.querySelectorAll("#quiz-mode-group .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        playSound("click");
        quizMode = btn.dataset.mode;
        document.querySelectorAll("#quiz-mode-group .seg-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        document.getElementById("patrols-config")?.classList.toggle("hidden", quizMode !== "patrols");
      });
    });

    document.getElementById("btn-add-patrol")?.addEventListener("click", () => {
      if (patrolNames.length >= 6) return;
      patrolNames.push(`طليعة ${patrolNames.length + 1}`);
      renderPatrolInputs();
      playSound("click");
    });

    document.getElementById("btn-remove-patrol")?.addEventListener("click", () => {
      if (patrolNames.length <= 2) return;
      patrolNames.pop();
      renderPatrolInputs();
      playSound("click");
    });

    document.getElementById("btn-start-quiz")?.addEventListener("click", startQuiz);
    document.getElementById("btn-next-question")?.addEventListener("click", nextQuestionOrFinish);

    document.getElementById("btn-quit-quiz")?.addEventListener("click", () => {
      resetQuizStage();
      playSound("click");
    });

    document.getElementById("btn-replay-quiz")?.addEventListener("click", startQuiz);
    document.getElementById("btn-back-quiz-setup")?.addEventListener("click", () => {
      resetQuizStage();
      playSound("click");
    });

    document.querySelectorAll(".game-hub-card").forEach((card) => {
      card.addEventListener("click", () => openGameStage(card.dataset.game, true));
    });

    document.getElementById("btn-back-to-games")?.addEventListener("click", () => {
      playSound("click");
      resetGamesStage();
    });

    document.getElementById("admin-password-input")?.addEventListener("input", () => {
      document.getElementById("admin-login-error")?.classList.add("hidden");
    });

    document.getElementById("admin-login-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const input = document.getElementById("admin-password-input");
      const errEl = document.getElementById("admin-login-error");
      if (input.value === state.adminPassword) {
        adminUnlocked = true;
        input.value = "";
        errEl.classList.add("hidden");
        playSound("correct");
        renderAdminView();
      } else {
        errEl.classList.remove("hidden");
        playSound("wrong");
      }
    });

    document.getElementById("btn-admin-logout")?.addEventListener("click", () => {
      adminUnlocked = false;
      playSound("click");
      renderAdminView();
    });

    document.querySelectorAll(".admin-tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        playSound("click");
        const tab = btn.dataset.adminTab;
        document.querySelectorAll(".admin-tab-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        document.querySelectorAll(".admin-tab-panel").forEach((p) => p.classList.remove("active"));
        document.getElementById(`admin-tab-${tab}`)?.classList.add("active");
      });
    });

    document.getElementById("btn-import-json-questions")?.addEventListener("click", handleJsonImport);

    document.getElementById("input-json-file")?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const textarea = document.getElementById("json-questions-input");
        if (textarea) textarea.value = text;

        const parsed = JSON.parse(stripCodeFences(text));
        if (parsed && !Array.isArray(parsed)) {
          const titleEl = document.getElementById("json-cat-title");
          const iconEl = document.getElementById("json-cat-icon");
          if (titleEl && !titleEl.value.trim() && (parsed.title || parsed.name)) {
            titleEl.value = String(parsed.title || parsed.name).trim();
          }
          if (iconEl && parsed.icon) {
            iconEl.value = String(parsed.icon).trim();
          }
        }
        showToast("تم تحميل ملف JSON، اضغط «حفظ وإضافة الأسئلة»");
        playSound("click");
      } catch {
        showToast("تم وضع محتوى الملف في الصندوق، تأكد من صحة صيغة JSON", true);
      } finally {
        e.target.value = "";
      }
    });

    document.getElementById("btn-copy-json-template")?.addEventListener("click", () => {
      copyTextToClipboard(JSON_TEMPLATE)
        .then(() => {
          showToast("تم نسخ قالب JSON");
          playSound("click");
        })
        .catch(() => {
          const textarea = document.getElementById("json-questions-input");
          if (textarea) textarea.value = JSON_TEMPLATE;
          showToast("تم وضع القالب داخل الصندوق مباشرة");
        });
    });

    document.getElementById("btn-clear-json-input")?.addEventListener("click", () => {
      const textarea = document.getElementById("json-questions-input");
      const titleEl = document.getElementById("json-cat-title");
      const iconEl = document.getElementById("json-cat-icon");
      if (textarea) textarea.value = "";
      if (titleEl) titleEl.value = "";
      if (iconEl) iconEl.value = "⚜️";
      playSound("click");
    });

    document.getElementById("lesson-file")?.addEventListener("change", (e) => {
      const file = e.target.files?.[0] || null;
      updateLessonFilePickerUI(file);
      if (file) playSound("click");
    });

    document.getElementById("input-replace-lesson-file")?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      const targetId = replacingLessonId;
      replacingLessonId = null;
      e.target.value = "";

      if (!file || !targetId) return;
      const existing = customLessons.find((l) => l.id === targetId);
      if (!existing) return;

      try {
        await dbPutLesson({
          ...existing,
          fileBlob: file,
          fileName: file.name
        });
        await renderAdminLessonsList();
        await renderLessonsGrid();
        showToast(`تم استبدال ملف درس «${existing.title}» بنجاح`);
        playSound("correct");
      } catch {
        showToast("تعذر استبدال ملف الدرس", true);
      }
    });

    document.getElementById("form-add-lesson")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const title = document.getElementById("lesson-title").value.trim();
      const description = document.getElementById("lesson-desc").value.trim();
      const fileInput = document.getElementById("lesson-file");
      const file = fileInput.files[0];

      if (!title || !file) return;

      try {
        await dbPutLesson({
          id: "lesson-" + Date.now(),
          title,
          description,
          fileName: file.name,
          createdAt: Date.now(),
          fileBlob: file
        });
        e.target.reset();
        updateLessonFilePickerUI(null);
        await renderAdminLessonsList();
        await renderLessonsGrid();
        await updateHomeStats();
        showToast("تم حفظ الدرس بنجاح");
        playSound("correct");
      } catch {
        showToast("تعذر حفظ ملف الدرس", true);
      }
    });

    document.getElementById("btn-export-backup")?.addEventListener("click", exportBackup);
    document.getElementById("input-import-backup")?.addEventListener("change", (e) => {
      if (e.target.files[0]) {
        importBackup(e.target.files[0]);
        e.target.value = "";
      }
    });

    document.getElementById("form-change-password")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const input = document.getElementById("new-admin-password");
      const newPass = input.value.trim();
      if (!newPass) return;
      state.adminPassword = newPass;
      saveState();
      input.value = "";
      showToast("تم تحديث كلمة سر لوحة الإدارة");
      playSound("correct");
    });
  }

  function registerServiceWorker() {
    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
  }

  function init() {
    applyTheme();
    applySoundIcon();
    renderPatrolInputs();
    renderQuizCategoryCards();
    updateHomeStats();
    bindEvents();
    registerServiceWorker();
  }

  document.addEventListener("DOMContentLoaded", init);
})();