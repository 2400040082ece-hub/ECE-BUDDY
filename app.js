// ============================================================
// ECE BUDDY — app.js
// Replace YOUR_* placeholders with your real credentials.
// ============================================================

// ── CONFIGURATION ────────────────────────────────────────────
const GEMINI_API_KEY = "AIzaSyDIW1Zn7onIMzeH2aRDsQS4grL_bVcqYAI";   // ← paste your Gemini key here
const GEMINI_MODEL   = "gemini-1.5-flash";        // free & fast


const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDHRKq8dAekmDqGT620TGtTGv4uYcnwD8M",
  authDomain: "ece-buddy.firebaseapp.com",
  databaseURL: "https://ece-buddy-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "ece-buddy",
  storageBucket: "ece-buddy.firebasestorage.app",
  messagingSenderId: "78957884935",
  appId: "1:78957884935:web:01247166d37c70e8d41ca2",
  measurementId: "G-69B0GNM17E"
};

// ── TEXTBOOK SYSTEM PROMPT ───────────────────────────────────
const SYSTEM_PROMPT = (subject) => subject === "Ask Anything"
  ? `You are ECE Buddy, an expert AI professor covering all branches of Electronics and Communication Engineering.
The student has not specified a subject — automatically detect the relevant ECE topic from their question and answer it.

Always:
1. Start your answer with a one-line subject tag, e.g.: 📌 *Topic: Digital Electronics — Flip-Flops*
2. Provide clear, step-by-step explanations using standard ECE textbooks (Morris Mano, Sedra & Smith, Hayt & Buck, Haykin, Oppenheim, Patterson & Hennessy, Mazidi).
3. Use LaTeX for ALL mathematical expressions (inline: $...$, display: $$...$$).
4. Use markdown: headers, bold key terms, code blocks, tables where helpful.
5. Cite the relevant textbook/chapter when applicable.
6. If the question is not ECE-related, politely say so and guide the student to an ECE topic.`
  : `You are an expert ECE professor specialising in ${subject}.
Answer every question using concepts, methods and examples from standard ECE textbooks:
- Digital Logic & Computer Design — Morris Mano
- Microelectronic Circuits — Sedra & Smith
- Engineering Electromagnetics — Hayt & Buck
- Communication Systems — Haykin
- Computer Organisation & Architecture — Patterson & Hennessy
- Mazidi 8051 Microcontroller
- Signals & Systems — Oppenheim & Schafer

Rules:
1. Provide clear, step-by-step explanations.
2. Use LaTeX for ALL mathematical expressions (inline: $...$, display: $$...$$).
3. Use markdown: headers, bold key terms, code blocks, tables where helpful.
4. Cite the relevant textbook/chapter when applicable.
5. If a derivation is involved, show every intermediate step.
6. Be thorough yet concise — a good ECE student should fully understand your answer.`;

// ── FIREBASE INIT ─────────────────────────────────────────────
let db, auth, storage, currentUser;
try {
  firebase.initializeApp(FIREBASE_CONFIG);
  storage = firebase.storage();
  auth = firebase.auth();
  // Enable offline persistence
  db.enablePersistence({ synchronizeTabs: true }).catch(() => { });
} catch (e) 
{
   console.warn("Firebase init failed:", e.message); 
}

// ── STATE ────────────────────────────────────────────────────
let activeSubject = null;
let currentSessionId = null;
let sessions = {};   // { id: { subject, title, messages[] } }
let notes = [];
let isGenerating = false;
let recognition = null;
let darkMode = true;

