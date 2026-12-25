// Adjust the campaign start date here. Dates are compared at local midnight.
const START_DATE = "2026-11-27";
const CAMPAIGN_LENGTH = 1825;
const STORAGE_KEY = "leon-s-kennedy-skill-tree-v1";
const PUBLIC_SEED_URL = "./skill-tree.json";
// Change this password to whatever you want and save it on your phone & iPad.
const EDITOR_PASSWORD = "RPD-LEON-2026";

const TIERS = ["rookie", "agent", "dso"];
const DEFAULT_NODE_WIDTH = 142;
const DEFAULT_NODE_HEIGHT = 215;
const MIN_NODE_WIDTH = 100;
const MAX_NODE_WIDTH = 340;
const MIN_NODE_HEIGHT = 150;
const MAX_NODE_HEIGHT = 480;
const SVG_NS = "http://www.w3.org/2000/svg";

let isEditorMode = false;
document.body.classList.toggle("editor-mode", isEditorMode);

let state = loadLocalState();
let connectMode = false;
let selectedNodeId = null;
let fullscreenTier = null;
let noticeTimer;

const dayCount = document.querySelector("#day-count");
const daysLeft = document.querySelector("#days-left");
const unlockedCount = document.querySelector("#unlocked-count");
const liveTimer = document.querySelector("#live-timer");
const modeToggle = document.querySelector("#mode-toggle");
const notice = document.querySelector("#notice");
const connectButton = document.querySelector("#connect-mode");
const tierSections = new Map(
  [...document.querySelectorAll(".tier")].map((section) => [section.dataset.tier, section])
);
const tierCanvases = new Map(
  [...document.querySelectorAll(".tier-canvas")].map((canvas) => [canvas.dataset.tier, canvas])
);

function getCampaignEndDate() {
  const [year, month, day] = START_DATE.split("-").map(Number);
  const start = new Date(year, month - 1, day);
  return new Date(start.getTime() + CAMPAIGN_LENGTH * 86400000);
}

function localDateAtMidnight(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function updateDayCounter() {
  const [year, month, day] = START_DATE.split("-").map(Number);
  const start = new Date(year, month - 1, day);
  const today = localDateAtMidnight(new Date());
  const elapsedDays = Math.floor((today - start) / 86400000);
  const currentDay = Math.min(CAMPAIGN_LENGTH, Math.max(1, elapsedDays + 1));
  const remaining = Math.max(0, CAMPAIGN_LENGTH - currentDay);
  dayCount.textContent = `DAY ${currentDay.toLocaleString("en-US")} / ${CAMPAIGN_LENGTH.toLocaleString("en-US")}`;
  daysLeft.textContent = `${remaining.toLocaleString("en-US")} DAYS LEFT UNTIL LEON S. KENNEDY`;
}

function updateLiveTimer() {
  if (!liveTimer) return;
  const diffMs = Math.max(0, getCampaignEndDate().getTime() - Date.now());
  const totalTenths = Math.floor(diffMs / 100);
  const tenths = totalTenths % 10;
  const totalSeconds = Math.floor(totalTenths / 10);
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutes = totalMinutes % 60;
  const totalHours = Math.floor(totalMinutes / 60);
  const hours = totalHours % 24;
  const days = Math.floor(totalHours / 24);
  const pad = (n) => String(n).padStart(2, "0");
  liveTimer.textContent = `${days.toLocaleString("en-US")}D ${pad(hours)}H ${pad(minutes)}M ${pad(seconds)}.${tenths}S`;
}

function updateUnlockedCount() {
  if (!unlockedCount) return;
  const total = state.nodes.length;
  const unlocked = state.nodes.filter((n) => !n.locked).length;
  unlockedCount.textContent = `${unlocked} / ${total}`;
}

function loadLocalState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return { nodes: [], connections: [], zoom: { rookie: 1, agent: 1, dso: 1 } };
    return normalizeState(JSON.parse(saved));
  } catch (error) {
    console.error("Could not load the saved skill tree.", error);
    return { nodes: [], connections: [], zoom: { rookie: 1, agent: 1, dso: 1 } };
  }
}

async function loadPublicSeedIfNeeded() {
  try {
    const res = await fetch(PUBLIC_SEED_URL, { cache: "no-store" });
    if (!res.ok) return;
    const seed = normalizeState(await res.json());
    if (!isEditorMode || state.nodes.length === 0) {
      state = seed;
      render();
    }
  } catch (_) {
    // No published skill-tree.json yet.
  }
}

