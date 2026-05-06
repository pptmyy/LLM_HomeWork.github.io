const apiUrlInput = document.querySelector("#api-url");
const modelNameInput = document.querySelector("#model-name");
const webEnabledInput = document.querySelector("#web-enabled");
const webDomainInput = document.querySelector("#web-domain");
const apiKeyButton = document.querySelector("#api-key-button");
const apiKeyStatus = document.querySelector("#api-key-status");
const webTokenButton = document.querySelector("#web-token-button");
const webTokenStatus = document.querySelector("#web-token-status");
const secretDialog = document.querySelector("#secret-dialog");
const secretForm = document.querySelector("#secret-form");
const secretTitle = document.querySelector("#secret-title");
const secretHelp = document.querySelector("#secret-help");
const secretLabel = document.querySelector("#secret-label");
const secretInput = document.querySelector("#secret-input");
const secretCancel = document.querySelector("#secret-cancel");
const chatForm = document.querySelector("#chat-form");
const userInput = document.querySelector("#user-input");
const sendButton = document.querySelector("#send-button");
const clearButton = document.querySelector("#clear-button");
const messagesEl = document.querySelector("#messages");
const statusEl = document.querySelector("#status");
const errorEl = document.querySelector("#error");

const runtimeSecrets = {
  apiKey: "",
  webToken: "",
};

let activeSecretType = "";

const conversation = [
  {
    role: "system",
    content:
      "你是一个清晰、耐心、可靠的多轮对话助手。请结合上下文回答用户问题。",
  },
];

function setBusy(isBusy) {
  sendButton.disabled = isBusy;
  clearButton.disabled = isBusy;
  userInput.disabled = isBusy;
  statusEl.textContent = isBusy ? "正在处理..." : "";
}

function showError(message) {
  errorEl.textContent = message || "";
}

