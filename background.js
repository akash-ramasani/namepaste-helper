importScripts("shared.js", "ai.js");

const PREFIX = "[NamePaste Helper BG]";

// Keep the API keys away from scripts running on web pages.
chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });

const LINKEDIN_PROFILE_RE = /^https:\/\/www\.linkedin\.com\/in\//i;
const LINKEDIN_SEARCH_PEOPLE_RE = /^https:\/\/www\.linkedin\.com\/search\/results\/people\//i;
const STEP_DELAY_MS = 1200;
// A profile that has not finished by then is closed and counted as failed.
const PROFILE_TIMEOUT_MS = 90000;
// How long a failed tab stays open so its reason can be read.
const FAILED_TAB_CLOSE_MS = 4000;
const LOAD_TIMEOUT_MS = 20000;
const PROFILE_LOAD_TIMEOUT_MS = 25000;
const PROFILE_SETTLE_MS = 1500;
const DEFAULT_LIST_PAGES = 10;

function log(...args) {
  console.log(PREFIX, ...args);
}

function isLinkedInProfileTab(tab) {
  return !!(tab && tab.url && LINKEDIN_PROFILE_RE.test(tab.url));
}

async function getBatchRunning() {
  const { batch_running = false } = await chrome.storage.local.get({ batch_running: false });
  return !!batch_running;
}

async function setBatchRunning(running) {
  await chrome.storage.local.set({ batch_running: !!running });
}

function sendMessageSafe(tabId, msg) {
  return new Promise((resolve) => {
    try {
      chrome.tabs.sendMessage(tabId, msg, (response) => {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, reason: "no_receiver", error: chrome.runtime.lastError.message });
          return;
        }
        resolve(response || { ok: false, reason: "no_response" });
      });
    } catch (e) {
      resolve({ ok: false, reason: "exception", error: String(e) });
    }
  });
}

// Tabs opened before the extension was reloaded still run the old copy of
// content.js, which can't answer. Load the new copy and ask again.
async function runOnProfileTab(tabId) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(
      () => resolve({ ok: false, reason: "timed_out", timedOut: true }),
      PROFILE_TIMEOUT_MS
    );
  });
  const result = await Promise.race([runOnProfileTabNoTimeout(tabId), timeout]);
  clearTimeout(timer);
  await recordResult(tabId, result);
  return result;
}

async function runOnProfileTabNoTimeout(tabId) {
  const msg = { type: "NAMEPASTE_BATCH_RUN" };
  let result = await sendMessageSafe(tabId, msg);
  if (result?.reason === "no_receiver") {
    log("Tab did not answer. Loading the script into it.", tabId);
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: ["shared.js", "content.js"] });
      await new Promise((r) => setTimeout(r, 1500));
      result = await sendMessageSafe(tabId, msg);
    } catch (e) {
      result = { ok: false, reason: "could_not_load_script", error: String(e) };
    }
  }
  return result;
}

// The last few results, shown in the popup.
async function recordResult(tabId, result) {
  let url = "";
  try { url = (await chrome.tabs.get(tabId)).url || ""; } catch {}
  const entry = {
    at: new Date().toISOString(),
    url,
    name: result?.name || "",
    ok: !!result?.ok,
    skipped: !!result?.skipped,
    reason: result?.reason || "",
    step: result?.step || "",
    detail: result?.problem || result?.error || ""
  };
  const { batch_log = [] } = await chrome.storage.local.get({ batch_log: [] });
  await chrome.storage.local.set({ batch_log: [entry, ...batch_log].slice(0, 20) });
}

function waitForTabComplete(tabId, timeoutMs = LOAD_TIMEOUT_MS) {
  return new Promise((resolve) => {
    let done = false;

    const finish = (ok) => {
      if (done) return;
      done = true;
      try { chrome.tabs.onUpdated.removeListener(listener); } catch {}
      clearTimeout(timer);
      resolve(ok);
    };

    const listener = (updatedId, changeInfo) => {
      if (updatedId === tabId && changeInfo.status === "complete") finish(true);
    };

    chrome.tabs.onUpdated.addListener(listener);

    chrome.tabs.get(tabId, (tab) => {
      if (chrome.runtime.lastError || !tab) return finish(false);
      if (tab.status === "complete") finish(true);
    });

    const timer = setTimeout(() => finish(false), timeoutMs);
  });
}

// Tabs that failed are left open so you can see why. Remember them so the
// batch does not come back to them.
async function getFailedTabs() {
  const { batch_failed_tabs = [] } = await chrome.storage.local.get({ batch_failed_tabs: [] });
  return batch_failed_tabs;
}

