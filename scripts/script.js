/**
 * Simple Visual Novel Engine Demo
 * - Title screen with Continue / Start New Game
 * - Two demo scenes with a choice
 * - Typing dialogue, click or Space/Enter to advance/skip
 * - Scene change wipe-left transition; portrait mounts after wipe
 * - Optional BGM with mute toggle (top-left)
 * - Choices overlay; affects state
 * - Dev console overlay with jump/inspect hooks
 */

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

/* DOM refs */
const titleScreen = $("#title-screen");
const continueBtn = $("#continue-btn");
const newGameBtn = $("#newgame-btn");
const devToggleBtn = $("#devconsole-toggle");

const gameScreen = $("#game-screen");
const bgImage = $("#bg-image");
const portraitImage = $("#portrait-image");
const wipeOverlay = $("#wipe-overlay");
const bgm = $("#bgm");
const muteBtn = $("#mute-btn");

const dialogueLayer = $("#dialogue-layer");
const nameTag = $("#name-tag");
const dialogueBox = $("#dialogue-box");
const dialogueSpeaker = $("#dialogue-speaker");
const dialogueText = $("#dialogue-text");

const choicesOverlay = $("#choices-overlay");
const choicesContainer = $("#choices-container");
const choicesCancelBtn = $("#choices-cancel");

const devConsole = $("#dev-console");
const devConsoleClose = $("#devconsole-close");
const devSkipToEnd = $("#dev-skip-to-end");
const devState = $("#dev-state");

/* Memory screen DOM refs */
const memoryScreen = $("#memory-screen");
const memoryCanvas = $("#memory-canvas");
const memoryBackBtn = $("#memory-back-btn");
const memoryHintEl = $("#memory-hint");
const memoryDetail = $("#memory-detail");
const memoryDetailClose = $("#memory-detail-close");
const memoryDetailDate = $(".memory-detail-date");
const memoryDetailTags = $(".memory-detail-tags");
const memoryDetailTitle = $(".memory-detail-title");
const memoryDetailSummary = $(".memory-detail-summary");
const memoryDetailAiNote = $(".memory-detail-ainote");
const memoryViewDialogueBtn = $("#memory-view-dialogue");

/* Persistence */
const STORAGE_KEY = "vn_save_v1";
const SETTINGS_KEY = "vn_settings_v1";

/* Engine State */
const Engine = {
  sceneId: null,
  lineIndex: 0,
  typing: false,
  typeSpeed: 25,
  textBuffer: "",
  flags: {}, // choice flags or conditions
  seenScenes: new Set(),
};

function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
    if (typeof s.muted === "boolean") bgm.muted = s.muted;
  } catch {}
  updateMuteIcon();
}
function saveSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({ muted: bgm.muted }));
}

function hasSave() {
  return !!localStorage.getItem(STORAGE_KEY);
}
function saveGame() {
  const payload = {
    sceneId: Engine.sceneId,
    lineIndex: Engine.lineIndex,
    flags: Engine.flags,
    seenScenes: Array.from(Engine.seenScenes),
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}
function loadGame() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    if (!data.sceneId) return false;
    Engine.sceneId = data.sceneId;
    Engine.lineIndex = data.lineIndex || 0;
    Engine.flags = data.flags || {};
    Engine.seenScenes = new Set(data.seenScenes || []);
    return true;
  } catch {
    return false;
  }
}
function clearSave() {
  localStorage.removeItem(STORAGE_KEY);
}

/* Content model */
const Scenes = {
  scene1: {
    id: "scene1",
    bg: "assets/images/bg/bg_home.png",
    portrait: "assets/images/char/char_a.png",
    music: null, // provide an audio path if available, will loop
    lines: [
      { name: "Narrator", text: "A soft breeze greets the morning. Another day, another story waiting to be written." },
      { name: "Alex", text: "Hah... I really should head out before I'm late again." },
      { name: "Alex", text: "Still, I can't shake this feeling—like something is about to change." },
      { name: "Narrator", text: "On the way, a thought lingers. Do you embrace the unknown, or play it safe?" },
      { type: "choice", prompt: "What do you do?", options: [
        { text: "Take a detour through the park", set: { tookPark: true }, next: "scene2" },
        { text: "Stick to the usual route", set: { tookPark: false }, next: "scene2" },
      ]},
    ],
  },
  scene2: {
    id: "scene2",
    bg: "assets/images/bg/bg_classroom.png",
    portrait: "assets/images/char/char_b.png",
    music: null,
    lines: [
      { name: "Narrator", text: "Later that day, the classroom buzzes with quiet anticipation." },
      { name: "Taylor", text: "You're here! I saved you a seat." },
      { name: "Alex", text: "Thanks. By the way... I took a moment to think this morning." },
      { name: "Taylor", text: (state) => state.flags.tookPark
          ? "Through the park again? You and your scenic routes."
          : "Stuck to the plan, huh? Reliable as always." },
      { name: "Narrator", text: "The bell rings. A new chapter begins." },
      { name: "System", text: "Demo complete. Replay from the title screen?", end: true },
    ],
  }
};