// ── DOM REFS ─────────────────────────────────────────────────
const authOverlay = document.getElementById("auth-overlay");
const appEl = document.getElementById("app");
const googleLoginBtn = document.getElementById("google-login-btn");
const logoutBtn = document.getElementById("logout-btn");
const userAvatar = document.getElementById("user-avatar");
const userNameEl = document.getElementById("user-name");
const subjectBtns = document.querySelectorAll(".subject-btn");
const historyList = document.getElementById("history-list");
const currentLabel = document.getElementById("current-subject-label");
const welcomeScreen = document.getElementById("welcome-screen");
const chatArea = document.getElementById("chat-area");
const msgContainer = document.getElementById("messages-container");
const msgInput = document.getElementById("message-input");
const sendBtn = document.getElementById("send-btn");
const micBtn = document.getElementById("mic-btn");
const clearBtn = document.getElementById("clear-chat-btn");
const exportBtn = document.getElementById("export-pdf-btn");
const themeToggle = document.getElementById("theme-toggle");
const themeIconDark = document.getElementById("theme-icon-dark");
const themeIconLight = document.getElementById("theme-icon-light");
const notesFab = document.getElementById("notes-fab");
const notesPanel = document.getElementById("notes-panel");
const notesList = document.getElementById("notes-list");
const notesCount = document.getElementById("notes-count");
const closeNotesBtn = document.getElementById("close-notes-btn");
const hamburger = document.getElementById("hamburger");
const sidebar = document.getElementById("sidebar");
const newChatBtn = document.getElementById("new-chat-btn");

// ── SIDEBAR OVERLAY (mobile) ──────────────────────────────────
const overlay = document.createElement("div");
overlay.className = "sidebar-overlay";
document.body.appendChild(overlay);
overlay.addEventListener("click", closeSidebar);
hamburger.addEventListener("click", () => { sidebar.classList.toggle("open"); overlay.classList.toggle("show"); });
function closeSidebar() { sidebar.classList.remove("open"); overlay.classList.remove("show"); }

// ── THEME ─────────────────────────────────────────────────────
themeToggle.addEventListener("click", () => {
  darkMode = !darkMode;
  document.documentElement.setAttribute("data-theme", darkMode ? "dark" : "light");
  themeIconDark.classList.toggle("hidden", !darkMode);
  themeIconLight.classList.toggle("hidden", darkMode);
});

// ── AUTH ──────────────────────────────────────────────────────
googleLoginBtn.addEventListener("click", async () => {
  try {
    const provider = new firebase.auth.GoogleAuthProvider();
    await auth.signInWithPopup(provider);
  } catch (e) {
    // Demo mode without Firebase
    showAppDemo();
  }
});

logoutBtn.addEventListener("click", async () => {
  try { await auth.signOut(); } catch { }
  resetApp();
  authOverlay.classList.remove("hidden");
  appEl.classList.add("hidden");
});

function showAppDemo() {
  currentUser = { uid: "demo", displayName: "ECE Student", photoURL: "" };
  authOverlay.classList.add("hidden");
  appEl.classList.remove("hidden");
  userNameEl.textContent = "ECE Student";
  userAvatar.src = "https://ui-avatars.com/api/?name=ECE+Student&background=7c6af7&color=fff&size=64";
  loadLocalData();
}

