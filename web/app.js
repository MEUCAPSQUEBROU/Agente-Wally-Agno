const chatEl = document.getElementById("chat");
const formEl = document.getElementById("form");
const inputEl = document.getElementById("input");
const sendBtn = document.getElementById("send-btn");
const resetBtn = document.getElementById("reset-btn");
const attachBtn = document.getElementById("attach-btn");
const imageInput = document.getElementById("image-input");
const previewEl = document.getElementById("attachment-preview");
const previewThumb = document.getElementById("attachment-thumb");
const previewName = document.getElementById("attachment-name");
const previewRemove = document.getElementById("attachment-remove");
const dropOverlay = document.getElementById("drop-overlay");
const scrollBtn = document.getElementById("scroll-bottom-btn");
const lightbox = document.getElementById("lightbox");
const lightboxImg = document.getElementById("lightbox-img");
const lightboxClose = lightbox.querySelector(".lightbox-close");
const toastEl = document.getElementById("toast");

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ACCEPTED_MIME = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const SUGGESTIONS = [
  "Como enviar um template de marketing?",
  "Exemplo de webhook de status",
  "Quais os códigos de erro mais comuns?",
  "Como configurar opt-in?",
];

let sessionId = null;
let busy = false;
let attachedImage = null;
let dragDepth = 0;

/* ─── UI helpers ─────────────────────────────────────────── */

function showEmpty() {
  const chips = SUGGESTIONS.map(
    (s) => `<button type="button" class="chip">${escapeHtml(s)}</button>`
  ).join("");
  chatEl.innerHTML = `
    <div class="empty">
      Pergunte sobre <strong>Cloud API</strong>, <strong>templates</strong>,
      <strong>webhooks</strong>, <strong>pricing</strong> ou envie uma
      imagem para analisar.
      <div class="suggestions">${chips}</div>
    </div>
  `;
  chatEl.querySelectorAll(".chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      inputEl.value = chip.textContent;
      autoGrow();
      inputEl.focus();
    });
  });
}

function clearEmpty() {
  const e = chatEl.querySelector(".empty");
  if (e) e.remove();
}

function makeAvatar(role) {
  const a = document.createElement("div");
  a.className = `avatar ${role}`;
  a.textContent = role === "agent" ? "W" : "Eu";
  a.setAttribute("aria-hidden", "true");
  return a;
}

function wrapRow(role, bubble) {
  const row = document.createElement("div");
  row.className = `row ${role}`;
  row.appendChild(makeAvatar(role));
  row.appendChild(bubble);
  return row;
}

function addBubble(role, text = "") {
  clearEmpty();
  const b = document.createElement("div");
  b.className = `bubble ${role}`;
  if (text) b.textContent = text;
  chatEl.appendChild(wrapRow(role, b));
  maybeScrollToBottom();
  return b;
}

function addUserBubbleWithImage(text, imageUrl) {
  clearEmpty();
  const b = document.createElement("div");
  b.className = "bubble user";
  const img = document.createElement("img");
  img.src = imageUrl;
  img.className = "bubble-image";
  img.alt = "Imagem enviada";
  img.addEventListener("click", () => openLightbox(imageUrl));
  b.appendChild(img);
  if (text) {
    const p = document.createElement("div");
    p.className = "bubble-text";
    p.textContent = text;
    b.appendChild(p);
  }
  chatEl.appendChild(wrapRow("user", b));
  maybeScrollToBottom();
  return b;
}

function addTypingBubble() {
  clearEmpty();
  const b = document.createElement("div");
  b.className = "bubble agent";
  b.innerHTML = '<div class="typing"><span></span><span></span><span></span></div>';
  chatEl.appendChild(wrapRow("agent", b));
  maybeScrollToBottom();
  return b;
}