/* Title Screen initialization */
function updateTitleScreen() {
  titleScreen.classList.add("active");
  gameScreen.classList.remove("active");
  continueBtn.disabled = !hasSave();
}
function goToTitle() {
  stopBgm();
  hideOverlay(choicesOverlay);
  hideOverlay(devConsole);
  if (memoryScreen) {
    memoryScreen.classList.remove("active");
  }
  titleScreen.classList.add("active");
  gameScreen.classList.remove("active");
  continueBtn.disabled = !hasSave();
}

/* Scene rendering */
async function startNewGame() {
  clearSave();
  Engine.sceneId = "scene1";
  Engine.lineIndex = 0;
  Engine.flags = {};
  Engine.seenScenes = new Set();
  await enterGame();
}
async function continueGame() {
  if (!loadGame()) return;
  await enterGame();
}

async function enterGame() {
  titleScreen.classList.remove("active");
  gameScreen.classList.add("active");
  await showScene(Engine.sceneId, { wipe: true, fromStart: Engine.lineIndex === 0 });
  await playLoopIfAny(Scenes[Engine.sceneId].music);
  renderDevState();
}

function setBackground(src) {
  bgImage.src = src || "";
}
function setPortrait(src) {
  if (src) {
    portraitImage.src = src;
    // prepare for fade-in
    portraitImage.classList.remove("show");
    portraitImage.style.display = "block";
    // allow layout to apply before adding show (opacity transition)
    requestAnimationFrame(() => {
      portraitImage.classList.add("show");
    });
  } else {
    portraitImage.classList.remove("show");
    portraitImage.style.display = "none";
    portraitImage.removeAttribute("src");
  }
}

function stopBgm() {
  bgm.pause();
  bgm.removeAttribute("src");
}

async function playLoopIfAny(src) {
  if (!src) return;
  if (bgm.src.endsWith(src)) {
    bgm.play().catch(() => {});
    return;
  }
  bgm.src = src;
  try { await bgm.play(); } catch {}
}

function updateMuteIcon() {
  muteBtn.textContent = bgm.muted ? "🔈" : "🔇";
}

/* Wipe transition: mount bg immediately, delay portrait until after wipe */
async function wipeTransition() {
  gameScreen.classList.add("wiping");
  await new Promise((res) => {
    const handler = () => { wipeOverlay.removeEventListener("animationend", handler); res(); };
    wipeOverlay.addEventListener("animationend", handler, { once: true });
    // trigger by forcing reflow then adding class is done via parent 'wiping'
  });
  gameScreen.classList.remove("wiping");
}

async function showScene(id, { wipe = true, fromStart = true } = {}) {
  const scene = Scenes[id];
  if (!scene) return;
  Engine.sceneId = id;
  Engine.seenScenes.add(id);
  if (fromStart) Engine.lineIndex = 0;

  // Set bg immediately, hide portrait until wipe is done
  setBackground(scene.bg);
  const portraitSrc = scene.portrait;

  // Begin wipe
  if (wipe) {
    setPortrait(null);
    await nextAnimationFrame(); // ensure DOM applied
    await wipeTransition();
  }

  // Mount portrait after the wipe completes
  setPortrait(portraitSrc);

  // Start BGM if any
  await playLoopIfAny(scene.music);

  // Begin dialogue
  await runDialogueLoop(scene);
}

