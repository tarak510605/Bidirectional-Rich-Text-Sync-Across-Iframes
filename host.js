const frameRegistry = new Map();
const allowedOrigins = new Set([window.location.origin]);
const targetOrigin = window.location.protocol === "file:" ? "*" : window.location.origin;

const frameA = document.getElementById("frameA");
const frameB = document.getElementById("frameB");
const activityLog = document.getElementById("activityLog");
const clearLogButton = document.getElementById("clearLogButton");
const hostStatusDot = document.getElementById("hostStatusDot");
const hostStatusText = document.getElementById("hostStatusText");

let statusTimer;

if (window.location.protocol === "file:") {
  allowedOrigins.add("null");
}

function registerFrames() {
  frameRegistry.set(frameA.contentWindow, {
    id: "A",
    label: "Frame A",
    peer: frameB,
    stateBadge: document.getElementById("frameAState")
  });

  frameRegistry.set(frameB.contentWindow, {
    id: "B",
    label: "Frame B",
    peer: frameA,
    stateBadge: document.getElementById("frameBState")
  });
}

function isTrustedMessage(event) {
  // The host only brokers messages from the two iframe windows it created.
  return allowedOrigins.has(event.origin) && frameRegistry.has(event.source);
}

function isSyncPayload(data) {
  return data
    && data.type === "FORMAT_SYNC"
    && ["bold", "italic", "strikeThrough", "input", "undo", "redo"].includes(data.action)
    && typeof data.html === "string";
}

function relayToPeer(sourceFrame, payload) {
  const targetFrame = sourceFrame.peer;
  if (!targetFrame || !targetFrame.contentWindow) return;

  // Broker-only routing keeps the iframes isolated from each other's DOM.
  targetFrame.contentWindow.postMessage(payload, targetOrigin);
}

function setHostStatus(text) {
  window.clearTimeout(statusTimer);
  hostStatusText.textContent = text;
  hostStatusDot.classList.add("is-syncing");
  statusTimer = window.setTimeout(() => {
    hostStatusText.textContent = "Ready for sync";
    hostStatusDot.classList.remove("is-syncing");
  }, 1200);
}

function formatAction(action) {
  const labels = {
    bold: "Bold Sync",
    italic: "Italic Sync",
    strikeThrough: "Strikethrough Sync",
    input: "Text Input Sync",
    undo: "Undo Sync",
    redo: "Redo Sync"
  };

  return labels[action] || "Content Sync";
}

function appendLog(frameLabel, action) {
  const emptyItem = activityLog.querySelector(".empty-log");
  if (emptyItem) emptyItem.remove();

  const timestamp = new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).format(new Date());

  const item = document.createElement("li");
  item.innerHTML = `<time>[${timestamp}]</time> <span>${frameLabel} → ${formatAction(action)}</span>`;
  activityLog.prepend(item);

  while (activityLog.children.length > 24) {
    activityLog.lastElementChild.remove();
  }
}

function pulsePanel(frameId) {
  const panel = document.querySelector(`[data-frame-panel="${frameId}"]`);
  if (!panel) return;

  panel.classList.remove("sync-pulse");
  requestAnimationFrame(() => panel.classList.add("sync-pulse"));
}

function handleMessage(event) {
  if (!isTrustedMessage(event)) return;
  if (!isSyncPayload(event.data)) return;

  const sourceFrame = frameRegistry.get(event.source);
  relayToPeer(sourceFrame, event.data);
  appendLog(sourceFrame.label, event.data.action);
  setHostStatus(`${sourceFrame.label} synchronized ${formatAction(event.data.action).toLowerCase()}`);
  pulsePanel(sourceFrame.id);
  pulsePanel(sourceFrame.id === "A" ? "B" : "A");
}

clearLogButton.addEventListener("click", () => {
  activityLog.innerHTML = '<li class="empty-log">No messages yet. Format or type in either editor.</li>';
});

registerFrames();
window.addEventListener("message", handleMessage);
