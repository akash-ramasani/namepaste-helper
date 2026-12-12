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
const aiHintSourceEl = document.getElementById("aiHintSource");
const aiPromptsEl = document.getElementById("aiPrompts");
const tplSelectEl = document.getElementById("tplSelect");
const tplNewBtn = document.getElementById("tplNew");
const tplDeleteBtn = document.getElementById("tplDelete");
const tplNameRowEl = document.getElementById("tplNameRow");
const tplNameEl = document.getElementById("tplName");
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
// The templates for the Outreach button under a post do not depend on the
// message type: they are always written with the AI where they have {AI} tags.
// postList is the Outreach menu, in order: [{ id, name }]. You can add to it,
// rename and delete; templates.post holds the text of each one by id.
let postList = shared.postTemplateList(null);
const templates = {
  static: { connect: blankTemplate(), inmail: blankTemplate() },
  custom: { connect: blankTemplate(), inmail: blankTemplate() },
  post: Object.fromEntries(postList.map((t) => [t.id, shared.postTemplate(t.id)]))
};
// Templates deleted since the last save, so their text is removed too.
const deletedPostIds = new Set();

const ai = {
  provider: "anthropic",
  keys: { anthropic: "", openai: "", gemini: "" },
  models: { anthropic: "", openai: "", gemini: "" },
  description: ""
};

// Which template is on screen: "connect", "inmail", or "post_<id>" for one
// of the post templates.
let kind = "connect";
// The options last drawn in the drop-down, to redraw only when they change.
let shownOptions = "";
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

// The post template on screen, or "" when a profile template is.
function postId() {
  return kind.startsWith("post_") ? kind.slice(5) : "";
}

function postEntry() {
  return postList.find((t) => t.id === postId()) || null;
}

function current() {
  const id = postId();
  return id ? templates.post[id] : templates[getMode()][kind];
}

// {AI} tags work in Custom (AI), and always in a post template.
function aiOn() {
  return !!postId() || getMode() === "custom";
}

// A message about a post goes in the message box, like an InMail.
function limits() {
  return shared.LIMITS[kind === "connect" ? "connect" : "inmail"];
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
    ai_prompts_inmail: usedPrompts(c.inmail),
    [shared.POST_LIST_KEY]: postList.map((t) => ({ id: t.id, name: shared.postTemplateName(t.name) || "Untitled" })),
    ...Object.fromEntries(postList.map((t) => {
      const tpl = templates.post[t.id];
      return [
        shared.postTemplateKey(t.id),
        { subject: tpl.subject.trim(), body: tpl.body.trim(), prompts: usedPrompts(tpl) }
      ];
    }))
  });
  if (deletedPostIds.size) {
    await chrome.storage.sync.remove([...deletedPostIds].map(shared.postTemplateKey));
    deletedPostIds.clear();
  }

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
  const limit = limits().body;
  const hasTags = aiOn() && tagsOf(tpl).length > 0;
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
  const tags = aiOn() ? tagsOf(tpl) : [];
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

  const open = aiOpenChoice ?? aiOn();
  aiBodyEl.hidden = !open;
  aiToggleBtn.textContent = open ? "Hide" : "Show";
  aiToggleBtn.setAttribute("aria-expanded", String(open));
}

// The drop-down: the two profile templates, then your Outreach templates.
function renderSelect() {
  const key = postList.map((t) => `${t.id}=${t.name}`).join("|");
  if (key !== shownOptions) {
    shownOptions = key;
    tplSelectEl.textContent = "";
    const group = (label, options) => {
      const el = document.createElement("optgroup");
      el.label = label;
      for (const [value, text] of options) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = text;
        el.appendChild(option);
      }
      tplSelectEl.appendChild(el);
    };
    group("Buttons on a profile", [["connect", "Connection note"], ["inmail", "InMail"]]);
    group("Outreach button under a post", postList.map((t) => ["post_" + t.id, t.name || "Untitled"]));
  }
  tplSelectEl.value = kind;
}