async function runDialogueLoop(scene) {
  while (Engine.sceneId === scene.id && Engine.lineIndex < scene.lines.length) {
    const entry = scene.lines[Engine.lineIndex];

    // Choice entry
    if (entry && entry.type === "choice") {
      await presentChoice(entry);
      Engine.lineIndex++;
      saveGame();
      continue;
    }

    // End entry (show prompt and return to title)
    if (entry && entry.end) {
      await typeLine(entry.name || null, entry.text);
      await waitForAdvance();
      goToTitle();
      return;
    }

    // Standard line
    const name = entry.name || null;
    const text = typeof entry.text === "function" ? entry.text(Engine) : entry.text;
    await typeLine(name, text);
    await waitForAdvance();

    Engine.lineIndex++;
    saveGame();
  }

  // Scene finished; for demo, go to title
  goToTitle();
}

/* Typing system */
function setNameTag(maybe) {
  // external name tag no longer used; keep hidden
  nameTag.style.display = "none";
}

async function typeLine(name, text) {
  // Speaker inside dialogue box (bold, colored)
  dialogueSpeaker.textContent = name ? String(name) : "";
  dialogueSpeaker.style.display = name ? "block" : "none";

  // Prepare state
  const full = String(text);
  dialogueText.textContent = "";
  dialogueBox.classList.remove("ready");
  Engine.typing = true;

  // Ensure skip-to-full works immediately on first click
  const skipHandler = () => {
    if (Engine.typing) {
      Engine.typing = false;
      dialogueText.textContent = full;
    }
  };
  // Use capture to ensure it runs even if descendants stop propagation
  dialogueBox.addEventListener("click", skipHandler, { capture: true, once: true });

  // Type loop
  const chars = [...full];
  for (let i = 0; i < chars.length; i++) {
    if (!Engine.typing) break;
    dialogueText.textContent += chars[i];
    await delay(Engine.typeSpeed);
  }

  // Finalize
  if (!Engine.typing) {
    dialogueText.textContent = full;
  }
  Engine.typing = false;
  dialogueBox.classList.add("ready");
}

function waitForAdvance() {
  return new Promise((resolve) => {
    const finishTyping = () => {
      // force full text to appear immediately
      Engine.typing = false;
      // dialogueText is filled by typeLine loop on next tick, but ensure here too:
      // no-op here; typeLine checks Engine.typing and sets full text.
    };
    const proceed = () => {
      cleanup();
      resolve();
    };
    const handler = () => {
      if (Engine.typing) {
        finishTyping();
        return;
      }
      proceed();
    };
    const keyHandler = (e) => {
      if (e.code === "Space" || e.code === "Enter") {
        e.preventDefault();
        handler();
      }
    };
    // Attach listeners directly on the dialogue box to guarantee clicks register
    const clickHandler = (e) => {
      if (e.target.closest("#dialogue-box")) {
        handler();
      }
    };
    function cleanup() {
      dialogueBox.removeEventListener("click", clickHandler);
      window.removeEventListener("keydown", keyHandler);
    }
    dialogueBox.addEventListener("click", clickHandler);
    window.addEventListener("keydown", keyHandler);
  });
}

/* Choices */
function presentChoice(entry) {
  return new Promise((resolve) => {
    choicesContainer.innerHTML = "";
    entry.options.forEach((opt, i) => {
      const btn = document.createElement("button");
      btn.className = "choice-btn";
      btn.textContent = opt.text;
      btn.addEventListener("click", () => {
        // apply state mutation
        if (opt.set) Object.assign(Engine.flags, opt.set);
        // go to next scene if specified
        if (opt.next && Scenes[opt.next]) {
          Engine.sceneId = opt.next;
          Engine.lineIndex = 0;
          saveGame();
          hideOverlay(choicesOverlay);
          // Show next scene with wipe
          showScene(opt.next, { wipe: true, fromStart: true }).then(resolve);
          return;
        }
        hideOverlay(choicesOverlay);
        resolve();
      });
      choicesContainer.appendChild(btn);
    });

    choicesCancelBtn.classList.add("hidden"); // not used now, but structured
    showOverlay(choicesOverlay);
  });
}

/* Overlays */
function showOverlay(el) {
  el.classList.remove("hidden");
}
function hideOverlay(el) {
  el.classList.add("hidden");
}

