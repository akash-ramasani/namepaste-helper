const tplEl = document.getElementById("tpl");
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

const descriptionEl = document.getElementById("description");
const apiKeyEl = document.getElementById("apiKey");
const saveCustomBtn = document.getElementById("saveCustom");
const templateCard = document.getElementById("templateCard");
const customCard = document.getElementById("customCard");
const modeEls = [...document.querySelectorAll('input[name="mode"]')];

const NOTE_LIMIT = 300;

let isEditingTemplate = false;

function getMode() {
  return modeEls.find((el) => el.checked)?.value || "static";
}

function showMode(mode) {
  for (const el of modeEls) el.checked = el.value === mode;
  templateCard.hidden = mode === "custom";
  customCard.hidden = mode !== "custom";
  document.getElementById("apiKeyCard").hidden = mode !== "custom";
  autoResizeTextarea();
}

// Saves everything on screen, so a batch never runs with old text.
async function saveAll() {
  await chrome.storage.sync.set({
    enabled: !!enabledEl.checked,
    template: tplEl.value.trim(),
    mode: getMode()
  });
  await chrome.storage.local.set({
    ai_description: descriptionEl.value.trim(),
    ai_api_key: apiKeyEl.value.trim()
  });
}

// What is still missing before a batch can start ("" if nothing).
function missingSetting() {
  if (getMode() === "custom") {
    if (!descriptionEl.value.trim()) return "Add description";
    if (!apiKeyEl.value.trim()) return "Add API key";
    return "";
  }
  return tplEl.value.trim() ? "" : "Add a template";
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
  const len = tplEl.value.length;
  charCountEl.textContent = `${len}/${NOTE_LIMIT}`;
  charCountEl.classList.toggle("over-limit", len > NOTE_LIMIT);
}

// Height the template text needs, measured even while its card is hidden.
function templateHeight() {
  const probe = tplEl.cloneNode(false);
  probe.removeAttribute("id");
  probe.value = tplEl.value;
  const host = tplEl.offsetParent ? tplEl.parentElement : descriptionEl.parentElement;
  const width = (tplEl.offsetParent ? tplEl : descriptionEl).clientWidth;
  if (!width) return 60;
  probe.style.cssText = `position:absolute;visibility:hidden;height:auto;min-height:60px;width:${width}px;`;
  host.appendChild(probe);
  const h = probe.scrollHeight;
  probe.remove();
  return h;
}

// The template box grows with its text. The description box is never
// smaller than the template box, and grows too if its own text is longer.
function autoResizeTextarea() {
  const tplH = templateHeight();
  tplEl.style.height = tplH + "px";
  descriptionEl.style.minHeight = tplH + "px";
  descriptionEl.style.height = "auto";
  descriptionEl.style.height = descriptionEl.scrollHeight + "px";
}

function loadSettingsOnce() {
  chrome.storage.sync.get(
    {
      template: "",
      enabled: true,
      mode: "static"
    },
    (res) => {
      showMode(res.mode);
      enabledEl.checked = !!res.enabled;

      if (!isEditingTemplate) {
        tplEl.value = res.template || "";
      }
      
      updateCharCount();
      autoResizeTextarea();

      setStatus(res.enabled ? "Ready" : "Disabled");
    }
  );

  chrome.storage.local.get({ ai_description: "", ai_api_key: "" }, (res) => {
    descriptionEl.value = res.ai_description;
    apiKeyEl.value = res.ai_api_key;
    autoResizeTextarea();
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
    showMode(getMode());
    chrome.storage.sync.set({ mode: getMode() });
  });
}

descriptionEl.addEventListener("input", autoResizeTextarea);

tplEl.addEventListener("input", () => {
  isEditingTemplate = true;
  updateCharCount();
  autoResizeTextarea();
});

tplEl.addEventListener("blur", () => {
  isEditingTemplate = false;
});

saveBtn.addEventListener("click", saveAndShow);
saveCustomBtn.addEventListener("click", saveAndShow);
document.getElementById("saveKey").addEventListener("click", saveAndShow);

enabledEl.addEventListener("change", () => {
  chrome.storage.sync.set({ enabled: !!enabledEl.checked }, () => {
    setStatus(enabledEl.checked ? "Ready" : "Disabled");
  });
});

exampleBtn.addEventListener("click", () => {
  tplEl.value =
    "Hi {FirstName} - I’m Akash, founder of Job Watch.\n\n" +
    "We help students land interviews by automating their job search (AI + human ops). Early users are already seeing meaningfully higher response rates vs standard applications (~5–10%).";
  isEditingTemplate = true;
  updateCharCount();
  autoResizeTextarea();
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
