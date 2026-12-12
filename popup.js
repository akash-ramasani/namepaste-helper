const shared = NamePasteShared;
const PROVIDERS = shared.PROVIDERS;

const tplEl = document.getElementById("tpl");
const subjectEl = document.getElementById("subject");
const enabledEl = document.getElementById("enabled");
const saveBtn = document.getElementById("save");
const exampleBtn = document.getElementById("example");
const statusPill = document.getElementById("statusPill");
const batchStartBtn = document.getElementById("batchStart");
const batchStopBtn = document.getElementById("batchStop");
const listStartBtn = document.getElementById("listStart");
const listStopBtn = document.getElementById("listStop");
const listPagesEl = document.getElementById("listPages");
const charCountEl = document.getElementById("charCount");
const aiHintEl = document.getElementById("aiHint");
const aiPromptsEl = document.getElementById("aiPrompts");
const tabEls = [...document.querySelectorAll(".tab")];
const modeEls = [...document.querySelectorAll('input[name="mode"]')];

const aiBodyEl = document.getElementById("aiBody");
const aiToggleBtn = document.getElementById("aiToggle");
const providerEl = document.getElementById("provider");
const apiKeyEl = document.getElementById("apiKey");
const apiKeyLabelEl = document.getElementById("apiKeyLabel");
const modelEl = document.getElementById("model");
const descriptionEl = document.getElementById("description");

function blankTemplate() {
  return { subject: "", body: "", prompts: {} };
}

// Everything typed in the popup. Each message type keeps its own templates,
// so switching between Static and Custom (AI) never overwrites the other.
// Only the template for the chosen type and tab is on screen.
const templates = {
  static: { connect: blankTemplate(), inmail: blankTemplate() },
  custom: { connect: blankTemplate(), inmail: blankTemplate() }
};

const ai = {
  provider: "anthropic",
  keys: { anthropic: "", openai: "", gemini: "" },
  models: { anthropic: "", openai: "", gemini: "" },
  description: ""
};

// Which template the tabs show: "connect" or "inmail".
let kind = "connect";
// The AI settings open by themselves in Custom (AI). null = not chosen by hand.
let aiOpenChoice = null;
// The {AI} tags the prompt boxes were last drawn for.
let shownTags = "";

const EXAMPLES = {
  static: {
    connect: {
      body:
        "Hi {FirstName} - I’m Akash, founder of Job Watch.\n\n" +
        "We help students land interviews by automating their job search (AI + human ops). Early users are already seeing meaningfully higher response rates vs standard applications (~5–10%)."
    },
    inmail: {
      subject: "Quick question, {FirstName}",
      body:
        "Hi {FirstName},\n\n" +
        "I’m Akash, founder of Job Watch. We help students land interviews by automating their job search (AI + human ops).\n\n" +
        "Would you be open to a 15-minute chat next week?\n\n" +
        "Thanks,\nAkash"
    }
  },
  custom: {
    connect: {
      body: "Hi {FirstName}, I’m Akash, founder of Job Watch.\n\n{AI1}\n\nOpen to a quick chat?",
      prompts: {
        AI1:
          "One short sentence, under 120 characters, on why their current role or team makes them a good person for me to talk to. Use only what their profile says."
      }
    },
    inmail: {
      subject: "Quick question about {AI1}",
      body:
        "Hi {FirstName},\n\n" +
        "I’m Akash, founder of Job Watch. We help students land interviews by automating their job search (AI + human ops).\n\n" +
        "{AI2}\n\n" +
        "Would you be open to a 15-minute chat next week?\n\n" +
        "Thanks,\nAkash",
      prompts: {
        AI1: "The name of the company they work at now, and nothing else. If there is none, write: your work",
        AI2:
          "Two sentences that connect what they do in their current role to why I am writing to them. Use only what their profile says."
      }
    }
  }
};

function getMode() {
  return modeEls.find((el) => el.checked)?.value === "custom" ? "custom" : "static";
}

function current() {
  return templates[getMode()][kind];
}

function tagsOf(tpl) {
  return shared.findTags(tpl.subject, tpl.body);
}

// The prompts that belong to tags still in the template.
function usedPrompts(tpl) {
  const out = {};
  for (const tag of tagsOf(tpl)) {
    const prompt = (tpl.prompts[tag] || "").trim();
    if (prompt) out[tag] = prompt;
  }
  return out;
}

