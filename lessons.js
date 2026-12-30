(function () {
  const LESSONS_DB_NAME = "scout_lessons_db_v1";
  const LESSONS_STORE_NAME = "lessons";

  // الدروس المدمجة داخل مجلد lessons (تظهر للجميع تلقائياً على الخادم)
  const BUILTIN_LESSONS = [
    {
      id: "builtin-fires",
      title: "فن وعلوم النيران الكشفية",
      category: "النيران",
      fileName: "fires.pdf",
      url: "lessons/fires.pdf",
      ext: "pdf",
      isBuiltin: true
    },
    {
      id: "builtin-trail-signs",
      title: "إشارات تتبع الأثر الكشفية",
      category: "الاتجاهات من الطبيعة",
      fileName: "trail-signs.pdf",
      url: "lessons/trail-signs.pdf",
      ext: "pdf",
      isBuiltin: true
    },
    {
      id: "builtin-samar",
      title: "السمر الكشفي: الأسس والمبادئ",
      category: "مبادئ الكشافة",
      fileName: "samar.pdf",
      url: "lessons/samar.pdf",
      ext: "pdf",
      isBuiltin: true
    }
  ];

  let pendingLessonFile = null;
  let currentViewerUrl = null;

  const lEl = {
    btnLessons: document.getElementById("btn-lessons"),
    lessonTitleInput: document.getElementById("lesson-title-input"),
    lessonCatInput: document.getElementById("lesson-cat-input"),
    lessonFileInput: document.getElementById("lesson-file-input"),
    lessonFileName: document.getElementById("lesson-file-name"),
    btnSaveLesson: document.getElementById("btn-save-lesson"),
    lessonsGrid: document.getElementById("lessons-grid"),

    lessonViewerModal: document.getElementById("lesson-viewer-modal"),
    viewerTitle: document.getElementById("viewer-title"),
    btnViewerFullscreen: document.getElementById("btn-viewer-fullscreen"),
    btnCloseViewer: document.getElementById("btn-close-viewer"),
    lessonPdfFrame: document.getElementById("lesson-pdf-frame")
  };

  const LessonsDB = {
    open() {
      return new Promise((resolve, reject) => {
        const req = indexedDB.open(LESSONS_DB_NAME, 1);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(LESSONS_STORE_NAME)) {
            db.createObjectStore(LESSONS_STORE_NAME, { keyPath: "id" });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    },

    async getAll() {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(LESSONS_STORE_NAME, "readonly");
        const req = tx.objectStore(LESSONS_STORE_NAME).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    },

    async add(lesson) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(LESSONS_STORE_NAME, "readwrite");
        tx.objectStore(LESSONS_STORE_NAME).put(lesson);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },

    async remove(id) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(LESSONS_STORE_NAME, "readwrite");
        tx.objectStore(LESSONS_STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
  };

  function openLessonsScreen() {
    applyTheme("scout");
    document.getElementById("header-subtitle").textContent = "مكتبة الدروس والعروض التقديمية";
    showScreen("lessons");
    renderLessons();
  }

  async function renderLessons() {
    lEl.lessonsGrid.innerHTML = "";
    try {
      const localLessons = await LessonsDB.getAll();
      localLessons.sort((a, b) => b.createdAt - a.createdAt);

      const allLessons = [...BUILTIN_LESSONS, ...localLessons];

      if (allLessons.length === 0) {
        lEl.lessonsGrid.innerHTML = `<div class="empty-state">لا توجد دروس مرفوعة بعد. ارفع أول عرض تقديمي من النموذج أعلاه! 📽️</div>`;
        return;
      }

      allLessons.forEach((lesson) => {
        const isPdf = lesson.ext === "pdf";
        const card = document.createElement("div");
        card.className = "category-card no-pointer";
        card.setAttribute("data-card-theme", isPdf ? "nature" : "fire");

        const metaText = lesson.isBuiltin
          ? `📁 ${escapeHtml(lesson.category)} | 🌐 مدمج بالموقع`
          : `📁 ${escapeHtml(lesson.category)} | 💾 ${(lesson.size / (1024 * 1024)).toFixed(2)} MB`;

        card.innerHTML = `
          <div class="category-card-top">
            <div class="category-emoji-box">
              <span class="category-emoji">${isPdf ? "📄" : "📊"}</span>
            </div>
            <span class="theme-pill">${isPdf ? "PDF عرض مباشر" : "PowerPoint"}</span>
          </div>
          <div class="category-card-body">
            <h3 class="category-title">${escapeHtml(lesson.title)}</h3>
            <p class="category-meta">${metaText}</p>
          </div>
          <div class="lesson-card-actions">
            <button type="button" class="btn btn-primary btn-open-lesson">
              ${isPdf ? "👁️ عرض الدرس" : "⬇️ فتح / تحميل"}
            </button>
            ${lesson.isBuiltin ? "" : `<button type="button" class="btn btn-danger-outline btn-del-lesson">🗑️ حذف</button>`}
          </div>
        `;

        card.querySelector(".btn-open-lesson").addEventListener("click", () => openLessonFile(lesson));

        const delBtn = card.querySelector(".btn-del-lesson");
        if (delBtn) {
          delBtn.addEventListener("click", async () => {
            const confirmed = await showConfirmDialog(
              "تأكيد حذف الدرس",
              `هل تريد حذف العرض التقديمي "${lesson.title}" نهائياً من المكتبة؟`
            );
            if (!confirmed) return;
            await LessonsDB.remove(lesson.id);
            renderLessons();
            showToast("تم حذف الدرس من المكتبة.", "success");
          });
        }

        lEl.lessonsGrid.appendChild(card);
      });
    } catch (err) {
      showToast("تعذر تحميل قائمة الدروس.", "error");
    }
  }

  async function handleSaveLesson() {
    const title = lEl.lessonTitleInput.value.trim();
    const category = lEl.lessonCatInput.value;

    if (!pendingLessonFile) {
      showToast("الرجاء اختيار ملف PDF أو PPTX أولاً.", "error");
      return;
    }

    const finalTitle = title || pendingLessonFile.name.replace(/\.[^/.]+$/, "");
    const ext = pendingLessonFile.name.split(".").pop().toLowerCase();

    try {
      const lessonObj = {
        id: "lesson-" + Date.now(),
        title: finalTitle,
        category,
        fileName: pendingLessonFile.name,
        ext,
        mimeType: pendingLessonFile.type || "application/octet-stream",
        size: pendingLessonFile.size,
        blob: pendingLessonFile,
        createdAt: Date.now()
      };

      await LessonsDB.add(lessonObj);
      pendingLessonFile = null;
      lEl.lessonFileInput.value = "";
      lEl.lessonTitleInput.value = "";
      lEl.lessonFileName.textContent = "لم يتم اختيار ملف بعد";

      showToast(`تم حفظ درس "${finalTitle}" في المكتبة بنجاح!`, "success");
      renderLessons();
    } catch (err) {
      showAlertDialog("تعذر حفظ الملف", "حدث خطأ أثناء حفظ الملف في المتصفح. تأكد من توفر مساحة تخزين كافية.", "❌");
    }
  }

  function openLessonFile(lesson) {
    if (lesson.isBuiltin) {
      if (lesson.ext === "pdf") {
        lEl.viewerTitle.textContent = `📽️ ${lesson.title}`;
        lEl.lessonPdfFrame.src = lesson.url;
        lEl.lessonViewerModal.classList.remove("hidden");
      } else {
        const a = document.createElement("a");
        a.href = lesson.url;
        a.download = lesson.fileName;
        a.click();
      }
      return;
    }

    const url = URL.createObjectURL(lesson.blob);
    if (lesson.ext === "pdf") {
      if (currentViewerUrl) URL.revokeObjectURL(currentViewerUrl);
      currentViewerUrl = url;
      lEl.viewerTitle.textContent = `📽️ ${lesson.title}`;
      lEl.lessonPdfFrame.src = url;
      lEl.lessonViewerModal.classList.remove("hidden");
    } else {
      const a = document.createElement("a");
      a.href = url;
      a.download = lesson.fileName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showToast("تم تجهيز ملف الباوربوينت للفتح على جهازك.", "success");
    }
  }

  function closeLessonViewer() {
    lEl.lessonViewerModal.classList.add("hidden");
    lEl.lessonPdfFrame.src = "";
    if (currentViewerUrl) {
      URL.revokeObjectURL(currentViewerUrl);
      currentViewerUrl = null;
    }
  }

  lEl.btnLessons.addEventListener("click", openLessonsScreen);

  lEl.lessonFileInput.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    pendingLessonFile = file;
    lEl.lessonFileName.textContent = `📎 ${file.name}`;
    if (!lEl.lessonTitleInput.value.trim()) {
      lEl.lessonTitleInput.value = file.name.replace(/\.[^/.]+$/, "");
    }
  });

  lEl.btnSaveLesson.addEventListener("click", handleSaveLesson);
  lEl.btnCloseViewer.addEventListener("click", closeLessonViewer);
  lEl.lessonViewerModal.addEventListener("click", (e) => {
    if (e.target === lEl.lessonViewerModal) closeLessonViewer();
  });
  lEl.btnViewerFullscreen.addEventListener("click", () => {
    const box = lEl.lessonViewerModal.querySelector(".viewer-modal-content");
    if (!document.fullscreenElement) {
      box.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  });
})();