// Draws the template chosen in the drop-down, for the chosen message type.
function render() {
  const mode = getMode();
  const tpl = current();
  const post = !!postId();
  const inmail = kind === "inmail";

  renderSelect();
  tplNameRowEl.hidden = !post;
  // Typing in the name box redraws this; do not move the cursor while typing.
  if (post && document.activeElement !== tplNameEl) tplNameEl.value = postEntry().name;
  tplDeleteBtn.hidden = !post;
  // The Outreach menu must keep at least one template.
  tplDeleteBtn.disabled = postList.length <= 1;
  resetDeleteButton();
  tplNewBtn.disabled = postList.length >= shared.POST_LIST_MAX;

  subjectEl.hidden = !inmail && !post;
  subjectEl.value = tpl.subject;
  tplEl.value = tpl.body;

  if (post) {
    tplEl.placeholder =
      "Your message about their post, with {AI1}, {AI2}... where the AI should write.";
  } else if (mode === "custom") {
    tplEl.placeholder = inmail
      ? "Your message, with {AI1}, {AI2}... where the AI should write."
      : "Your note, with {AI1}, {AI2}... where the AI should write. Leave it empty and the AI writes the whole note from your description.";
  } else {
    tplEl.placeholder = inmail
      ? "e.g. Hi {FirstName}, I'd like to ask you about..."
      : "e.g. Hi {FirstName}, let's connect!";
  }
  aiHintEl.hidden = !aiOn();
  aiHintSourceEl.textContent = post ? "their post and their profile" : "the person's profile";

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

  // Everything is read, because the names of the post templates are not
  // known until the list of them is.
  chrome.storage.sync.get(null, (stored) => {
    const res = { ...syncDefaults, ...(stored || {}) };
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
    // Nothing saved yet: the built-in template is shown, and is what runs.
    postList = shared.postTemplateList(res[shared.POST_LIST_KEY]);
    templates.post = Object.fromEntries(postList.map((t) =>
      [t.id, shared.postTemplate(t.id, res[shared.postTemplateKey(t.id)]) || blankTemplate()]));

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

tplSelectEl.addEventListener("change", () => {
  const wanted = tplSelectEl.value || "";
  const isPost = wanted.startsWith("post_") && postList.some((t) => t.id === wanted.slice(5));
  kind = wanted === "inmail" || isPost ? wanted : "connect";
  render();
});

// A name not yet in the list: "New template", "New template 2", ...
function freshPostName() {
  const taken = new Set(postList.map((t) => t.name.toLowerCase()));
  for (let n = 1; ; n++) {
    const name = n === 1 ? "New template" : `New template ${n}`;
    if (!taken.has(name.toLowerCase())) return name;
  }
}

// Adding and deleting are saved at once, so the Outreach menu on LinkedIn
// always shows the same list as this drop-down.
tplNewBtn.addEventListener("click", async () => {
  if (postList.length >= shared.POST_LIST_MAX) return;
  const id = "t" + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
  postList.push({ id, name: freshPostName() });
  const starter = shared.POST_STARTER;
  templates.post[id] = { subject: starter.subject, body: starter.body, prompts: { ...starter.prompts } };
  kind = "post_" + id;
  shownTags = "";
  render();
  tplNameEl.focus();
  tplNameEl.select();
  await saveAndShow();
});

let deleteArmed = null;
function resetDeleteButton() {
  clearTimeout(deleteArmed);
  deleteArmed = null;
  tplDeleteBtn.textContent = "Delete";
}

// The first click asks, the second one deletes.
tplDeleteBtn.addEventListener("click", async () => {
  const entry = postEntry();
  if (!entry || postList.length <= 1) return;
  if (!deleteArmed) {
    tplDeleteBtn.textContent = "Really delete?";
    deleteArmed = setTimeout(resetDeleteButton, 4000);
    return;
  }
  const index = postList.indexOf(entry);
  postList.splice(index, 1);
  delete templates.post[entry.id];
  deletedPostIds.add(entry.id);
  kind = "post_" + postList[Math.min(index, postList.length - 1)].id;
  shownTags = "";
  render();
  await saveAndShow();
});

tplNameEl.addEventListener("input", () => {
  const entry = postEntry();
  if (!entry) return;
  entry.name = tplNameEl.value;
  renderSelect();
});

// An empty name would leave a blank line in the Outreach menu.
tplNameEl.addEventListener("blur", () => {
  const entry = postEntry();
  if (!entry) return;
  entry.name = shared.postTemplateName(entry.name) || "Untitled";
  tplNameEl.value = entry.name;
  renderSelect();
});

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
  // For a post template, the example is its built-in text, or the starter
  // text for one you added yourself.
  const example = postId()
    ? shared.postTemplate(postId()) || shared.POST_STARTER
    : EXAMPLES[getMode()][kind];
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