/* Utils */
function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
function nextAnimationFrame() {
  return new Promise((r) => requestAnimationFrame(() => r()));
}
function clamp(value, min, max) {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/* Dev Console */
function toggleDevConsole(show) {
  if (typeof show === "boolean") {
    show ? showOverlay(devConsole) : hideOverlay(devConsole);
  } else {
    devConsole.classList.contains("hidden") ? showOverlay(devConsole) : hideOverlay(devConsole);
  }
  renderDevState();
}
function renderDevState() {
  const snapshot = {
    sceneId: Engine.sceneId,
    lineIndex: Engine.lineIndex,
    flags: Engine.flags,
    seenScenes: Array.from(Engine.seenScenes),
    hasSave: hasSave(),
    muted: bgm.muted,
  };
  devState.textContent = JSON.stringify(snapshot, null, 2);
}

/* Event wiring */
document.addEventListener("DOMContentLoaded", () => {
  loadSettings();
  updateTitleScreen();

  if (hasSave()) continueBtn.removeAttribute("disabled");

  continueBtn.addEventListener("click", continueGame);
  newGameBtn.addEventListener("click", startNewGame);

  const memoryBtn = $("#memory-btn");
  if (memoryBtn && memoryScreen && memoryCanvas) {
    memoryBtn.addEventListener("click", () => {
      enterMemoryScreen();
    });
  }

  if (memoryBackBtn) {
    memoryBackBtn.addEventListener("click", () => {
      stopMemoryExperience();
      goToTitle();
    });
  }
  if (memoryDetailClose) {
    memoryDetailClose.addEventListener("click", () => {
      hideMemoryDetail();
    });
  }
  if (memoryViewDialogueBtn) {
    memoryViewDialogueBtn.addEventListener("click", () => {
      if (currentMemoryNode) {
        jumpToMemoryDialogue(currentMemoryNode);
      }
    });
  }

  muteBtn.addEventListener("click", () => {
    bgm.muted = !bgm.muted;
    updateMuteIcon();
    saveSettings();
  });

  devToggleBtn.addEventListener("click", () => toggleDevConsole());
  devConsoleClose.addEventListener("click", () => toggleDevConsole(false));
  devSkipToEnd.addEventListener("click", () => {
    // Simple demo hook: jump to end line of current scene
    const s = Scenes[Engine.sceneId || "scene1"];
    Engine.sceneId = s.id;
    Engine.lineIndex = s.lines.length - 1;
    saveGame();
    if (!gameScreen.classList.contains("active")) enterGame();
    toggleDevConsole(false);
    renderDevState();
  });

  // Dev console: jump buttons
  $("#dev-console .dev-actions button[data-jump]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.getAttribute("data-jump");
      if (Scenes[target]) {
        Engine.sceneId = target;
        Engine.lineIndex = 0;
        saveGame();
        if (!gameScreen.classList.contains("active")) enterGame();
        else showScene(target, { wipe: true, fromStart: true });
        toggleDevConsole(false);
      }
    });
  });
});

