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
    maxTokens: "",
    historyLimit: 0,
    temperature: 0.7,
    stream: true,
  };

  const els = {
    sidebar: document.getElementById("sidebar"),
    sidebarBackdrop: document.getElementById("sidebarBackdrop"),
    openSidebarBtn: document.getElementById("openSidebarBtn"),
    closeSidebarBtn: document.getElementById("closeSidebarBtn"),
    newChatBtn: document.getElementById("newChatBtn"),
    chatSearchInput: document.getElementById("chatSearchInput"),
    chatList: document.getElementById("chatList"),
    openSettingsBtn: document.getElementById("openSettingsBtn"),
    bannerSettingsBtn: document.getElementById("bannerSettingsBtn"),
    themeToggleBtn: document.getElementById("themeToggleBtn"),
    chatTitle: document.getElementById("chatTitle"),
    exportChatBtn: document.getElementById("exportChatBtn"),
    exportMenu: document.getElementById("exportMenu"),
    exportMdBtn: document.getElementById("exportMdBtn"),
    exportJsonBtn: document.getElementById("exportJsonBtn"),
    clearChatBtn: document.getElementById("clearChatBtn"),
    messagesContainer: document.getElementById("messagesContainer"),
    emptyState: document.getElementById("emptyState"),
    setupBanner: document.getElementById("setupBanner"),
    messagesList: document.getElementById("messagesList"),
    chatForm: document.getElementById("chatForm"),
    promptInput: document.getElementById("promptInput"),
    sendBtn: document.getElementById("sendBtn"),
    stopBtn: document.getElementById("stopBtn"),
    fileInput: document.getElementById("fileInput"),
    attachmentPreview: document.getElementById("attachmentPreview"),
    settingsModal: document.getElementById("settingsModal"),
    closeSettingsBtn: document.getElementById("closeSettingsBtn"),
    settingsForm: document.getElementById("settingsForm"),
    apiKeyInput: document.getElementById("apiKeyInput"),
    toggleKeyVisBtn: document.getElementById("toggleKeyVisBtn"),
    baseUrlInput: document.getElementById("baseUrlInput"),
    modelInput: document.getElementById("modelInput"),
    fetchModelsBtn: document.getElementById("fetchModelsBtn"),
    modelSuggestions: document.getElementById("modelSuggestions"),
    systemPromptInput: document.getElementById("systemPromptInput"),
    maxTokensInput: document.getElementById("maxTokensInput"),
    historyLimitInput: document.getElementById("historyLimitInput"),
    temperatureInput: document.getElementById("temperatureInput"),
    tempValueLabel: document.getElementById("tempValueLabel"),
    streamToggle: document.getElementById("streamToggle"),
    testConnBtn: document.getElementById("testConnBtn"),
    resetSettingsBtn: document.getElementById("resetSettingsBtn"),
    wipeDataBtn: document.getElementById("wipeDataBtn"),
    testResult: document.getElementById("testResult"),
    previewModal: document.getElementById("previewModal"),
    previewModalTitle: document.getElementById("previewModalTitle"),
    previewFrame: document.getElementById("previewFrame"),
    previewOpenTabBtn: document.getElementById("previewOpenTabBtn"),
    previewDownloadBtn: document.getElementById("previewDownloadBtn"),
    closePreviewBtn: document.getElementById("closePreviewBtn"),
  };

  const MAX_TEXT_CHARS = 150000;
  const PDFJS_URL = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js";
  const PDFJS_WORKER_URL = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js";

  let settings = loadSettings();
  let chats = loadChats();
  let activeChatId = localStorage.getItem(STORAGE_KEYS.ACTIVE_CHAT) || "";
  let searchQuery = "";
  let editingMessageIndex = -1;
  let pendingAttachments = [];
  let activeAbortController = null;
  let pdfJsLoadPromise = null;
  let previewState = { html: "", filename: "preview.html" };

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
    try {
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
    } catch {
      // ignore storage quota errors
    }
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
    try {
      localStorage.setItem(STORAGE_KEYS.CHATS, JSON.stringify(chats));
      return;
    } catch {
      // compact old heavy attachments if over quota
    }
    try {
      const compact = chats.map((c, cIdx) => ({
        ...c,
        messages: (c.messages || []).map((m, mIdx, arr) => {
          const isRecent = cIdx === 0 && mIdx >= arr.length - 4;
          if (isRecent || !Array.isArray(m.attachments)) return m;
          return {
            ...m,
            imageUrl: null,
            attachments: m.attachments.map((a) => ({
              kind: a.kind,
              name: a.name,
              size: a.size,
            })),
          };
        }),
      }));
      localStorage.setItem(STORAGE_KEYS.CHATS, JSON.stringify(compact));
    } catch {
      // ignore if still over quota
    }
  }

  function safeSetActiveChat(id) {
    activeChatId = id;
    try {
      localStorage.setItem(STORAGE_KEYS.ACTIVE_CHAT, id);
    } catch {
      // ignore
    }
  }

  function ensureActiveChat() {
    if (!chats.length) {
      const first = createChatObj();
      chats.unshift(first);
      safeSetActiveChat(first.id);
      saveChats();
    } else if (!chats.some((c) => c.id === activeChatId)) {
      safeSetActiveChat(chats[0].id);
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
    return (url || DEFAULT_SETTINGS.baseUrl)
      .trim()
      .replace(/\/+$/, "")
      .replace(/\/chat\/completions$/i, "");
  }

  function isLocalHost() {
    const h = (location.hostname || "").toLowerCase();
    return h === "127.0.0.1" || h === "localhost" || h === "::1" || h === "[::1]";
  }

  function isSeekUpstreamUrl(baseUrl) {
    const normalized = normalizeBaseUrl(baseUrl).toLowerCase();
    return normalized.includes("100milionseek.top") || normalized.includes("100millionseek.top");
  }

  async function fetchWithSingleRetry(url, init) {
    try {
      return await fetch(url, init);
    } catch (err) {
      if (err && err.name === "AbortError") throw err;
      await new Promise((r) => setTimeout(r, 1200));
      return await fetch(url, init);
    }
  }

  async function postChatCompletion(baseUrl, apiKey, payload, signal) {
    const directUrl = normalizeBaseUrl(baseUrl) + "/chat/completions";
    const headers = {
      "Content-Type": "application/json",
      Authorization: "Bearer " + apiKey.trim(),
    };
    const isSeekUpstream = isSeekUpstreamUrl(baseUrl);
    const useKeepaliveStream = isSeekUpstream && !isLocalHost();
    const requestPayload = isSeekUpstream
      ? { ...payload, tool_choice: "none", stream: useKeepaliveStream ? true : Boolean(payload.stream) }
      : payload;
    const body = JSON.stringify(requestPayload);

    if (isSeekUpstream) {
      const host = (location.hostname || "").toLowerCase();
      if (!isLocalHost() && !host.endsWith(".vercel.app")) {
        return await fetchWithSingleRetry("https://seekchat-web.vercel.app/api/chat", {
          method: "POST",
          headers,
          body,
          signal,
        });
      }

      try {
        const proxyRes = await fetchWithSingleRetry("/proxy/v1/chat/completions", {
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

    return await fetchWithSingleRetry(directUrl, { method: "POST", headers, body, signal });
  }

  async function fetchModelsList(baseUrl, apiKey) {
    const headers = { Authorization: "Bearer " + apiKey.trim() };
    const isSeekUpstream = isSeekUpstreamUrl(baseUrl);

    if (isSeekUpstream) {
      const host = (location.hostname || "").toLowerCase();
      if (!isLocalHost() && !host.endsWith(".vercel.app")) {
        return await fetch("https://seekchat-web.vercel.app/api/chat?target=models", {
          method: "GET",
          headers,
        });
      }
      try {
        const proxyRes = await fetch("/proxy/v1/models", { method: "GET", headers });
        if (proxyRes.status !== 404 && proxyRes.status !== 405) {
          return proxyRes;
        }
      } catch {
        // fall through to direct
      }
    }

    return await fetch(normalizeBaseUrl(baseUrl) + "/models", { method: "GET", headers });
  }

  function applyTheme(theme) {
    const t = theme === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", t);
    try {
      localStorage.setItem(STORAGE_KEYS.THEME, t);
    } catch {
      // ignore
    }
    els.themeToggleBtn.textContent = t === "dark" ? "☀" : "☾";
  }

  function updateStatusUI() {
    const hasKey = Boolean(settings.apiKey && settings.apiKey.trim());
    els.setupBanner.classList.toggle("hidden", hasKey);
  }

  function renderChatList() {
    els.chatList.innerHTML = "";
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? chats.filter((c) => {
          if ((c.title || "").toLowerCase().includes(q)) return true;
          return (c.messages || []).some((m) => (m.content || "").toLowerCase().includes(q));
        })
      : chats;

    if (!filtered.length) {
      const empty = document.createElement("div");
      empty.className = "chat-empty-search";
      empty.textContent = "No matching chats";
      els.chatList.appendChild(empty);
      return;
    }

    filtered.forEach((chat) => {
      const btn = document.createElement("div");
      btn.className = "chat-item" + (chat.id === activeChatId ? " active" : "");
      btn.setAttribute("role", "button");
      btn.tabIndex = 0;

      const titleSpan = document.createElement("span");
      titleSpan.className = "chat-item-title";
      titleSpan.textContent = chat.title || "New Chat";

      const actionsWrap = document.createElement("div");
      actionsWrap.className = "chat-item-actions";

      const renameBtn = document.createElement("button");
      renameBtn.className = "chat-item-btn";
      renameBtn.type = "button";
      renameBtn.title = "Rename chat";
      renameBtn.textContent = "✎";
      renameBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        renameChatInline(chat, titleSpan);
      });

      const delBtn = document.createElement("button");
      delBtn.className = "chat-item-btn del";
      delBtn.type = "button";
      delBtn.title = "Delete chat";
      delBtn.textContent = "✕";
      delBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        deleteChat(chat.id);
      });

      btn.addEventListener("click", () => {
        editingMessageIndex = -1;
        safeSetActiveChat(chat.id);
        closeSidebar();
        renderAll();
      });

      btn.addEventListener("dblclick", (e) => {
        e.stopPropagation();
        renameChatInline(chat, titleSpan);
      });

      btn.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          btn.click();
        }
      });

      actionsWrap.appendChild(renameBtn);
      actionsWrap.appendChild(delBtn);
      btn.appendChild(titleSpan);
      btn.appendChild(actionsWrap);
      els.chatList.appendChild(btn);
    });
  }

  function renameChatInline(chat, titleSpan) {
    const input = document.createElement("input");
    input.type = "text";
    input.className = "chat-search";
    input.value = chat.title || "New Chat";
    titleSpan.replaceWith(input);
    input.focus();
    input.select();

    const commit = () => {
      const next = input.value.trim();
      if (next) chat.title = next.slice(0, 60);
      saveChats();
      renderAll();
    };

    input.addEventListener("blur", commit);
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") {
        e.preventDefault();
        input.blur();
      } else if (e.key === "Escape") {
        renderAll();
      }
    });
  }

  function deleteChat(id) {
    chats = chats.filter((c) => c.id !== id);
    if (!chats.length) {
      const fresh = createChatObj();
      chats.push(fresh);
      safeSetActiveChat(fresh.id);
    } else if (activeChatId === id) {
      safeSetActiveChat(chats[0].id);
    }
    editingMessageIndex = -1;
    saveChats();
    renderAll();
  }

  function extForLang(lang) {
    const map = {
      html: "html",
      htm: "html",
      svg: "svg",
      javascript: "js",
      js: "js",
      typescript: "ts",
      ts: "ts",
      python: "py",
      py: "py",
      css: "css",
      json: "json",
      sql: "sql",
      bash: "sh",
      sh: "sh",
      powershell: "ps1",
      ps1: "ps1",
      markdown: "md",
      md: "md",
    };
    return map[(lang || "").toLowerCase()] || "txt";
  }

  function downloadTextFile(filename, content, mime = "text/plain;charset=utf-8") {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function openCodePreview(lang, codeText) {
    const lower = (lang || "").toLowerCase();
    const isSvg = lower === "svg";
    const htmlDoc = isSvg
      ? `<!DOCTYPE html><html><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#111;">${codeText}</body></html>`
      : codeText;
    previewState = {
      html: htmlDoc,
      filename: isSvg ? "graphic.svg" : "index.html",
      raw: codeText,
    };
    els.previewModalTitle.textContent = isSvg ? "SVG Preview" : "HTML Preview";
    els.previewFrame.srcdoc = htmlDoc;
    els.previewModal.classList.remove("hidden");
  }

  function closeCodePreview() {
    els.previewModal.classList.add("hidden");
    els.previewFrame.srcdoc = "";
  }

  // Safe DOM-based Markdown renderer
  function renderMarkdownInto(container, text) {
    container.innerHTML = "";
    const normalized = (text || "").replace(/\r\n/g, "\n");
    const segments = [];
    const fenceRegex = /\`\`\`([a-zA-Z0-9_-]*)\n([\s\S]*?)\`\`\`/g;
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

        const actions = document.createElement("div");
        actions.className = "code-actions";
        const lowerLang = seg.lang.toLowerCase();
        const looksHtml =
          lowerLang === "html" ||
          lowerLang === "htm" ||
          lowerLang === "svg" ||
          (lowerLang === "xml" && seg.content.includes("<svg"));

        if (looksHtml) {
          const previewBtn = document.createElement("button");
          previewBtn.className = "btn btn-ghost btn-sm";
          previewBtn.type = "button";
          previewBtn.textContent = "Preview";
          previewBtn.addEventListener("click", () => openCodePreview(lowerLang, seg.content));
          actions.appendChild(previewBtn);
        }

        const dlBtn = document.createElement("button");
        dlBtn.className = "btn btn-ghost btn-sm";
        dlBtn.type = "button";
        dlBtn.textContent = "Download";
        dlBtn.addEventListener("click", () => {
          downloadTextFile(`snippet.${extForLang(seg.lang)}`, seg.content);
        });
        actions.appendChild(dlBtn);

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
        actions.appendChild(copyBtn);

        header.appendChild(langEl);
        header.appendChild(actions);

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

  function isTableRow(line) {
    const trimmed = line.trim();
    return trimmed.startsWith("|") && trimmed.endsWith("|") && trimmed.length > 2;
  }

  function isTableDivider(line) {
    return /^\|(?:\s*:?-+:?\s*\|)+$/.test(line.trim());
  }

  function splitTableRow(line) {
    return line
      .trim()
      .slice(1, -1)
      .split("|")
      .map((c) => c.trim());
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

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const headingMatch = /^(#{1,3})\s+(.+)$/.exec(line);
      const ulMatch = /^\s*[-*]\s+(.+)$/.exec(line);
      const olMatch = /^\s*\d+\.\s+(.+)$/.exec(line);
      const quoteMatch = /^\s*>\s?(.*)$/.exec(line);
      const hrMatch = /^\s*([-*_])\1{2,}\s*$/.test(line);

      if (!line.trim()) {
        flushPara();
        flushList();
        continue;
      }

      if (isTableRow(line) && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
        flushPara();
        flushList();
        const wrap = document.createElement("div");
        wrap.className = "table-wrap";
        const table = document.createElement("table");
        const thead = document.createElement("thead");
        const headTr = document.createElement("tr");
        splitTableRow(line).forEach((cell) => {
          const th = document.createElement("th");
          appendInlineFormatted(th, cell);
          headTr.appendChild(th);
        });
        thead.appendChild(headTr);
        table.appendChild(thead);

        const tbody = document.createElement("tbody");
        i += 2;
        while (i < lines.length && isTableRow(lines[i])) {
          const tr = document.createElement("tr");
          splitTableRow(lines[i]).forEach((cell) => {
            const td = document.createElement("td");
            appendInlineFormatted(td, cell);
            tr.appendChild(td);
          });
          tbody.appendChild(tr);
          i++;
        }
        i--;
        table.appendChild(tbody);
        wrap.appendChild(table);
        container.appendChild(wrap);
        continue;
      }

      if (hrMatch) {
        flushPara();
        flushList();
        container.appendChild(document.createElement("hr"));
        continue;
      }

      if (quoteMatch) {
        flushPara();
        flushList();
        const bq = document.createElement("blockquote");
        appendInlineFormatted(bq, quoteMatch[1]);
        container.appendChild(bq);
        continue;
      }

      if (headingMatch) {
        flushPara();
        flushList();
        const tag = "h" + headingMatch[1].length;
        const h = document.createElement(tag);
        appendInlineFormatted(h, headingMatch[2]);
        container.appendChild(h);
        continue;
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
        continue;
      }

      flushList();
      paraLines.push(line);
    }

    flushPara();
    flushList();
  }

  function appendInlineFormatted(parent, text) {
    const tokenRegex =
      /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*|~~[^~]+~~|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>"')\]]+)/g;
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
      } else if (token.startsWith("*")) {
        const em = document.createElement("em");
        em.textContent = token.slice(1, -1);
        parent.appendChild(em);
      } else if (token.startsWith("~~")) {
        const del = document.createElement("del");
        del.textContent = token.slice(2, -2);
        parent.appendChild(del);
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
      } else if (token.startsWith("http://") || token.startsWith("https://")) {
        const a = document.createElement("a");
        a.href = token;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = token;
        parent.appendChild(a);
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

    chat.messages.forEach((msg, idx) => {
      const row = document.createElement("div");
      row.className = "message-row " + msg.role;

      const meta = document.createElement("div");
      meta.className = "message-meta";
      const labelSpan = document.createElement("span");
      labelSpan.textContent =
        msg.role === "user" ? "You" : msg.role === "error" ? "Error" : settings.model || "Assistant";
      meta.appendChild(labelSpan);

      const actions = document.createElement("div");
      actions.className = "msg-actions";

      if (msg.content) {
        const copyMsgBtn = document.createElement("button");
        copyMsgBtn.className = "msg-action-btn";
        copyMsgBtn.type = "button";
        copyMsgBtn.textContent = "Copy";
        copyMsgBtn.addEventListener("click", () => {
          navigator.clipboard?.writeText(msg.content);
          copyMsgBtn.textContent = "Copied!";
          setTimeout(() => {
            copyMsgBtn.textContent = "Copy";
          }, 1400);
        });
        actions.appendChild(copyMsgBtn);
      }

      if (msg.role === "user" && !activeAbortController) {
        const editBtn = document.createElement("button");
        editBtn.className = "msg-action-btn";
        editBtn.type = "button";
        editBtn.textContent = "Edit";
        editBtn.addEventListener("click", () => {
          editingMessageIndex = idx;
          renderMessages();
        });
        actions.appendChild(editBtn);
      }

      if ((msg.role === "assistant" || msg.role === "error") && !activeAbortController) {
        const regenBtn = document.createElement("button");
        regenBtn.className = "msg-action-btn";
        regenBtn.type = "button";
        regenBtn.textContent = "Regenerate";
        regenBtn.addEventListener("click", () => regenerateFromIndex(idx));
        actions.appendChild(regenBtn);
      }

      if (!activeAbortController) {
        const delMsgBtn = document.createElement("button");
        delMsgBtn.className = "msg-action-btn";
        delMsgBtn.type = "button";
        delMsgBtn.textContent = "Delete";
        delMsgBtn.addEventListener("click", () => {
          chat.messages.splice(idx, 1);
          editingMessageIndex = -1;
          saveChats();
          renderAll();
        });
        actions.appendChild(delMsgBtn);
      }

      meta.appendChild(actions);

      const bubble = document.createElement("div");
      bubble.className = "message-bubble";

      if (msg.imageUrl) {
        const img = document.createElement("img");
        img.className = "msg-image";
        img.src = msg.imageUrl;
        img.alt = "Uploaded attachment";
        bubble.appendChild(img);
      }

      if (Array.isArray(msg.attachments) && msg.attachments.length) {
        const filesWrap = document.createElement("div");
        filesWrap.className = "msg-attachments";
        msg.attachments.forEach((att) => {
          if (att.kind === "image" && att.dataUrl) {
            const img = document.createElement("img");
            img.className = "msg-image";
            img.src = att.dataUrl;
            img.alt = att.name || "Uploaded image";
            bubble.appendChild(img);
          } else if (att.kind === "text") {
            const chip = document.createElement("span");
            chip.className = "msg-file-chip";
            chip.textContent = `${att.name} (${formatBytes(att.size)})`;
            filesWrap.appendChild(chip);
          }
        });
        if (filesWrap.childNodes.length) {
          bubble.appendChild(filesWrap);
        }
      }

      if (msg.role === "user" && editingMessageIndex === idx) {
        const editWrap = document.createElement("div");
        editWrap.className = "edit-msg-wrap";
        const ta = document.createElement("textarea");
        ta.className = "edit-msg-textarea";
        ta.value = msg.content || "";
        const btnRow = document.createElement("div");
        btnRow.className = "edit-msg-actions";

        const cancelBtn = document.createElement("button");
        cancelBtn.className = "btn btn-ghost btn-sm";
        cancelBtn.type = "button";
        cancelBtn.textContent = "Cancel";
        cancelBtn.addEventListener("click", () => {
          editingMessageIndex = -1;
          renderMessages();
        });

        const saveResendBtn = document.createElement("button");
        saveResendBtn.className = "btn btn-primary btn-sm";
        saveResendBtn.type = "button";
        saveResendBtn.textContent = "Save & Resend";
        saveResendBtn.addEventListener("click", () => {
          const updatedText = ta.value.trim();
          if (!updatedText && (!msg.attachments || !msg.attachments.length)) return;
          msg.content = updatedText;
          chat.messages.splice(idx + 1);
          editingMessageIndex = -1;
          saveChats();
          renderAll();
          runCompletionForChat(chat);
        });

        btnRow.appendChild(cancelBtn);
        btnRow.appendChild(saveResendBtn);
        editWrap.appendChild(ta);
        editWrap.appendChild(btnRow);
        bubble.appendChild(editWrap);
      } else if (msg.role === "user") {
        if (msg.content) {
          const textNode = document.createElement("p");
          textNode.textContent = msg.content;
          bubble.appendChild(textNode);
        }
      } else {
        if (msg.reasoning) {
          const details = document.createElement("details");
          details.className = "thinking-block";
          if (!msg.content) details.open = true;
          const summary = document.createElement("summary");
          summary.textContent = msg.content ? "Reasoning" : "Thinking...";
          const body = document.createElement("div");
          body.className = "thinking-content";
          body.textContent = msg.reasoning;
          details.appendChild(summary);
          details.appendChild(body);
          bubble.appendChild(details);
        }
        const mdHost = document.createElement("div");
        const waitingText = msg.pendingLabel || "...";
        renderMarkdownInto(mdHost, msg.content || (msg.reasoning ? "" : waitingText));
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
    const nonErrorMsgs = chat.messages.filter((m) => m.role !== "error");
    const limit = Number(settings.historyLimit || 0);
    const slice = limit > 0 ? nonErrorMsgs.slice(-limit) : nonErrorMsgs;

    slice.forEach((m) => {
      if (m.role === "user") {
        const atts = Array.isArray(m.attachments) ? m.attachments : [];
        const textAtts = atts.filter((a) => a.kind === "text" && a.text);
        const imageAtts = atts.filter((a) => a.kind === "image" && a.dataUrl);
        if (m.imageUrl && !imageAtts.length) {
          imageAtts.push({ dataUrl: m.imageUrl });
        }

        let combinedText = m.content || "";
        if (textAtts.length) {
          const blocks = textAtts
            .map((a) => `[Attached file: ${a.name}]\n\`\`\`\n${a.text}\n\`\`\``)
            .join("\n\n");
          combinedText = combinedText ? `${combinedText}\n\n${blocks}` : blocks;
        }

        if (imageAtts.length) {
          const parts = [{ type: "text", text: combinedText || "Describe this image." }];
          imageAtts.forEach((img) => {
            parts.push({ type: "image_url", image_url: { url: img.dataUrl } });
          });
          apiMessages.push({ role: "user", content: parts });
        } else {
          apiMessages.push({ role: "user", content: combinedText });
        }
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

  function regenerateFromIndex(idx) {
    const chat = getActiveChat();
    if (!chat.messages.length || activeAbortController) return;
    let cutAt = idx;
    while (cutAt > 0 && chat.messages[cutAt - 1].role !== "user") {
      cutAt--;
    }
    if (cutAt <= 0 && chat.messages[0]?.role !== "user") return;
    chat.messages.splice(cutAt);
    saveChats();
    renderAll();
    runCompletionForChat(chat);
  }

  async function sendPrompt(text) {
    const trimmed = (text || "").trim();
    if (pendingAttachments.some((a) => a.loading)) return;
    const validAttachments = pendingAttachments.filter((a) => !a.error);
    if (!trimmed && !validAttachments.length) return;

    if (!settings.apiKey || !settings.apiKey.trim()) {
      openSettings();
      showTestMessage("Please enter your API key first and click Save.", false);
      return;
    }

    const chat = getActiveChat();
    if (chat.messages.length === 0) {
      const titleSeed = trimmed || validAttachments[0]?.name || "New Chat";
      chat.title = titleSeed.slice(0, 42) + (titleSeed.length > 42 ? "..." : "");
    }

    chat.messages.push({
      role: "user",
      content: trimmed,
      attachments: validAttachments.map((a) => ({
        kind: a.kind,
        name: a.name,
        size: a.size,
        dataUrl: a.dataUrl,
        text: a.text,
      })),
    });

    clearPendingAttachments();
    els.promptInput.value = "";
    autoResizeTextarea();
    await runCompletionForChat(chat);
  }

  async function runCompletionForChat(chat) {
    const assistantMsg = {
      role: "assistant",
      content: "",
      reasoning: "",
      pendingLabel: "Waiting for server...",
    };
    chat.messages.push(assistantMsg);
    saveChats();
    renderAll();

    setBusy(true);
    activeAbortController = new AbortController();
    const startedAt = Date.now();
    const waitTicker = setInterval(() => {
      if (!assistantMsg.content && !assistantMsg.reasoning && assistantMsg.pendingLabel) {
        const sec = Math.floor((Date.now() - startedAt) / 1000);
        assistantMsg.pendingLabel = `Waiting for server... (${sec}s)`;
        renderMessages();
      }
    }, 1000);

    const payload = {
      model: (settings.model || DEFAULT_SETTINGS.model).trim(),
      messages: buildApiMessages(chat).slice(0, -1),
      temperature: Number(settings.temperature ?? 0.7),
      stream: Boolean(settings.stream),
    };
    const maxTok = Number(settings.maxTokens);
    if (Number.isFinite(maxTok) && maxTok >= 64) {
      payload.max_tokens = Math.floor(maxTok);
    }

    const handleSseLine = (rawLine, deferRender = false) => {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) return false;
      const data = line.slice(5).trim();
      if (data === "[DONE]") return true;
      try {
        const json = JSON.parse(data);
        if (json.error) {
          throw new Error(json.error.message || JSON.stringify(json.error));
        }
        const choice = json.choices?.[0];
        const deltaReasoning = choice?.delta?.reasoning_content;
        const deltaContent = choice?.delta?.content;
        let updated = false;
        if (typeof deltaReasoning === "string" && deltaReasoning.length) {
          assistantMsg.reasoning += deltaReasoning;
          updated = true;
        }
        if (typeof deltaContent === "string" && deltaContent.length) {
          assistantMsg.content += deltaContent;
          updated = true;
        }
        if (updated && !deferRender) renderMessages();
      } catch (parseErr) {
        if (parseErr instanceof SyntaxError) {
          // ignore partial SSE JSON
        } else {
          throw parseErr;
        }
      }
      return false;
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
      if (contentType.includes("text/event-stream") && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let finished = false;
        const deferRender = !payload.stream;

        while (!finished) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const rawLine of lines) {
            if (handleSseLine(rawLine, deferRender)) {
              finished = true;
              break;
            }
          }
        }

        if (!finished && buffer.trim()) {
          handleSseLine(buffer, deferRender);
        }
      } else {
        const rawText = await res.text();
        if (rawText.trimStart().startsWith("data:") || rawText.trimStart().startsWith(":")) {
          for (const rawLine of rawText.split("\n")) {
            if (handleSseLine(rawLine, !payload.stream)) break;
          }
        } else {
          const json = JSON.parse(rawText);
          if (json.error) {
            throw new Error(json.error.message || JSON.stringify(json.error));
          }
          const msgObj = json.choices?.[0]?.message;
          if (typeof msgObj?.reasoning_content === "string") {
            assistantMsg.reasoning = msgObj.reasoning_content;
          }
          assistantMsg.content = msgObj?.content || "";
        }
      }

      delete assistantMsg.pendingLabel;
      if (!assistantMsg.content && !assistantMsg.reasoning) {
        assistantMsg.content = "(No response content returned.)";
      } else if (!assistantMsg.content && assistantMsg.reasoning) {
        assistantMsg.content = "(Model stopped after reasoning without a final answer.)";
      }
    } catch (err) {
      delete assistantMsg.pendingLabel;
      if (err.name === "AbortError") {
        if (!assistantMsg.content && !assistantMsg.reasoning) {
          assistantMsg.content = "(Generation stopped.)";
        }
      } else if (assistantMsg.content || assistantMsg.reasoning) {
        assistantMsg.content += `\n\n[Stream interrupted: ${err.message || "Network error"}]`;
      } else {
        chat.messages.pop();
        const detail = err?.message || "Network error";
        const isFetchErr = err instanceof TypeError;
        const msg = isFetchErr
          ? `Connection failed (${detail}). Please check your internet connection or Base URL in Settings.`
          : detail;
        chat.messages.push({ role: "error", content: msg });
      }
    } finally {
      clearInterval(waitTicker);
      delete assistantMsg.pendingLabel;
      activeAbortController = null;
      setBusy(false);
      saveChats();
      renderAll();
    }
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes < 1024) return `${bytes || 0} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (pdfJsLoadPromise) return pdfJsLoadPromise;
    pdfJsLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = PDFJS_URL;
      script.onload = () => {
        if (!window.pdfjsLib) {
          reject(new Error("PDF parser failed to initialize."));
          return;
        }
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
        resolve(window.pdfjsLib);
      };
      script.onerror = () => reject(new Error("Could not load PDF parser."));
      document.head.appendChild(script);
    });
    return pdfJsLoadPromise;
  }

  async function extractPdfText(file) {
    const pdfjsLib = await loadPdfJs();
    const buffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
    const chunks = [];
    let totalLen = 0;

    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const pageText = content.items.map((item) => item.str).join(" ").trim();
      if (pageText) {
        const block = `--- Page ${i} ---\n${pageText}`;
        if (totalLen + block.length > MAX_TEXT_CHARS) {
          chunks.push(block.slice(0, MAX_TEXT_CHARS - totalLen) + "\n[...truncated]");
          break;
        }
        chunks.push(block);
        totalLen += block.length;
      }
    }

    const combined = chunks.join("\n\n").trim();
    if (!combined) {
      throw new Error("No extractable text found in PDF.");
    }
    return combined;
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Failed to read image."));
      reader.readAsDataURL(file);
    });
  }

  function renderAttachmentPreview() {
    els.attachmentPreview.innerHTML = "";
    if (!pendingAttachments.length) {
      els.attachmentPreview.classList.add("hidden");
      return;
    }
    els.attachmentPreview.classList.remove("hidden");

    pendingAttachments.forEach((att) => {
      const chip = document.createElement("div");
      chip.className = "attachment-chip";

      if (att.kind === "image" && att.dataUrl) {
        const img = document.createElement("img");
        img.src = att.dataUrl;
        img.alt = att.name;
        chip.appendChild(img);
      }

      const nameEl = document.createElement("span");
      nameEl.className = "attachment-chip-name";
      nameEl.textContent = att.name;
      chip.appendChild(nameEl);

      const metaEl = document.createElement("span");
      metaEl.className = "attachment-chip-meta";
      if (att.loading) {
        metaEl.textContent = "Reading...";
      } else if (att.error) {
        metaEl.textContent = att.error;
      } else {
        metaEl.textContent = formatBytes(att.size);
      }
      chip.appendChild(metaEl);

      const rmBtn = document.createElement("button");
      rmBtn.className = "icon-btn btn-xs";
      rmBtn.type = "button";
      rmBtn.title = "Remove attachment";
      rmBtn.textContent = "✕";
      rmBtn.addEventListener("click", () => {
        pendingAttachments = pendingAttachments.filter((item) => item.id !== att.id);
        renderAttachmentPreview();
      });
      chip.appendChild(rmBtn);

      els.attachmentPreview.appendChild(chip);
    });
  }

  async function handleFilesSelected(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    for (const file of files) {
      const id = uid();
      const entry = {
        id,
        kind: file.type.startsWith("image/") ? "image" : "text",
        name: file.name || `pasted-${Date.now()}.png`,
        size: file.size,
        loading: true,
      };
      pendingAttachments.push(entry);
      renderAttachmentPreview();

      try {
        if (entry.kind === "image") {
          entry.dataUrl = await readFileAsDataUrl(file);
        } else if (file.type === "application/pdf" || /\.pdf$/i.test(entry.name)) {
          entry.text = await extractPdfText(file);
        } else {
          let txt = await file.text();
          if (txt.includes("\u0000")) {
            throw new Error("Binary file not supported.");
          }
          if (txt.length > MAX_TEXT_CHARS) {
            txt = txt.slice(0, MAX_TEXT_CHARS) + "\n[...truncated]";
          }
          entry.text = txt;
        }
      } catch (err) {
        entry.error = err.message || "Failed to read file.";
      } finally {
        entry.loading = false;
        renderAttachmentPreview();
      }
    }
  }

  function clearPendingAttachments() {
    pendingAttachments = [];
    els.fileInput.value = "";
    renderAttachmentPreview();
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
    els.maxTokensInput.value = settings.maxTokens || "";
    els.historyLimitInput.value = String(settings.historyLimit || 0);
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
    editingMessageIndex = -1;
    saveChats();
    safeSetActiveChat(fresh.id);
    closeSidebar();
    renderAll();
    els.promptInput.focus();
  });

  els.chatSearchInput.addEventListener("input", () => {
    searchQuery = els.chatSearchInput.value || "";
    renderChatList();
  });

  els.clearChatBtn.addEventListener("click", () => {
    const chat = getActiveChat();
    chat.messages = [];
    chat.title = "New Chat";
    editingMessageIndex = -1;
    saveChats();
    renderAll();
  });

  els.exportChatBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const isHidden = els.exportMenu.classList.toggle("hidden");
    els.exportChatBtn.setAttribute("aria-expanded", String(!isHidden));
  });

  els.exportMdBtn.addEventListener("click", () => {
    els.exportMenu.classList.add("hidden");
    const chat = getActiveChat();
    const md = [
      `# ${chat.title || "Chat"}`,
      "",
      ...chat.messages.map((m) => {
        const who = m.role === "user" ? "User" : m.role === "error" ? "Error" : "Assistant";
        return `## ${who}\n\n${m.content || ""}\n`;
      }),
    ].join("\n");
    const slug = (chat.title || "chat").replace(/[^a-z0-9_-]+/gi, "_");
    downloadTextFile(`${slug}.md`, md, "text/markdown;charset=utf-8");
  });

  els.exportJsonBtn.addEventListener("click", () => {
    els.exportMenu.classList.add("hidden");
    const chat = getActiveChat();
    const slug = (chat.title || "chat").replace(/[^a-z0-9_-]+/gi, "_");
    downloadTextFile(`${slug}.json`, JSON.stringify(chat, null, 2), "application/json");
  });

  document.addEventListener("click", (e) => {
    if (!els.exportMenu.classList.contains("hidden") && !e.target.closest(".export-menu-wrap")) {
      els.exportMenu.classList.add("hidden");
      els.exportChatBtn.setAttribute("aria-expanded", "false");
    }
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

  els.promptInput.addEventListener("paste", (e) => {
    const items = Array.from(e.clipboardData?.items || []);
    const files = items
      .filter((item) => item.kind === "file")
      .map((item) => item.getAsFile())
      .filter(Boolean);
    if (files.length) {
      e.preventDefault();
      handleFilesSelected(files);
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

  els.fileInput.addEventListener("change", () => {
    handleFilesSelected(els.fileInput.files);
    els.fileInput.value = "";
  });

  els.chatForm.addEventListener("dragover", (e) => {
    e.preventDefault();
  });

  els.chatForm.addEventListener("drop", (e) => {
    e.preventDefault();
    if (e.dataTransfer?.files?.length) {
      handleFilesSelected(e.dataTransfer.files);
    }
  });

  els.openSettingsBtn.addEventListener("click", openSettings);
  els.bannerSettingsBtn.addEventListener("click", openSettings);
  els.closeSettingsBtn.addEventListener("click", closeSettings);
  els.settingsModal.addEventListener("click", (e) => {
    if (e.target === els.settingsModal) closeSettings();
  });

  els.closePreviewBtn.addEventListener("click", closeCodePreview);
  els.previewModal.addEventListener("click", (e) => {
    if (e.target === els.previewModal) closeCodePreview();
  });

  els.previewOpenTabBtn.addEventListener("click", () => {
    const blob = new Blob([previewState.html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener,noreferrer");
  });

  els.previewDownloadBtn.addEventListener("click", () => {
    downloadTextFile(previewState.filename, previewState.raw || previewState.html);
  });

  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openSidebar();
      els.chatSearchInput.focus();
    } else if (e.key === "Escape") {
      if (!els.previewModal.classList.contains("hidden")) closeCodePreview();
      if (!els.settingsModal.classList.contains("hidden")) closeSettings();
      if (!els.exportMenu.classList.contains("hidden")) els.exportMenu.classList.add("hidden");
    }
  });

  els.toggleKeyVisBtn.addEventListener("click", () => {
    const isPass = els.apiKeyInput.type === "password";
    els.apiKeyInput.type = isPass ? "text" : "password";
    els.toggleKeyVisBtn.textContent = isPass ? "Hide" : "Show";
  });

  els.temperatureInput.addEventListener("input", () => {
    els.tempValueLabel.textContent = els.temperatureInput.value;
  });

  els.fetchModelsBtn.addEventListener("click", async () => {
    const key = els.apiKeyInput.value.trim();
    const base = normalizeBaseUrl(els.baseUrlInput.value);
    if (!key) {
      showTestMessage("Enter an API key first.", false);
      return;
    }
    showTestMessage("Fetching models...", true);
    try {
      const res = await fetchModelsList(base, key);
      if (!res.ok) {
        const txt = await res.text();
        showTestMessage(`Model fetch failed (${res.status}): ${txt.slice(0, 120)}`, false);
        return;
      }
      const data = await res.json();
      const ids = (Array.isArray(data?.data) ? data.data : [])
        .map((m) => m.id)
        .filter(Boolean);
      if (ids.length) {
        els.modelSuggestions.innerHTML = "";
        ids.forEach((id) => {
          const opt = document.createElement("option");
          opt.value = id;
          els.modelSuggestions.appendChild(opt);
        });
      }
      const rem = res.headers.get("x-quota-remaining");
      const lim = res.headers.get("x-quota-limit");
      const quotaNote = rem && lim ? ` · Quota left: ${Number(rem).toLocaleString()} / ${Number(lim).toLocaleString()}` : "";
      showTestMessage(`Loaded ${ids.length} model(s): ${ids.join(", ")}${quotaNote}`, true);
    } catch {
      showTestMessage("Could not fetch models from endpoint.", false);
    }
  });

  els.settingsForm.addEventListener("submit", (e) => {
    e.preventDefault();
    settings = {
      apiKey: els.apiKeyInput.value.trim(),
      baseUrl: normalizeBaseUrl(els.baseUrlInput.value),
      model: els.modelInput.value.trim() || DEFAULT_SETTINGS.model,
      systemPrompt: els.systemPromptInput.value.trim(),
      maxTokens: els.maxTokensInput.value ? Number(els.maxTokensInput.value) : "",
      historyLimit: Number(els.historyLimitInput.value || 0),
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
        stream: true,
      });
      if (!res.ok) {
        const ms = Math.round(performance.now() - t0);
        const txt = await res.text();
        showTestMessage(`Failed (${res.status}) in ${ms}ms: ${txt.slice(0, 140)}`, false);
        return;
      }
      const raw = await res.text();
      const ms = Math.round(performance.now() - t0);
      if (raw.includes('"error"')) {
        try {
          const lines = raw.split("\n").filter((l) => l.trim().startsWith("data:"));
          for (const l of lines) {
            const d = l.replace(/^data:\s*/, "").trim();
            if (d && d !== "[DONE]") {
              const parsed = JSON.parse(d);
              if (parsed.error) {
                showTestMessage(`Failed in ${ms}ms: ${parsed.error.message || d}`, false);
                return;
              }
            }
          }
        } catch {
          // fallback message below
        }
        showTestMessage(`Failed in ${ms}ms: ${raw.slice(0, 140)}`, false);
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
    els.maxTokensInput.value = "";
    els.historyLimitInput.value = "0";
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
    searchQuery = "";
    els.chatSearchInput.value = "";
    editingMessageIndex = -1;
    ensureActiveChat();
    renderAll();
    openSettings();
    showTestMessage("All local keys and chats wiped.", true);
  });

  // Init
  applyTheme(localStorage.getItem(STORAGE_KEYS.THEME) || "dark");
  ensureActiveChat();
  renderAll();
})();
