const editor = document.getElementById("editor");
const frameLabel = document.getElementById("frameLabel");
const syncIndicator = document.getElementById("syncIndicator");
const shell = document.querySelector(".editor-shell");
const buttons = [...document.querySelectorAll("[data-command]")];

const params = new URLSearchParams(window.location.search);
const frameId = params.get("frame") === "B" ? "B" : "A";
const allowedOrigins = new Set([window.location.origin]);
const targetOrigin = window.location.protocol === "file:" ? "*" : window.location.origin;
const editableCommands = new Set(["bold", "italic", "strikeThrough"]);

let isApplyingRemoteUpdate = false;
let inputDebounceTimer;
let syncTimer;
let savedRange = null;
let savedSelectionOffset = null;

if (window.location.protocol === "file:") {
  allowedOrigins.add("null");
}

frameLabel.textContent = `Frame ${frameId}`;

function hasSelectionInsideEditor() {
  const selection = window.getSelection();
  return Boolean(
    selection
    && selection.rangeCount
    && editor.contains(selection.anchorNode)
    && editor.contains(selection.focusNode)
  );
}

function saveSelection() {
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount || !hasSelectionInsideEditor()) return;
  savedRange = selection.getRangeAt(0).cloneRange();
  savedSelectionOffset = getSelectionOffset();
}

function restoreSelection() {
  if (!savedRange || !document.body.contains(savedRange.commonAncestorContainer)) {
    placeCaretAtEnd();
    return;
  }

  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(savedRange);
}

function getSelectionOffset() {
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount || !hasSelectionInsideEditor()) return null;

  const range = selection.getRangeAt(0);
  const beforeRange = document.createRange();
  beforeRange.selectNodeContents(editor);
  beforeRange.setEnd(range.startContainer, range.startOffset);

  return {
    start: beforeRange.toString().length,
    end: beforeRange.toString().length + range.toString().length
  };
}

function findTextPosition(root, targetOffset) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let currentOffset = 0;
  let node = walker.nextNode();

  while (node) {
    const nextOffset = currentOffset + node.textContent.length;
    if (targetOffset <= nextOffset) {
      return {
        node,
        offset: Math.max(0, targetOffset - currentOffset)
      };
    }
    currentOffset = nextOffset;
    node = walker.nextNode();
  }

  return null;
}

function restoreSelectionByOffset(offset = savedSelectionOffset) {
  if (!offset) {
    placeCaretAtEnd();
    return;
  }

  const textLength = editor.textContent.length;
  const startOffset = Math.min(offset.start, textLength);
  const endOffset = Math.min(offset.end, textLength);
  const start = findTextPosition(editor, startOffset);
  const end = findTextPosition(editor, endOffset);

  if (!start || !end) {
    placeCaretAtEnd();
    return;
  }

  const range = document.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset);

  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  savedRange = range.cloneRange();
  savedSelectionOffset = { start: startOffset, end: endOffset };
}

function placeCaretAtEnd() {
  editor.focus();
  const range = document.createRange();
  range.selectNodeContents(editor);
  range.collapse(false);

  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  savedRange = range.cloneRange();
  savedSelectionOffset = {
    start: editor.textContent.length,
    end: editor.textContent.length
  };
}

function sanitizeHtml(html) {
  const template = document.createElement("template");
  template.innerHTML = html;
  template.content.querySelectorAll("script, iframe, object, embed, link, style").forEach((node) => node.remove());
  template.content.querySelectorAll("*").forEach((node) => {
    [...node.attributes].forEach((attribute) => {
      if (attribute.name.startsWith("on")) node.removeAttribute(attribute.name);
      if (attribute.name === "href" && attribute.value.trim().toLowerCase().startsWith("javascript:")) {
        node.removeAttribute(attribute.name);
      }
    });
  });
  return template.innerHTML;
}

