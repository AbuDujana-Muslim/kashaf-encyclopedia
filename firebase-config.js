// firebase-config.js (يعمل بدون إنترنت ويحمّل Firebase فقط عند توفر الاتصال)
export const ADMIN_UID = "qXppHDKz0gbQrMXiaxbLrxl7YiD3";
export const GITHUB_LESSONS_BASE = "./lessons/";

const firebaseConfig = {
  apiKey: "AIzaSyChU4IqQEs3UHPpq9hU4lrvjaDDk6YgmWo",
  authDomain: "kashaf-encyclopedia.firebaseapp.com",
  projectId: "kashaf-encyclopedia",
  storageBucket: "kashaf-encyclopedia.firebasestorage.app",
  messagingSenderId: "638326191143",
  appId: "1:638326191143:web:61721d5d5809b351bbca02"
};

export const DEFAULT_GITHUB_LESSONS = [
  {
    id: "gh-fires",
    title: "فن وعلوم النيران الكشفية",
    description: "أنواع النيران الكشفية وطرق إشعالها واستخداماتها الميدانية.",
    fileName: "fires.pdf",
    pdfUrl: `${GITHUB_LESSONS_BASE}fires.pdf`,
    createdAt: 1735580000001
  },
  {
    id: "gh-signs",
    title: "إشارات تتبع الأثر الكشفية",
    description: "دليل مصوّر لعلامات تتبع الأثر والتوجيه في الرحلات الخلوية.",
    fileName: "signs.pdf",
    pdfUrl: `${GITHUB_LESSONS_BASE}signs.pdf`,
    createdAt: 1735580000002
  },
  {
    id: "gh-samar",
    title: "السمر الكشفي: الأسس والمبادئ",
    description: "مبادئ وأسس تنظيم حفلات السمر الكشفية الهادفة.",
    fileName: "samar.pdf",
    pdfUrl: `${GITHUB_LESSONS_BASE}samar.pdf`,
    createdAt: 1735580000003
  },
  {
    id: "gh-ciphers",
    title: "الشيفرات الكشفية",
    description: "أشهر الشيفرات والرموز السرية المستخدمة في الأنشطة الكشفية.",
    fileName: "ciphers.pdf",
    pdfUrl: `${GITHUB_LESSONS_BASE}ciphers.pdf`,
    createdAt: 1735580000004
  }
];

export function toDirectPdfUrl(input) {
  if (!input) return "";
  const trimmed = String(input).trim();
  if (!trimmed) return "";

  const repoRawPrefix =
    "https://raw.githubusercontent.com/AbuDujana-Muslim/kashaf-encyclopedia/main/lessons/";
  const repoBlobPrefix =
    "https://github.com/AbuDujana-Muslim/kashaf-encyclopedia/blob/main/lessons/";

  if (trimmed.startsWith(repoRawPrefix)) {
    return `./lessons/${trimmed.slice(repoRawPrefix.length)}`;
  }
  if (trimmed.startsWith(repoBlobPrefix)) {
    return `./lessons/${trimmed.slice(repoBlobPrefix.length)}`;
  }
  if (trimmed.includes("github.com") && trimmed.includes("/blob/")) {
    return encodeURI(
      trimmed
        .replace("https://github.com/", "https://raw.githubusercontent.com/")
        .replace("/blob/", "/")
    );
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed.includes(" ") ? encodeURI(trimmed) : trimmed;
  }

  const cleanPath = trimmed.replace(/^\.?\/*/, "").replace(/^lessons\//i, "");
  return `${GITHUB_LESSONS_BASE}${encodeURIComponent(cleanPath)}`;
}

// تحميل Firebase ديناميكياً فقط عند توفر الإنترنت
export async function loadFirebase() {
  if (!navigator.onLine) return null;
  try {
    const [appMod, authMod, fsMod] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js"),
      import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js")
    ]);
    const app = appMod.initializeApp(firebaseConfig);
    return {
      auth: authMod.getAuth(app),
      db: fsMod.getFirestore(app),
      signInWithEmailAndPassword: authMod.signInWithEmailAndPassword,
      signOut: authMod.signOut,
      onAuthStateChanged: authMod.onAuthStateChanged,
      updatePassword: authMod.updatePassword,
      collection: fsMod.collection,
      doc: fsMod.doc,
      getDoc: fsMod.getDoc,
      getDocs: fsMod.getDocs,
      setDoc: fsMod.setDoc,
      deleteDoc: fsMod.deleteDoc
    };
  } catch {
    return null;
  }
}