// Saves everything on screen, so a batch never runs with old text.
async function saveAll() {
  const s = templates.static;
  const c = templates.custom;
  await chrome.storage.sync.set({
    enabled: !!enabledEl.checked,
    mode: getMode(),
    template: s.connect.body.trim(),
    inmail_subject: s.inmail.subject.trim(),
    inmail_body: s.inmail.body.trim(),
    ai_template: c.connect.body.trim(),
    ai_inmail_subject: c.inmail.subject.trim(),
    ai_inmail_body: c.inmail.body.trim(),
    ai_prompts_connect: usedPrompts(c.connect),
    ai_prompts_inmail: usedPrompts(c.inmail)
  });

  const local = { ai_provider: ai.provider, ai_description: ai.description.trim() };
  for (const [id, info] of Object.entries(PROVIDERS)) {
    local[info.keyField] = ai.keys[id].trim();
    local[info.modelField] = ai.models[id].trim();
  }
  await chrome.storage.local.set(local);
}

// What is still missing before a batch can start ("" if nothing).
// A batch sends connection notes, so only that template is checked.
function missingSetting() {
  if (getMode() !== "custom") {
    return templates.static.connect.body.trim() ? "" : "Add a template";
  }

  const tpl = templates.custom.connect;
  const tags = tagsOf(tpl);
  if (tpl.body.trim() && !tags.length) return "";
  if (!ai.keys[ai.provider].trim()) return "Add API key";
  // With no template the AI writes the whole note from the description.
  if (!tpl.body.trim()) return ai.description.trim() ? "" : "Add description";
  const noPrompt = tags.find((tag) => !(tpl.prompts[tag] || "").trim());
  return noPrompt ? `Add prompt for {${noPrompt}}` : "";
}

async function readyToStart() {
  const missing = missingSetting();
  if (missing) {
    setStatus(missing);
    return false;
  }
  await saveAll();
  return true;
}

function setStatus(text) {
  statusPill.textContent = text;

  // Reset all status color classes
  statusPill.classList.remove("status-emerald", "status-amber", "status-rose", "status-loading");

  const textLower = text.toLowerCase();

  // Toggle loading spinner animation
  if (
    textLower.includes("starting") ||
    textLower.includes("stopping") ||
    textLower.includes("working")
  ) {
    statusPill.classList.add("status-loading");
  }

  // Categorize status text to match premium status colors
  if (
    textLower.includes("ready") ||
    textLower.includes("pasted") ||
    textLower.includes("saved") ||
    textLower.includes("running") ||
    textLower.includes("pages")
  ) {
    statusPill.classList.add("status-emerald");
  } else if (
    textLower.includes("disabled") ||
    textLower.includes("stopped") ||
    textLower.includes("error") ||
    textLower.includes("failed") ||
    textLower.includes("refresh")
  ) {
    statusPill.classList.add("status-rose");
  } else {
    statusPill.classList.add("status-amber");
  }
}

function updateCharCount() {
  const tpl = current();
  const limit = shared.LIMITS[kind].body;
  const hasTags = getMode() === "custom" && tagsOf(tpl).length > 0;
  // The AI's text is added later, so only your own text can be counted.
  const len = (hasTags ? shared.stripTags(tpl.body) : tpl.body).length;
  charCountEl.textContent = `${len}/${limit}` + (hasTags ? " + AI" : "");
  charCountEl.classList.toggle("over-limit", len > limit);
}

// Text boxes grow with their text. A hidden box has no height to measure,
// so this runs again whenever one is shown.
function autoResize(el) {
  if (!el.offsetParent) return;
  el.style.height = "auto";
  el.style.height = Math.max(60, el.scrollHeight) + "px";
}

function autoResizeAll() {
  for (const el of document.querySelectorAll("textarea")) autoResize(el);
}

// One prompt box for each {AI} tag in the template on screen.
function renderPrompts() {
  const tpl = current();
  const tags = getMode() === "custom" ? tagsOf(tpl) : [];
  const key = `${getMode()}/${kind}/${tags.join(",")}`;
  // Redraw only when the tags change, so typing never loses its place.
  if (key === shownTags) return;
  shownTags = key;

  aiPromptsEl.textContent = "";
  for (const tag of tags) {
    const row = document.createElement("div");
    row.className = "prompt-row";

    const label = document.createElement("label");
    label.className = "prompt-tag";
    label.textContent = `{${tag}}`;
    label.htmlFor = `prompt-${tag}`;

    const box = document.createElement("textarea");
    box.id = `prompt-${tag}`;
    box.maxLength = 600;
    box.placeholder = `What should the AI write in place of {${tag}}?`;
    box.style.minHeight = "60px";
    box.style.overflowY = "hidden";
    box.value = tpl.prompts[tag] || "";
    box.addEventListener("input", () => {
      tpl.prompts[tag] = box.value;
      autoResize(box);
    });

    row.append(label, box);
    aiPromptsEl.appendChild(row);
  }
}