async function addFailedTab(tabId) {
  const failed = await getFailedTabs();
  await chrome.storage.local.set({ batch_failed_tabs: [...failed, tabId] });
}

function stepFailed(result) {
  return !result?.ok && !result?.skipped;
}

async function findNextProfileTabInWindow(windowId, excludeTabId) {
  const tabs = await chrome.tabs.query({ windowId });
  const failed = await getFailedTabs();
  const profileTabs = tabs
    .filter((t) => t.id !== excludeTabId && !failed.includes(t.id) && isLinkedInProfileTab(t))
    .sort((a, b) => a.index - b.index);

  if (!profileTabs.length) return null;

  let excludeIndex = -1;
  if (excludeTabId != null) {
    const excludeTab = tabs.find((t) => t.id === excludeTabId);
    if (excludeTab) excludeIndex = excludeTab.index;
  }

  if (excludeIndex >= 0) {
    const right = profileTabs.find((t) => t.index > excludeIndex);
    if (right) return right;
  }

  return profileTabs[0];
}

async function activateAndCloseThenContinue(currentTabId, currentWindowId, keepCurrent = false) {
  const next = await findNextProfileTabInWindow(currentWindowId, currentTabId);

  if (!next) {
    log("No more LinkedIn profile tabs in window. Stopping batch.");
    await setBatchRunning(false);
    if (!keepCurrent) {
      try { await chrome.tabs.remove(currentTabId); } catch {}
    }
    return;
  }

  try { await chrome.tabs.update(next.id, { active: true }); } catch {}
  if (!keepCurrent) {
    try { await chrome.tabs.remove(currentTabId); } catch {}
  }

  await waitForTabComplete(next.id);
  await new Promise((r) => setTimeout(r, 700));

  if (!(await getBatchRunning())) {
    log("Batch stopped before next step.");
    return;
  }

  let freshNext = null;
  try { freshNext = await chrome.tabs.get(next.id); } catch {}
  if (!freshNext || !isLinkedInProfileTab(freshNext)) {
    log("Next tab is no longer a LinkedIn profile. Stopping batch.");
    await setBatchRunning(false);
    return;
  }

  await runStepOnTab(freshNext.id, freshNext.windowId);
}

async function runStepOnTab(tabId, windowId) {
  if (!(await getBatchRunning())) return;

  log("Sending BATCH_RUN to tab", tabId);
  const result = await runOnProfileTab(tabId);
  log("BATCH_RUN result:", result);

  if (!(await getBatchRunning())) {
    log("Batch stopped during step.");
    return;
  }

  if (result?.fatal) {
    log("Stopping batch:", result.reason);
    await setBatchRunning(false);
    return;
  }

  const failed = stepFailed(result);
  if (failed) await addFailedTab(tabId);

  // A failed tab shows its reason for a few seconds, then closes too, so
  // tabs don't pile up. Failures stay listed in the popup with a link.
  // A tab that timed out closes at once, so it can't send anything late.
  const wait = result?.timedOut ? 0 : failed ? FAILED_TAB_CLOSE_MS : STEP_DELAY_MS;
  await new Promise((r) => setTimeout(r, wait));

  await activateAndCloseThenContinue(tabId, windowId);
}