/* Weather Card */
const WEATHER_MAP = {
  0: "晴",
  1: "少云",
  2: "多云",
  3: "阴",
  45: "雾",
  48: "霜雾",
  51: "细雨",
  53: "小雨",
  55: "中雨",
  56: "冻雨（细）",
  57: "冻雨（强）",
  61: "小雨",
  63: "中雨",
  65: "大雨",
  66: "冻雨（小）",
  67: "冻雨（大）",
  71: "小雪",
  73: "中雪",
  75: "大雪",
  77: "霰",
  80: "阵雨（小）",
  81: "阵雨（中）",
  82: "阵雨（大）",
  85: "阵雪（小）",
  86: "阵雪（大）",
  95: "雷暴",
  96: "雷暴伴有小冰雹",
  99: "雷暴伴有大冰雹",
};
function mapWeatherCode(code) {
  return WEATHER_MAP[code] || "未知天气";
}
function weatherEmoji(code) {
  if (code === 0) return "☀️";
  if ([1, 2].includes(code)) return "⛅";
  if (code === 3) return "☁️";
  if ([45, 48].includes(code)) return "🌫️";
  if ([51, 53, 55, 61, 63, 65, 80, 81, 82].includes(code)) return "🌧️";
  if ([66, 67].includes(code)) return "🌧️🧊";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "❄️";
  if ([95, 96, 99].includes(code)) return "⛈️";
  return "🌈";
}
async function fetchJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error("网络错误");
  return res.json();
}
async function lookupCity(name) {
  if (!name) throw new Error("请输入城市名");
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1&language=zh&format=json`;
  const data = await fetchJSON(url);
  const loc = data.results && data.results[0];
  if (!loc) throw new Error("未找到该城市");
  return loc;
}
function setLoading(btn) {
  if (!btn) return;
  btn.disabled = true;
  btn.textContent = "查询中...";
}
function clearLoading(btn) {
  if (!btn) return;
  btn.disabled = false;
  btn.textContent = "查询";
}
function showError(el, msg) {
  if (!el) return;
  el.textContent = msg;
  el.classList.remove("hidden");
}
function clearError(el) {
  if (!el) return;
  el.textContent = "";
  el.classList.add("hidden");
}
function renderWeather(el, data) {
  if (!el) return;
  const { cityName, country, current } = data;
  const code = current.weather_code;
  const desc = mapWeatherCode(code);
  const emoji = weatherEmoji(code);
  const temp = Math.round(current.temperature_2m);
  const wind = Math.round(current.wind_speed_10m);
  el.innerHTML = `
    <div class="wc-main">
      <div class="wc-emoji">${emoji}</div>
      <div>
        <div class="wc-temp">${temp}°C</div>
        <div class="wc-meta">${desc}</div>
      </div>
    </div>
    <div class="wc-meta">${cityName} · ${country} · 风速 ${wind} m/s</div>
  `;
}
async function loadWeatherByCity(name, ctx) {
  const { wcResult, wcError, wcSearchBtn } = ctx;
  clearError(wcError);
  setLoading(wcSearchBtn);
  try {
    const loc = await lookupCity(name);
    const { latitude, longitude, name: cityName, country } = loc;
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,weather_code,wind_speed_10m`;
    const data = await fetchJSON(url);
    renderWeather(wcResult, { cityName, country, latitude, longitude, current: data.current });
  } catch (e) {
    showError(wcError, e.message || "查询失败");
  } finally {
    clearLoading(wcSearchBtn);
  }
}
document.addEventListener("DOMContentLoaded", () => {
  const wcCityInput = $("#wc-city");
  const wcSearchBtn = $("#wc-search-btn");
  const wcResult = $("#wc-result");
  const wcError = $("#wc-error");
  if (!wcCityInput || !wcSearchBtn || !wcResult || !wcError) return;
  wcSearchBtn.addEventListener("click", () => {
    const name = wcCityInput.value.trim();
    loadWeatherByCity(name, { wcResult, wcError, wcSearchBtn });
  });
  wcCityInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") wcSearchBtn.click();
  });
});

/* Memory Galaxy: data model */
const MEMORY_NODES = [
  {
    id: "mem_scene1_morning",
    date: "2026-01-01",
    label: "A soft morning promise",
    summary: "A quiet morning where you felt something in your life was about to change.",
    emotion: "melancholy",
    type: "daily",
    intensity: 0.7,
    t: 0.15,
    dialogueRef: { sceneId: "scene1", lineIndex: 2 },
    aiNote:
      "That morning you did not have all the answers, but you allowed yourself to notice that something inside was开始想要改变."
  },
  {
    id: "mem_scene1_choice",
    date: "2026-01-02",
    label: "Choosing a path",
    summary: "You wondered whether to take the detour through the park or stay on the usual route.",
    emotion: "growth",
    type: "milestone",
    intensity: 1.0,
    t: 0.35,
    dialogueRef: { sceneId: "scene1", lineIndex: 3 },
    aiNote:
      "You did not rush to give the 'right' answer. You paused, hesitated, and quietly asked yourself what you really wanted."
  },
  {
    id: "mem_scene2_classroom",
    date: "2026-01-03",
    label: "A saved seat",
    summary: "Someone saved you a seat, and for a moment, you felt seen.",
    emotion: "warm",
    type: "daily",
    intensity: 0.8,
    t: 0.65,
    dialogueRef: { sceneId: "scene2", lineIndex: 1 },
    aiNote:
      "That simple gesture did not solve everything, but it reminded you that there are places in this world where你被预留了位置."
  },
  {
    id: "mem_scene2_new_chapter",
    date: "2026-01-04",
    label: "A new chapter begins",
    summary: "The bell rang, and you stepped into a new chapter of your story.",
    emotion: "growth",
    type: "milestone",
    intensity: 0.9,
    t: 0.85,
    dialogueRef: { sceneId: "scene2", lineIndex: 4 },
    aiNote:
      "Nothing magical happened in that second, but you still chose to keep walking. Sometimes, this is already a very brave kind of beginning."
  }
];

const EMOTION_META = {
  melancholy: { label: "Melancholy · Reflection", color: "#4A6AFF" },
  warm: { label: "Warmth · Healing", color: "#FFC875" },
  release: { label: "Release", color: "#FF6A6A" },
  growth: { label: "Growth · Hope", color: "#B28CFF" }
};