function normalizeState(value) {
  if (!value || !Array.isArray(value.nodes) || !Array.isArray(value.connections)) {
    throw new Error("The saved data has an invalid structure.");
  }
  const nodes = [];
  const ids = new Set();
  for (const raw of value.nodes) {
    if (!raw || typeof raw.id !== "string" || ids.has(raw.id) || !TIERS.includes(raw.tier)) {
      throw new Error("A node is missing a unique ID or valid tier.");
    }
    ids.add(raw.id);
    nodes.push({
      id: raw.id,
      tier: raw.tier,
      x: finiteNumber(raw.x, 28),
      y: finiteNumber(raw.y, 26),
      width: clamp(finiteNumber(raw.width, DEFAULT_NODE_WIDTH), MIN_NODE_WIDTH, MAX_NODE_WIDTH),
      height: clamp(finiteNumber(raw.height, DEFAULT_NODE_HEIGHT), MIN_NODE_HEIGHT, MAX_NODE_HEIGHT),
      title: safeString(raw.title, 120),
      image: safeImage(raw.image),
      lockedImage: safeImage(raw.lockedImage),
      locked: Boolean(raw.locked)
    });
  }
  const connections = [];
  const edgeKeys = new Set();
  for (const edge of value.connections) {
    if (!edge || !ids.has(edge.from) || !ids.has(edge.to) || edge.from === edge.to) continue;
    const [from, to] = [edge.from, edge.to].sort();
    const key = `${from}:${to}`;
    if (!edgeKeys.has(key)) {
      edgeKeys.add(key);
      connections.push({ from: edge.from, to: edge.to });
    }
  }
  const zoom = { rookie: 1, agent: 1, dso: 1 };
  if (value.zoom && typeof value.zoom === "object") {
    for (const tier of TIERS) {
      const z = Number(value.zoom[tier]);
      if (Number.isFinite(z)) zoom[tier] = clamp(z, 0.5, 1.6);
    }
  }
  return { nodes, connections, zoom };
}

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function finiteNumber(value, fallback) {
  return Number.isFinite(value) ? Math.max(0, value) : fallback;
}

function safeString(value, maxLength) {
  return typeof value === "string" ? value.slice(0, maxLength) : "";
}

function safeImage(value) {
  if (typeof value !== "string" || value.length > 4_000_000) return "";
  if (/^(https?:|data:image\/(?:png|jpeg|gif|webp);base64,)/i.test(value)) return value;
  return "";
}

function saveState() {
  if (!isEditorMode) return false;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (error) {
    console.error("Could not save the skill tree to local storage.", error);
    showNotice("Save failed. Export your JSON or use smaller images.");
    return false;
  }
}

function showNotice(message) {
  notice.textContent = message;
  notice.classList.add("visible");
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => notice.classList.remove("visible"), 2600);
}

function ensureTierControls() {
  for (const tier of TIERS) {
    const section = tierSections.get(tier);
    const heading = section?.querySelector(".tier-heading");
    const canvas = tierCanvases.get(tier);
    if (!heading || !canvas) continue;

    if (!heading.querySelector(".tier-controls")) {
      const controls = document.createElement("div");
      controls.className = "tier-controls";

      const zoomOut = makeButton("-", "tier-mini-btn");
      zoomOut.title = "Zoom out";
      zoomOut.addEventListener("click", () => setTierZoom(tier, (state.zoom[tier] || 1) - 0.1));

      const zoomLabel = document.createElement("span");
      zoomLabel.className = "tier-zoom-label";
      zoomLabel.style.cssText = "font:700 10px/1 monospace;min-width:38px;text-align:center;";

      const zoomIn = makeButton("+", "tier-mini-btn");
      zoomIn.title = "Zoom in";
      zoomIn.addEventListener("click", () => setTierZoom(tier, (state.zoom[tier] || 1) + 0.1));

      const fullBtn = makeButton("Fullscreen", "tier-mini-btn tier-fullscreen-btn");
      fullBtn.addEventListener("click", () => toggleFullscreen(tier));

      controls.append(zoomOut, zoomLabel, zoomIn, fullBtn);
      heading.append(controls);
    }

    if (!canvas.querySelector(".tier-stage")) {
      const stage = document.createElement("div");
      stage.className = "tier-stage";
      const svg = canvas.querySelector(".connections");
      const empty = canvas.querySelector(".empty-message");
      if (svg) stage.append(svg);
      if (empty) stage.append(empty);
      canvas.append(stage);
    }
  }
}

