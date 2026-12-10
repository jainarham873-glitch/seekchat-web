(() => {
  "use strict";

  const STORAGE_KEYS = {
    SETTINGS: "seekchat_settings_v1",
    CHATS: "seekchat_chats_v1",
    ACTIVE_CHAT: "seekchat_active_chat_v1",
    THEME: "seekchat_theme_v1",
  };

  const DEFAULT_SETTINGS = {
    apiKey: "",
    baseUrl: "https://100milionseek.top/v1",
    model: "deepseek-v4.1-flash-free",
    systemPrompt: "",
    temperature: 0.7,
    stream: true,
  };

  const els = {
    sidebar: document.getElementById("sidebar"),
    sidebarBackdrop: document.getElementById("sidebarBackdrop"),
    openSidebarBtn: document.getElementById("openSidebarBtn"),
    closeSidebarBtn: document.getElementById("closeSidebarBtn"),
    newChatBtn: document.getElementById("newChatBtn"),
    chatList: document.getElementById("chatList"),
    openSettingsBtn: document.getElementById("openSettingsBtn"),
    bannerSettingsBtn: document.getElementById("bannerSettingsBtn"),
    themeToggleBtn: document.getElementById("themeToggleBtn"),
    chatTitle: document.getElementById("chatTitle"),
    exportChatBtn: document.getElementById("exportChatBtn"),
    clearChatBtn: document.getElementById("clearChatBtn"),
    messagesContainer: document.getElementById("messagesContainer"),
    emptyState: document.getElementById("emptyState"),
    setupBanner: document.getElementById("setupBanner"),
    messagesList: document.getElementById("messagesList"),
    chatForm: document.getElementById("chatForm"),
    promptInput: document.getElementById("promptInput"),
    sendBtn: document.getElementById("sendBtn"),
    stopBtn: document.getElementById("stopBtn"),
    imageInput: document.getElementById("imageInput"),
    attachmentPreview: document.getElementById("attachmentPreview"),
    attachmentThumb: document.getElementById("attachmentThumb"),
    attachmentName: document.getElementById("attachmentName"),
    removeAttachmentBtn: document.getElementById("removeAttachmentBtn"),
    settingsModal: document.getElementById("settingsModal"),
    closeSettingsBtn: document.getElementById("closeSettingsBtn"),
    settingsForm: document.getElementById("settingsForm"),
    apiKeyInput: document.getElementById("apiKeyInput"),
    toggleKeyVisBtn: document.getElementById("toggleKeyVisBtn"),
    baseUrlInput: document.getElementById("baseUrlInput"),
    modelInput: document.getElementById("modelInput"),
    systemPromptInput: document.getElementById("systemPromptInput"),
    temperatureInput: document.getElementById("temperatureInput"),
    tempValueLabel: document.getElementById("tempValueLabel"),
    streamToggle: document.getElementById("streamToggle"),
    testConnBtn: document.getElementById("testConnBtn"),
    resetSettingsBtn: document.getElementById("resetSettingsBtn"),
    wipeDataBtn: document.getElementById("wipeDataBtn"),
    testResult: document.getElementById("testResult"),
  };

  let settings = loadSettings();
  let chats = loadChats();
  let activeChatId = localStorage.getItem(STORAGE_KEYS.ACTIVE_CHAT) || "";
  let pendingImage = null; // { name, dataUrl }
  let activeAbortController = null;

  function uid() {
    return "c_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      if (!raw) return { ...DEFAULT_SETTINGS };
      return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function saveSettings() {
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
  }

  function loadChats() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.CHATS);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveChats() {
    localStorage.setItem(STORAGE_KEYS.CHATS, JSON.stringify(chats));
  }

  function ensureActiveChat() {
    if (!chats.length) {
      const first = createChatObj();
      chats.unshift(first);
      activeChatId = first.id;
      saveChats();
      localStorage.setItem(STORAGE_KEYS.ACTIVE_CHAT, activeChatId);
    } else if (!chats.some((c) => c.id === activeChatId)) {
      activeChatId = chats[0].id;
      localStorage.setItem(STORAGE_KEYS.ACTIVE_CHAT, activeChatId);
    }
  }

  function createChatObj() {
    return {
      id: uid(),
      title: "New Chat",
      createdAt: Date.now(),
      messages: [],
    };
  }

  function getActiveChat() {
    ensureActiveChat();
    return chats.find((c) => c.id === activeChatId);
  }

  function normalizeBaseUrl(url) {
    return (url || DEFAULT_SETTINGS.baseUrl).trim().replace(/\/+$/, "");
  }

  async function postChatCompletion(baseUrl, apiKey, payload, signal) {
    const normalized = normalizeBaseUrl(baseUrl);
    const directUrl = normalized + "/chat/completions";
    const headers = {
      "Content-Type": "application/json",
      Authorization: "Bearer " + apiKey.trim(),
    };
    const body = JSON.stringify(payload);
    const isSeekUpstream =
      normalized === DEFAULT_SETTINGS.baseUrl ||
      normalized === "https://100millionseek.top/v1";

    if (isSeekUpstream) {
      if (
        location.hostname === "depseek.isroot.in" ||
        location.hostname.endsWith(".github.io")
      ) {
        return await fetch("https://seekchat-web.vercel.app/api/chat", {
          method: "POST",
          headers,
          body,
          signal,
        });
      }

      try {
        const proxyRes = await fetch("/proxy/v1/chat/completions", {
          method: "POST",
          headers,
          body,
          signal,
        });
        if (proxyRes.status !== 404 && proxyRes.status !== 405) {
          return proxyRes;
        }
      } catch (err) {
        if (err && err.name === "AbortError") throw err;
      }
    }

    return await fetch(directUrl, { method: "POST", headers, body, signal });
  }

  function applyTheme(theme) {
    const t = theme === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", t);
    localStorage.setItem(STORAGE_KEYS.THEME, t);
    els.themeToggleBtn.textContent = t === "dark" ? "☀" : "☾";
  }

  function updateStatusUI() {
    const hasKey = Boolean(settings.apiKey && settings.apiKey.trim());
    els.setupBanner.classList.toggle("hidden", hasKey);
  }

  function renderChatList() {
    els.chatList.innerHTML = "";
    chats.forEach((chat) => {
      const btn = document.createElement("div");
      btn.className = "chat-item" + (chat.id === activeChatId ? " active" : "");
      btn.setAttribute("role", "button");
      btn.tabIndex = 0;

      const titleSpan = document.createElement("span");
      titleSpan.className = "chat-item-title";
      titleSpan.textContent = chat.title || "New Chat";

      const delBtn = document.createElement("button");
      delBtn.className = "chat-item-del";
      delBtn.type = "button";
      delBtn.title = "Delete chat";
      delBtn.textContent = "✕";
      delBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        deleteChat(chat.id);
      });

      btn.addEventListener("click", () => {
        activeChatId = chat.id;
        localStorage.setItem(STORAGE_KEYS.ACTIVE_CHAT, activeChatId);
        closeSidebar();
        renderAll();
      });

      btn.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          btn.click();
        }
      });

      btn.appendChild(titleSpan);
      btn.appendChild(delBtn);
      els.chatList.appendChild(btn);
    });
  }

  function deleteChat(id) {
    chats = chats.filter((c) => c.id !== id);
    if (!chats.length) {
      const fresh = createChatObj();
      chats.push(fresh);
      activeChatId = fresh.id;
    } else if (activeChatId === id) {
      activeChatId = chats[0].id;
    }
    saveChats();
    localStorage.setItem(STORAGE_KEYS.ACTIVE_CHAT, activeChatId);
    renderAll();
  }

  // Safe DOM-based Markdown renderer (handles code blocks, inline code, headings, lists, bold/italic, links)
  function renderMarkdownInto(container, text) {
    container.innerHTML = "";
    const normalized = (text || "").replace(/\r\n/g, "\n");
    const segments = [];
    const fenceRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
    let lastIdx = 0;
    let match;

    while ((match = fenceRegex.exec(normalized)) !== null) {
      if (match.index > lastIdx) {
        segments.push({ type: "text", content: normalized.slice(lastIdx, match.index) });
      }
      segments.push({ type: "code", lang: match[1] || "text", content: match[2] });
      lastIdx = fenceRegex.lastIndex;
    }
    if (lastIdx < normalized.length) {
      segments.push({ type: "text", content: normalized.slice(lastIdx) });
    }

    segments.forEach((seg) => {
      if (seg.type === "code") {
        const block = document.createElement("div");
        block.className = "code-block";

        const header = document.createElement("div");
        header.className = "code-header";
        const langEl = document.createElement("span");
        langEl.textContent = seg.lang;
        const copyBtn = document.createElement("button");
        copyBtn.className = "btn btn-ghost btn-sm";
        copyBtn.type = "button";
        copyBtn.textContent = "Copy";
        copyBtn.addEventListener("click", () => {
          navigator.clipboard?.writeText(seg.content);
          copyBtn.textContent = "Copied!";
          setTimeout(() => {
            copyBtn.textContent = "Copy";
          }, 1500);
        });
        header.appendChild(langEl);
        header.appendChild(copyBtn);

        const pre = document.createElement("pre");
        const code = document.createElement("code");
        code.textContent = seg.content;
        pre.appendChild(code);

        block.appendChild(header);
        block.appendChild(pre);
        container.appendChild(block);
      } else {
        renderRichTextBlocks(container, seg.content);
      }
    });
  }

  function renderRichTextBlocks(container, text) {
    const lines = text.split("\n");
    let listEl = null;
    let listTag = null;
    let paraLines = [];

    const flushPara = () => {
      if (!paraLines.length) return;
      const p = document.createElement("p");
      appendInlineFormatted(p, paraLines.join("\n"));
      container.appendChild(p);
      paraLines = [];
    };

    const flushList = () => {
      if (listEl) {
        container.appendChild(listEl);
        listEl = null;
        listTag = null;
      }
    };

    lines.forEach((line) => {
      const headingMatch = /^(#{1,3})\s+(.+)$/.exec(line);
      const ulMatch = /^\s*[-*]\s+(.+)$/.exec(line);
      const olMatch = /^\s*\d+\.\s+(.+)$/.exec(line);

      if (!line.trim()) {
        flushPara();
        flushList();
        return;
      }

      if (headingMatch) {
        flushPara();
        flushList();
        const tag = "h" + headingMatch[1].length;
        const h = document.createElement(tag);
        appendInlineFormatted(h, headingMatch[2]);
        container.appendChild(h);
        return;
      }

      if (ulMatch || olMatch) {
        flushPara();
        const neededTag = ulMatch ? "ul" : "ol";
        if (listTag !== neededTag) {
          flushList();
          listEl = document.createElement(neededTag);
          listTag = neededTag;
        }
        const li = document.createElement("li");
        appendInlineFormatted(li, (ulMatch || olMatch)[1]);
        listEl.appendChild(li);
        return;
      }

      flushList();
      paraLines.push(line);
    });

    flushPara();
    flushList();
  }

  function appendInlineFormatted(parent, text) {
    const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g;
    let lastIdx = 0;
    let match;

    while ((match = tokenRegex.exec(text)) !== null) {
      if (match.index > lastIdx) {
        parent.appendChild(document.createTextNode(text.slice(lastIdx, match.index)));
      }
      const token = match[0];
      if (token.startsWith("`")) {
        const code = document.createElement("code");
        code.textContent = token.slice(1, -1);
        parent.appendChild(code);
      } else if (token.startsWith("**")) {
        const strong = document.createElement("strong");
        strong.textContent = token.slice(2, -2);
        parent.appendChild(strong);
      } else if (token.startsWith("[")) {
        const linkMatch = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(token);
        if (linkMatch) {
          const a = document.createElement("a");
          a.href = linkMatch[2];
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.textContent = linkMatch[1];
          parent.appendChild(a);
        } else {
          parent.appendChild(document.createTextNode(token));
        }
      }
      lastIdx = tokenRegex.lastIndex;
    }

    if (lastIdx < text.length) {
      parent.appendChild(document.createTextNode(text.slice(lastIdx)));
    }
  }

  function renderMessages() {
    const chat = getActiveChat();
    els.chatTitle.textContent = chat.title || "New Chat";
    els.messagesList.innerHTML = "";

    const hasMessages = chat.messages.length > 0;
    els.emptyState.classList.toggle("hidden", hasMessages);

    chat.messages.forEach((msg) => {
      const row = document.createElement("div");
      row.className = "message-row " + msg.role;

      const meta = document.createElement("div");
      meta.className = "message-meta";
      meta.textContent =
        msg.role === "user" ? "You" : msg.role === "error" ? "Error" : settings.model || "Assistant";

      if (msg.role === "assistant" && msg.content) {
        const copyMsgBtn = document.createElement("button");
        copyMsgBtn.className = "btn btn-ghost btn-sm";
        copyMsgBtn.type = "button";
        copyMsgBtn.textContent = "Copy";
        copyMsgBtn.addEventListener("click", () => {
          navigator.clipboard?.writeText(msg.content);
          copyMsgBtn.textContent = "Copied!";
          setTimeout(() => {
            copyMsgBtn.textContent = "Copy";
          }, 1400);
        });
        meta.appendChild(copyMsgBtn);
      }

      const bubble = document.createElement("div");
      bubble.className = "message-bubble";

      if (msg.imageUrl) {
        const img = document.createElement("img");
        img.className = "msg-image";
        img.src = msg.imageUrl;
        img.alt = "Uploaded attachment";
        bubble.appendChild(img);
      }

      if (msg.role === "user") {
        const textNode = document.createElement("p");
        textNode.textContent = msg.content || "";
        bubble.appendChild(textNode);
      } else {
        const mdHost = document.createElement("div");
        renderMarkdownInto(mdHost, msg.content || "...");
        bubble.appendChild(mdHost);
      }

      row.appendChild(meta);
      row.appendChild(bubble);
      els.messagesList.appendChild(row);
    });

    els.messagesContainer.scrollTop = hasMessages ? els.messagesContainer.scrollHeight : 0;
  }

  function renderAll() {
    updateStatusUI();
    renderChatList();
    renderMessages();
  }

  function buildApiMessages(chat) {
    const apiMessages = [];
    if (settings.systemPrompt && settings.systemPrompt.trim()) {
      apiMessages.push({ role: "system", content: settings.systemPrompt.trim() });
    }
    chat.messages.forEach((m) => {
      if (m.role === "error") return;
      if (m.role === "user" && m.imageUrl) {
        apiMessages.push({
          role: "user",
          content: [
            { type: "text", text: m.content || "Describe this image." },
            { type: "image_url", image_url: { url: m.imageUrl } },
          ],
        });
      } else {
        apiMessages.push({ role: m.role, content: m.content });
      }
    });
    return apiMessages;
  }

  function setBusy(busy) {
    els.sendBtn.classList.toggle("hidden", busy);
    els.stopBtn.classList.toggle("hidden", !busy);
    els.promptInput.disabled = busy;
  }

  async function sendPrompt(text) {
    const trimmed = (text || "").trim();
    if (!trimmed && !pendingImage) return;

    if (!settings.apiKey || !settings.apiKey.trim()) {
      openSettings();
      showTestMessage("Please enter your API key first and click Save.", false);
      return;
    }

    const chat = getActiveChat();
    if (chat.messages.length === 0 && trimmed) {
      chat.title = trimmed.slice(0, 42) + (trimmed.length > 42 ? "..." : "");
    }

    chat.messages.push({
      role: "user",
      content: trimmed,
      imageUrl: pendingImage ? pendingImage.dataUrl : null,
    });

    clearPendingImage();
    els.promptInput.value = "";
    autoResizeTextarea();

    const assistantMsg = { role: "assistant", content: "" };
    chat.messages.push(assistantMsg);
    saveChats();
    renderAll();

    setBusy(true);
    activeAbortController = new AbortController();

    const payload = {
      model: (settings.model || DEFAULT_SETTINGS.model).trim(),
      messages: buildApiMessages(chat).slice(0, -1), // exclude empty placeholder
      temperature: Number(settings.temperature ?? 0.7),
      stream: Boolean(settings.stream),
    };

    try {
      const res = await postChatCompletion(
        settings.baseUrl,
        settings.apiKey,
        payload,
        activeAbortController.signal
      );

      if (!res.ok) {
        const errBody = await res.text();
        throw new Error(`HTTP ${res.status}: ${errBody.slice(0, 300)}`);
      }

      const contentType = res.headers.get("content-type") || "";
      if (payload.stream && contentType.includes("text/event-stream") && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith("data:")) continue;
            const data = line.slice(5).trim();
            if (data === "[DONE]") break;
            try {
              const json = JSON.parse(data);
              const delta = json.choices?.[0]?.delta?.content;
              if (typeof delta === "string") {
                assistantMsg.content += delta;
                renderMessages();
              }
            } catch {
              // ignore partial SSE JSON
            }
          }
        }
      } else {
        const json = await res.json();
        const reply = json.choices?.[0]?.message?.content;
        assistantMsg.content = reply || "(Empty response)";
      }

      if (!assistantMsg.content) {
        assistantMsg.content = "(No response content returned.)";
      }
    } catch (err) {
      if (err.name === "AbortError") {
        assistantMsg.content = assistantMsg.content || "(Generation stopped.)";
      } else {
        chat.messages.pop();
        const isFetchErr = err instanceof TypeError;
        const hint = isFetchErr
          ? "Network or CORS error: the API server may have blocked direct browser requests from this domain, or the Base URL is unreachable."
          : err.message;
        chat.messages.push({ role: "error", content: hint });
      }
    } finally {
      activeAbortController = null;
      setBusy(false);
      saveChats();
      renderAll();
    }
  }

  function openSidebar() {
    els.sidebar.classList.add("open");
    els.sidebarBackdrop.classList.add("open");
  }

  function closeSidebar() {
    els.sidebar.classList.remove("open");
    els.sidebarBackdrop.classList.remove("open");
  }

  function openSettings() {
    els.apiKeyInput.value = settings.apiKey || "";
    els.baseUrlInput.value = settings.baseUrl || DEFAULT_SETTINGS.baseUrl;
    els.modelInput.value = settings.model || DEFAULT_SETTINGS.model;
    els.systemPromptInput.value = settings.systemPrompt || "";
    els.temperatureInput.value = String(settings.temperature ?? 0.7);
    els.tempValueLabel.textContent = String(settings.temperature ?? 0.7);
    els.streamToggle.checked = Boolean(settings.stream);
    els.testResult.classList.add("hidden");
    els.settingsModal.classList.remove("hidden");
  }

  function closeSettings() {
    els.settingsModal.classList.add("hidden");
  }

  function showTestMessage(msg, ok) {
    els.testResult.textContent = msg;
    els.testResult.className = "test-result " + (ok ? "ok" : "err");
    els.testResult.classList.remove("hidden");
  }

  function clearPendingImage() {
    pendingImage = null;
    els.imageInput.value = "";
    els.attachmentPreview.classList.add("hidden");
  }

  function autoResizeTextarea() {
    els.promptInput.style.height = "auto";
    els.promptInput.style.height = Math.min(els.promptInput.scrollHeight, 180) + "px";
  }

  // Event listeners
  els.openSidebarBtn.addEventListener("click", openSidebar);
  els.closeSidebarBtn.addEventListener("click", closeSidebar);
  els.sidebarBackdrop.addEventListener("click", closeSidebar);

  els.newChatBtn.addEventListener("click", () => {
    const fresh = createChatObj();
    chats.unshift(fresh);
    activeChatId = fresh.id;
    saveChats();
    localStorage.setItem(STORAGE_KEYS.ACTIVE_CHAT, activeChatId);
    closeSidebar();
    renderAll();
    els.promptInput.focus();
  });

  els.clearChatBtn.addEventListener("click", () => {
    const chat = getActiveChat();
    chat.messages = [];
    chat.title = "New Chat";
    saveChats();
    renderAll();
  });

  els.exportChatBtn.addEventListener("click", () => {
    const chat = getActiveChat();
    const blob = new Blob([JSON.stringify(chat, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = (chat.title || "chat").replace(/[^a-z0-9_-]+/gi, "_") + ".json";
    a.click();
    URL.revokeObjectURL(url);
  });

  els.themeToggleBtn.addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme");
    applyTheme(cur === "dark" ? "light" : "dark");
  });

  els.promptInput.addEventListener("input", autoResizeTextarea);
  els.promptInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      els.chatForm.requestSubmit();
    }
  });

  els.chatForm.addEventListener("submit", (e) => {
    e.preventDefault();
    sendPrompt(els.promptInput.value);
  });

  els.stopBtn.addEventListener("click", () => {
    if (activeAbortController) {
      activeAbortController.abort();
    }
  });

  els.imageInput.addEventListener("change", () => {
    const file = els.imageInput.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      pendingImage = { name: file.name, dataUrl: String(reader.result) };
      els.attachmentThumb.src = pendingImage.dataUrl;
      els.attachmentName.textContent = file.name;
      els.attachmentPreview.classList.remove("hidden");
    };
    reader.readAsDataURL(file);
  });

  els.removeAttachmentBtn.addEventListener("click", clearPendingImage);

  els.openSettingsBtn.addEventListener("click", openSettings);
  els.bannerSettingsBtn.addEventListener("click", openSettings);
  els.closeSettingsBtn.addEventListener("click", closeSettings);
  els.settingsModal.addEventListener("click", (e) => {
    if (e.target === els.settingsModal) closeSettings();
  });

  els.toggleKeyVisBtn.addEventListener("click", () => {
    const isPass = els.apiKeyInput.type === "password";
    els.apiKeyInput.type = isPass ? "text" : "password";
    els.toggleKeyVisBtn.textContent = isPass ? "Hide" : "Show";
  });

  els.temperatureInput.addEventListener("input", () => {
    els.tempValueLabel.textContent = els.temperatureInput.value;
  });

  els.settingsForm.addEventListener("submit", (e) => {
    e.preventDefault();
    settings = {
      apiKey: els.apiKeyInput.value.trim(),
      baseUrl: normalizeBaseUrl(els.baseUrlInput.value),
      model: els.modelInput.value.trim() || DEFAULT_SETTINGS.model,
      systemPrompt: els.systemPromptInput.value.trim(),
      temperature: Number(els.temperatureInput.value),
      stream: els.streamToggle.checked,
    };
    saveSettings();
    renderAll();
    closeSettings();
  });

  els.testConnBtn.addEventListener("click", async () => {
    const key = els.apiKeyInput.value.trim();
    const base = normalizeBaseUrl(els.baseUrlInput.value);
    const model = els.modelInput.value.trim() || DEFAULT_SETTINGS.model;
    if (!key) {
      showTestMessage("Enter an API key first.", false);
      return;
    }
    showTestMessage("Testing endpoint...", true);
    const t0 = performance.now();
    try {
      const res = await postChatCompletion(base, key, {
        model,
        messages: [{ role: "user", content: "Reply with OK." }],
        max_tokens: 8,
        stream: false,
      });
      const ms = Math.round(performance.now() - t0);
      if (!res.ok) {
        const txt = await res.text();
        showTestMessage(`Failed (${res.status}) in ${ms}ms: ${txt.slice(0, 140)}`, false);
        return;
      }
      showTestMessage(`Connected successfully in ${ms}ms!`, true);
    } catch {
      showTestMessage("Network/CORS error reaching endpoint from the browser.", false);
    }
  });

  els.resetSettingsBtn.addEventListener("click", () => {
    els.baseUrlInput.value = DEFAULT_SETTINGS.baseUrl;
    els.modelInput.value = DEFAULT_SETTINGS.model;
    els.systemPromptInput.value = "";
    els.temperatureInput.value = "0.7";
    els.tempValueLabel.textContent = "0.7";
    els.streamToggle.checked = true;
    showTestMessage("Defaults restored (click Save to apply).", true);
  });

  els.wipeDataBtn.addEventListener("click", () => {
    localStorage.removeItem(STORAGE_KEYS.SETTINGS);
    localStorage.removeItem(STORAGE_KEYS.CHATS);
    localStorage.removeItem(STORAGE_KEYS.ACTIVE_CHAT);
    settings = { ...DEFAULT_SETTINGS };
    chats = [];
    activeChatId = "";
    renderAll();
    openSettings();
    showTestMessage("All local keys and chats wiped.", true);
  });

  // Init
  applyTheme(localStorage.getItem(STORAGE_KEYS.THEME) || "dark");
  ensureActiveChat();
  renderAll();
})();