const MEMORY_HINTS = [
  "Scroll or swipe to wander through your memory galaxy.",
  "Tap a breathing star to revisit that moment.",
  "You do not have to visit every memory today; just stay with the one that calls to you."
];

let memoryExperience = null;
let currentMemoryNode = null;

function getEmotionLabel(emotion) {
  const meta = EMOTION_META[emotion];
  return meta ? meta.label : "";
}
function getRandomMemoryHint() {
  if (!MEMORY_HINTS.length) return "";
  const idx = Math.floor(Math.random() * MEMORY_HINTS.length);
  return MEMORY_HINTS[idx];
}
function setMemoryHint(text) {
  if (!memoryHintEl) return;
  memoryHintEl.textContent = text || "";
}
function formatMemoryTags(node) {
  const pieces = [];
  if (node.date) pieces.push(node.date);
  if (node.emotion) {
    const label = getEmotionLabel(node.emotion);
    if (label) pieces.push(label);
  }
  if (node.type === "milestone") {
    pieces.push("Milestone");
  }
  return pieces.join(" · ");
}
function showMemoryDetail(node) {
  if (!node || !memoryDetail) return;
  currentMemoryNode = node;
  if (memoryDetailDate) memoryDetailDate.textContent = node.date || "";
  if (memoryDetailTags) memoryDetailTags.textContent = formatMemoryTags(node);
  if (memoryDetailTitle) memoryDetailTitle.textContent = node.label || "";
  if (memoryDetailSummary) memoryDetailSummary.textContent = node.summary || "";
  if (memoryDetailAiNote) memoryDetailAiNote.textContent = node.aiNote || "";
  memoryDetail.classList.remove("hidden");
}
function hideMemoryDetail() {
  if (!memoryDetail) return;
  memoryDetail.classList.add("hidden");
}
async function jumpToMemoryDialogue(node) {
  if (!node || !node.dialogueRef) return;
  const ref = node.dialogueRef;
  if (!Scenes[ref.sceneId]) return;
  Engine.sceneId = ref.sceneId;
  Engine.lineIndex = typeof ref.lineIndex === "number" ? ref.lineIndex : 0;
  saveGame();
  hideMemoryDetail();
  stopMemoryExperience();
  if (memoryScreen) {
    memoryScreen.classList.remove("active");
  }
  await enterGame();
}
function enterMemoryScreen() {
  if (!memoryScreen || !memoryCanvas) return;
  titleScreen.classList.remove("active");
  gameScreen.classList.remove("active");
  memoryScreen.classList.add("active");
  if (!window.THREE) {
    setMemoryHint("Your browser does not support the 3D view, but your memories are still safe here.");
    return;
  }
  if (!memoryExperience) {
    memoryExperience = new MemoryExperience(memoryCanvas, MEMORY_NODES);
  }
  setMemoryHint(getRandomMemoryHint());
  memoryExperience.start();
}
function stopMemoryExperience() {
  if (memoryExperience) {
    memoryExperience.stop();
  }
}

/* Memory Galaxy: curve + renderer */
function memoryCurvePosition(t) {
  const amplitudeX = 4;
  const amplitudeY = 1.5;
  const lengthZ = 40;
  const x = Math.sin(t * Math.PI * 2) * amplitudeX;
  const y = Math.sin(t * Math.PI * 4) * amplitudeY * 0.35;
  const z = -t * lengthZ;
  return new THREE.Vector3(x, y, z);
}