function renderAiSettings() {
  const info = PROVIDERS[ai.provider];
  providerEl.value = ai.provider;
  apiKeyLabelEl.textContent = `${info.label} API key`;
  apiKeyEl.placeholder = info.keyHint;
  apiKeyEl.value = ai.keys[ai.provider];
  modelEl.placeholder = `${info.defaultModel} (default)`;
  modelEl.value = ai.models[ai.provider];
  descriptionEl.value = ai.description;

  const open = aiOpenChoice ?? getMode() === "custom";
  aiBodyEl.hidden = !open;
  aiToggleBtn.textContent = open ? "Hide" : "Show";
  aiToggleBtn.setAttribute("aria-expanded", String(open));
}

// Draws the template for the chosen message type and tab.
function render() {
  const mode = getMode();
  const tpl = current();
  const inmail = kind === "inmail";

  for (const tab of tabEls) {
    const active = tab.dataset.kind === kind;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  }

  subjectEl.hidden = !inmail;
  subjectEl.value = tpl.subject;
  tplEl.value = tpl.body;

  if (mode === "custom") {
    tplEl.placeholder = inmail
      ? "Your message, with {AI1}, {AI2}... where the AI should write."
      : "Your note, with {AI1}, {AI2}... where the AI should write. Leave it empty and the AI writes the whole note from your description.";
  } else {
    tplEl.placeholder = inmail
      ? "e.g. Hi {FirstName}, I'd like to ask you about..."
      : "e.g. Hi {FirstName}, let's connect!";
  }
  aiHintEl.hidden = mode !== "custom";

  renderPrompts();
  renderAiSettings();
  updateCharCount();
  autoResizeAll();
}

function loadSettingsOnce() {
  const syncDefaults = {
    enabled: true,
    mode: "static",
    template: "",
    inmail_subject: "",
    inmail_body: "",
    ai_template: "",
    ai_inmail_subject: "",
    ai_inmail_body: "",
    ai_prompts_connect: {},
    ai_prompts_inmail: {}
  };

  chrome.storage.sync.get(syncDefaults, (res) => {
    for (const el of modeEls) el.checked = el.value === (res.mode === "custom" ? "custom" : "static");
    enabledEl.checked = !!res.enabled;

    templates.static.connect.body = res.template || "";
    templates.static.inmail.subject = res.inmail_subject || "";
    templates.static.inmail.body = res.inmail_body || "";
    templates.custom.connect.body = res.ai_template || "";
    templates.custom.connect.prompts = { ...(res.ai_prompts_connect || {}) };
    templates.custom.inmail.subject = res.ai_inmail_subject || "";
    templates.custom.inmail.body = res.ai_inmail_body || "";
    templates.custom.inmail.prompts = { ...(res.ai_prompts_inmail || {}) };

    render();
    setStatus(res.enabled ? "Ready" : "Disabled");
  });

  const localDefaults = { ai_provider: "anthropic", ai_description: "" };
  for (const info of Object.values(PROVIDERS)) {
    localDefaults[info.keyField] = "";
    localDefaults[info.modelField] = "";
  }

  chrome.storage.local.get(localDefaults, (res) => {
    ai.provider = PROVIDERS[res.ai_provider] ? res.ai_provider : "anthropic";
    ai.description = res.ai_description || "";
    for (const [id, info] of Object.entries(PROVIDERS)) {
      ai.keys[id] = res[info.keyField] || "";
      ai.models[id] = res[info.modelField] || "";
    }
    renderAiSettings();
    autoResizeAll();
  });
}

async function saveAndShow() {
  try {
    await saveAll();
    setStatus("Saved");
    setTimeout(() => setStatus(enabledEl.checked ? "Ready" : "Disabled"), 800);
  } catch {
    setStatus("Save failed");
  }
}

for (const el of modeEls) {
  el.addEventListener("change", () => {
    render();
    chrome.storage.sync.set({ mode: getMode() });
  });
}

for (const tab of tabEls) {
  tab.addEventListener("click", () => {
    kind = tab.dataset.kind === "inmail" ? "inmail" : "connect";
    render();
  });
}

tplEl.addEventListener("input", () => {
  current().body = tplEl.value;
  renderPrompts();
  updateCharCount();
  autoResizeAll();
});

subjectEl.addEventListener("input", () => {
  current().subject = subjectEl.value;
  renderPrompts();
  updateCharCount();
  autoResizeAll();
});