chrome.runtime.onMessage.addListener((req, sender, sendResponse) => {
  if (!req || typeof req !== "object") return;

  if (req.type === "NAMEPASTE_BATCH_START") {
    (async () => {
      try {
        const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
        const tab = tabs[0];
        if (!tab || !isLinkedInProfileTab(tab)) {
          sendResponse({ ok: false, reason: "not_linkedin_profile" });
          return;
        }

        await chrome.storage.local.set({ batch_failed_tabs: [] });
        await setBatchRunning(true);
        sendResponse({ ok: true });

        runStepOnTab(tab.id, tab.windowId).catch((e) => {
          console.error(PREFIX, "batch error", e);
          setBatchRunning(false);
        });
      } catch (e) {
        sendResponse({ ok: false, reason: "exception", error: String(e) });
      }
    })();
    return true;
  }

  if (req.type === "NAMEPASTE_BATCH_STOP") {
    (async () => {
      await setBatchRunning(false);
      sendResponse({ ok: true });
    })();
    return true;
  }

  // With a template, the AI writes only its {AI1}, {AI2}... slots.
  // Without one, it writes the whole connection note.
  if (req.type === "NAMEPASTE_GENERATE") {
    (req.template ? generateSlotMessage(req) : generateAiMessage(req.profile)).then(
      sendResponse,
      (e) => sendResponse({ ok: false, reason: "ai_exception", error: String(e) })
    );
    return true;
  }

  // Mood buttons on the messaging page.
  if (req.type === "NAMEPASTE_SUGGEST_REPLY") {
    generateChatReply(req).then(
      sendResponse,
      (e) => sendResponse({ ok: false, reason: "ai_exception", error: String(e) })
    );
    return true;
  }

  // The button under a post in the feed.
  if (req.type === "NAMEPASTE_POST_OUTREACH") {
    const started = startPostOutreach(req, sender);
    postJobsSaved = started.then(() => { }, () => { });
    started.then(
      sendResponse,
      (e) => sendResponse({ ok: false, reason: "exception", error: String(e) })
    );
    return true;
  }

  // A profile page asks once, on loading, whether a post job is waiting for it.
  if (req.type === "NAMEPASTE_POST_CLAIM") {
    claimPostJob(sender).then(sendResponse, () => sendResponse({ ok: false }));
    return true;
  }

  // Asked right before Send is clicked, so Stop also cancels the current profile.
  if (req.type === "NAMEPASTE_ANY_BATCH_RUNNING") {
    (async () => {
      const running = (await getBatchRunning()) || (await getListBatchState()).running;
      sendResponse({ ok: true, running });
    })();
    return true;
  }

  if (req.type === "NAMEPASTE_BATCH_STATUS") {
    (async () => {
      const running = await getBatchRunning();
      sendResponse({ ok: true, running });
    })();
    return true;
  }
});

// ============================================================
// Outreach from a post in the feed. The feed page sends the post
// and the chosen template; this opens the author's profile in a
// new tab and keeps the job until that tab asks for it. The job
// is tied to the tab's id, so no other page can pick it up.
// ============================================================

const POST_JOB_PREFIX = "post_job_";
const POST_JOB_MAX_AGE_MS = 2 * 60 * 1000;
// Resolves once the newest job is saved, so a tab never asks too early.
let postJobsSaved = Promise.resolve();

async function startPostOutreach(req, sender) {
  const url = String(req.profileUrl || "").match(/^https:\/\/www\.linkedin\.com\/in\/[^/?#]+/i);
  const templateId = String(req.templateId || "");
  const authorName = String(req.authorName || "").trim().slice(0, 200);
  const postText = String(req.postText || "").trim().slice(0, 6000);
  if (!url || !authorName || !NamePasteShared.POST_ID_RE.test(templateId)) {
    return { ok: false, reason: "bad_post" };
  }

  const from = sender?.tab;
  const tab = await chrome.tabs.create({
    url: url[0] + "/",
    active: true,
    ...(from ? { windowId: from.windowId, index: from.index + 1, openerTabId: from.id } : {})
  });
  await chrome.storage.session.set({
    [POST_JOB_PREFIX + tab.id]: {
      templateId,
      authorName,
      postText,
      createdAt: Date.now()
    }
  });
  return { ok: true };
}

async function claimPostJob(sender) {
  const tabId = sender?.tab?.id;
  if (tabId == null) return { ok: true, job: null };
  await postJobsSaved;
  const key = POST_JOB_PREFIX + tabId;
  const job = (await chrome.storage.session.get(key))[key];
  if (!job) return { ok: true, job: null };
  // A job is used once: reloading the tab must not write the message again.
  await chrome.storage.session.remove(key);
  if (Date.now() - job.createdAt > POST_JOB_MAX_AGE_MS) return { ok: true, job: null };
  return { ok: true, job };
}

chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.session.remove(POST_JOB_PREFIX + tabId).catch(() => { });
});

chrome.runtime.onStartup.addListener(() => {
  setBatchRunning(false);
  setListBatchState({ running: false });
});
chrome.runtime.onInstalled.addListener(() => {
  setBatchRunning(false);
  setListBatchState({ running: false });
});

// ============================================================
// List Batch: process LinkedIn search results across N pages.
// For each page: extract profile URLs, open each profile in a
// new tab, run NAMEPASTE_BATCH_RUN, close it. Then navigate the
// search tab to the next page and repeat until pages exhausted
// or the user clicks Stop.
// ============================================================

const LIST_DEFAULT_STATE = {
  running: false,
  searchTabId: null,
  searchWindowId: null,
  pagesRemaining: 0,
  currentPage: 1
};