class MemoryExperience {
  constructor(canvas, nodes) {
    this.canvas = canvas;
    this.nodes = nodes || [];
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      60,
      canvas.clientWidth / canvas.clientHeight,
      0.1,
      200
    );
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true
    });
    this.renderer.setPixelRatio(window.devicePixelRatio || 1);
    this.renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    this.clock = new THREE.Clock();

    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();
    this.tCamera = 0.3;
    this.tMin = 0;
    this.tMax = 1;
    this.running = false;

    this.nodeMeshes = [];
    this.hoveredNode = null;

    this._onResize = this.handleResize.bind(this);
    this._onPointerMove = this.handlePointerMove.bind(this);
    this._onClick = this.handleClick.bind(this);
    this._onWheel = this.handleWheel.bind(this);
    this._onTouchStart = this.handleTouchStart.bind(this);
    this._onTouchMove = this.handleTouchMove.bind(this);
    this.touchLastY = null;

    this.setupScene();
    this.handleResize();
  }

  setupScene() {
    this.scene.background = new THREE.Color(0x020617);
    this.scene.fog = new THREE.FogExp2(0x020617, 0.045);

    const ambient = new THREE.AmbientLight(0xffffff, 0.5);
    this.scene.add(ambient);
    const dir = new THREE.DirectionalLight(0xffffff, 0.5);
    dir.position.set(5, 10, 8);
    this.scene.add(dir);

    this.createBackgroundStars();
    this.createPath();
    this.createMemoryNodes();
  }

  createBackgroundStars() {
    const starCount = 1200;
    const positions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const i3 = i * 3;
      positions[i3] = (Math.random() - 0.5) * 40;
      positions[i3 + 1] = (Math.random() - 0.5) * 30;
      positions[i3 + 2] = -Math.random() * 60 - 5;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color: 0x38bdf8,
      size: 0.08,
      transparent: true,
      opacity: 0.6
    });
    const stars = new THREE.Points(geometry, material);
    stars.name = "BackgroundStars";
    this.scene.add(stars);

    const dustCount = 600;
    const dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      const i3 = i * 3;
      dustPositions[i3] = (Math.random() - 0.5) * 20;
      dustPositions[i3 + 1] = (Math.random() - 0.5) * 12;
      dustPositions[i3 + 2] = -Math.random() * 30 - 4;
    }
    const dustGeometry = new THREE.BufferGeometry();
    dustGeometry.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
    const dustMaterial = new THREE.PointsMaterial({
      color: 0x4c1d95,
      size: 0.12,
      transparent: true,
      opacity: 0.45
    });
    const dust = new THREE.Points(dustGeometry, dustMaterial);
    dust.name = "NearDust";
    this.scene.add(dust);
  }

  createPath() {
    const segments = 200;
    const points = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      points.push(memoryCurvePosition(t));
    }
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const coreMaterial = new THREE.LineBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.8
    });
    this.pathLine = new THREE.Line(geometry, coreMaterial);
    this.scene.add(this.pathLine);

    const haloGeometry = geometry.clone();
    const haloMaterial = new THREE.LineBasicMaterial({
      color: 0x1d4ed8,
      transparent: true,
      opacity: 0.25
    });
    this.pathHalo = new THREE.Line(haloGeometry, haloMaterial);
    this.pathHalo.scale.setScalar(1.03);
    this.scene.add(this.pathHalo);
  }

  createMemoryNodes() {
    const baseGeometry = new THREE.SphereGeometry(0.25, 24, 24);
    this.nodes.forEach((node) => {
      const position = memoryCurvePosition(node.t);
      const meta = EMOTION_META[node.emotion] || {
        color: "#e5e7eb"
      };
      const material = new THREE.MeshBasicMaterial({
        color: new THREE.Color(meta.color),
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      });
      const mesh = new THREE.Mesh(baseGeometry, material);
      mesh.position.copy(position);
      const baseScale = 0.7 + (node.intensity || 0.6);
      mesh.scale.setScalar(baseScale);
      mesh.userData.node = node;
      mesh.userData.baseScale = baseScale;

      if (node.type === "milestone") {
        const ringGeometry = new THREE.RingGeometry(0.45, 0.7, 48);
        const ringMaterial = new THREE.MeshBasicMaterial({
          color: new THREE.Color(meta.color),
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.4,
          depthWrite: false,
          blending: THREE.AdditiveBlending
        });
        const ring = new THREE.Mesh(ringGeometry, ringMaterial);
        ring.position.copy(position);
        ring.rotation.x = Math.PI / 2.5;
        this.scene.add(ring);
        mesh.userData.ring = ring;
      }

      this.scene.add(mesh);
      this.nodeMeshes.push(mesh);
    });
  }

  handleResize() {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (width === 0 || height === 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  start() {
    if (this.running) return;
    this.running = true;
    window.addEventListener("resize", this._onResize);
    this.canvas.addEventListener("pointermove", this._onPointerMove);
    this.canvas.addEventListener("click", this._onClick);
    this.canvas.addEventListener("wheel", this._onWheel, { passive: true });
    this.canvas.addEventListener("touchstart", this._onTouchStart, { passive: false });
    this.canvas.addEventListener("touchmove", this._onTouchMove, { passive: false });
    this.clock.start();
    this.animate();
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    window.removeEventListener("resize", this._onResize);
    this.canvas.removeEventListener("pointermove", this._onPointerMove);
    this.canvas.removeEventListener("click", this._onClick);
    this.canvas.removeEventListener("wheel", this._onWheel);
    this.canvas.removeEventListener("touchstart", this._onTouchStart);
    this.canvas.removeEventListener("touchmove", this._onTouchMove);
  }

  handlePointerMove(e) {
    const rect = this.canvas.getBoundingClientRect();
    this.mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.mouse, this.camera);
    const hits = this.raycaster.intersectObjects(this.nodeMeshes, false);
    const hit = hits.length ? hits[0].object : null;
    if (hit !== this.hoveredNode) {
      this.hoveredNode = hit;
      if (this.hoveredNode && this.hoveredNode.userData && this.hoveredNode.userData.node) {
        const node = this.hoveredNode.userData.node;
        const emotionLabel = getEmotionLabel(node.emotion);
        const base = node.label || "";
        const suffix = emotionLabel ? " · " + emotionLabel : "";
        setMemoryHint(base + suffix);
      } else {
        setMemoryHint(getRandomMemoryHint());
      }
    }
  }

  handleClick() {
    if (!this.hoveredNode || !this.hoveredNode.userData || !this.hoveredNode.userData.node) return;
    const node = this.hoveredNode.userData.node;
    this.tCamera = clamp(node.t, this.tMin, this.tMax);
    showMemoryDetail(node);
  }

  handleWheel(e) {
    const delta = e.deltaY || e.wheelDelta || 0;
    const factor = 0.0008;
    this.tCamera = clamp(this.tCamera + delta * factor, this.tMin, this.tMax);
  }

  handleTouchStart(e) {
    if (!e.touches || !e.touches.length) return;
    this.touchLastY = e.touches[0].clientY;
  }

  handleTouchMove(e) {
    if (!e.touches || !e.touches.length || this.touchLastY == null) return;
    const y = e.touches[0].clientY;
    const deltaY = y - this.touchLastY;
    this.touchLastY = y;
    const factor = 0.005;
    this.tCamera = clamp(this.tCamera + deltaY * factor, this.tMin, this.tMax);
    e.preventDefault();
  }

  updateCamera(time) {
    const base = memoryCurvePosition(this.tCamera);
    const ahead = memoryCurvePosition(clamp(this.tCamera + 0.03, this.tMin, this.tMax));
    const wobbleX = 0.4 * Math.sin(time * 0.12);
    const wobbleY = 0.25 * Math.sin(time * 0.18);
    const lift = 1.6 + wobbleY;
    this.camera.position.set(base.x + wobbleX, base.y + lift, base.z + 7);
    this.camera.lookAt(ahead);
  }

  animate() {
    if (!this.running) return;
    requestAnimationFrame(() => this.animate());

    const t = this.clock.getElapsedTime();

    const stars = this.scene.getObjectByName("BackgroundStars");
    if (stars) {
      stars.rotation.y = t * 0.02;
    }
    const dust = this.scene.getObjectByName("NearDust");
    if (dust) {
      dust.rotation.y = t * 0.03;
      dust.position.y = Math.sin(t * 0.12) * 0.6;
    }

    this.nodeMeshes.forEach((mesh) => {
      const node = mesh.userData.node || {};
      const baseScale = mesh.userData.baseScale || 1;
      const pulse = 1 + 0.05 * Math.sin(t * 0.7 + (node.t || 0) * 8);
      let scale = baseScale * pulse;
      if (this.hoveredNode === mesh) {
        scale *= 1.2;
      }
      mesh.scale.setScalar(scale);
      if (mesh.userData.ring) {
        mesh.userData.ring.rotation.z = t * 0.04;
      }
    });

    if (this.pathLine && this.pathLine.material && this.pathLine.material.opacity != null) {
      const baseOpacity = 0.8;
      this.pathLine.material.opacity = baseOpacity + 0.08 * Math.sin(t * 0.6);
    }
    if (this.pathHalo && this.pathHalo.material && this.pathHalo.material.opacity != null) {
      const baseOpacityHalo = 0.25;
      this.pathHalo.material.opacity = baseOpacityHalo + 0.05 * Math.sin(t * 0.9);
    }

    this.updateCamera(t);
    this.renderer.render(this.scene, this.camera);
  }
}