function setTierZoom(tier, nextZoom) {
  state.zoom[tier] = Number(clamp(nextZoom, 0.5, 1.6).toFixed(2));
  if (isEditorMode) saveState();
  render();
}

function toggleFullscreen(tier) {
  fullscreenTier = fullscreenTier === tier ? null : tier;
  render();
  if (fullscreenTier) {
    showNotice("Fullscreen tier active. Tap Exit or press Esc.");
  }
}

function render() {
  ensureTierControls();
  document.body.classList.toggle("editor-mode", isEditorMode);
  modeToggle.textContent = isEditorMode ? "MODE: EDITOR" : "MODE: VIEWER";
  updateUnlockedCount();

  for (const tier of TIERS) {
    const section = tierSections.get(tier);
    const canvas = tierCanvases.get(tier);
    const stage = canvas.querySelector(".tier-stage");
    const nodes = state.nodes.filter((node) => node.tier === tier);
    const zoom = state.zoom[tier] || 1;

    section.classList.toggle("is-fullscreen", fullscreenTier === tier);
    section.style.setProperty("--zoom", String(zoom));
    const fullBtn = section.querySelector(".tier-fullscreen-btn");
    if (fullBtn) fullBtn.textContent = fullscreenTier === tier ? "Exit" : "Fullscreen";
    const zoomLabel = section.querySelector(".tier-zoom-label");
    if (zoomLabel) zoomLabel.textContent = `${Math.round(zoom * 100)}%`;

    stage.querySelectorAll(".move-node").forEach((node) => node.remove());
    canvas.classList.toggle("has-nodes", nodes.length > 0);
    canvas.classList.toggle("connect-active", isEditorMode && connectMode);

    const extent = Math.max(
      canvas.parentElement.clientWidth / zoom,
      ...nodes.map((node) => node.x + (node.width || DEFAULT_NODE_WIDTH) + 45),
      0
    );
    canvas.style.setProperty("--canvas-width", `${extent}px`);
    stage.style.width = `${extent}px`;

    renderConnections(tier, stage, nodes);
    for (const node of nodes) stage.append(createNodeElement(node));
  }
  if (connectButton) {
    connectButton.setAttribute("aria-pressed", String(connectMode));
    connectButton.textContent = `Connect Mode: ${connectMode ? "On" : "Off"}`;
  }
  updateConnectHint();
}

function renderConnections(tier, stage, nodes) {
  const svg = stage.querySelector(".connections");
  svg.replaceChildren();
  svg.setAttribute("viewBox", `0 0 ${stage.clientWidth} ${stage.clientHeight}`);
  const defs = document.createElementNS(SVG_NS, "defs");
  const marker = document.createElementNS(SVG_NS, "marker");
  marker.setAttribute("id", `arrow-${tier}`);
  marker.setAttribute("viewBox", "0 0 10 10");
  marker.setAttribute("refX", "9");
  marker.setAttribute("refY", "5");
  marker.setAttribute("markerWidth", "6");
  marker.setAttribute("markerHeight", "6");
  marker.setAttribute("orient", "auto-start-reverse");
  const tip = document.createElementNS(SVG_NS, "path");
  tip.setAttribute("d", "M 0 0 L 10 5 L 0 10 z");
  tip.setAttribute("fill", "var(--accent)");
  marker.append(tip);
  defs.append(marker);
  svg.append(defs);

  const byId = new Map(nodes.map((n) => [n.id, n]));
  for (const edge of state.connections) {
    const from = byId.get(edge.from);
    const to = byId.get(edge.to);
    if (!from || !to) continue;
    const fw = from.width || DEFAULT_NODE_WIDTH;
    const fh = from.height || DEFAULT_NODE_HEIGHT;
    const tw = to.width || DEFAULT_NODE_WIDTH;
    const th = to.height || DEFAULT_NODE_HEIGHT;

    const line = document.createElementNS(SVG_NS, "line");
    line.classList.add("connection-line");
    line.setAttribute("x1", String(from.x + fw / 2));
    line.setAttribute("y1", String(from.y + fh / 2));
    line.setAttribute("x2", String(to.x + tw / 2));
    line.setAttribute("y2", String(to.y + th / 2));
    line.setAttribute("marker-end", `url(#arrow-${tier})`);
    if (isEditorMode) {
      line.setAttribute("role", "button");
      line.setAttribute("tabindex", "0");
      line.setAttribute("aria-label", "Remove connection");
      const removeEdge = (event) => {
        event.stopPropagation();
        state.connections = state.connections.filter((item) => item !== edge);
        saveState();
        render();
        showNotice("Connection removed.");
      };
      line.addEventListener("click", removeEdge);
      line.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") removeEdge(event);
      });
    }
    svg.append(line);
  }
}