providerEl.addEventListener("change", () => {
  ai.provider = PROVIDERS[providerEl.value] ? providerEl.value : "anthropic";
  renderAiSettings();
});

apiKeyEl.addEventListener("input", () => {
  ai.keys[ai.provider] = apiKeyEl.value;
});

modelEl.addEventListener("input", () => {
  ai.models[ai.provider] = modelEl.value;
});

descriptionEl.addEventListener("input", () => {
  ai.description = descriptionEl.value;
  autoResize(descriptionEl);
});

aiToggleBtn.addEventListener("click", () => {
  aiOpenChoice = aiBodyEl.hidden;
  renderAiSettings();
  autoResizeAll();
});

saveBtn.addEventListener("click", saveAndShow);
document.getElementById("saveAi").addEventListener("click", saveAndShow);

enabledEl.addEventListener("change", () => {
  chrome.storage.sync.set({ enabled: !!enabledEl.checked }, () => {
    setStatus(enabledEl.checked ? "Ready" : "Disabled");
  });
});

exampleBtn.addEventListener("click", () => {
  const example = EXAMPLES[getMode()][kind];
  const tpl = current();
  tpl.subject = example.subject || "";
  tpl.body = example.body;
  tpl.prompts = { ...tpl.prompts, ...(example.prompts || {}) };
  shownTags = "";
  render();
});

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    refreshBatchStatus();
    refreshListBatchStatus();
  }
});

window.addEventListener("focus", () => {
  refreshBatchStatus();
  refreshListBatchStatus();
});

function sendBg(msg) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(msg, (res) => {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, reason: "no_receiver", error: chrome.runtime.lastError.message });
          return;
        }
        resolve(res || { ok: false, reason: "no_response" });
      });
    } catch (e) {
      resolve({ ok: false, reason: "exception", error: String(e) });
    }
  });
}

async function refreshBatchStatus() {
  const res = await sendBg({ type: "NAMEPASTE_BATCH_STATUS" });
  if (res && res.ok) {
    if (res.running) {
      setStatus("Batch running");
      batchStartBtn.disabled = true;
      batchStopBtn.disabled = false;
    } else {
      batchStartBtn.disabled = false;
      batchStopBtn.disabled = true;
    }
  }
}

batchStartBtn.addEventListener("click", async () => {
  if (!(await readyToStart())) return;
  setStatus("Starting batch...");
  const res = await sendBg({ type: "NAMEPASTE_BATCH_START" });
  if (res && res.ok) {
    setStatus("Batch running");
    batchStartBtn.disabled = true;
    batchStopBtn.disabled = false;
    window.close();
  } else {
    setStatus(res?.reason === "not_linkedin_profile" ? "Open a profile" : "Start failed");
  }
});

batchStopBtn.addEventListener("click", async () => {
  setStatus("Stopping...");
  await sendBg({ type: "NAMEPASTE_BATCH_STOP" });
  setStatus("Stopped");
  batchStartBtn.disabled = false;
  batchStopBtn.disabled = true;
});

async function refreshListBatchStatus() {
  const res = await sendBg({ type: "NAMEPASTE_LISTBATCH_STATUS" });
  if (res && res.ok) {
    if (res.running) {
      listStartBtn.disabled = true;
      listStopBtn.disabled = false;
      setStatus(`List: page ${res.currentPage}, ${res.pagesRemaining} left`);
    } else {
      listStartBtn.disabled = false;
      listStopBtn.disabled = true;
    }
  }
}

listStartBtn.addEventListener("click", async () => {
  if (!(await readyToStart())) return;
  const pages = Math.max(1, Math.min(100, parseInt(listPagesEl.value, 10) || 10));
  setStatus("Starting list batch...");
  const res = await sendBg({ type: "NAMEPASTE_LISTBATCH_START", pages });
  if (res && res.ok) {
    setStatus(`List batch: ${res.pages} pages`);
    listStartBtn.disabled = true;
    listStopBtn.disabled = false;
    window.close();
  } else {
    setStatus(res?.reason === "not_search_people_page" ? "Open People search" : "Start failed");
  }
});

listStopBtn.addEventListener("click", async () => {
  setStatus("Stopping list...");
  await sendBg({ type: "NAMEPASTE_LISTBATCH_STOP" });
  setStatus("List stopped");
  listStartBtn.disabled = false;
  listStopBtn.disabled = true;
});

loadSettingsOnce();
refreshBatchStatus();
refreshListBatchStatus();
// Shows which version is loaded, to check the reload worked.
document.getElementById("appVersion").textContent = "v" + chrome.runtime.getManifest().version;