if (auth) {
  auth.onAuthStateChanged(user => {
    if (user) {
      currentUser = user;
      authOverlay.classList.add("hidden");
      appEl.classList.remove("hidden");
      userNameEl.textContent = user.displayName || "User";
      userAvatar.src = user.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(user.displayName || "U")}&background=7c6af7&color=fff&size=64`;
      loadFirestoreData();
    } else {
      authOverlay.classList.remove("hidden");
      appEl.classList.add("hidden");
    }
  });
}

function resetApp() {
  activeSubject = null; currentSessionId = null;
  sessions = {}; notes = [];
  subjectBtns.forEach(b => b.classList.remove("active"));
  historyList.innerHTML = '<div class="history-empty">No previous chats yet.</div>';
  msgContainer.innerHTML = "";
  welcomeScreen.classList.remove("hidden");
  chatArea.classList.add("hidden");
  currentLabel.textContent = "Select a Subject";
  updateNotesCount();
}

// ── DATA LOAD / SAVE ─────────────────────────────────────────
async function loadFirestoreData() {
  if (!db || !currentUser) return loadLocalData();
  try {
    const sessSnap = await db.collection("users").doc(currentUser.uid).collection("sessions").orderBy("updatedAt", "desc").limit(30).get();
    sessions = {};
    sessSnap.forEach(d => { sessions[d.id] = d.data(); });
    const notesSnap = await db.collection("users").doc(currentUser.uid).collection("notes").orderBy("createdAt", "desc").get();
    notes = notesSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderHistory(); updateNotesCount();
  } catch (e) { loadLocalData(); }
}

function loadLocalData() {
  try {
    sessions = JSON.parse(localStorage.getItem("ecebuddy_sessions") || "{}");
    notes = JSON.parse(localStorage.getItem("ecebuddy_notes") || "[]");
    renderHistory(); updateNotesCount();
  } catch { }
}

async function saveSession(sess) {
  const key = currentUser ? currentUser.uid : "demo";
  try {
    if (db && currentUser && currentUser.uid !== "demo") {
      await db.collection("users").doc(key).collection("sessions").doc(sess.id).set(sess);
    } else {
      sessions[sess.id] = sess;
      localStorage.setItem("ecebuddy_sessions", JSON.stringify(sessions));
    }
  } catch { sessions[sess.id] = sess; localStorage.setItem("ecebuddy_sessions", JSON.stringify(sessions)); }
}

async function deleteSession(id) {
  delete sessions[id];
  try {
    if (db && currentUser && currentUser.uid !== "demo")
      await db.collection("users").doc(currentUser.uid).collection("sessions").doc(id).delete();
    else localStorage.setItem("ecebuddy_sessions", JSON.stringify(sessions));
  } catch { localStorage.setItem("ecebuddy_sessions", JSON.stringify(sessions)); }
  if (currentSessionId === id) { currentSessionId = null; showWelcome(); }
  renderHistory();
}

async function saveNote(note) {
  notes.unshift(note);
  try {
    if (db && currentUser && currentUser.uid !== "demo")
      await db.collection("users").doc(currentUser.uid).collection("notes").add(note);
    else localStorage.setItem("ecebuddy_notes", JSON.stringify(notes));
  } catch { localStorage.setItem("ecebuddy_notes", JSON.stringify(notes)); }
  updateNotesCount(); renderNotes();
}

async function deleteNote(idx) {
  notes.splice(idx, 1);
  try {
    if (db && currentUser && currentUser.uid !== "demo") {
      const snap = await db.collection("users").doc(currentUser.uid).collection("notes").orderBy("createdAt", "desc").get();
      if (snap.docs[idx]) await snap.docs[idx].ref.delete();
    } else localStorage.setItem("ecebuddy_notes", JSON.stringify(notes));
  } catch { localStorage.setItem("ecebuddy_notes", JSON.stringify(notes)); }
  updateNotesCount(); renderNotes();
}

// ── SUBJECT SELECT ────────────────────────────────────────────
subjectBtns.forEach(btn => {
  btn.addEventListener("click", () => {
    selectSubject(btn.dataset.subject);
    closeSidebar();
  });
});

function selectSubject(subject) {
  activeSubject = subject;
  subjectBtns.forEach(b => b.classList.toggle("active", b.dataset.subject === subject));
  currentLabel.textContent = subject;
  newSession(subject);
}

newChatBtn.addEventListener("click", () => {
  if (activeSubject) newSession(activeSubject);
  else { showWelcome(); subjectBtns.forEach(b => b.classList.remove("active")); currentLabel.textContent = "Select a Subject"; }
  closeSidebar();
});

function newSession(subject) {
  // Remove any empty sessions before creating a new one
  Object.keys(sessions).forEach(id => {
    if (!sessions[id].messages || sessions[id].messages.length === 0) {
      delete sessions[id];
    }
  });
  const id = Date.now().toString();
  sessions[id] = { id, subject, title: subject, messages: [], updatedAt: Date.now() };
  currentSessionId = id;
  msgContainer.innerHTML = "";
  welcomeScreen.classList.add("hidden");
  chatArea.classList.remove("hidden");
  renderHistory();
}

function showWelcome() {
  welcomeScreen.classList.remove("hidden");
  chatArea.classList.add("hidden");
  msgContainer.innerHTML = "";
  currentSessionId = null;
}

// ── HISTORY ───────────────────────────────────────────────────
function renderHistory() {
  const sorted = Object.values(sessions)
    .filter(s => s.messages && s.messages.length > 0)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  if (!sorted.length) { historyList.innerHTML = '<div class="history-empty">No previous chats yet.</div>'; return; }
  historyList.innerHTML = sorted.map(s => `
    <button class="history-item${s.id === currentSessionId ? " active" : ""}" data-id="${s.id}">
      <span class="history-item-text">${s.subject === "Ask Anything" ? "🤖" : "💬"} ${escHtml(s.title)}</span>
      <span class="history-item-del" data-del="${s.id}" title="Delete">✕</span>
    </button>`).join("");
  historyList.querySelectorAll(".history-item").forEach(el => {
    el.addEventListener("click", e => {
      if (e.target.dataset.del) { deleteSession(e.target.dataset.del); return; }
      loadSession(el.dataset.id); closeSidebar();
    });
  });
}

function loadSession(id) {
  if (!sessions[id]) return;
  const sess = sessions[id];
  currentSessionId = id;
  activeSubject = sess.subject;
  currentLabel.textContent = sess.subject;
  subjectBtns.forEach(b => b.classList.toggle("active", b.dataset.subject === sess.subject));
  msgContainer.innerHTML = "";
  welcomeScreen.classList.add("hidden");
  chatArea.classList.remove("hidden");
  sess.messages.forEach(m => appendMessageDOM(m.role, m.content, false));
  scrollBottom();
  renderHistory();
  renderMath();
}

// ── SEND MESSAGE ──────────────────────────────────────────────
sendBtn.addEventListener("click", sendMessage);
msgInput.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); } });

msgInput.addEventListener("input", () => {
  msgInput.style.height = "auto";
  msgInput.style.height = Math.min(msgInput.scrollHeight, 160) + "px";
});

async function sendMessage() {
  const text = msgInput.value.trim();
  if (!text || isGenerating) return;

  // Auto-start Ask Anything session if no subject selected
  if (!activeSubject) {
    selectSubject("Ask Anything");
  }

  msgInput.value = ""; msgInput.style.height = "auto";
  isGenerating = true; sendBtn.disabled = true;

  const sess = sessions[currentSessionId];
  sess.messages.push({ role: "user", content: text });
  // Set title from first user message
  if (sess.messages.length === 1) {
    sess.title = text.slice(0, 48) + (text.length > 48 ? "…" : "");
  }
  sess.updatedAt = Date.now();

  appendMessageDOM("user", text);
  const typingEl = appendTyping();
  scrollBottom();

  try {
    const reply = await callGemini(sess.messages, activeSubject);
    typingEl.remove();
    sess.messages.push({ role: "assistant", content: reply });
    appendMessageDOM("assistant", reply);
    saveSession(sess);
    renderHistory();
  } catch (err) {
    typingEl.remove();
    const msg = err.message || "";
    let errMsg;
    if (msg.includes("api-key") || msg.includes("401")) {
      errMsg = `⚠️ **API Key Invalid**\n\nAdd a valid Gemini API key in \`app.js\` line 7.\n\n---\n\n${getDemoResponse(activeSubject, text)}`;
    } else if (msg.includes("429") || msg.includes("quota") || msg.includes("RESOURCE_EXHAUSTED")) {
      errMsg = `⚠️ **Quota Exceeded**\n\nYour Gemini free tier quota is exhausted. Options:\n- Enable billing at [console.cloud.google.com](https://console.cloud.google.com)\n- Get a new API key at [aistudio.google.com](https://aistudio.google.com/apikey)\n\n---\n\n${getDemoResponse(activeSubject, text)}`;
    } else {
      errMsg = `⚠️ **Error:** ${msg}`;
    }
    sess.messages.push({ role: "assistant", content: errMsg });
    appendMessageDOM("assistant", errMsg);
    saveSession(sess);
    renderHistory();
  }

  isGenerating = false; sendBtn.disabled = false;
  scrollBottom();
  renderMath();
}