async function getListBatchState() {
  const { list_batch_state = LIST_DEFAULT_STATE } = await chrome.storage.local.get({
    list_batch_state: LIST_DEFAULT_STATE
  });
  return { ...LIST_DEFAULT_STATE, ...list_batch_state };
}

async function setListBatchState(patch) {
  const cur = await getListBatchState();
  const next = { ...cur, ...patch };
  await chrome.storage.local.set({ list_batch_state: next });
  return next;
}

function isLinkedInSearchPeopleTab(tab) {
  return !!(tab && tab.url && LINKEDIN_SEARCH_PEOPLE_RE.test(tab.url));
}

function extractProfileLinksFromDom() {
  const items = document.querySelectorAll('[role="listitem"]');
  const seen = new Set();
  const out = [];

  for (const item of items) {
    const anchors = item.querySelectorAll('a[href*="/in/"]');
    let profileUrl = null;
    for (const a of anchors) {
      const href = a.getAttribute("href") || "";
      const m = href.match(/^(https:\/\/www\.linkedin\.com\/in\/[^/?#]+)/i);
      if (m) {
        profileUrl = m[1] + "/";
        break;
      }
    }

    if (!profileUrl) continue;
    if (seen.has(profileUrl)) continue;

    // Skip only people we already sent a request to (Pending) or are
    // already connected with (1st). Everyone else is opened, even if the
    // result shows only Follow or Message: Connect may be in their … menu.
    let skipReason = "";
    for (const btn of item.querySelectorAll("button, a")) {
      const text = (btn.textContent || "").trim().toLowerCase();
      const aria = (btn.getAttribute("aria-label") || "").toLowerCase();
      if (text === "pending" || text === "invitation sent" || aria.startsWith("pending")) {
        skipReason = "pending";
        break;
      }
    }
    if (!skipReason) {
      const degree = Array.from(item.querySelectorAll("span"))
        .map((el) => (el.textContent || "").trim())
        .find((t) => /^[•·]\s*(1st|2nd|3rd\+?)$/i.test(t));
      if (degree && /1st/i.test(degree)) skipReason = "already connected";
    }

    if (skipReason) {
      console.log("[NamePaste Helper BG] Skipping", skipReason + ":", profileUrl);
      seen.add(profileUrl);
      continue;
    }

    seen.add(profileUrl);
    out.push(profileUrl);
  }

  // Fallback only when the page has no result list at all. If every person
  // on the page was skipped, the list is just empty: open nobody.
  if (items.length === 0) {
    const anchors = document.querySelectorAll('a[href*="/in/"]');
    for (const a of anchors) {
      const href = a.getAttribute("href") || "";
      const m = href.match(/^(https:\/\/www\.linkedin\.com\/in\/[^/?#]+)/i);
      if (!m) continue;
      const url = m[1] + "/";
      if (seen.has(url)) continue;
      seen.add(url);
      out.push(url);
    }
  }

  return out;
}

async function extractProfileUrlsFromTab(tabId) {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: extractProfileLinksFromDom
    });
    const list = results?.[0]?.result;
    return Array.isArray(list) ? list : [];
  } catch (e) {
    console.error(PREFIX, "extractProfileUrlsFromTab failed", e);
    return [];
  }
}

function buildNextPageUrl(currentUrl, nextPageNumber) {
  try {
    const u = new URL(currentUrl);
    u.searchParams.set("page", String(nextPageNumber));
    return u.toString();
  } catch {
    return null;
  }
}

function getPageNumberFromUrl(currentUrl) {
  try {
    const u = new URL(currentUrl);
    const p = parseInt(u.searchParams.get("page") || "1", 10);
    return Number.isFinite(p) && p > 0 ? p : 1;
  } catch {
    return 1;
  }
}

async function openProfileTabAndRun(profileUrl, searchWindowId) {
  let tab;
  try {
    tab = await chrome.tabs.create({
      url: profileUrl,
      active: true,
      windowId: searchWindowId
    });
  } catch (e) {
    console.error(PREFIX, "create profile tab failed", e);
    return { ok: false, reason: "tab_create_failed" };
  }

  const loaded = await waitForTabComplete(tab.id, PROFILE_LOAD_TIMEOUT_MS);
  if (!loaded) {
    try { await chrome.tabs.remove(tab.id); } catch {}
    return { ok: false, reason: "tab_load_timeout" };
  }

  await new Promise((r) => setTimeout(r, PROFILE_SETTLE_MS));

  const result = await runOnProfileTab(tab.id);
  console.log(PREFIX, "profile result", profileUrl, result);

  // A fatal problem (like no API key) stops everything: leave the tab open.
  if (result?.fatal) return result;

  // A failed tab shows its reason for a few seconds, then closes too.
  if (stepFailed(result)) {
    await new Promise((r) => setTimeout(r, FAILED_TAB_CLOSE_MS));
    try { await chrome.tabs.remove(tab.id); } catch {}
    return result;
  }

  await new Promise((r) => setTimeout(r, STEP_DELAY_MS));

  try { await chrome.tabs.remove(tab.id); } catch {}

  return result;
}

async function stopListBatch(reason) {
  console.log(PREFIX, "list batch stopped:", reason);
  await setListBatchState({ running: false, pagesRemaining: 0 });
}

async function runListBatch() {
  while (true) {
    const state = await getListBatchState();
    if (!state.running) return;
    if (state.pagesRemaining <= 0) {
      await stopListBatch("pages_exhausted");
      return;
    }

    let searchTab;
    try {
      searchTab = await chrome.tabs.get(state.searchTabId);
    } catch {
      await stopListBatch("search_tab_gone");
      return;
    }

    if (!isLinkedInSearchPeopleTab(searchTab)) {
      await stopListBatch("not_search_page");
      return;
    }

    try { await chrome.tabs.update(searchTab.id, { active: true }); } catch {}
    await new Promise((r) => setTimeout(r, 800));

    const profileUrls = await extractProfileUrlsFromTab(searchTab.id);
    console.log(PREFIX, "page", state.currentPage, "profiles", profileUrls.length);

    for (const url of profileUrls) {
      const stillRunning = (await getListBatchState()).running;
      if (!stillRunning) return;

      const result = await openProfileTabAndRun(url, state.searchWindowId);
      if (result?.fatal) {
        await stopListBatch(result.reason);
        return;
      }
    }

    const after = await getListBatchState();
    if (!after.running) return;

    const pagesRemaining = after.pagesRemaining - 1;
    if (pagesRemaining <= 0) {
      await setListBatchState({ pagesRemaining: 0 });
      await stopListBatch("pages_exhausted");
      return;
    }

    let freshSearchTab;
    try {
      freshSearchTab = await chrome.tabs.get(state.searchTabId);
    } catch {
      await stopListBatch("search_tab_gone");
      return;
    }

    const currentPageNum = getPageNumberFromUrl(freshSearchTab.url);
    const nextPage = currentPageNum + 1;
    const nextUrl = buildNextPageUrl(freshSearchTab.url, nextPage);
    if (!nextUrl) {
      await stopListBatch("bad_url");
      return;
    }

    try {
      await chrome.tabs.update(freshSearchTab.id, { url: nextUrl, active: true });
    } catch (e) {
      console.error(PREFIX, "navigate next page failed", e);
      await stopListBatch("nav_failed");
      return;
    }

    const ok = await waitForTabComplete(freshSearchTab.id, LOAD_TIMEOUT_MS);
    if (!ok) {
      await stopListBatch("next_page_load_timeout");
      return;
    }

    await new Promise((r) => setTimeout(r, 1500));
    await setListBatchState({ pagesRemaining, currentPage: nextPage });
  }
}

chrome.runtime.onMessage.addListener((req, sender, sendResponse) => {
  if (!req || typeof req !== "object") return;

  if (req.type === "NAMEPASTE_LISTBATCH_START") {
    (async () => {
      try {
        const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
        const tab = tabs[0];
        if (!tab || !isLinkedInSearchPeopleTab(tab)) {
          sendResponse({ ok: false, reason: "not_search_people_page" });
          return;
        }

        const pages = Math.max(1, Math.min(100, parseInt(req.pages, 10) || DEFAULT_LIST_PAGES));

        await setListBatchState({
          running: true,
          searchTabId: tab.id,
          searchWindowId: tab.windowId,
          pagesRemaining: pages,
          currentPage: getPageNumberFromUrl(tab.url)
        });

        sendResponse({ ok: true, pages });

        runListBatch().catch(async (e) => {
          console.error(PREFIX, "list batch error", e);
          await stopListBatch("exception");
        });
      } catch (e) {
        sendResponse({ ok: false, reason: "exception", error: String(e) });
      }
    })();
    return true;
  }

  if (req.type === "NAMEPASTE_LISTBATCH_STOP") {
    (async () => {
      await setListBatchState({ running: false });
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (req.type === "NAMEPASTE_LISTBATCH_STATUS") {
    (async () => {
      const state = await getListBatchState();
      sendResponse({ ok: true, ...state });
    })();
    return true;
  }
});