function escapeHtml(s) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function renderMarkdown(text) {
  let html = escapeHtml(text);
  html = html.replace(/```(\w+)?\n([\s\S]*?)```/g, (_, _lang, code) => {
    return `<pre><code>${code}</code></pre>`;
  });
  html = html.replace(/`([^`\n]+)`/g, "<code>$1</code>");
  html = html.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  html = html.replace(/\n/g, "<br>");
  return html;
}

function isNearBottom() {
  return chatEl.scrollHeight - chatEl.scrollTop - chatEl.clientHeight < 100;
}

function maybeScrollToBottom() {
  if (isNearBottom()) {
    chatEl.scrollTop = chatEl.scrollHeight;
  }
}

function forceScrollBottom() {
  chatEl.scrollTop = chatEl.scrollHeight;
}

function updateScrollBtn() {
  scrollBtn.hidden = isNearBottom();
}

chatEl.addEventListener("scroll", updateScrollBtn);
scrollBtn.addEventListener("click", forceScrollBottom);

function autoGrow() {
  inputEl.style.height = "auto";
  inputEl.style.height = Math.min(inputEl.scrollHeight, 180) + "px";
}

let toastTimer;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 3500);
}

/* ─── Attachment ─────────────────────────────────────────── */

function clearAttachment() {
  attachedImage = null;
  imageInput.value = "";
  previewThumb.removeAttribute("src");
  previewName.textContent = "";
  previewEl.hidden = true;
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function setAttachment(file) {
  if (!ACCEPTED_MIME.includes(file.type)) {
    showToast("Formato não suportado. Use PNG, JPEG, WEBP ou GIF.");
    return;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    showToast("Imagem muito grande (limite: 10 MB).");
    return;
  }
  attachedImage = file;
  previewThumb.src = URL.createObjectURL(file);
  previewName.textContent = `${file.name} — ${formatSize(file.size)}`;
  previewEl.hidden = false;
}

/* ─── Lightbox ─────────────────────────────────────────── */

function openLightbox(url) {
  lightboxImg.src = url;
  lightbox.hidden = false;
}

function closeLightbox() {
  lightbox.hidden = true;
  lightboxImg.removeAttribute("src");
}

lightbox.addEventListener("click", (e) => {
  if (e.target === lightbox || e.target === lightboxImg) closeLightbox();
});
lightboxClose.addEventListener("click", closeLightbox);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !lightbox.hidden) closeLightbox();
});

/* ─── Input & form ─────────────────────────────────────── */

inputEl.addEventListener("input", autoGrow);

inputEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    formEl.requestSubmit();
  }
});

resetBtn.addEventListener("click", async () => {
  if (busy) return;
  if (sessionId) {
    try {
      await fetch(`/api/session/${sessionId}`, { method: "DELETE" });
    } catch (_) {}
  }
  sessionId = null;
  chatEl.innerHTML = "";
  clearAttachment();
  showEmpty();
  inputEl.focus();
});

attachBtn.addEventListener("click", () => {
  if (busy) return;
  imageInput.click();
});

imageInput.addEventListener("change", () => {
  const file = imageInput.files && imageInput.files[0];
  if (file) setAttachment(file);
});

previewRemove.addEventListener("click", () => {
  if (busy) return;
  clearAttachment();
});

inputEl.addEventListener("paste", (e) => {
  const items = e.clipboardData && e.clipboardData.items;
  if (!items) return;
  for (const item of items) {
    if (item.kind === "file" && item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) {
        e.preventDefault();
        setAttachment(file);
        return;
      }
    }
  }
});

/* ─── Drag and drop ────────────────────────────────────── */

function hasImageInDrag(e) {
  if (!e.dataTransfer) return false;
  return Array.from(e.dataTransfer.items || []).some(
    (it) => it.kind === "file" && it.type.startsWith("image/")
  );
}

window.addEventListener("dragenter", (e) => {
  if (busy || !hasImageInDrag(e)) return;
  dragDepth++;
  dropOverlay.hidden = false;
});

window.addEventListener("dragover", (e) => {
  if (hasImageInDrag(e)) e.preventDefault();
});

window.addEventListener("dragleave", (e) => {
  if (dragDepth === 0) return;
  dragDepth--;
  if (dragDepth === 0) dropOverlay.hidden = true;
});

window.addEventListener("drop", (e) => {
  if (!hasImageInDrag(e)) return;
  e.preventDefault();
  dragDepth = 0;
  dropOverlay.hidden = true;
  if (busy) return;
  const file = e.dataTransfer.files[0];
  if (file) setAttachment(file);
});

/* ─── Submit ─────────────────────────────────────────── */

formEl.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (busy) return;
  const message = inputEl.value.trim();
  if (!message && !attachedImage) return;

  busy = true;
  sendBtn.disabled = true;
  attachBtn.disabled = true;

  if (attachedImage) {
    const url = URL.createObjectURL(attachedImage);
    addUserBubbleWithImage(message, url);
  } else {
    addBubble("user", message);
  }

  const pendingImage = attachedImage;
  clearAttachment();
  inputEl.value = "";
  autoGrow();

  const agentBubble = addTypingBubble();
  let buffer = "";
  let firstDelta = true;

  try {
    const formData = new FormData();
    formData.append("message", message);
    if (sessionId) formData.append("session_id", sessionId);
    if (pendingImage) formData.append("image", pendingImage, pendingImage.name);

    const res = await fetch("/api/chat", {
      method: "POST",
      body: formData,
    });

    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let raw = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      raw += decoder.decode(value, { stream: true });

      let idx;
      while ((idx = raw.indexOf("\n\n")) !== -1) {
        const chunk = raw.slice(0, idx);
        raw = raw.slice(idx + 2);
        const line = chunk.split("\n").find((l) => l.startsWith("data: "));
        if (!line) continue;
        const payload = JSON.parse(line.slice(6));

        if (payload.type === "session") {
          sessionId = payload.session_id;
        } else if (payload.type === "delta") {
          if (firstDelta) {
            agentBubble.innerHTML = "";
            firstDelta = false;
          }
          buffer += payload.content;
          agentBubble.innerHTML = renderMarkdown(buffer);
          maybeScrollToBottom();
        } else if (payload.type === "error") {
          agentBubble.classList.remove("agent");
          agentBubble.classList.add("error");
          agentBubble.textContent = `Erro: ${payload.content}`;
        } else if (payload.type === "done") {
          /* nada */
        }
      }
    }
  } catch (err) {
    agentBubble.classList.remove("agent");
    agentBubble.classList.add("error");
    agentBubble.textContent = `Erro de rede: ${err.message}`;
  } finally {
    busy = false;
    sendBtn.disabled = false;
    attachBtn.disabled = false;
    inputEl.focus();
    updateScrollBtn();
  }
});

/* ─── Init ─────────────────────────────────────────── */

showEmpty();
inputEl.focus();
updateScrollBtn();