// ── GEMINI API ────────────────────────────────────────────────
async function callGemini(messages, subject) {
  // Demo mode: no real API key set
  if (!GEMINI_API_KEY || GEMINI_API_KEY === "YOUR_GEMINI_API_KEY") {
    await new Promise(r => setTimeout(r, 1200)); // simulate delay
    return getDemoResponse(subject, messages[messages.length - 1]?.content || "");
  }

  // Build Gemini contents array (user/model alternating)
  const contents = messages.map(m => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }]
  }));

  const body = {
    system_instruction: { parts: [{ text: SYSTEM_PROMPT(subject) }] },
    contents,
    generationConfig: { maxOutputTokens: 4096, temperature: 0.7 }
  };

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    console.error("Gemini API error:", err);
    throw new Error(err.error?.message || `HTTP ${res.status} — Check your Gemini API key and ensure 'Generative Language API' is enabled in Google Cloud Console.`);
  }
  const data = await res.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text || "";
}

// ── DEMO RESPONSES (no API key needed) ───────────────────────
function getDemoResponse(subject, question) {
  const q = (question || "").toLowerCase();
  const demos = {
    "Digital Electronics": [
      { k: ["k-map", "karnaugh"], r: `## K-Map Simplification\n\n**Reference:** Morris Mano, *Digital Logic & Computer Design*, Chapter 3\n\nA **Karnaugh Map (K-map)** is a graphical method to simplify Boolean expressions.\n\n### Steps:\n1. Draw a 2×2 (2-variable) or 4×4 (4-variable) grid\n2. Fill cells with output values (0 or 1)\n3. Group adjacent 1s in powers of 2 (1, 2, 4, 8)\n4. Write the simplified expression for each group\n\n### Example (2-variable):\n| AB | 00 | 01 | 11 | 10 |\n|---|---|---|---|---|\n| F  |  0 |  1 |  1 |  0 |\n\nGrouping the two 1s: $F = A'B + AB' = A \\oplus B$\n\n> The key rule: larger groups → fewer literals → simpler expression.` },
      { k: ["flip flop", "flipflop", "ff"], r: `## Flip-Flops\n\n**Reference:** Morris Mano, Chapter 6\n\nA **flip-flop** is a bistable sequential circuit — it stores **1 bit** of information.\n\n### Types:\n| Type | Description |\n|---|---|\n| **SR** | Set-Reset, basic latch |\n| **D** | Data/Delay, output follows input |\n| **JK** | Universal, no invalid state |\n| **T** | Toggle, changes state on clock |\n\n### D Flip-Flop Truth Table:\n| CLK | D | Q(next) |\n|---|---|---|\n| ↑ | 0 | 0 |\n| ↑ | 1 | 1 |\n\n**Characteristic equation:** $Q_{n+1} = D$` }
    ],
    "Signals & Systems": [
      { k: ["fourier"], r: `## Fourier Transform\n\n**Reference:** Oppenheim & Schafer, Chapter 4\n\nThe **Fourier Transform** converts a time-domain signal to its frequency-domain representation.\n\n### Definition:\n$$X(f) = \\int_{-\\infty}^{\\infty} x(t)\\, e^{-j2\\pi ft}\\, dt$$\n\n### Inverse Fourier Transform:\n$$x(t) = \\int_{-\\infty}^{\\infty} X(f)\\, e^{j2\\pi ft}\\, df$$\n\n### Key Properties:\n| Property | Time Domain | Frequency Domain |\n|---|---|---|\n| Linearity | $ax(t)+by(t)$ | $aX(f)+bY(f)$ |\n| Time Shift | $x(t-t_0)$ | $X(f)e^{-j2\\pi ft_0}$ |\n| Convolution | $x(t)*h(t)$ | $X(f)\\cdot H(f)$ |` },
      { k: ["laplace"], r: `## Laplace Transform\n\n**Reference:** Oppenheim & Schafer, Chapter 9\n\n$$X(s) = \\int_0^{\\infty} x(t)e^{-st}\\,dt$$\n\nUsed for **system analysis** — converts differential equations to algebraic equations.\n\n### Common Pairs:\n| $x(t)$ | $X(s)$ |\n|---|---|\n| $u(t)$ | $\\frac{1}{s}$ |\n| $e^{-at}u(t)$ | $\\frac{1}{s+a}$ |\n| $\\delta(t)$ | $1$ |` }
    ],
    "Control Systems": [
      { k: ["pid", "controller"], r: `## PID Controller\n\n**Reference:** Ogata, *Modern Control Engineering*\n\nA **PID controller** computes the error between desired and actual output and applies correction.\n\n### Transfer Function:\n$$G_c(s) = K_p + \\frac{K_i}{s} + K_d s$$\n\n| Term | Effect |\n|---|---|\n| **P** (Proportional) | Reduces steady-state error |\n| **I** (Integral) | Eliminates steady-state error |\n| **D** (Derivative) | Reduces overshoot, improves stability |` },
      { k: ["bode", "nyquist", "stability"], r: `## Stability Analysis\n\n**Reference:** Ogata, Chapter 8\n\n### Routh-Hurwitz Criterion:\nA system is **stable** if all elements in the first column of the Routh array are **positive**.\n\n### Bode Plot:\n- **Gain Margin (GM):** $GM = -20\\log|G(j\\omega_{pc})|$ dB\n- **Phase Margin (PM):** $PM = 180° + \\angle G(j\\omega_{gc})$\n\n> PM > 45° and GM > 6 dB → Good stability margin` }
    ],
    "Analog Electronics": [
      { k: ["op-amp", "opamp", "operational"], r: `## Op-Amp Fundamentals\n\n**Reference:** Sedra & Smith, Chapter 2\n\nAn **Operational Amplifier** is a high-gain differential amplifier.\n\n### Ideal Op-Amp Properties:\n- Input impedance: $Z_{in} = \\infty$\n- Output impedance: $Z_{out} = 0$\n- Open-loop gain: $A_{OL} = \\infty$\n- Bandwidth: $\\infty$\n\n### Inverting Amplifier:\n$$V_{out} = -\\frac{R_f}{R_1} V_{in}$$\n\n### Non-Inverting Amplifier:\n$$V_{out} = \\left(1 + \\frac{R_f}{R_1}\\right) V_{in}$$` }
    ],
    "VLSI Design": [
      { k: ["cmos", "mosfet"], r: `## CMOS Technology\n\n**Reference:** Rabaey, *Digital Integrated Circuits*\n\n**CMOS** uses complementary pairs of PMOS and NMOS transistors.\n\n### NMOS vs PMOS:\n| Property | NMOS | PMOS |\n|---|---|---|\n| Carrier | Electrons | Holes |\n| ON when | $V_{GS} > V_{th}$ | $V_{GS} < V_{th}$ |\n| Speed | Faster | Slower |\n\n### CMOS Inverter:\n- Input HIGH → NMOS ON, PMOS OFF → Output LOW\n- Input LOW → NMOS OFF, PMOS ON → Output HIGH\n- **Static power dissipation = 0** (ideal)` }
    ]
  };

  const subjectDemos = demos[subject];
  if (subjectDemos) {
    for (const demo of subjectDemos) {
      if (demo.k.some(kw => q.includes(kw))) return demo.r;
    }
  }

  // Ask Anything — try all subjects
  if (subject === "Ask Anything") {
    for (const subDemos of Object.values(demos)) {
      for (const demo of subDemos) {
        if (demo.k.some(kw => q.includes(kw))) return demo.r;
      }
    }
  }

  return `## Demo Mode Response\n\n> ⚡ **ECE Buddy is running in demo mode** — add your Gemini API key in \`app.js\` for full AI-powered answers.\n\nYou asked about: **"${question.slice(0, 80)}"**${subject !== "Ask Anything" ? ` in **${subject}**` : ""}.\n\nThis is a placeholder response. With a real Gemini API key, you will get:\n- Step-by-step derivations\n- Textbook-referenced explanations\n- LaTeX-rendered equations\n- Detailed examples\n\n**Get your FREE Gemini API key at:** [aistudio.google.com](https://aistudio.google.com/apikey)`;
}