function appendMessage(role, content) {
  const message = document.createElement("article");
  message.className = `message ${role}`;

  const roleEl = document.createElement("div");
  roleEl.className = "message-role";
  roleEl.textContent = role === "user" ? "你" : "助手";

  const contentEl = document.createElement("div");
  contentEl.className = "message-content";
  contentEl.textContent = content;

  message.append(roleEl, contentEl);
  messagesEl.appendChild(message);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function setSecretStatus(type) {
  if (type === "apiKey") {
    apiKeyStatus.textContent = runtimeSecrets.apiKey
      ? "已填写，当前页面关闭或刷新后会清除。"
      : "未填写，仅在当前页面内存中暂存。";
    apiKeyButton.textContent = runtimeSecrets.apiKey ? "更新 Key" : "填写 Key";
    return;
  }

  webTokenStatus.textContent = runtimeSecrets.webToken
    ? "已填写，当前页面关闭或刷新后会清除。"
    : "未填写，仅启用联网搜索时需要。";
  webTokenButton.textContent = runtimeSecrets.webToken ? "更新 Token" : "填写 Token";
}

function openSecretDialog(type) {
  activeSecretType = type;
  secretInput.value = "";

  if (type === "apiKey") {
    secretTitle.textContent = "填写大模型 API Key";
    secretLabel.textContent = "大模型 API Key";
    secretHelp.textContent = "API Key 只会暂存在当前页面内存中，不会写入代码、文件或浏览器存储。";
  } else {
    secretTitle.textContent = "填写联网搜索 Token";
    secretLabel.textContent = "联网搜索 Token";
    secretHelp.textContent = "Token 只会暂存在当前页面内存中，不会写入代码、文件或浏览器存储。";
  }

  if (typeof secretDialog.showModal === "function") {
    secretDialog.showModal();
    secretInput.focus();
    return;
  }

  showError("当前浏览器不支持安全弹窗，请换用新版浏览器。");
}

function validateConfig() {
  const apiKey = runtimeSecrets.apiKey;
  const apiUrl = apiUrlInput.value.trim();
  const model = modelNameInput.value.trim();
  const webEnabled = webEnabledInput.checked;
  const webToken = runtimeSecrets.webToken;
  const webDomain = webDomainInput.value.trim();

  if (!apiKey) {
    throw new Error("请先填写 API Key。");
  }

  if (!apiUrl) {
    throw new Error("请先填写接口地址。");
  }

  if (!model) {
    throw new Error("请先填写模型名称。");
  }

  if (webEnabled && !webToken) {
    throw new Error("启用联网搜索后，请填写联网搜索 Token。");
  }

  return { apiKey, apiUrl, model, webEnabled, webToken, webDomain };
}

function extractReply(data) {
  const content = data?.choices?.[0]?.message?.content;

  if (typeof content === "string" && content.trim()) {
    return content.trim();
  }

  throw new Error("接口返回中没有可显示的模型回复。请确认接口兼容 chat/completions 格式。");
}

function buildMessages(webContext) {
  if (!webContext) {
    return conversation;
  }

  return [
    conversation[0],
    {
      role: "system",
      content: `以下是联网搜索接口返回的参考信息。请优先结合这些信息回答，但如果信息不足，要明确说明。\n\n${webContext}`,
    },
    ...conversation.slice(1),
  ];
}

function summarizeSearchData(data) {
  const candidates =
    data?.search_result ||
    data?.results ||
    data?.items ||
    data?.data?.search_result ||
    data?.data?.results ||
    data?.data ||
    data?.organic ||
    data?.webPages?.value;
  const items = Array.isArray(candidates) ? candidates : [];

  if (items.length > 0) {
    return items
      .slice(0, 5)
      .map((item, index) => {
        const title = item.title || item.name || item.headline || item.website_name || `结果 ${index + 1}`;
        const snippet =
          item.content ||
          item.snippet ||
          item.description ||
          item.summary ||
          item.text ||
          item.media ||
          "";
        const url = item.link || item.url || item.href || item.refer || "";
        return [`${index + 1}. ${title}`, snippet, url].filter(Boolean).join("\n");
      })
      .join("\n\n");
  }

  if (typeof data === "string") {
    return data.slice(0, 3000);
  }

  return JSON.stringify(data, null, 2).slice(0, 3000);
}

function createRequestId() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }

  return `web-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

async function requestWebContext({ webEnabled, webToken, webDomain }, query) {
  if (!webEnabled) {
    return "";
  }

  statusEl.textContent = "正在联网搜索...";

  const response = await fetch("https://open.bigmodel.cn/api/paas/v4/web_search", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${webToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      search_query: query,
      search_engine: "search_std",
      search_intent: false,
      count: 10,
      search_domain_filter: webDomain,
      search_recency_filter: "noLimit",
      content_size: "medium",
      request_id: createRequestId(),
      user_id: "browser-user",
    }),
  });
  const text = await response.text();

  if (!response.ok) {
    throw new Error(`联网接口请求失败：${response.status} ${response.statusText}`);
  }

  try {
    return summarizeSearchData(text ? JSON.parse(text) : {});
  } catch {
    return text.slice(0, 3000);
  }
}

async function requestReply({ apiKey, apiUrl, model }, webContext) {
  statusEl.textContent = "正在生成回复...";

  const response = await fetch(apiUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: buildMessages(webContext),
      temperature: 0.7,
    }),
  });

  const text = await response.text();
  let data;

  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error("接口返回的不是有效 JSON。");
  }

  if (!response.ok) {
    const detail = data?.error?.message || data?.message || response.statusText;
    throw new Error(`请求失败：${detail}`);
  }

  return extractReply(data);
}

chatForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  showError("");

  const content = userInput.value.trim();
  if (!content) {
    showError("请输入要发送的内容。");
    return;
  }

  let config;
  try {
    config = validateConfig();
  } catch (error) {
    showError(error.message);
    return;
  }

  conversation.push({ role: "user", content });
  appendMessage("user", content);
  userInput.value = "";
  setBusy(true);

  try {
    const webContext = await requestWebContext(config, content);
    const reply = await requestReply(config, webContext);
    conversation.push({ role: "assistant", content: reply });
    appendMessage("assistant", reply);
  } catch (error) {
    showError(error.message || "生成失败，请稍后重试。");
  } finally {
    setBusy(false);
    userInput.focus();
  }
});

clearButton.addEventListener("click", () => {
  conversation.splice(1);
  messagesEl.innerHTML = "";
  appendMessage("assistant", "对话已清空。请继续输入问题，我会从新的上下文开始回答。");
  showError("");
  statusEl.textContent = "";
  userInput.focus();
});

apiKeyButton.addEventListener("click", () => {
  openSecretDialog("apiKey");
});

webTokenButton.addEventListener("click", () => {
  openSecretDialog("webToken");
});

secretCancel.addEventListener("click", () => {
  secretDialog.close();
});

secretForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const value = secretInput.value.trim();
  if (!value || !activeSecretType) {
    return;
  }

  runtimeSecrets[activeSecretType] = value;
  setSecretStatus(activeSecretType);
  secretInput.value = "";
  secretDialog.close();
});

userInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    chatForm.requestSubmit();
  }
});
