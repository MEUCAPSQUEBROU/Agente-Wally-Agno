const chatEl = document.getElementById("chat");
const formEl = document.getElementById("form");
const inputEl = document.getElementById("input");
const sendBtn = document.getElementById("send-btn");
const resetBtn = document.getElementById("reset-btn");

let sessionId = null;
let busy = false;

function showEmpty() {
  chatEl.innerHTML =
    '<div class="empty">Pergunte sobre envio de mensagens, templates, webhooks, pricing, webhooks ou códigos de erro da Cloud API da Meta.</div>';
}

function clearEmpty() {
  const e = chatEl.querySelector(".empty");
  if (e) e.remove();
}

function addBubble(role, text = "") {
  clearEmpty();
  const b = document.createElement("div");
  b.className = `bubble ${role}`;
  b.textContent = text;
  chatEl.appendChild(b);
  chatEl.scrollTop = chatEl.scrollHeight;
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
  html = html.replace(/```(\w+)?\n([\s\S]*?)```/g, (_, lang, code) => {
    return `<pre><code>${code}</code></pre>`;
  });
  html = html.replace(/`([^`\n]+)`/g, "<code>$1</code>");
  html = html.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  html = html.replace(/\n/g, "<br>");
  return html;
}

function autoGrow() {
  inputEl.style.height = "auto";
  inputEl.style.height = Math.min(inputEl.scrollHeight, 180) + "px";
}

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
  showEmpty();
  inputEl.focus();
});

formEl.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (busy) return;
  const message = inputEl.value.trim();
  if (!message) return;

  busy = true;
  sendBtn.disabled = true;
  addBubble("user", message);
  inputEl.value = "";
  autoGrow();

  const agentBubble = addBubble("agent", "");
  agentBubble.classList.add("streaming");
  let buffer = "";

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, session_id: sessionId }),
    });

    if (!res.ok || !res.body) {
      throw new Error(`HTTP ${res.status}`);
    }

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
          buffer += payload.content;
          agentBubble.innerHTML = renderMarkdown(buffer);
          chatEl.scrollTop = chatEl.scrollHeight;
        } else if (payload.type === "error") {
          agentBubble.classList.remove("streaming");
          agentBubble.classList.remove("agent");
          agentBubble.classList.add("error", "bubble");
          agentBubble.textContent = `Erro: ${payload.content}`;
        } else if (payload.type === "done") {
          agentBubble.classList.remove("streaming");
        }
      }
    }
  } catch (err) {
    agentBubble.classList.remove("streaming");
    agentBubble.classList.add("error");
    agentBubble.textContent = `Erro de rede: ${err.message}`;
  } finally {
    busy = false;
    sendBtn.disabled = false;
    agentBubble.classList.remove("streaming");
    inputEl.focus();
  }
});

showEmpty();
inputEl.focus();