// ── DOM HELPERS ───────────────────────────────────────────────
function appendMessageDOM(role, content, animate = true) {
  const isAI = role === "assistant";
  const div = document.createElement("div");
  div.className = `message ${isAI ? "ai" : "user"}${animate ? " animate" : ""}`;
  div.innerHTML = `
    <div class="message-avatar">${isAI ? "⚡" : "👤"}</div>
    <div>
      <div class="message-bubble">${isAI ? renderMarkdown(content) : escHtml(content)}</div>
      ${isAI ? `
      <div class="message-actions">
        <button class="msg-action-btn copy-btn" title="Copy">
          <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg> Copy
        </button>
        <button class="msg-action-btn save-note-btn" title="Save Note">
          <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg> Save Note
        </button>
      </div>` : ""}
    </div>`;

  if (isAI) {
    div.querySelector(".copy-btn").addEventListener("click", () => {
      navigator.clipboard.writeText(content).then(() => showToast("Copied!"));
    });
    div.querySelector(".save-note-btn").addEventListener("click", () => {
      saveNote({ content: content.slice(0, 800), subject: activeSubject, createdAt: Date.now() });
      showToast("Note saved!");
    });
  }
  msgContainer.appendChild(div);
  return div;
}

function appendTyping() {
  const div = document.createElement("div");
  div.className = "message ai";
  div.innerHTML = `
    <div class="message-avatar">⚡</div>
    <div><div class="message-bubble">
      <div class="typing-indicator">
        <div class="typing-dot"></div><div class="typing-dot"></div><div class="typing-dot"></div>
      </div>
    </div></div>`;
  msgContainer.appendChild(div);
  return div;
}