function setSyncIndicator(message) {
  window.clearTimeout(syncTimer);
  syncIndicator.textContent = message;
  shell.dataset.syncState = "syncing";
  syncTimer = window.setTimeout(() => {
    syncIndicator.textContent = "In sync";
    shell.dataset.syncState = "idle";
  }, 950);
}

function highlightRemoteChange() {
  editor.classList.remove("remote-highlight");
  requestAnimationFrame(() => editor.classList.add("remote-highlight"));
}

function updateEmptyState() {
  const hasEmbeddedContent = editor.querySelector("img, video, audio, iframe, table, hr");
  editor.classList.toggle("is-empty", !editor.textContent.trim() && !hasEmbeddedContent);
}

function sendSync(action) {
  // Remote updates are applied silently so relayed messages do not bounce forever.
  if (isApplyingRemoteUpdate) return;

  parent.postMessage(
    {
      type: "FORMAT_SYNC",
      action,
      html: editor.innerHTML
    },
    targetOrigin
  );

  setSyncIndicator("Sending update");
}

function updateToolbarState() {
  buttons.forEach((button) => {
    const command = button.dataset.command;
    if (!editableCommands.has(command)) return;

    let isActive = false;
    try {
      isActive = document.queryCommandState(command);
    } catch {
      isActive = false;
    }

    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  });
}

function executeCommand(command) {
  editor.focus();
  restoreSelection();

  try {
    document.execCommand(command, false, null);
  } catch {
    return;
  }

  saveSelection();
  updateToolbarState();
  sendSync(command);
}

function handleToolbarClick(event) {
  const button = event.target.closest("[data-command]");
  if (!button) return;

  executeCommand(button.dataset.command);
}

function scheduleInputSync() {
  if (isApplyingRemoteUpdate) return;

  window.clearTimeout(inputDebounceTimer);
  inputDebounceTimer = window.setTimeout(() => {
    sendSync("input");
  }, 120);
}

function isTrustedMessage(event) {
  return allowedOrigins.has(event.origin) && event.source === parent;
}

function isSyncPayload(data) {
  return data
    && data.type === "FORMAT_SYNC"
    && ["bold", "italic", "strikeThrough", "input", "undo", "redo"].includes(data.action)
    && typeof data.html === "string";
}

function applyRemoteUpdate(payload) {
  isApplyingRemoteUpdate = true;
  saveSelection();
  const selectionOffset = savedSelectionOffset;

  // Synchronized HTML is treated as untrusted input even though it came through the host.
  const sanitizedHtml = sanitizeHtml(payload.html);
  if (editor.innerHTML !== sanitizedHtml) {
    editor.innerHTML = sanitizedHtml;
    restoreSelectionByOffset(selectionOffset);
  }

  updateEmptyState();
  highlightRemoteChange();
  updateToolbarState();
  setSyncIndicator(`Received ${payload.action} from Frame ${frameId === "A" ? "B" : "A"}`);
  window.setTimeout(() => {
    isApplyingRemoteUpdate = false;
  }, 0);
}

function handleMessage(event) {
  if (!isTrustedMessage(event)) return;
  if (!isSyncPayload(event.data)) return;

  applyRemoteUpdate(event.data);
}

document.querySelector(".toolbar").addEventListener("mousedown", (event) => {
  if (event.target.closest("[data-command]")) event.preventDefault();
});
document.querySelector(".toolbar").addEventListener("click", handleToolbarClick);

editor.addEventListener("input", () => {
  saveSelection();
  updateEmptyState();
  scheduleInputSync();
});
editor.addEventListener("keyup", () => {
  saveSelection();
  updateToolbarState();
});
editor.addEventListener("mouseup", () => {
  saveSelection();
  updateToolbarState();
});
editor.addEventListener("blur", saveSelection);
document.addEventListener("selectionchange", updateToolbarState);
window.addEventListener("message", handleMessage);

placeCaretAtEnd();
updateEmptyState();
updateToolbarState();
