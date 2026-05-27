const tplEl = document.getElementById("tpl");
const enabledEl = document.getElementById("enabled");
const saveBtn = document.getElementById("save");
const exampleBtn = document.getElementById("example");
const previewEl = document.getElementById("preview");
const statusPill = document.getElementById("statusPill");
const copyBtn = document.getElementById("copyFromPopup");
const refreshBtn = document.getElementById("refresh");
const batchStartBtn = document.getElementById("batchStart");
const batchStopBtn = document.getElementById("batchStop");
const listStartBtn = document.getElementById("listStart");
const listStopBtn = document.getElementById("listStop");
const listPagesEl = document.getElementById("listPages");

let isEditingTemplate = false;

function setStatus(text) {
  statusPill.textContent = text;
}

function getStorage(defaults) {
  return new Promise((resolve) => {
    chrome.storage.sync.get(defaults, (res) => {
      if (chrome.runtime.lastError) {
        resolve({ ...defaults });
        return;
      }
      resolve({ ...defaults, ...(res || {}) });
    });
  });
}

function loadSettingsOnce() {
  chrome.storage.sync.get(
    {
      template: "",
      enabled: true
    },
    (res) => {
      enabledEl.checked = !!res.enabled;

      if (!isEditingTemplate) {
        tplEl.value = res.template || "";
      }

      setStatus(res.enabled ? "Ready" : "Disabled");
    }
  );
}

function loadPreviewOnly() {
  chrome.storage.sync.get(
    {
      latest_full_name: "",
      latest_message: "",
      enabled: true
    },
    (res) => {
      if (!res.enabled) {
        setStatus("Disabled");
      } else if (res.latest_full_name) {
        setStatus("Ready");
      } else {
        setStatus("Waiting");
      }

      previewEl.value = res.latest_message || "";
    }
  );
}

function saveTemplate() {
  const enabled = !!enabledEl.checked;
  const template = (tplEl.value || "").trim();

  chrome.storage.sync.set({ enabled, template }, () => {
    setStatus("Saved");
    setTimeout(() => {
      loadPreviewOnly();
      setStatus(enabled ? "Ready" : "Disabled");
    }, 150);
  });
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      ta.style.top = "-9999px";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return !!ok;
    } catch {
      return false;
    }
  }
}

async function getActiveLinkedInTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];

  if (!tab || !tab.id) return null;
  if (!tab.url || !/^https:\/\/www\.linkedin\.com\/in\//i.test(tab.url)) return null;

  return tab;
}

tplEl.addEventListener("input", () => {
  isEditingTemplate = true;
});

tplEl.addEventListener("blur", () => {
  isEditingTemplate = false;
});

saveBtn.addEventListener("click", saveTemplate);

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
});

refreshBtn.addEventListener("click", loadPreviewOnly);

copyBtn.addEventListener("click", async () => {
  try {
    setStatus("Working");

    const { enabled, latest_message } = await getStorage({
      enabled: true,
      latest_message: ""
    });

    if (!enabled) {
      setStatus("Disabled");
      return;
    }

    if (!latest_message) {
      setStatus("No message");
      return;
    }

    await copyText(latest_message);

    const tab = await getActiveLinkedInTab();
    if (!tab) {
      setStatus("Open profile");
      return;
    }

    chrome.tabs.sendMessage(
      tab.id,
      {
        type: "NAMEPASTE_AUTOFILL",
        message: latest_message
      },
      (response) => {
        if (chrome.runtime.lastError) {
          console.error("[NamePaste Helper]", chrome.runtime.lastError.message);
          setStatus("Refresh page");
          return;
        }

        if (response?.ok) {
          setStatus("Pasted");
        } else if (response?.reason === "refresh_required") {
          setStatus("Refresh page");
        } else {
          setStatus("Paste failed");
        }

        setTimeout(loadPreviewOnly, 400);
      }
    );
  } catch (e) {
    console.error("[NamePaste Helper]", e);
    setStatus("Error");
  }
});

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    loadPreviewOnly();
    refreshBatchStatus();
    refreshListBatchStatus();
  }
});

window.addEventListener("focus", () => {
  loadPreviewOnly();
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
loadPreviewOnly();
refreshBatchStatus();
refreshListBatchStatus();