function renderMarkdown(text) {
  if (typeof marked !== "undefined") {
    marked.setOptions({ breaks: true, gfm: true });
    return marked.parse(text);
  }
  return escHtml(text).replace(/\n/g, "<br>");
}

function renderMath() {
  if (typeof renderMathInElement !== "undefined") {
    renderMathInElement(msgContainer, {
      delimiters: [
        { left: "$$", right: "$$", display: true },
        { left: "$", right: "$", display: false },
        { left: "\\[", right: "\\]", display: true },
        { left: "\\(", right: "\\)", display: false }
      ],
      throwOnError: false
    });
  }
}

function scrollBottom() {
  chatArea.scrollTop = chatArea.scrollHeight;
}

function escHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// ── CLEAR CHAT ────────────────────────────────────────────────
clearBtn.addEventListener("click", () => {
  if (!currentSessionId) return;
  if (!confirm("Clear this chat?")) return;
  sessions[currentSessionId].messages = [];
  msgContainer.innerHTML = "";
  saveSession(sessions[currentSessionId]);
});

// ── EXPORT PDF ────────────────────────────────────────────────
exportBtn.addEventListener("click", () => {
  if (!currentSessionId || !sessions[currentSessionId]?.messages?.length) {
    alert("No chat to export."); return;
  }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const sess = sessions[currentSessionId];
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text("ECE Buddy — " + sess.subject, 15, 20);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text("Exported: " + new Date().toLocaleString(), 15, 28);
  let y = 38;
  sess.messages.forEach(m => {
    if (y > 270) { doc.addPage(); y = 15; }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(m.role === "user" ? [60, 60, 200] : [80, 180, 80]);
    doc.text(m.role === "user" ? "You:" : "ECE Buddy:", 15, y);
    y += 6;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(40, 40, 40);
    const plain = m.content.replace(/[#*`_~\[\]]/g, "").trim();
    const lines = doc.splitTextToSize(plain, 180);
    lines.forEach(line => {
      if (y > 280) { doc.addPage(); y = 15; }
      doc.text(line, 15, y); y += 5;
    });
    y += 4;
  });
  doc.save
  
  (`ECE_Buddy_${sess.subject.replace(/\s+/g, "_")}_${Date.now()}.pdf`);
});

// ── NOTES ─────────────────────────────────────────────────────
notesFab.addEventListener("click", () => {
  notesPanel.classList.toggle("hidden");
  renderNotes();
});
closeNotesBtn.addEventListener("click", () => notesPanel.classList.add("hidden"));

function renderNotes() {
  if (!notes.length) { notesList.innerHTML = '<p style="color:var(--text-muted);font-size:0.85rem;padding:8px">No notes saved yet.</p>'; return; }
  notesList.innerHTML = notes.map((n, i) => `
    <div class="note-item">
      <div class="note-meta">📌 ${n.subject || "General"} · ${new Date(n.createdAt).toLocaleDateString()}</div>
      <div class="note-content">${escHtml((n.content || "").slice(0, 400))}</div>
      <button class="note-del" data-idx="${i}">🗑 Delete</button>
    </div>`).join("");
  notesList.querySelectorAll(".note-del").forEach(btn => {
    btn.addEventListener("click", () => deleteNote(+btn.dataset.idx));
  });
}

function updateNotesCount() {
  notesCount.textContent = notes.length;
}

// ── VOICE INPUT ───────────────────────────────────────────────
if ("webkitSpeechRecognition" in window || "SpeechRecognition" in window) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  recognition = new SR();
  recognition.lang = "en-US";
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  micBtn.addEventListener("click", () => {
    if (micBtn.classList.contains("recording")) {
      recognition.stop();
    } else {
      recognition.start();
      micBtn.classList.add("recording");
      showToast("🎤 Listening…");
    }
  });

  recognition.addEventListener("result", e => {
    const transcript = e.results[0][0].transcript;
    msgInput.value = transcript;
    msgInput.dispatchEvent(new Event("input"));
    micBtn.classList.remove("recording");
  });

  recognition.addEventListener("end", () => micBtn.classList.remove("recording"));
  recognition.addEventListener("error", () => { micBtn.classList.remove("recording"); showToast("Voice error. Try again."); });
} else {
  micBtn.style.display = "none";
}

// ── TOAST NOTIFICATION ────────────────────────────────────────
function showToast(msg) {
  const t = document.createElement("div");
  t.style.cssText = `
    position:fixed;bottom:88px;right:24px;z-index:9999;
    background:var(--bg-secondary);border:1px solid var(--border);
    color:var(--text-primary);padding:10px 18px;border-radius:10px;
    font-size:0.85rem;box-shadow:var(--shadow);
    animation:fadeUp 0.3s ease;`;
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}

// ── INIT ──────────────────────────────────────────────────────
// Always show the "Continue without login" button
const demoBtn = document.createElement("button");
demoBtn.textContent = "Continue without login";
demoBtn.className = "google-btn";
demoBtn.style.marginTop = "10px";
demoBtn.style.background = "transparent";
demoBtn.style.border = "1px solid var(--border)";
demoBtn.style.color = "var(--text-secondary)";
demoBtn.addEventListener("click", showAppDemo);
document.querySelector(".auth-card").appendChild(demoBtn);