function attachImageUploader(card, node, field, label, buttonClass) {
  const fileInput = document.createElement("input");
  fileInput.className = "node-image-input";
  fileInput.type = "file";
  fileInput.accept = "image/png,image/jpeg,image/gif,image/webp";
  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type)) {
      showNotice("Choose a PNG, JPG, GIF, or WebP image.");
      fileInput.value = "";
      return;
    }
    if (file.size > 2_500_000) {
      showNotice("Choose an image smaller than 2.5 MB.");
      fileInput.value = "";
      return;
    }
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      node[field] = safeImage(reader.result);
      saveState();
      render();
    });
    reader.readAsDataURL(file);
  });
  card.append(fileInput);

  const btn = makeButton(label, buttonClass);
  btn.addEventListener("click", () => fileInput.click());
  return btn;
}

function promptImageUrl(node, field, promptLabel) {
  const current = node[field] || "";
  const url = window.prompt(promptLabel, current.startsWith("data:") ? "" : current);
  if (url === null) return;
  const trimmed = url.trim();
  if (trimmed && !/^(https?:\/\/|\/|\.\/|\.\.\/)/i.test(trimmed)) {
    showNotice("Use an http(s) URL or a relative image path.");
    return;
  }
  node[field] = safeImage(trimmed);
  saveState();
  render();
}

