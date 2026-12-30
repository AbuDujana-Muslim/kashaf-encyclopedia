/* =========================================
   موسوعة الكشاف - محرك الألعاب التفاعلية (5 ألعاب)
   إعداد: القائد محمود أبو ياسين
   ========================================= */

(function () {
  "use strict";

  let activeCleanup = null;

  /* حقن تنسيقات الألعاب تلقائياً لضمان عملها دائماً بدون أي خلل */
  function ensureGameStyles() {
    if (document.getElementById("kashaf-games-inline-css")) return;
    const style = document.createElement("style");
    style.id = "kashaf-games-inline-css";
    style.textContent = `
      .kg-wrap { display: flex; flex-direction: column; align-items: center; gap: 1.25rem; }
      .kg-topbar { width: 100%; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.75rem; padding: 0.85rem 1rem; border-radius: 14px; background: var(--bg-elevated); border: 1px solid var(--border-color); }
      .kg-stat { font-weight: 800; font-size: 1rem; }
      .kg-stat span { color: var(--accent-primary); }
      .kg-controls { display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap; justify-content: center; }

      /* 1. X-O بلا تعادل */
      .xo-board { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.75rem; width: 100%; max-width: 340px; }
      .xo-cell { aspect-ratio: 1 / 1; border-radius: 16px; background: var(--bg-elevated); border: 2px solid var(--border-color); font-size: 2.6rem; font-weight: 900; display: grid; place-items: center; transition: 0.2s ease; }
      .xo-cell:hover:not(:disabled) { border-color: var(--accent-primary); transform: scale(1.03); }
      .xo-cell.x { color: var(--accent-primary); }
      .xo-cell.o { color: var(--accent-secondary); }
      .xo-cell.fading { opacity: 0.42; border-style: dashed; border-color: var(--danger); }
      .xo-cell.win { background: var(--success-soft); border-color: var(--success); }

      /* 2. الألغاز الهندسية الصعبة */
      .shape-stage { width: 100%; max-width: 460px; padding: 1.25rem; border-radius: 18px; background: var(--bg-elevated); border: 1px solid var(--border-color); display: flex; flex-direction: column; align-items: center; gap: 1rem; }
      .shape-svg { width: 100%; max-width: 320px; height: auto; display: block; }
      .shape-answer-box { width: 100%; padding: 1rem; border-radius: 12px; background: var(--accent-primary-soft); border: 1px solid var(--accent-primary); text-align: center; }
      .shape-answer-box strong { display: block; font-size: 1.35rem; color: var(--accent-primary); margin-bottom: 0.3rem; }

      /* 3. الذاكرة الكشفية */
      .mem-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.7rem; width: 100%; max-width: 440px; }
      .mem-card { aspect-ratio: 1 / 1; border-radius: 14px; background: var(--bg-elevated); border: 2px solid var(--border-color); font-size: 2rem; display: grid; place-items: center; transition: 0.22s ease; user-select: none; }
      .mem-card:hover:not(:disabled) { border-color: var(--accent-primary); transform: translateY(-2px); }
      .mem-card.flipped { background: var(--bg-hover); border-color: var(--accent-primary); }
      .mem-card.matched { background: var(--success-soft); border-color: var(--success); opacity: 0.85; }

      /* 4. عجلة الحظ */
      .wheel-layout { width: 100%; display: grid; grid-template-columns: 1fr 280px; gap: 1.5rem; align-items: start; }
      .wheel-canvas-wrap { position: relative; display: flex; flex-direction: column; align-items: center; gap: 1rem; }
      .wheel-pointer { width: 0; height: 0; border-left: 14px solid transparent; border-right: 14px solid transparent; border-top: 24px solid var(--accent-primary); margin-bottom: -10px; z-index: 2; }
      .wheel-canvas { max-width: 100%; height: auto; border-radius: 50%; box-shadow: var(--shadow-md); }
      .wheel-result { font-size: 1.3rem; font-weight: 900; color: var(--accent-primary); min-height: 2rem; text-align: center; }
      .wheel-editor { display: flex; flex-direction: column; gap: 0.65rem; }
      .wheel-textarea { width: 100%; min-height: 170px; padding: 0.75rem; border-radius: 12px; background: var(--bg-elevated); border: 1px solid var(--border-color); resize: vertical; font-size: 0.95rem; }

      /* 5. تحدي الألوان السريع (أزرار محايدة بدون ألوان) */
      .stroop-word { font-size: clamp(2.4rem, 6vw, 3.6rem); font-weight: 900; padding: 1.25rem 2.25rem; border-radius: 18px; background: var(--bg-elevated); border: 1px solid var(--border-color); min-width: 240px; text-align: center; }
      .stroop-btns { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.75rem; width: 100%; max-width: 380px; }
      .stroop-btn { padding: 0.95rem; border-radius: 12px; font-weight: 800; font-size: 1.1rem; background: var(--bg-elevated); color: var(--text-primary); border: 2px solid var(--border-color); transition: transform 0.15s ease, border-color 0.15s ease, background-color 0.15s ease; }
      .stroop-btn:hover:not(:disabled) { transform: scale(1.03); border-color: var(--accent-primary); background: var(--bg-hover); }
      .stroop-btn:disabled { opacity: 0.55; cursor: not-allowed; }

      @media (max-width: 780px) {
        .wheel-layout { grid-template-columns: 1fr; }
      }
    `;
    document.head.appendChild(style);
  }

  function cleanup() {
    if (typeof activeCleanup === "function") {
      activeCleanup();
      activeCleanup = null;
    }
  }

  /* =========================================
     1. لعبة X و O بدون تعادل (3 قطع لكل لاعب)
     ========================================= */
  function mountXO(mount, playSound) {
    let board = Array(9).fill("");
    let queues = { X: [], O: [] };
    let turn = "X";
    let scores = { X: 0, O: 0 };
    let winLine = null;

    const LINES = [
      [0, 1, 2], [3, 4, 5], [6, 7, 8],
      [0, 3, 6], [1, 4, 7], [2, 5, 8],
      [0, 4, 8], [2, 4, 6]
    ];

    function checkWin(p) {
      return LINES.find((line) => line.every((idx) => board[idx] === p)) || null;
    }

    function resetRound() {
      board = Array(9).fill("");
      queues = { X: [], O: [] };
      turn = "X";
      winLine = null;
      render();
    }

    function handleMove(idx) {
      if (winLine || board[idx]) return;
      playSound("click");

      if (queues[turn].length >= 3) {
        const oldest = queues[turn].shift();
        board[oldest] = "";
      }

      board[idx] = turn;
      queues[turn].push(idx);

      const found = checkWin(turn);
      if (found) {
        winLine = found;
        scores[turn] += 1;
        playSound("win");
      } else {
        turn = turn === "X" ? "O" : "X";
      }
      render();
    }

    function render() {
      const nextFade = !winLine && queues[turn].length === 3 ? queues[turn][0] : -1;
      mount.innerHTML = `
        <div class="kg-wrap">
          <div class="kg-topbar">
            <div class="kg-stat">فريق X: <span>${scores.X}</span></div>
            <div class="kg-stat">${winLine ? `🎉 فاز الفريق ${board[winLine[0]]}!` : `الدور الآن: <span>${turn}</span>`}</div>
            <div class="kg-stat">فريق O: <span>${scores.O}</span></div>
          </div>
          <p class="hint-text">كل فريق يملك 3 قطع فقط؛ القطعة المتقطعة ستختفي عند النقلة التالية.</p>
          <div class="xo-board">
            ${board.map((val, i) => `
              <button type="button" class="xo-cell ${val.toLowerCase()} ${i === nextFade ? "fading" : ""} ${winLine && winLine.includes(i) ? "win" : ""}" data-idx="${i}" ${winLine ? "disabled" : ""}>
                ${val}
              </button>
            `).join("")}
          </div>
          <div class="kg-controls">
            <button type="button" class="btn btn-primary" id="xo-reset">جولة جديدة</button>
            <button type="button" class="btn btn-outline" id="xo-reset-all">تصفير النقاط</button>
          </div>
        </div>
      `;

      mount.querySelectorAll(".xo-cell").forEach((btn) => {
        btn.addEventListener("click", () => handleMove(Number(btn.dataset.idx)));
      });
      mount.querySelector("#xo-reset").addEventListener("click", () => { playSound("click"); resetRound(); });
      mount.querySelector("#xo-reset-all").addEventListener("click", () => {
        playSound("click");
        scores = { X: 0, O: 0 };
        resetRound();
      });
    }

    render();
  }

  /* =========================================
     2. لعبة كم مربع / كم مثلث؟ (مستوى صعب)
     ========================================= */
  function buildGridSVG(n) {
    const size = 260;
    const pad = 20;
    const step = size / n;
    let lines = "";
    for (let i = 0; i <= n; i++) {
      const pos = pad + i * step;
      lines += `<line x1="${pos}" y1="${pad}" x2="${pos}" y2="${pad + size}" stroke="#d4a024" stroke-width="3" />`;
      lines += `<line x1="${pad}" y1="${pos}" x2="${pad + size}" y2="${pos}" stroke="#d4a024" stroke-width="3" />`;
    }
    return `<svg class="shape-svg" viewBox="0 0 300 300">${lines}</svg>`;
  }

  function buildTriangleSVG(levels, baseSegments) {
    const topX = 150, topY = 20;
    const baseY = 270;
    const leftX = 20, rightX = 280;
    let svg = "";

    for (let i = 0; i <= baseSegments; i++) {
      const bx = leftX + (i * (rightX - leftX)) / baseSegments;
      svg += `<line x1="${topX}" y1="${topY}" x2="${bx}" y2="${baseY}" stroke="#d4a024" stroke-width="2.8" />`;
    }

    for (let j = 1; j <= levels; j++) {
      const t = j / levels;
      const y = topY + t * (baseY - topY);
      const lx = topX + t * (leftX - topX);
      const rx = topX + t * (rightX - topX);
      svg += `<line x1="${lx}" y1="${y}" x2="${rx}" y2="${y}" stroke="#d4a024" stroke-width="2.8" />`;
    }

    return `<svg class="shape-svg" viewBox="0 0 300 290">${svg}</svg>`;
  }

  function mountShapes(mount, playSound) {
    const puzzles = [
      {
        title: "كم مربعاً في هذه الشبكة (4 × 4)؟",
        svg: buildGridSVG(4),
        answer: "30 مربعاً",
        explanation: "الحساب: 16 (مربع 1×1) + 9 (مربع 2×2) + 4 (مربع 3×3) + 1 (المربع الكبير 4×4) = 30 مربعاً."
      },
      {
        title: "كم مثلثاً في هذا المثلث (4 طوابق × 4 أقسام)؟",
        svg: buildTriangleSVG(4, 4),
        answer: "40 مثلثاً",
        explanation: "في كل طابق يوجد (1+2+3+4 = 10 مثلثات)، ولدينا 4 طوابق، إذن: 10 × 4 = 40 مثلثاً."
      },
      {
        title: "كم مربعاً في هذه الشبكة (5 × 5)؟",
        svg: buildGridSVG(5),
        answer: "55 مربعاً",
        explanation: "الحساب: 25 + 16 + 9 + 4 + 1 = 55 مربعاً."
      },
      {
        title: "كم مثلثاً في هذا المثلث (4 طوابق × 5 أقسام)؟",
        svg: buildTriangleSVG(4, 5),
        answer: "60 مثلثاً",
        explanation: "في كل طابق يوجد (1+2+3+4+5 = 15 مثلثاً)، ومع 4 طوابق: 15 × 4 = 60 مثلثاً."
      },
      {
        title: "كم مثلثاً في هذا المثلث (5 طوابق × 4 أقسام)؟",
        svg: buildTriangleSVG(5, 4),
        answer: "50 مثلثاً",
        explanation: "في كل طابق يوجد (1+2+3+4 = 10 مثلثات)، ومع 5 طوابق: 10 × 5 = 50 مثلثاً."
      }
    ];

    let index = 0;
    let revealed = false;
    let timerId = null;
    let timeLeft = 30;

    function stopTimer() {
      if (timerId) {
        clearInterval(timerId);
        timerId = null;
      }
    }

    function startTimer() {
      stopTimer();
      timeLeft = 30;
      const badge = mount.querySelector("#shape-timer");
      if (badge) badge.textContent = `${timeLeft} ث`;
      timerId = setInterval(() => {
        timeLeft -= 1;
        if (badge) badge.textContent = `${timeLeft} ث`;
        if (timeLeft <= 0) {
          stopTimer();
          playSound("timeout");
        }
      }, 1000);
    }

    function render() {
      stopTimer();
      const p = puzzles[index];
      mount.innerHTML = `
        <div class="kg-wrap">
          <div class="kg-topbar">
            <div class="kg-stat">اللغز <span>${index + 1}</span> من ${puzzles.length}</div>
            <div class="kg-controls">
              <span id="shape-timer" class="timer-badge">30 ث</span>
              <button type="button" class="btn btn-sm btn-outline" id="shape-start-timer">تشغيل المؤقت</button>
            </div>
          </div>

          <div class="shape-stage">
            <h3 style="margin:0; text-align:center;">${p.title}</h3>
            ${p.svg}
            ${revealed ? `
              <div class="shape-answer-box">
                <strong>الإجابة الصحيحة: ${p.answer}</strong>
                <p style="margin:0; color:var(--text-secondary);">${p.explanation}</p>
              </div>
            ` : ""}
          </div>

          <div class="kg-controls">
            <button type="button" class="btn btn-outline" id="shape-prev">السابق</button>
            <button type="button" class="btn btn-primary" id="shape-reveal">${revealed ? "إخفاء الحل" : "إظهار الحل والشرح"}</button>
            <button type="button" class="btn btn-outline" id="shape-next">التالي</button>
          </div>
        </div>
      `;

      mount.querySelector("#shape-start-timer").addEventListener("click", () => { playSound("click"); startTimer(); });
      mount.querySelector("#shape-reveal").addEventListener("click", () => {
        revealed = !revealed;
        playSound(revealed ? "correct" : "click");
        render();
      });
      mount.querySelector("#shape-prev").addEventListener("click", () => {
        playSound("click");
        index = (index - 1 + puzzles.length) % puzzles.length;
        revealed = false;
        render();
      });
      mount.querySelector("#shape-next").addEventListener("click", () => {
        playSound("click");
        index = (index + 1) % puzzles.length;
        revealed = false;
        render();
      });
    }

    activeCleanup = stopTimer;
    render();
  }

  /* =========================================
     3. لعبة الذاكرة الكشفية
     ========================================= */
  function mountMemory(mount, playSound) {
    const ICONS = ["⛺", "🔥", "🧭", "🪢", "🔦", "🎒", "🌲", "⚜️"];
    let cards = [];
    let flipped = [];
    let matchedCount = 0;
    let moves = 0;
    let locked = false;

    function initGame() {
      const deck = [...ICONS, ...ICONS];
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
      cards = deck.map((icon, idx) => ({ idx, icon, flipped: false, matched: false }));
      flipped = [];
      matchedCount = 0;
      moves = 0;
      locked = false;
      render();
    }

    function onFlip(idx) {
      if (locked) return;
      const card = cards[idx];
      if (!card || card.flipped || card.matched) return;

      playSound("click");
      card.flipped = true;
      flipped.push(card);
      render();

      if (flipped.length === 2) {
        moves += 1;
        locked = true;
        const [a, b] = flipped;
        if (a.icon === b.icon) {
          a.matched = true;
          b.matched = true;
          matchedCount += 1;
          flipped = [];
          locked = false;
          playSound(matchedCount === ICONS.length ? "win" : "correct");
          render();
        } else {
          setTimeout(() => {
            a.flipped = false;
            b.flipped = false;
            flipped = [];
            locked = false;
            render();
          }, 700);
        }
      }
    }

    function render() {
      mount.innerHTML = `
        <div class="kg-wrap">
          <div class="kg-topbar">
            <div class="kg-stat">المحاولات: <span>${moves}</span></div>
            <div class="kg-stat">الأزواج: <span>${matchedCount} / ${ICONS.length}</span></div>
            <button type="button" class="btn btn-sm btn-primary" id="mem-reset">إعادة اللعب</button>
          </div>
          ${matchedCount === ICONS.length ? `<div class="shape-answer-box"><strong>أحسنت! أنهيت اللعبة في ${moves} محاولة 🎉</strong></div>` : ""}
          <div class="mem-grid">
            ${cards.map((c) => `
              <button type="button" class="mem-card ${c.flipped ? "flipped" : ""} ${c.matched ? "matched" : ""}" data-idx="${c.idx}" ${c.matched ? "disabled" : ""}>
                ${c.flipped || c.matched ? c.icon : "⚜️"}
              </button>
            `).join("")}
          </div>
        </div>
      `;

      mount.querySelectorAll(".mem-card").forEach((btn) => {
        btn.addEventListener("click", () => onFlip(Number(btn.dataset.idx)));
      });
      mount.querySelector("#mem-reset").addEventListener("click", () => { playSound("click"); initGame(); });
    }

    initGame();
  }

  /* =========================================
     4. عجلة الحظ العشوائية
     ========================================= */
  function mountWheel(mount, playSound) {
    let items = ["طليعة الصقور", "طليعة الأسود", "طليعة النسور", "طليعة الفرسان", "تحدي سريع", "سؤال إضافي"];
    let angle = 0;
    let spinning = false;
    let rafId = null;

    const COLORS = ["#d4a024", "#2e7d32", "#1da1c9", "#ea6a1f", "#7b4ea3", "#c0392b", "#16a085", "#8e6b23"];

    mount.innerHTML = `
      <div class="wheel-layout">
        <div class="wheel-canvas-wrap">
          <div class="wheel-pointer"></div>
          <canvas id="wheel-canvas" class="wheel-canvas" width="340" height="340"></canvas>
          <div id="wheel-result" class="wheel-result">اضغط لتدوير العجلة</div>
          <button type="button" class="btn btn-primary btn-lg" id="wheel-spin-btn">تدوير العجلة</button>
        </div>
        <div class="wheel-editor">
          <label for="wheel-items-input" style="font-weight:800;">عناصر العجلة (كل عنصر في سطر):</label>
          <textarea id="wheel-items-input" class="wheel-textarea">${items.join("\n")}</textarea>
          <button type="button" class="btn btn-outline" id="wheel-apply-btn">تحديث العجلة</button>
        </div>
      </div>
    `;

    const canvas = mount.querySelector("#wheel-canvas");
    const ctx = canvas.getContext("2d");
    const resultEl = mount.querySelector("#wheel-result");

    function drawWheel() {
      const cx = canvas.width / 2;
      const cy = canvas.height / 2;
      const r = cx - 8;
      const slice = (Math.PI * 2) / items.length;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      items.forEach((label, i) => {
        const start = angle + i * slice;
        const end = start + slice;

        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, r, start, end);
        ctx.closePath();
        ctx.fillStyle = COLORS[i % COLORS.length];
        ctx.fill();
        ctx.strokeStyle = "#101912";
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(start + slice / 2);
        ctx.textAlign = "right";
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 15px Cairo, sans-serif";
        ctx.fillText(label.slice(0, 16), r - 14, 5);
        ctx.restore();
      });

      ctx.beginPath();
      ctx.arc(cx, cy, 20, 0, Math.PI * 2);
      ctx.fillStyle = "#101912";
      ctx.fill();
      ctx.strokeStyle = "#d4a024";
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    function spin() {
      if (spinning || items.length < 2) return;
      spinning = true;
      playSound("click");
      resultEl.textContent = "جاري التدوير...";

      const startAngle = angle;
      const extraSpins = Math.PI * 2 * (5 + Math.random() * 4);
      const duration = 3600;
      const startTime = performance.now();

      function animate(now) {
        const elapsed = now - startTime;
        const t = Math.min(elapsed / duration, 1);
        const easeOut = 1 - Math.pow(1 - t, 3);
        angle = startAngle + extraSpins * easeOut;
        drawWheel();

        if (t < 1) {
          rafId = requestAnimationFrame(animate);
        } else {
          spinning = false;
          const slice = (Math.PI * 2) / items.length;
          const pointerAngle = (Math.PI * 1.5 - (angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
          const winnerIdx = Math.floor(pointerAngle / slice) % items.length;
          resultEl.textContent = `🎯 النتيجة: ${items[winnerIdx]}`;
          playSound("win");
        }
      }

      rafId = requestAnimationFrame(animate);
    }

    mount.querySelector("#wheel-spin-btn").addEventListener("click", spin);
    mount.querySelector("#wheel-apply-btn").addEventListener("click", () => {
      const lines = mount.querySelector("#wheel-items-input").value
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      if (lines.length >= 2) {
        items = lines;
        drawWheel();
        resultEl.textContent = "تم تحديث العجلة";
        playSound("click");
      }
    });

    activeCleanup = () => { if (rafId) cancelAnimationFrame(rafId); };
    drawWheel();
  }

  /* =========================================
     5. تحدي الألوان السريع (Stroop)
     ========================================= */
  function mountStroop(mount, playSound) {
    const COLORS = [
      { name: "أحمر", hex: "#e05252" },
      { name: "أزرق", hex: "#1da1c9" },
      { name: "أخضر", hex: "#4caf50" },
      { name: "أصفر", hex: "#d4a024" }
    ];

    let score = 0;
    let timeLeft = 30;
    let running = false;
    let timerId = null;
    let currentInk = COLORS[0];

    function stopTimer() {
      if (timerId) {
        clearInterval(timerId);
        timerId = null;
      }
    }

    function nextPrompt() {
      const wordObj = COLORS[Math.floor(Math.random() * COLORS.length)];
      currentInk = COLORS[Math.floor(Math.random() * COLORS.length)];
      const wordEl = mount.querySelector("#stroop-word");
      if (wordEl) {
        wordEl.textContent = wordObj.name;
        wordEl.style.color = currentInk.hex;
      }
    }

    function startGame() {
      stopTimer();
      score = 0;
      timeLeft = 30;
      running = true;
      render();
      nextPrompt();

      timerId = setInterval(() => {
        timeLeft -= 1;
        const tEl = mount.querySelector("#stroop-time");
        if (tEl) tEl.textContent = `${timeLeft} ث`;
        if (timeLeft <= 0) {
          stopTimer();
          running = false;
          playSound("win");
          render();
        }
      }, 1000);
    }

    function chooseColor(name) {
      if (!running) return;
      if (name === currentInk.name) {
        score += 1;
        playSound("correct");
      } else {
        playSound("wrong");
      }
      const sEl = mount.querySelector("#stroop-score");
      if (sEl) sEl.textContent = score;
      nextPrompt();
    }

    function render() {
      mount.innerHTML = `
        <div class="kg-wrap">
          <div class="kg-topbar">
            <div class="kg-stat">النقاط: <span id="stroop-score">${score}</span></div>
            <div class="kg-stat">الوقت: <span id="stroop-time">${timeLeft} ث</span></div>
            <button type="button" class="btn btn-sm btn-primary" id="stroop-start">${running ? "إعادة" : "ابدأ التحدي"}</button>
          </div>
          <p class="hint-text">اختر <strong>لون الخط</strong> وليس الكلمة المكتوبة!</p>
          <div id="stroop-word" class="stroop-word">${running ? "..." : (timeLeft === 0 ? `انتهى الوقت! نقاطك: ${score}` : "جاهز؟")}</div>
          <div class="stroop-btns">
            ${COLORS.map((c) => `
              <button type="button" class="stroop-btn" data-color="${c.name}" ${!running ? "disabled" : ""}>
                ${c.name}
              </button>
            `).join("")}
          </div>
        </div>
      `;

      mount.querySelector("#stroop-start").addEventListener("click", () => { playSound("click"); startGame(); });
      mount.querySelectorAll(".stroop-btn").forEach((btn) => {
        btn.addEventListener("click", () => chooseColor(btn.dataset.color));
      });
    }

    activeCleanup = stopTimer;
    render();
  }

  /* الواجهة العامة */
  window.KashafGames = {
    openGame(gameId, mount, titleEl, playSound) {
      ensureGameStyles();
      cleanup();
      const titles = {
        xo: "لعبة X و O بدون تعادل",
        shapes: "كم مربع / كم مثلث؟ (تحدي صعب)",
        memory: "لعبة الذاكرة الكشفية",
        wheel: "عجلة الحظ العشوائية",
        stroop: "تحدي الألوان السريع"
      };
      if (titleEl) titleEl.textContent = titles[gameId] || "لعبة تفاعلية";

      if (gameId === "xo") mountXO(mount, playSound);
      else if (gameId === "shapes") mountShapes(mount, playSound);
      else if (gameId === "memory") mountMemory(mount, playSound);
      else if (gameId === "wheel") mountWheel(mount, playSound);
      else if (gameId === "stroop") mountStroop(mount, playSound);
    },
    cleanup
  };
})();