function createNodeElement(node) {
  const card = document.createElement("article");
  card.className = "move-node";
  card.classList.toggle("is-locked", node.locked);
  card.classList.toggle("is-selected", selectedNodeId === node.id);
  card.dataset.nodeId = node.id;
  card.style.left = `${node.x}px`;
  card.style.top = `${node.y}px`;
  card.style.width = `${node.width || DEFAULT_NODE_WIDTH}px`;
  card.style.minHeight = `${node.height || DEFAULT_NODE_HEIGHT}px`;

  const topline = document.createElement("div");
  topline.className = "node-topline";
  topline.innerHTML = `<span class="node-serial">SKILL // ${String(state.nodes.indexOf(node) + 1).padStart(2, "0")}</span><span class="drag-grip" aria-hidden="true">⠿</span>`;
  card.append(topline);

  const activeSrc = node.locked ? (node.lockedImage || node.image) : node.image;
  const portrait = document.createElement("div");
  portrait.className = `portrait-wrap${activeSrc ? " has-image" : ""}`;
  const image = document.createElement("img");
  image.alt = node.title ? `${node.title} image` : "Move image";
  image.hidden = !activeSrc;
  if (activeSrc) image.src = activeSrc;
  image.addEventListener("error", () => {
    image.hidden = true;
    portrait.classList.remove("has-image");
  });
  const empty = document.createElement("div");
  empty.className = "portrait-empty";
  empty.innerHTML = "<strong>＋</strong>ADD IMAGE";
  portrait.append(image, empty);
  card.append(portrait);

  if (isEditorMode) {
    const imageActions = document.createElement("div");
    imageActions.className = "node-image-actions";
    const uploadUnlocked = attachImageUploader(card, node, "image", "Upload", "node-mini-button");
    const urlUnlocked = makeButton("URL", "node-mini-button");
    urlUnlocked.addEventListener("click", () => promptImageUrl(node, "image", "Unlocked image URL:"));

    const uploadLocked = attachImageUploader(card, node, "lockedImage", "Lock Img", "node-mini-button");
    const urlLocked = makeButton("Lock URL", "node-mini-button");
    urlLocked.addEventListener("click", () => promptImageUrl(node, "lockedImage", "Locked image URL:"));

    imageActions.append(uploadUnlocked, urlUnlocked, uploadLocked, urlLocked);
    card.append(imageActions);
  }

  const title = document.createElement("div");
  title.className = "node-title";
  title.contentEditable = isEditorMode ? "true" : "false";
  title.setAttribute("aria-label", "Move name");
  title.textContent = node.title;
  if (isEditorMode) {
    title.addEventListener("input", () => {
      node.title = safeString(title.textContent, 120);
      saveState();
    });
    title.addEventListener("blur", () => {
      node.title = safeString(title.textContent, 120);
      saveState();
    });
  }
  card.append(title);

  const lockBigButton = makeButton(node.locked ? "UNLOCK" : "LOCK", "node-lock-big");
  lockBigButton.setAttribute("aria-pressed", String(node.locked));
  if (isEditorMode) {
    lockBigButton.addEventListener("click", () => {
      node.locked = !node.locked;
      saveState();
      render();
    });
  }
  card.append(lockBigButton);

  if (isEditorMode) {
    const creatorActions = document.createElement("div");
    creatorActions.className = "node-creator-actions";
    const deleteButton = makeButton("Delete", "node-mini-button delete-node");
    deleteButton.addEventListener("click", () => {
      state.nodes = state.nodes.filter((item) => item.id !== node.id);
      state.connections = state.connections.filter((edge) => edge.from !== node.id && edge.to !== node.id);
      if (selectedNodeId === node.id) selectedNodeId = null;
      saveState();
      render();
    });
    creatorActions.append(deleteButton);
    card.append(creatorActions);

    const resizeHandle = document.createElement("div");
    resizeHandle.className = "node-resize-handle";
    resizeHandle.textContent = "↘";
    resizeHandle.title = "Drag to resize card";
    resizeHandle.addEventListener("pointerdown", (event) => {
      event.stopPropagation();
      const zoom = state.zoom[node.tier] || 1;
      const startX = event.clientX;
      const startY = event.clientY;
      const startW = node.width || DEFAULT_NODE_WIDTH;
      const startH = node.height || DEFAULT_NODE_HEIGHT;
      resizeHandle.setPointerCapture(event.pointerId);

      const onMove = (moveEvent) => {
        node.width = clamp(startW + (moveEvent.clientX - startX) / zoom, MIN_NODE_WIDTH, MAX_NODE_WIDTH);
        node.height = clamp(startH + (moveEvent.clientY - startY) / zoom, MIN_NODE_HEIGHT, MAX_NODE_HEIGHT);
        card.style.width = `${node.width}px`;
        card.style.minHeight = `${node.height}px`;
        const stage = tierCanvases.get(node.tier).querySelector(".tier-stage");
        renderConnections(node.tier, stage, state.nodes.filter((n) => n.tier === node.tier));
      };
      const onDone = () => {
        resizeHandle.removeEventListener("pointermove", onMove);
        resizeHandle.removeEventListener("pointerup", onDone);
        resizeHandle.removeEventListener("pointercancel", onDone);
        saveState();
        render();
      };
      resizeHandle.addEventListener("pointermove", onMove);
      resizeHandle.addEventListener("pointerup", onDone, { once: true });
      resizeHandle.addEventListener("pointercancel", onDone, { once: true });
    });
    card.append(resizeHandle);

    card.addEventListener("click", (event) => {
      if (!connectMode || event.target.closest("button, input, [contenteditable=true], .node-resize-handle")) return;
      selectForConnection(node);
    });

    card.addEventListener("pointerdown", (event) => {
      if (connectMode || event.button !== 0 || event.target.closest("button, input, [contenteditable=true], .node-resize-handle")) return;
      const canvas = tierCanvases.get(node.tier);
      const stage = canvas.querySelector(".tier-stage");
      const zoom = state.zoom[node.tier] || 1;
      const startX = event.clientX;
      const startY = event.clientY;
      const originX = node.x;
      const originY = node.y;
      card.setPointerCapture(event.pointerId);

      const move = (moveEvent) => {
        node.x = Math.max(0, originX + (moveEvent.clientX - startX) / zoom);
        node.y = Math.max(0, originY + (moveEvent.clientY - startY) / zoom);
        card.style.left = `${node.x}px`;
        card.style.top = `${node.y}px`;
        renderConnections(node.tier, stage, state.nodes.filter((n) => n.tier === node.tier));
      };
      const finish = () => {
        card.removeEventListener("pointermove", move);
        card.removeEventListener("pointerup", finish);
        card.removeEventListener("pointercancel", finish);
        saveState();
        render();
      };
      card.addEventListener("pointermove", move);
      card.addEventListener("pointerup", finish, { once: true });
      card.addEventListener("pointercancel", finish, { once: true });
    });
  }

  return card;
}

function makeButton(label, className) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = label;
  return button;
}

function selectForConnection(node) {
  if (!selectedNodeId) {
    selectedNodeId = node.id;
    render();
    showNotice("Select a second move in this tier to connect.");
    return;
  }
  if (selectedNodeId === node.id) {
    selectedNodeId = null;
    render();
    return;
  }
  const first = state.nodes.find((item) => item.id === selectedNodeId);
  if (!first || first.tier !== node.tier) {
    selectedNodeId = node.id;
    render();
    showNotice("Connections can only join moves in the same tier.");
    return;
  }
  const exists = state.connections.some((edge) =>
    (edge.from === first.id && edge.to === node.id) || (edge.from === node.id && edge.to === first.id)
  );
  if (exists) {
    showNotice("Those moves are already connected.");
  } else {
    state.connections.push({ from: first.id, to: node.id });
    saveState();
    showNotice("Moves connected. Click a line to remove it.");
  }
  selectedNodeId = null;
  render();
}

function updateConnectHint() {
  const existing = document.querySelector(".connect-hint");
  if (existing) existing.remove();
  if (!isEditorMode || !connectMode) return;
  const hint = document.createElement("div");
  hint.className = "connect-hint";
  hint.textContent = selectedNodeId ? "Select a second move in this tier." : "Select two moves to connect. Click a line to remove it.";
  document.body.append(hint);
}

modeToggle.addEventListener("click", () => {
  if (isEditorMode) {
    isEditorMode = false;
    connectMode = false;
    selectedNodeId = null;
    render();
    showNotice("Switched to Viewer mode.");
    return;
  }
  const attempt = window.prompt("Enter Editor password:");
  if (attempt === null) return;
  if (attempt === EDITOR_PASSWORD) {
    isEditorMode = true;
    render();
    showNotice("Editor mode unlocked.");
  } else {
    showNotice("Incorrect password.");
  }
});

document.querySelector("#add-node").addEventListener("click", () => {
  if (!isEditorMode) return;
  const tier = document.querySelector("#new-node-tier").value;
  const nodesInTier = state.nodes.filter((node) => node.tier === tier);
  const offset = (nodesInTier.length % 5) * 20;
  const node = {
    id: crypto.randomUUID ? crypto.randomUUID() : `node-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    tier,
    x: 24 + Math.floor(nodesInTier.length / 5) * 165 + offset,
    y: 20 + offset,
    width: window.innerWidth <= 700 ? 124 : DEFAULT_NODE_WIDTH,
    height: DEFAULT_NODE_HEIGHT,
    title: "",
    image: "",
    lockedImage: "",
    locked: false
  };
  state.nodes.push(node);
  saveState();
  render();
  showNotice("Move node added.");
});

connectButton.addEventListener("click", () => {
  if (!isEditorMode) return;
  connectMode = !connectMode;
  selectedNodeId = null;
  render();
});

document.querySelector("#export-json").addEventListener("click", () => {
  if (!isEditorMode) return;
  const blob = new Blob([JSON.stringify({ version: 1, ...state }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "skill-tree.json";
  anchor.click();
  URL.revokeObjectURL(url);
  showNotice("Exported as skill-tree.json — upload it to GitHub!");
});

const importFile = document.querySelector("#import-file");
document.querySelector("#import-json").addEventListener("click", () => {
  if (isEditorMode) importFile.click();
});
importFile.addEventListener("change", async () => {
  if (!isEditorMode) return;
  const file = importFile.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const imported = normalizeState(parsed);
    if (!window.confirm(`Import ${imported.nodes.length} move(s) and replace the current skill tree?`)) return;
    state = imported;
    selectedNodeId = null;
    saveState();
    render();
    showNotice("Skill tree imported.");
  } catch (error) {
    console.error("Could not import skill tree JSON.", error);
    showNotice(`Import failed: ${error.message}`);
  } finally {
    importFile.value = "";
  }
});

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && fullscreenTier) {
    fullscreenTier = null;
    render();
  }
});
window.addEventListener("resize", render);

updateDayCounter();
updateLiveTimer();
setInterval(updateLiveTimer, 100);
render();
loadPublicSeedIfNeeded();
