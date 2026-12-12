// After the extension is reloaded, the old copy of this script stays in open
// tabs but can no longer talk to the extension. Only skip loading if the copy
// already here still works.
if (typeof window.__NAMEPASTE_HELPER_ALIVE__ === "function" && window.__NAMEPASTE_HELPER_ALIVE__()) {
  console.log("[NamePaste Helper] already loaded, skipping duplicate init");
} else {
  const ownRuntime = chrome.runtime;
  window.__NAMEPASTE_HELPER_ALIVE__ = () => {
    try {
      return !!ownRuntime?.id;
    } catch {
      return false;
    }
  };
  window.__NAMEPASTE_LISTENER_INSTALLED__ = false;
  document.getElementById("__namepaste_helper_btn__")?.remove();

  (() => {
    const PREFIX = "[NamePaste Helper]";
    const UI_ID = "__namepaste_helper_btn__";
    const WITHDRAW_UI_ID = "__namepaste_helper_withdraw_btn__";
    const TOAST_ID = "__namepaste_helper_toast__";
    const DEBUG = false;
    const NOTE_LIMIT = 300;

    // The step the batch is on, so a failure can say where it stopped.
    let batchStep = "";
    // Version of this copy of the script. Tabs opened before a reload keep
    // the old copy until refreshed, so the version shows which one ran.
    function extVersion() {
      try { return chrome.runtime.getManifest().version; } catch { return "?"; }
    }

    function step(name) {
      batchStep = name;
      log("step:", name);
    }

    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    function log(...args) {
      if (DEBUG) console.log(PREFIX, ...args);
    }

    function warn(...args) {
      console.warn(PREFIX, ...args);
    }

    function error(...args) {
      console.error(PREFIX, ...args);
    }

    function norm(v) {
      return (v || "").replace(/\s+/g, " ").trim();
    }

    function low(v) {
      return norm(v).toLowerCase();
    }

    function hasChromeRuntime() {
      try {
        return typeof chrome !== "undefined" && !!chrome.runtime && !!chrome.runtime.id;
      } catch {
        return false;
      }
    }

    function hasChromeStorage() {
      try {
        return (
          typeof chrome !== "undefined" &&
          !!chrome.storage &&
          (!!chrome.storage.sync || !!chrome.storage.local)
        );
      } catch {
        return false;
      }
    }

    function isExtensionContextInvalid(err) {
      return String(err || "").toLowerCase().includes("extension context invalidated");
    }

    function isVisible(el) {
      if (!el || !(el instanceof Element)) return false;
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      return (
        rect.width > 2 &&
        rect.height > 2 &&
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        style.opacity !== "0"
      );
    }

    function describe(el) {
      if (!el) return "null";
      return {
        tag: el.tagName?.toLowerCase(),
        id: el.id || "",
        className:
          typeof el.className === "string"
            ? el.className.split(/\s+/).slice(0, 6).join(" ")
            : "",
        text: norm(el.innerText || el.textContent || "").slice(0, 140),
        aria: el.getAttribute?.("aria-label") || ""
      };
    }

    async function waitFor(fn, label, timeout = 10000, interval = 150) {
      const start = Date.now();
      while (Date.now() - start < timeout) {
        try {
          const v = fn();
          if (v) {
            if (v instanceof Element) log("waitFor success:", label, describe(v));
            return v;
          }
        } catch (e) {
          log("waitFor retry error:", label, e);
        }
        await sleep(interval);
      }
      log("waitFor timeout:", label);
      return null;
    }

    function showToast(msg, ms = 2200) {
      const old = document.getElementById(TOAST_ID);
      if (old) old.remove();

      const div = document.createElement("div");
      div.id = TOAST_ID;
      div.textContent = msg;
      div.style.position = "fixed";
      div.style.left = "24px";
      div.style.bottom = "24px";
      div.style.zIndex = "2147483647";
      div.style.background = "#fff";
      div.style.color = "#111";
      div.style.border = "1px solid #ddd";
      div.style.borderRadius = "10px";
      div.style.padding = "10px 12px";
      div.style.fontSize = "12px";
      div.style.fontWeight = "700";
      div.style.fontFamily = "Arial, sans-serif";
      div.style.boxShadow = "0 8px 24px rgba(0,0,0,.15)";
      document.body.appendChild(div);

      setTimeout(() => {
        if (div?.parentNode) div.remove();
      }, ms);
    }

    function storageArea() {
      try {
        if (!hasChromeStorage()) return null;
        if (chrome.storage.sync) return chrome.storage.sync;
        if (chrome.storage.local) return chrome.storage.local;
        return null;
      } catch {
        return null;
      }
    }

    function storageGet(defaults) {
      const area = storageArea();
      if (!area) return Promise.resolve({ ...(defaults || {}) });

      return new Promise((resolve) => {
        try {
          area.get(defaults || {}, (res) => {
            try {
              if (typeof chrome !== "undefined" && chrome.runtime?.lastError) {
                resolve({ ...(defaults || {}) });
                return;
              }
            } catch { }
            resolve({ ...(defaults || {}), ...(res || {}) });
          });
        } catch {
          resolve({ ...(defaults || {}) });
        }
      });
    }

    function storageSet(obj) {
      const area = storageArea();
      if (!area) return Promise.resolve();

      return new Promise((resolve) => {
        try {
          area.set(obj || {}, () => resolve());
        } catch {
          resolve();
        }
      });
    }

    async function copyToClipboard(text) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        try {
          const ta = document.createElement("textarea");
          ta.value = text;
          ta.style.position = "fixed";
          ta.style.left = "-99999px";
          ta.style.top = "-99999px";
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

    function clickLikeUser(el, label = "click") {
      if (!el) return false;

      log("clickLikeUser", label, describe(el));

      try {
        el.scrollIntoView({ block: "center", inline: "center" });
      } catch { }

      try {
        el.focus?.();
      } catch { }

      try {
        el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true }));
      } catch { }

      try {
        el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, view: window }));
        el.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, view: window }));
        el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
        return true;
      } catch { }

      try {
        el.click();
        return true;
      } catch {
        return false;
      }
    }

    function getText(el) {
      return low(el?.innerText || el?.textContent || "");
    }

    function getAria(el) {
      return low(el?.getAttribute?.("aria-label") || "");
    }

    function collectRoots(start = document) {
      const roots = [];
      const seen = new Set();

      function visit(node) {
        if (!node || seen.has(node)) return;
        seen.add(node);
        roots.push(node);

        let elements = [];
        try {
          if (
            node instanceof Document ||
            node instanceof ShadowRoot ||
            node instanceof Element
          ) {
            elements = Array.from(node.querySelectorAll("*"));
          }
        } catch { }

        for (const el of elements) {
          try {
            if (el.shadowRoot) visit(el.shadowRoot);
          } catch { }
        }
      }

      visit(start);
      return roots;
    }

    function queryAllDeep(selector, start = document) {
      const out = [];
      const roots = collectRoots(start);

      for (const root of roots) {
        try {
          out.push(...Array.from(root.querySelectorAll(selector)));
        } catch { }
      }

      return out;
    }

    function nameFromTitle() {
      let title = norm(document.title);
      if (!title) return "";
      title = title.replace(/^\(\d+\+?\)\s*/, "");
      if (title.includes("|")) title = norm(title.split("|")[0]);
      title = title.replace(/\s*[-–—]\s*LinkedIn.*$/i, "").trim();
      return title;
    }

    // A name reduced to plain lowercase words, without nicknames in
    // brackets or symbols: "Kathryn (Kun) Tian ✓" -> "kathryn tian".
    function nameKey(v) {
      return low(v)
        .replace(/\([^)]*\)/g, " ")
        .replace(/[^\p{L}\p{M}\s]/gu, " ")
        .replace(/\s+/g, " ")
        .trim();
    }

    // Does a page heading show the same person as the tab title?
    // Extra words after the name (such as a badge label) are allowed.
    function headingMatchesTitle(heading, title) {
      const h = nameKey(heading);
      const t = nameKey(title);
      if (!h || !t) return false;
      return h === t || h.startsWith(t + " ");
    }

    function getProfileName() {
      const selectors = [
        "main h1",
        "[role='main'] h1",
        ".pv-text-details__left-panel h1",
        ".ph5 h1",
        "main h2",
        "[role='main'] h2"
      ];

      const titleName = low(nameFromTitle());

      for (const sel of selectors) {
        const els = queryAllDeep(sel).filter(isVisible);
        for (const el of els) {
          const txt = norm(el.textContent);
          if (!txt) continue;
          if (txt.length < 2 || txt.length > 120) continue;
          if (titleName) {
            const lo = low(txt);
            const matches =
              lo === titleName || lo.includes(titleName) || titleName.includes(lo) ||
              headingMatchesTitle(txt, titleName);
            if (!matches) continue;
          }
          return txt;
        }
      }

      return nameFromTitle();
    }

    function findProfileNameElement() {
      const titleName = low(nameFromTitle());
      if (!titleName) return null;

      const headings = queryAllDeep("main h1, main h2, [role='main'] h1, [role='main'] h2").filter(isVisible);
      for (const el of headings) {
        const lo = low(el.textContent);
        if (lo === titleName || lo.includes(titleName) || titleName.includes(lo)) return el;
        if (headingMatchesTitle(el.textContent, titleName)) return el;
      }
      return null;
    }

    function firstNameFromFull(fullName) {
      const cleaned = norm(fullName)
        .split("(")[0]
        .split(",")[0]
        .replace(/[^\p{L}\p{M}\s.'’-]/gu, " ")
        .trim();
      const words = cleaned.split(/\s+/).filter((w) => /\p{L}/u.test(w));
      while (words.length > 1 && /^(dr|mr|mrs|ms|miss|prof|sir|er|engr)\.?$/i.test(words[0])) {
        words.shift();
      }
      return words[0] || "";
    }

    function currentSlug() {
      const m = location.pathname.match(/^\/in\/([^/]+)/i);
      if (!m) return "";
      try {
        return decodeURIComponent(m[1]).toLowerCase();
      } catch {
        return m[1].toLowerCase();
      }
    }

    // The name counts only if the page heading and the tab title agree.
    // (While loading, the title is just "LinkedIn", which is not a name.)
    function getConfirmedProfileName() {
      const title = low(nameFromTitle());
      if (!title || title === "linkedin") return "";
      const el = findProfileNameElement();
      const heading = norm(el?.textContent);
      if (!heading) return "";
      return low(heading).startsWith(title) || headingMatchesTitle(heading, title) ? heading : "";
    }

    function sameName(a, b) {
      // Nicknames in brackets are ignored: "Kathryn (Kun) Tian" = "Kathryn Tian".
      const x = nameKey(a);
      const y = nameKey(b);
      if (!x || !y) return false;
      if (x === y) return true;
      // Allow extra words after the full name, such as a badge label
      // ("Mackenzie Bligh Verified"), but only when the shorter one is a full
      // name. "John" alone must never match "John Smith".
      const [short, long] = x.length < y.length ? [x, y] : [y, x];
      return short.split(" ").length >= 2 && long.startsWith(short + " ");
    }

    // Whoever LinkedIn itself says the invitation goes to.
    // Throws "wrong_person" if that is not the profile we wrote for.
    function checkInviteTarget(target, label) {
      if (!target || !label) return;
      if (!sameName(label, target.fullName)) {
        warn("Invitation is for someone else:", label, "expected:", target.fullName);
        throw new Error("wrong_person");
      }
      target.confirmed = true;
    }

    function checkConnectElement(target, el) {
      const m = norm(el.getAttribute("aria-label")).match(/^Invite (.+) to connect$/i);
      if (m) checkInviteTarget(target, m[1]);
      if (!target) return;
      try {
        const link = new URL(el.getAttribute("href") || "", location.href);
        const vanity = low(link.searchParams.get("vanityName"));
        if (vanity && vanity === target.slug) target.confirmed = true;
      } catch { }
    }

    function checkInviteModal(target) {
      const root = findInviteModalRoot();
      if (!root) return;
      const strong = queryAllDeep("strong", root)[0];
      if (strong && /invitation to/i.test(strong.parentElement?.textContent || "")) {
        checkInviteTarget(target, norm(strong.textContent));
      }
    }

    // Is this still the profile we wrote the message for?
    function isStillTarget(target) {
      return currentSlug() === target.slug && sameName(getConfirmedProfileName(), target.fullName);
    }

    function getHeadline() {
      const nameEl = findProfileNameElement();
      const section = getPrimaryProfileSection();
      if (!nameEl || !section) return "";

      const old = section.querySelector(".text-body-medium.break-words");
      if (old && norm(old.textContent)) return norm(old.textContent);

      for (const p of section.querySelectorAll("p")) {
        if (!(nameEl.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
        const text = norm(p.textContent);
        if (!text || text.startsWith("·")) continue;
        if (/^(1st|2nd|3rd\+?)$/i.test(text)) continue;
        if (/^\(?\p{L}+\/\p{L}+(\/\p{L}+)?\)?$/u.test(text)) continue; // pronouns
        return text;
      }
      return "";
    }

    function findAboutSection() {
      const heading = queryAllDeep("main h2, [role='main'] h2").find(
        (h) => /^(about ?){1,2}$/.test(low(h.textContent))
      );
      return heading?.closest("section") || null;
    }

    // The text of the About section, or "" if there is none.
    async function readAbout() {
      const section = findAboutSection();
      if (!section) return "";

      // Open the full text if LinkedIn cut it short with "see more".
      const more = queryAllDeep("button, a, [role='button']", section).find((el) =>
        /^(…\s*)?(see )?more$/i.test(norm(el.textContent))
      );
      if (more) {
        try { more.click(); } catch { }
        await sleep(400);
      }

      const lines = [];
      for (const raw of (section.innerText || "").split("\n")) {
        const line = norm(raw);
        if (!line || line === lines[lines.length - 1]) continue;
        if (/^(about|…|\.\.\.|(…\s*)?(see )?(more|less))$/i.test(line)) continue;
        lines.push(line);
      }
      return lines.join("\n").slice(0, 2600);
    }

    function findExperienceSection() {
      const heading = queryAllDeep("main h2, [role='main'] h2").find(
        // Old layout repeats the heading text for screen readers.
        (h) => /^(experience ?){1,2}$/.test(low(h.textContent))
      );
      return heading?.closest("section") || null;
    }

    function readExperienceLines() {
      const section = findExperienceSection();
      if (!section) return [];
      const out = [];
      for (const raw of (section.innerText || "").split("\n")) {
        const line = norm(raw).slice(0, 300);
        if (!line || line === out[out.length - 1]) continue;
        if (/^(experience|…|\.\.\.|(…\s*)?(see )?more|show all.*)$/i.test(line)) continue;
        out.push(line);
        if (out.length >= 60) break;
      }
      // A job always has a year, so this also tells us the jobs have loaded.
      return out.some((l) => /\b(19|20)\d{2}\b/.test(l)) ? out : [];
    }

    function findScrollers() {
      const list = [document.scrollingElement, document.querySelector("main")];
      return list.filter(Boolean);
    }

    // LinkedIn loads Experience only after scrolling down to it.
    async function loadExperienceLines() {
      const scrollers = findScrollers();
      const startTops = scrollers.map((s) => s.scrollTop);
      const deadline = Date.now() + 30000;
      let lines = readExperienceLines();
      let bottomWaits = 0;
      let sawSection = false;
      let wasHidden = document.hidden;

      while (!lines.length && Date.now() < deadline) {
        if (document.hidden) wasHidden = true;
        const section = findExperienceSection();
        if (section) {
          sawSection = true;
          section.scrollIntoView({ block: "center" });
        } else {
          for (const s of scrollers) {
            if (s.scrollHeight <= s.clientHeight + 5) continue; // does not scroll
            const atEnd = s.scrollTop + s.clientHeight >= s.scrollHeight - 5;
            if (!atEnd) {
              s.scrollTop += 500;
            } else if (++bottomWaits % 5 === 0) {
              // Waited at the bottom for more to load. Start over from the top.
              s.scrollTop = 0;
            }
          }
          window.dispatchEvent(new Event("scroll"));
        }
        await sleep(350);
        lines = readExperienceLines();
      }

      if (!lines.length) {
        if (wasHidden) step("loading Experience: the tab was in the background, so LinkedIn did not load it");
        else if (sawSection) step("loading Experience: found the section but it was empty");
        else step("loading Experience: scrolled the whole page and found no Experience section");
      }

      // Read again once the rest of the section has settled.
      if (lines.length) {
        await sleep(500);
        const settled = readExperienceLines();
        if (settled.length) lines = settled;
      }

      scrollers.forEach((s, i) => { s.scrollTop = startTops[i]; });
      await sleep(400);
      return lines;
    }

    function findEducationSection() {
      const heading = queryAllDeep("main h2, [role='main'] h2").find(
        (h) => /^(education ?){1,2}$/.test(low(h.textContent))
      );
      return heading?.closest("section") || null;
    }

    function readEducationLines() {
      const section = findEducationSection();
      if (!section) return [];
      const out = [];
      for (const raw of (section.innerText || "").split("\n")) {
        const line = norm(raw).slice(0, 300);
        if (!line || line === out[out.length - 1]) continue;
        if (/^(education|…|\.\.\.|(…\s*)?(see )?more|show all.*)$/i.test(line)) continue;
        out.push(line);
        if (out.length >= 30) break;
      }
      return out;
    }

    // Education sits below Experience and loads the same way, on scrolling.
    // Many profiles have none, so this gives up quickly and is never an error.
    async function loadEducationLines() {
      let lines = readEducationLines();
      if (lines.length) return lines;

      const scrollers = findScrollers();
      const startTops = scrollers.map((s) => s.scrollTop);
      const deadline = Date.now() + 8000;
      let waitsAtBottom = 0;

      while (!lines.length && Date.now() < deadline && waitsAtBottom < 4) {
        const section = findEducationSection();
        if (section) {
          section.scrollIntoView({ block: "center" });
        } else {
          let moved = false;
          for (const s of scrollers) {
            if (s.scrollHeight <= s.clientHeight + 5) continue; // does not scroll
            if (s.scrollTop + s.clientHeight < s.scrollHeight - 5) {
              s.scrollTop += 700;
              moved = true;
            }
          }
          if (!moved) waitsAtBottom++;
          window.dispatchEvent(new Event("scroll"));
        }
        await sleep(300);
        lines = readEducationLines();
      }

      if (lines.length) {
        await sleep(300);
        const settled = readEducationLines();
        if (settled.length) lines = settled;
      }

      scrollers.forEach((s, i) => { s.scrollTop = startTops[i]; });
      await sleep(300);
      return lines;
    }

    function sendToBackground(msg) {
      return new Promise((resolve) => {
        chrome.runtime.sendMessage(msg, (res) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, reason: "refresh_required" });
            return;
          }
          resolve(res || { ok: false, reason: "no_response" });
        });
      });
    }

    function buildMessage(template, fullName) {
      const full = norm(fullName);
      const first = firstNameFromFull(full) || "there";
      const message = NamePasteShared.fillNames(template, first, full).trim();

      return { full, first, message };
    }

    function getPrimaryProfileSection() {
      const nameEl = findProfileNameElement();
      if (nameEl) {
        let cur = nameEl;
        let best = null;
        while (cur && cur !== document.body) {
          if (cur instanceof Element) {
            const tag = cur.tagName?.toLowerCase();
            if (tag === "section" || tag === "main" || tag === "article") {
              best = cur;
              if (tag === "section") break;
            }
          }
          cur = cur.parentNode;
        }
        if (best) return best;
      }

      const candidates = queryAllDeep("main section, .pv-top-card, .artdeco-card").filter(isVisible);
      const profileName = low(getProfileName());

      let best = null;
      let bestScore = -Infinity;

      for (const el of candidates) {
        const text = getText(el);
        const rect = el.getBoundingClientRect();
        let score = 0;

        if (profileName && text.includes(profileName)) score += 100;
        if (text.includes("message")) score += 20;
        if (text.includes("follow")) score += 20;
        if (text.includes("connect")) score += 40;
        if (text.includes("more")) score += 20;
        if (text.includes("about")) score -= 80;
        if (text.includes("activity")) score -= 80;
        if (text.includes("featured")) score -= 120;
        if (text.includes("people similar")) score -= 200;
        if (text.includes("people you may know")) score -= 200;
        if (rect.top >= -100 && rect.top < 500) score += 50;

        if (score > bestScore) {
          bestScore = score;
          best = el;
        }
      }

      return best;
    }

    function getClickableCandidates(root = document) {
      return queryAllDeep("button, a, [role='button'], [role='menuitem']", root).filter(isVisible);
    }

    function isConnectElement(el) {
      const text = getText(el);
      const aria = getAria(el);
      const href = low(el.getAttribute?.("href") || "");

      const connectWord = /\bconnect\b/;
      const inviteWord = /\binvite\b/;

      const positive =
        connectWord.test(text) ||
        inviteWord.test(text) ||
        connectWord.test(aria) ||
        inviteWord.test(aria) ||
        href.includes("/preload/custom-invite/");

      const negative =
        text.includes("mutual") ||
        text.includes("connection") ||
        text.includes("message") ||
        text.includes("follow") ||
        text.includes("remove") ||
        text.includes("pending") ||
        text.includes("accept") ||
        text.includes("send without a note") ||
        text.includes("add a note") ||
        aria.includes("mutual") ||
        aria.includes("message") ||
        aria.includes("follow");

      return positive && !negative;
    }

    function isMoreElement(el) {
      const text = getText(el);
      const aria = getAria(el);
      return (
        text === "more" ||
        text.includes("more") ||
        text === "…" ||
        text === "..." ||
        aria === "more" ||
        aria.includes("more actions")
      );
    }

    function findDirectConnectButton() {
      const section = getPrimaryProfileSection();
      const fullName = norm(getProfileName());
      const exactAria = fullName ? `Invite ${fullName} to connect`.toLowerCase() : "";

      if (exactAria) {
        const allInvites = queryAllDeep(
          'a[aria-label^="Invite "], button[aria-label^="Invite "]'
        ).filter(isVisible);

        for (const el of allInvites) {
          if (getAria(el) !== exactAria) continue;
          if (section && !section.contains(el)) continue;
          return el;
        }

        for (const el of allInvites) {
          if (getAria(el) === exactAria) return el;
        }
      }

      if (section) {
        const candidates = getClickableCandidates(section);
        for (const el of candidates) {
          if (isConnectElement(el)) return el;
        }
      }

      return null;
    }

    function findMoreButton() {
      const section = getPrimaryProfileSection();
      if (!section) return null;

      const exact = queryAllDeep('button[aria-label="More"]', section).filter(isVisible);
      if (exact.length) return exact[0];

      const candidates = getClickableCandidates(section);
      for (const el of candidates) {
        if (isMoreElement(el)) return el;
      }

      return null;
    }

    function getVisibleMenus() {
      return queryAllDeep(
        '[role="menu"], .artdeco-dropdown__content, .artdeco-dropdown__content-inner, .artdeco-dropdown'
      ).filter(isVisible);
    }

    function findConnectInMenu(menu) {
      if (!menu) return null;

      const items = getClickableCandidates(menu);
      const connectWord = /\bconnect\b/;

      for (const el of items) {
        const text = getText(el);
        const aria = getAria(el);
        const href = low(el.getAttribute?.("href") || "");

        const negative =
          text.includes("mutual") ||
          text.includes("connection") ||
          aria.includes("mutual");
        if (negative) continue;

        if (
          href.includes("/preload/custom-invite/") ||
          connectWord.test(text) ||
          connectWord.test(aria) ||
          aria.includes("invite")
        ) {
          return el;
        }
      }

      return null;
    }

    function findInviteModalRoot() {
      // New LinkedIn: a native <dialog> holding a "CustomInvite" screen.
      const screen = queryAllDeep('[data-sdui-screen*="mynetwork.invitations.CustomInvite"]')
        .find(isVisible);
      if (screen) return screen.closest("dialog") || screen;

      const selectors = [
        '[data-test-modal-id="send-invite-modal"]',
        '[data-test-modal-container][data-test-modal-id="send-invite-modal"]',
        '.artdeco-modal.send-invite',
        '[role="dialog"]',
        'dialog[open]'
      ];

      for (const sel of selectors) {
        const nodes = queryAllDeep(sel).filter(isVisible);
        if (nodes.length) return nodes[0];
      }

      return null;
    }

    // A button (or link: new LinkedIn makes "Add a note" an <a>) in the
    // invite popup whose label or visible text is exactly `label`.
    function findModalButtonByText(label) {
      const root = findInviteModalRoot();
      if (!root) return null;
      const want = label.toLowerCase();
      return queryAllDeep("button, a, [role='button']", root)
        .filter(isVisible)
        .find((b) => getText(b) === want || getAria(b) === want) || null;
    }

    function findAddNoteButtonExact() {
      const root = findInviteModalRoot() || document;

      const selectors = [
        '.artdeco-modal__actionbar button[aria-label="Add a note"]',
        'button[aria-label="Add a note"]'
      ];

      for (const sel of selectors) {
        const nodes = queryAllDeep(sel, root).filter(isVisible);
        if (nodes.length) return nodes[0];
      }

      return findModalButtonByText("Add a note");
    }

    function findSendWithoutNoteButtonExact() {
      const root = findInviteModalRoot() || document;

      const selectors = [
        '.artdeco-modal__actionbar button[aria-label="Send without a note"]',
        'button[aria-label="Send without a note"]'
      ];

      for (const sel of selectors) {
        const nodes = queryAllDeep(sel, root).filter(isVisible);
        if (nodes.length) return nodes[0];
      }

      return findModalButtonByText("Send without a note");
    }

    function findSendInviteButton() {
      // The Send button must be in the same popup as the note we filled in.
      const root = findTextarea()?.closest('dialog, [role="dialog"], [data-test-modal-id="send-invite-modal"]');
      if (!root) return null;

      const selectors = [
        '.artdeco-modal__actionbar button[aria-label="Send invitation"]',
        '.artdeco-modal__actionbar button[aria-label="Send now"]',
        '.artdeco-modal__actionbar button[aria-label="Send"]',
        'button[aria-label="Send invitation"]',
        'button[aria-label="Send now"]',
        'button[aria-label="Send"]'
      ];

      for (const sel of selectors) {
        const nodes = queryAllDeep(sel, root).filter(isVisible);
        for (const el of nodes) {
          if (el.disabled) continue;
          return el;
        }
      }

      const buttons = queryAllDeep('.artdeco-modal__actionbar button, button', root).filter(isVisible);
      for (const el of buttons) {
        if (el.disabled) continue;
        const text = getText(el);
        const aria = getAria(el);
        if (text.includes("send without")) continue;
        if (
          text === "send" ||
          text === "send invitation" ||
          text === "send now" ||
          aria === "send" ||
          aria === "send invitation" ||
          aria === "send now"
        ) {
          return el;
        }
      }

      return null;
    }

    function findTextarea() {
      // Only the invitation note box. Any other text box on the page
      // (comments, chats) must never be filled in.
      const selectors = [
        "#custom-message",
        'textarea[placeholder*="We know each other from"]'
      ];

      for (const sel of selectors) {
        const nodes = queryAllDeep(sel).filter(isVisible);
        if (nodes.length) return nodes[0];
      }

      // New LinkedIn: a rich-text editor (a div you can type into) inside
      // the "CustomInviteCompose" screen.
      const compose = queryAllDeep('[data-sdui-screen*="mynetwork.invitations.CustomInviteCompose"]')
        .find(isVisible);
      if (compose) {
        const editor = queryAllDeep('[contenteditable="true"]', compose).find(isVisible);
        if (editor) return editor;
      }

      const modal = queryAllDeep('[data-test-modal-id="send-invite-modal"], .send-invite')
        .find(isVisible);
      if (!modal) return null;
      return queryAllDeep("textarea", modal).find(isVisible) || null;
    }

    function isEditorBox(box) {
      return !!box && box.tagName !== "TEXTAREA" && box.isContentEditable;
    }

    // The text in the note box, one line per paragraph.
    function readNoteBox(box) {
      if (!box) return "";
      if (!isEditorBox(box)) return (box.value || "").replace(/\r\n/g, "\n").trim();
      const paras = Array.from(box.children).filter((el) => el.tagName === "P");
      const text = paras.length
        ? paras.map((p) => p.textContent || "").join("\n")
        : box.textContent || "";
      return text.trim();
    }

    // Same words, line by line. Blank lines are ignored because the editor
    // may merge them when text is pasted.
    function sameNote(typed, message) {
      const lines = (v) => (v || "").split("\n").map(norm).filter(Boolean).join("\n");
      return lines(typed) === lines(message);
    }

    // Fill in the rich-text editor the way a real paste would.
    async function fillEditorBox(box, message) {
      box.focus();
      await sleep(80);

      // Clear anything already there.
      if (readNoteBox(box)) {
        document.execCommand("selectAll", false);
        document.execCommand("delete", false);
        await sleep(80);
      }

      try {
        const data = new DataTransfer();
        data.setData("text/plain", message);
        box.dispatchEvent(
          new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true })
        );
      } catch { }
      await sleep(350);
      if (sameNote(readNoteBox(box), message)) return true;

      // Fallback: type it line by line.
      warn("Paste did not fill the note box. Typing instead.");
      box.focus();
      document.execCommand("selectAll", false);
      document.execCommand("delete", false);
      const lines = message.split("\n");
      lines.forEach((line, i) => {
        if (i > 0) document.execCommand("insertParagraph", false);
        if (line) document.execCommand("insertText", false, line);
      });
      await sleep(350);
      return sameNote(readNoteBox(box), message);
    }

    function setNativeTextareaValue(textarea, value) {
      textarea.focus();

      const prototype = textarea.tagName === "INPUT"
        ? window.HTMLInputElement.prototype
        : window.HTMLTextAreaElement.prototype;
      const valueSetter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;

      if (valueSetter) valueSetter.call(textarea, value);
      else textarea.value = value;

      try {
        textarea.dispatchEvent(
          new InputEvent("input", {
            bubbles: true,
            cancelable: true,
            data: value,
            inputType: "insertText"
          })
        );
      } catch {
        textarea.dispatchEvent(new Event("input", { bubbles: true }));
      }

      textarea.dispatchEvent(new Event("change", { bubbles: true }));
      textarea.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "a" }));
      textarea.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: "a" }));
      textarea.dispatchEvent(new Event("blur", { bubbles: true }));
      textarea.focus();
    }

    async function openConnectFlow(target) {
      const direct = findDirectConnectButton();
      if (direct) {
        checkConnectElement(target, direct);
        clickLikeUser(direct, "direct-connect");
        return true;
      }

      step("finding the … (More) button");
      const first = findMoreButton();
      if (!first) {
        showToast("No Connect button found");
        return false;
      }

      const menuWithConnect = () => {
        for (const m of getVisibleMenus()) {
          if (findConnectInMenu(m)) return m;
        }
        return null;
      };

      // LinkedIn draws the button row twice (wide and narrow screens), so
      // there can be more than one "…" button. Try each visible one.
      const section = getPrimaryProfileSection();
      const moreButtons = [first, ...queryAllDeep('button[aria-label="More"]', section || document)
        .filter((b) => b !== first && isVisible(b))];

      // New LinkedIn menus can open on "press" and close again on "click",
      // so a full click sequence may open and shut the menu at once.
      // Try one kind of click at a time and stop as soon as the menu is open.
      const openers = [
        ["plain click", (more) => more.click()],
        ["press and release", (more) => {
          more.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, pointerType: "mouse", isPrimary: true }));
          more.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, view: window }));
          more.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, button: 0, pointerType: "mouse", isPrimary: true }));
          more.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0, view: window }));
        }],
        ["full click", (more) => clickLikeUser(more, "more-button")],
        ["keyboard Enter", (more) => {
          more.focus();
          more.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Enter", code: "Enter" }));
        }]
      ];

      let menu = null;
      tryButtons: for (const [i, more] of moreButtons.entries()) {
        for (const [name, open] of openers) {
          step(`opening the … menu (button ${i + 1} of ${moreButtons.length}, ${name})`);
          try { more.scrollIntoView({ block: "center" }); } catch { }
          open(more);
          menu = await waitFor(menuWithConnect, "visible-menu-with-connect", 1800, 100);
          if (menu) break tryButtons;

          // If a menu did open but has no Connect, there is nothing more to try.
          if (more.getAttribute("aria-expanded") === "true") {
            step("the … menu has no Connect option");
            showToast("More menu opened, but Connect not found");
            return false;
          }
        }
      }

      if (!menu) {
        step("the … menu did not open");
        showToast("Could not open the More menu");
        return false;
      }

      const connectItem = findConnectInMenu(menu);
      if (!connectItem) {
        showToast("Connect not found in menu");
        return false;
      }

      checkConnectElement(target, connectItem);
      clickLikeUser(connectItem, "menu-connect");
      return true;
    }

    async function ensureInviteTextareaOpen(target) {
      let textarea = findTextarea();
      if (textarea) return textarea;

      const firstState = await waitFor(
        () => {
          const ta = findTextarea();
          if (ta) return { type: "textarea", el: ta };

          const addBtn = findAddNoteButtonExact();
          if (addBtn) return { type: "addNote", el: addBtn };

          const noNoteBtn = findSendWithoutNoteButtonExact();
          if (noNoteBtn) return { type: "sendWithout", el: noNoteBtn };

          return null;
        },
        "linkedin-send-invite-state",
        12000,
        150
      );

      if (!firstState) {
        step("waiting for the invite popup");
        return null;
      }

      if (firstState.type === "textarea") {
        return firstState.el;
      }

      step("checking who the invite is for");
      checkInviteModal(target);

      step("clicking Add a note");
      const addBtn = findAddNoteButtonExact();
      if (!addBtn) return null;
      if (addBtn.getAttribute("aria-disabled") === "true" || addBtn.disabled) {
        step("Add a note is greyed out (no free notes left?)");
        return null;
      }

      clickLikeUser(addBtn, "add-note-button");
      textarea = await waitFor(() => findTextarea(), "linkedin-note-textarea", 4000, 150);

      // If the first click did nothing, try a plain click once.
      const stillThere = !textarea && findAddNoteButtonExact();
      if (stillThere) {
        warn("Add a note did not open the note box. Clicking again.");
        stillThere.click();
        textarea = await waitFor(() => findTextarea(), "linkedin-note-textarea", 8000, 150);
      }

      if (!textarea) step("waiting for the note box to open");
      return textarea;
    }

    async function pasteMessage(message, target) {
      const textarea = await ensureInviteTextareaOpen(target);
      if (!textarea) {
        showToast("Invitation text box not found");
        return false;
      }

      step("typing the note");
      if (isEditorBox(textarea)) return fillEditorBox(textarea, message);

      setNativeTextareaValue(textarea, message);
      await sleep(350);

      let ok = norm(textarea.value) === norm(message);

      if (!ok) {
        textarea.focus();
        textarea.select?.();
        try {
          document.execCommand("insertText", false, message);
        } catch { }
        await sleep(350);
        ok = norm(textarea.value) === norm(message);
      }

      if (!ok) {
        textarea.value = "";
        setNativeTextareaValue(textarea, message);
        await sleep(350);
        ok = norm(textarea.value) === norm(message);
      }

      return ok;
    }

    async function runFlow(message, target) {
      const alreadyOpen = findTextarea();
      if (!alreadyOpen) {
        const opened = await openConnectFlow(target);
        if (!opened) return false;
        await sleep(1000);
      }

      return pasteMessage(message, target);
    }

    // ---- InMail / message box ----
    // Opens the profile's message box and fills it in. It never sends:
    // the message is always left for you to read and send yourself.

    // What this script last typed, so pressing the button again replaces
    // its own text but never a draft you wrote.
    let lastFilledMessage = "";
    let lastFilledSubject = "";

    function findMessageButton() {
      const section = getPrimaryProfileSection();
      if (!section) return null;
      return getClickableCandidates(section).find(
        (el) => getText(el) === "message" || /^message\b/.test(getAria(el))
      ) || null;
    }

    // Only LinkedIn's message boxes. The invitation note, comment boxes
    // and search fields must never match.
    function findMessageBoxes() {
      const found = new Set();
      const selector = '.msg-form__contenteditable, [contenteditable="true"][role="textbox"]';
      for (const el of queryAllDeep(selector)) {
        if (!el.isContentEditable || !isVisible(el)) continue;
        if (!el.closest('[class*="msg-"]')) continue;
        found.add(el);
      }
      return [...found];
    }

    // The part of the page that belongs to one message box: the smallest
    // block around it that shows the recipient's name. Returns null if the
    // name is not there, so a box for someone else is never filled in.
    function messageBoxRoot(box, target, allBoxes) {
      const names = [...new Set([nameKey(target.fullName), nameKey(target.titleName)])].filter(Boolean);
      if (!names.length) return null;
      const profileNameEl = findProfileNameElement();
      // Text already in the box does not count as showing the name.
      const own = nameKey(box.innerText || "");

      for (let cur = box.parentElement; cur; cur = cur.parentElement) {
        if (cur === document.body || cur.tagName === "MAIN") break;
        if (profileNameEl && cur.contains(profileNameEl)) break;
        if (allBoxes.some((b) => b !== box && cur.contains(b))) break;
        let text = nameKey(cur.innerText || cur.textContent || "");
        if (own) text = text.split(own).join(" ");
        text = ` ${text} `;
        if (names.some((n) => text.includes(` ${n} `))) return cur;
      }
      return null;
    }

    function findConfirmedMessageBox(target) {
      const boxes = findMessageBoxes();
      for (const box of boxes) {
        const root = messageBoxRoot(box, target, boxes);
        if (root) return { box, root };
      }
      return null;
    }

    function findSubjectInput(root) {
      const selector =
        'input[name="subject"], input.msg-form__subject, ' +
        'input[placeholder*="Subject" i], input[aria-label*="Subject" i]';
      return queryAllDeep(selector, root).find(isVisible) || null;
    }

    async function fillMessageBox(box, message) {
      if (await fillEditorBox(box, message)) return true;

      // Last resort: write the paragraphs in directly, then tell LinkedIn.
      box.textContent = "";
      for (const line of message.split("\n")) {
        const p = document.createElement("p");
        if (line) p.textContent = line;
        else p.appendChild(document.createElement("br"));
        box.appendChild(p);
      }
      box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
      box.focus();
      await sleep(300);
      return sameNote(readNoteBox(box), message);
    }

    async function runInMailFlow(built) {
      const { target, message, subject } = built;

      let found = findConfirmedMessageBox(target);
      if (!found) {
        step("opening the message box");
        const button = findMessageButton();
        if (!button) return { ok: false, reason: "no_message_button" };
        const before = findMessageBoxes().length;
        clickLikeUser(button, "profile-message");
        found = await waitFor(() => findConfirmedMessageBox(target), "message-box", 8000, 200);
        if (!found) {
          const opened = findMessageBoxes().length > before;
          return { ok: false, reason: opened ? "message_box_not_confirmed" : "message_box_not_found" };
        }
      }

      const { box, root } = found;
      const typed = readNoteBox(box);
      if (typed && !(lastFilledMessage && sameNote(typed, lastFilledMessage))) {
        return { ok: false, reason: "message_box_not_empty" };
      }

      step("typing the message");
      // Only InMail has a subject line. A normal message box has none.
      const subjectInput = subject ? findSubjectInput(root) : null;
      if (subjectInput && (!subjectInput.value.trim() || subjectInput.value === lastFilledSubject)) {
        setNativeTextareaValue(subjectInput, subject);
        lastFilledSubject = subject;
        await sleep(150);
      }

      if (!(await fillMessageBox(box, message))) return { ok: false, reason: "paste_failed" };
      lastFilledMessage = message;
      return { ok: true, subjectSkipped: !!subject && !subjectInput };
    }

    // Last check, right before Send. Returns "" when it is safe to send.
    function sendBlocker(built) {
      if (!built.target.confirmed) return "recipient_not_confirmed";
      if (!isStillTarget(built.target)) return "profile_changed";
      if (!built.message || built.message.length > NOTE_LIMIT) return "message_too_long";
      const box = findTextarea();
      const typed = readNoteBox(box);
      const same = isEditorBox(box) ? sameNote(typed, built.message) : typed === built.message;
      if (!same) return "message_changed";
      return "";
    }

    async function clickSendAfterPaste(built) {
      const sendBtn = await waitFor(
        () => {
          const b = findSendInviteButton();
          return b && !b.disabled ? b : null;
        },
        "send-invite-button",
        5000,
        150
      );

      if (!sendBtn) return { ok: false, reason: "send_button_not_found" };

      const { running } = await sendToBackground({ type: "NAMEPASTE_ANY_BATCH_RUNNING" });
      if (!running) return { ok: false, reason: "stopped" };

      const blocker = sendBlocker(built);
      if (blocker) return { ok: false, reason: blocker };

      clickLikeUser(sendBtn, "send-invite");

      const closed = await waitFor(() => !findTextarea(), "invite-closed", 6000, 150);
      return closed ? { ok: true } : { ok: false, reason: "send_not_confirmed" };
    }

    function checkSkipStatus() {
      const section = getPrimaryProfileSection();
      if (!section) return { shouldSkip: false };

      const elements = queryAllDeep("button, a, span, div", section).filter(isVisible);

      // 1. Check for Pending invitation
      for (const el of elements) {
        const text = getText(el);
        const aria = getAria(el);
        if (
          text === "pending" ||
          text === "invitation sent" ||
          text === "invited" ||
          aria.includes("pending") ||
          aria.includes("invitation sent")
        ) {
          return { shouldSkip: true, reason: "pending", userReason: "pending invitation" };
        }
      }

      // 2. Check for 1st degree connection (already connected)
      for (const el of elements) {
        const text = norm(el.textContent || el.innerText || "").trim().toLowerCase();
        if (
          text === "1st" ||
          text === "· 1st" ||
          text === "1st degree connection" ||
          text.includes("1st degree connection")
        ) {
          return { shouldSkip: true, reason: "already_connected", userReason: "already connected" };
        }
      }

      return { shouldSkip: false };
    }

    async function runBatchStep() {
      step("reading the profile name");
      const fullName = await waitFor(() => getConfirmedProfileName(), "profile-name", 15000, 250);
      if (!fullName) {
        return { ok: false, reason: "no_profile_name" };
      }

      const skipCheck = checkSkipStatus();
      if (skipCheck.shouldSkip) {
        log("Skipping profile:", fullName, "Reason:", skipCheck.reason);
        return { ok: true, skipped: true, reason: skipCheck.reason };
      }

      step("writing the message");
      const built = await generateMessageFromStorage();
      if (!built.ok || built.skipped) return built;

      await copyToClipboard(built.message);

      step("opening Connect");
      const pasted = await runFlow(built.message, built.target);
      if (!pasted) return { ok: false, reason: "paste_failed" };

      await sleep(400);

      step("clicking Send");
      const sent = await clickSendAfterPaste(built);
      if (!sent.ok) return sent;

      await sleep(800);
      return { ok: true };
    }

    function shouldShowButton() {
      return /linkedin\.com\/in\//i.test(location.href);
    }

    function stylePanel(panel) {
      panel.style.position = "fixed";
      panel.style.left = "24px";
      panel.style.top = "50%";
      panel.style.transform = "translateY(-50%)";
      panel.style.zIndex = "2147483647";
      panel.style.display = "flex";
      panel.style.flexDirection = "column";
      panel.style.gap = "8px";
    }

    function styleButton(btn) {
      btn.style.background = "#6366f1";
      btn.style.color = "#fff";
      btn.style.border = "none";
      btn.style.borderRadius = "10px";
      btn.style.padding = "10px 14px";
      btn.style.fontSize = "12px";
      btn.style.fontWeight = "700";
      btn.style.fontFamily = "Arial, sans-serif";
      btn.style.cursor = "pointer";
      btn.style.boxShadow = "0 8px 24px rgba(0,0,0,.18)";
    }

    const FAIL_TEXT = {
      disabled: "Extension disabled",
      no_template: "Save a template first",
      no_inmail_template: "Save an InMail template first",
      no_api_key: "Add your AI API key first",
      bad_api_key: "The AI provider rejected the API key",
      no_ai_prompt: "Add a prompt for every AI tag",
      no_room_for_ai: "The template leaves no room for the AI text",
      ai_tags_in_static: "Template has AI tags. Switch to Custom (AI)",
      incomplete_profile: "Could not read enough of the profile",
      ai_network_error: "Could not reach the AI provider",
      ai_bad_reply: "The AI reply could not be read",
      no_description: "Add your description first",
      no_profile_name: "Profile name not found",
      no_experience: "Experience section not found",
      profile_changed: "Profile changed. Try again",
      message_too_long: "Message is over 300 characters",
      unfilled_placeholder: "Template has an unknown placeholder",
      ai_message_failed_checks: "AI message failed the safety checks",
      refresh_required: "Extension reloaded. Refresh this page.",
      paste_failed: "Could not fill in the note",
      send_button_not_found: "Send button not found",
      send_not_confirmed: "LinkedIn did not confirm the invite was sent",
      recipient_not_confirmed: "Could not confirm who the invite is for",
      message_changed: "The note changed before sending",
      stopped: "Batch was stopped",
      wrong_person: "Stopped: invitation is for someone else",
      empty_message: "Message is empty",
      no_message_button: "No Message button found",
      message_box_not_found: "The message box did not open",
      message_box_not_confirmed: "Could not confirm the message box is for this person",
      message_box_not_empty: "The message box already has text",
      post_author_mismatch: "This profile is not the person who wrote the post",
      no_post_template: "That template is empty or was removed. Check it in NamePaste Helper"
    };

    function failText(reason) {
      return FAIL_TEXT[reason] || "Failed: " + (reason || "unknown");
    }

    // The reason, with the AI's own explanation when there is one.
    function failDetail(result) {
      const text = failText(result?.reason);
      return result?.problem ? `${text}: ${result.problem}` : text;
    }

    // What the AI is shown about the person. Experience loads only after
    // scrolling, so this takes a moment.
    async function readProfileForAi(target, needExperience, withEducation) {
      const headline = getHeadline();
      step("loading Experience");
      const experienceLines = await loadExperienceLines();
      let educationLines = [];
      if (withEducation) {
        step("loading Education");
        educationLines = await loadEducationLines();
      }
      // The header can take a moment to redraw after scrolling back up.
      if (!(await waitFor(() => isStillTarget(target), "profile-header", 3000))) {
        return { ok: false, reason: "profile_changed" };
      }
      if (needExperience && !experienceLines.length) return { ok: false, reason: "no_experience" };
      const about = await readAbout();
      return { ok: true, headline, about, experienceLines, educationLines };
    }

    // kind is "connect" (the invitation note) or "inmail".
    // Returns { ok: true, message, subject, target } or { ok: false, reason }.
    async function generateMessageFromStorage(kind = "connect") {
      const cfg = await storageGet({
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
      });

      if (!cfg.enabled) return { ok: false, fatal: true, reason: "disabled" };

      const fullName = getConfirmedProfileName();
      const firstName = firstNameFromFull(fullName);
      const slug = currentSlug();
      if (!fullName || !firstName || !slug) return { ok: false, reason: "no_profile_name" };

      const target = { fullName, slug, confirmed: false, titleName: nameFromTitle() };
      const ai = cfg.mode === "custom";
      const inmail = kind === "inmail";
      // Each message type keeps its own templates.
      const tpl = inmail
        ? {
          subject: String((ai ? cfg.ai_inmail_subject : cfg.inmail_subject) || ""),
          body: String((ai ? cfg.ai_inmail_body : cfg.inmail_body) || "")
        }
        : { subject: "", body: String((ai ? cfg.ai_template : cfg.template) || "") };
      const tags = NamePasteShared.findTags(tpl.subject, tpl.body);
      let message;
      let subject = "";

      if (ai && !inmail && !tpl.body.trim()) {
        // No template: the AI writes the whole note from your description.
        const read = await readProfileForAi(target, true);
        if (!read.ok) return read;

        step("asking the AI");
        showToast("Writing message...");
        const reply = await sendToBackground({
          type: "NAMEPASTE_GENERATE",
          profile: {
            fullName, firstName,
            headline: read.headline, about: read.about, experienceLines: read.experienceLines
          }
        });
        if (!reply.ok) return reply;
        // Not someone who hires for the roles you want: skip without inviting.
        if (reply.skipped) return { ok: true, skipped: true, reason: reply.reason, problem: reply.problem };
        if (!isStillTarget(target)) return { ok: false, reason: "profile_changed" };
        message = reply.message;
      } else if (!tpl.body.trim()) {
        return { ok: false, fatal: true, reason: inmail ? "no_inmail_template" : "no_template" };
      } else if (tags.length && !ai) {
        return { ok: false, fatal: true, reason: "ai_tags_in_static" };
      } else if (tags.length) {
        // Your own text stays as written. The AI writes only the {AI1},
        // {AI2}... parts, each from its own prompt.
        const read = await readProfileForAi(target, false, true);
        if (!read.ok) return read;

        step("asking the AI");
        showToast("Writing message...");
        const reply = await sendToBackground({
          type: "NAMEPASTE_GENERATE",
          kind: inmail ? "inmail" : "connect",
          profile: {
            fullName, firstName,
            headline: read.headline, about: read.about,
            experienceLines: read.experienceLines, educationLines: read.educationLines
          },
          template: tpl,
          prompts: (inmail ? cfg.ai_prompts_inmail : cfg.ai_prompts_connect) || {}
        });
        if (!reply.ok) return reply;
        if (!isStillTarget(target)) return { ok: false, reason: "profile_changed" };
        message = reply.message;
        subject = reply.subject || "";
      } else {
        message = buildMessage(tpl.body, fullName).message;
        subject = buildMessage(tpl.subject, fullName).message;
        if (/\{\s*\w+\s*\}/.test(message) || /\{\s*\w+\s*\}/.test(subject)) {
          return { ok: false, fatal: true, reason: "unfilled_placeholder" };
        }
      }

      if (!message) return { ok: false, reason: inmail ? "empty_message" : "message_too_long" };
      if (inmail) return { ok: true, message, subject, target };

      if (message.length > NOTE_LIMIT) return { ok: false, reason: "message_too_long" };

      await storageSet({
        latest_full_name: fullName,
        latest_first_name: firstName,
        latest_message: message,
        latest_updated_at: new Date().toISOString()
      });

      return { ok: true, message, subject, target };
    }

    async function handleAutofillMessage(message, target) {
      if (!message || !norm(message)) {
        showToast("Message is empty");
        return { ok: false, reason: "empty_message" };
      }

      if (message.length > NOTE_LIMIT) {
        showToast(failText("message_too_long"));
        return { ok: false, reason: "message_too_long" };
      }

      await copyToClipboard(message);
      const ok = await runFlow(message, target);

      if (ok) {
        showToast("Message pasted");
        return { ok: true };
      }

      showToast("Could not paste message");
      return { ok: false, reason: "flow_failed" };
    }

    const ACTIONS = [
      { kind: "connect", label: "Connect + Note", aria: "Open Connect and fill in your note" },
      { kind: "inmail", label: "InMail", aria: "Open the message box and fill in your InMail" }
    ];

    // Fills in the message for you to check. Nothing here presses Send.
    async function runAction(kind) {
      const built = await generateMessageFromStorage(kind);
      if (built.skipped) {
        showToast("Not a fit: " + (built.problem || "hires for other roles"), 6000);
        return;
      }
      if (!built.ok) {
        showToast(failDetail(built), built.problem ? 8000 : undefined);
        return;
      }

      if (kind !== "inmail") {
        await handleAutofillMessage(built.message, built.target);
        return;
      }

      await copyToClipboard(built.message);
      const res = await runInMailFlow(built);
      if (res.ok) {
        showToast(
          res.subjectSkipped
            ? "Message filled (this box has no subject line). Check it, then send."
            : "InMail filled. Check it, then send.",
          4000
        );
      } else {
        showToast(`${failText(res.reason)}. The message is copied: paste it yourself.`, 8000);
      }
    }

    // ---- Outreach from a post in the feed ----
    // The button under a post opens the author's profile in a new tab and
    // leaves a job for that tab with the post and the chosen template. This
    // runs there: it reads the profile, has the AI write the template's
    // {AI} parts from the post and the profile, and fills in the message box.
    // Like the InMail button, it never sends.

    async function buildPostMessage(job) {
      const shared = NamePasteShared;
      const key = shared.postTemplateKey(job.templateId);
      const cfg = await storageGet({ enabled: true, [key]: null, [shared.POST_LIST_KEY]: null });
      if (!cfg.enabled) return { ok: false, reason: "disabled" };

      // The template may have been renamed or removed since the menu was drawn.
      const entry = shared.postTemplateList(cfg[shared.POST_LIST_KEY]).find((t) => t.id === job.templateId);
      const tpl = entry ? shared.postTemplate(job.templateId, cfg[key]) : null;
      if (!tpl) return { ok: false, reason: "no_post_template" };
      job.label = entry.name;

      // The tab has only just opened, so the name may not be drawn yet.
      const fullName = (await waitFor(getConfirmedProfileName, "profile-name", 20000, 250)) || "";
      const firstName = firstNameFromFull(fullName);
      const slug = currentSlug();
      if (!fullName || !firstName || !slug) return { ok: false, reason: "no_profile_name" };
      // The message is about this person's post, so it must be their profile.
      if (!sameName(fullName, job.authorName)) return { ok: false, reason: "post_author_mismatch" };

      const target = { fullName, slug, confirmed: false, titleName: nameFromTitle() };

      if (!shared.findTags(tpl.subject, tpl.body).length) {
        const message = buildMessage(tpl.body, fullName).message;
        const subject = buildMessage(tpl.subject, fullName).message;
        if (/\{\s*\w+\s*\}/.test(message) || /\{\s*\w+\s*\}/.test(subject)) {
          return { ok: false, reason: "unfilled_placeholder" };
        }
        if (!message) return { ok: false, reason: "empty_message" };
        return { ok: true, message, subject, target };
      }

      showToast(`${job.label} message: reading the profile...`, 60000);
      const read = await readProfileForAi(target, false, true);
      if (!read.ok) return read;

      step("asking the AI");
      showToast(`${job.label} message: writing...`, 120000);
      const reply = await sendToBackground({
        type: "NAMEPASTE_GENERATE",
        kind: "inmail",
        profile: {
          fullName, firstName,
          headline: read.headline, about: read.about,
          experienceLines: read.experienceLines, educationLines: read.educationLines
        },
        template: { subject: tpl.subject, body: tpl.body },
        prompts: tpl.prompts,
        post: { text: job.postText }
      });
      if (!reply.ok) return reply;
      if (!isStillTarget(target)) return { ok: false, reason: "profile_changed" };
      if (!reply.message) return { ok: false, reason: "empty_message" };
      return { ok: true, message: reply.message, subject: reply.subject || "", target };
    }

    async function runPostOutreach(job) {
      const built = await buildPostMessage(job);
      if (!built.ok) {
        showToast(failDetail(built), 10000);
        return built;
      }

      await copyToClipboard(built.message);
      const res = await runInMailFlow(built);
      if (res.ok) {
        showToast(
          res.subjectSkipped
            ? `${job.label} message filled (this box has no subject line). Check it, then send.`
            : `${job.label} message filled. Check it, then send.`,
          6000
        );
      } else {
        showToast(`${failText(res.reason)}. The message is copied: paste it yourself.`, 10000);
      }
      return res;
    }

    // Asked once per page load. Only the tab the feed button opened gets a job.
    async function claimPostJob() {
      if (!shouldShowButton()) return;
      const res = await sendToBackground({ type: "NAMEPASTE_POST_CLAIM" });
      const job = res?.ok ? res.job : null;
      if (!job || !job.templateId) return;
      job.label = "Outreach";

      const buttons = Array.from(document.querySelectorAll(`#${UI_ID} button`));
      for (const b of buttons) b.disabled = true;
      try {
        await runPostOutreach(job);
      } catch (e) {
        error("Post outreach failed", e);
        showToast(isExtensionContextInvalid(e) ? failText("refresh_required") : "Script error", 8000);
      } finally {
        for (const b of buttons) b.disabled = false;
      }
    }

    function createActionButton(action, panel) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = action.label;
      btn.setAttribute("aria-label", action.aria);
      btn.title = action.aria;
      styleButton(btn);

      btn.addEventListener("click", async () => {
        const buttons = Array.from(panel.querySelectorAll("button"));
        const oldText = btn.textContent;
        for (const b of buttons) b.disabled = true;
        btn.textContent = "Working...";
        btn.style.opacity = "0.8";

        try {
          await runAction(action.kind);
        } catch (e) {
          error("Fatal click error", e);

          if (isExtensionContextInvalid(e)) {
            showToast("Extension reloaded. Refresh this page.");
          } else if (e?.message === "wrong_person") {
            showToast(failText("wrong_person"));
          } else {
            showToast("Script error");
          }
        } finally {
          for (const b of buttons) b.disabled = false;
          btn.textContent = oldText;
          btn.style.opacity = "1";
        }
      });

      return btn;
    }

    function createButtonPanel() {
      const panel = document.createElement("div");
      panel.id = UI_ID;
      stylePanel(panel);
      for (const action of ACTIONS) panel.appendChild(createActionButton(action, panel));
      return panel;
    }

    function ensureButton() {
      const existing = document.getElementById(UI_ID);

      if (!shouldShowButton()) {
        if (existing) existing.remove();
        return;
      }

      if (existing) return;
      if (!document.body) return;

      document.body.appendChild(createButtonPanel());
    }

    async function updatePreview() {
      if (!shouldShowButton()) return;

      const { enabled = true, template = "", mode } = await storageGet({
        enabled: true,
        template: "",
        mode: "static"
      });

      // Custom messages are written only when asked for, so there is no preview.
      if (mode === "custom") return;

      const fullName = getProfileName();
      const { message, full, first } = buildMessage(template, fullName);

      await storageSet({
        latest_full_name: full,
        latest_first_name: first,
        latest_message: enabled ? message : "",
        latest_updated_at: new Date().toISOString()
      });
    }

    function installMessageListener() {
      try {
        if (typeof chrome === "undefined") return;
        if (!chrome.runtime || !chrome.runtime.onMessage) return;
        if (window.__NAMEPASTE_LISTENER_INSTALLED__) return;

        window.__NAMEPASTE_LISTENER_INSTALLED__ = true;

        chrome.runtime.onMessage.addListener((req, sender, sendResponse) => {
          if (!req || typeof req !== "object") return;

          if (req.type === "NAMEPASTE_AUTOFILL") {
            (async () => {
              try {
                const message = norm(req.message || "");
                const result = await handleAutofillMessage(message);
                sendResponse(result);
              } catch (e) {
                if (isExtensionContextInvalid(e)) {
                  sendResponse({ ok: false, reason: "refresh_required" });
                } else {
                  sendResponse({ ok: false, reason: "exception", error: String(e) });
                }
              }
            })();

            return true;
          }

          if (req.type === "NAMEPASTE_BATCH_RUN") {
            (async () => {
              try {
                showToast("Batch: working...");
                batchStep = "";
                const result = await runBatchStep();
                result.step = batchStep;
                result.name = getConfirmedProfileName() || nameFromTitle();
                if (result.ok) {
                  if (result.skipped) {
                    showToast(`Batch: skipped (${{
                      already_connected: "connected",
                      pending: "pending",
                      not_a_fit: "not a fit: " + (result.problem || "hires for other roles")
                    }[result.reason] || result.reason})`, result.reason === "not_a_fit" ? 6000 : undefined);
                  } else {
                    showToast("Batch: sent");
                  }
                } else {
                  warn("Batch step failed:", result.reason, "while", batchStep, result.problem || result.error || "");
                  showToast(`Batch v${extVersion()}: ${failText(result.reason)} (while ${batchStep})`, 15000);
                }
                sendResponse(result);
              } catch (e) {
                const reason = isExtensionContextInvalid(e)
                  ? "refresh_required"
                  : e?.message === "wrong_person" ? "wrong_person" : "exception";
                warn("Batch step failed:", reason, "while", batchStep, e);
                showToast(`Batch v${extVersion()}: ${failText(reason)} (while ${batchStep})`, 15000);
                sendResponse({
                  ok: false,
                  reason,
                  step: batchStep,
                  name: getConfirmedProfileName() || nameFromTitle(),
                  error: String(e)
                });
              }
            })();

            return true;
          }
        });
      } catch { }
    }

    function shouldShowWithdrawButton() {
      return /linkedin\.com\/mynetwork\/invitation-manager\/sent/i.test(location.href);
    }

    function findListWithdrawButtons() {
      const all = Array.from(document.querySelectorAll('[aria-label^="Withdraw invitation sent to "]'));
      return all.filter(el => {
        const insideModal = el.closest('[data-sdui-screen*="WithdrawConfirmationDialog"]') ||
                            el.closest('.artdeco-modal') ||
                            el.closest('[role="dialog"]');
        return !insideModal;
      });
    }

    function findModalWithdrawButton() {
      const modal = document.querySelector('[data-sdui-screen*="WithdrawConfirmationDialog"]') ||
                    document.querySelector('.artdeco-modal') ||
                    document.querySelector('[role="dialog"]');
      if (!modal) return null;
      const buttons = Array.from(modal.querySelectorAll('button'));
      return buttons.find(btn => btn.textContent.trim() === "Withdraw");
    }

    function getPeopleCount() {
      const elements = Array.from(document.querySelectorAll('a[href*="/invitation-manager/sent"]'));
      for (const el of elements) {
        const text = (el.textContent || "").trim();
        if (text.includes("People") && text.includes("(")) {
          const match = text.match(/People\s*\(?([0-9,]+)\)?/i);
          if (match) {
            return parseInt(match[1].replace(/,/g, ""), 10);
          }
        }
      }
      return null;
    }

    let isWithdrawing = false;

    async function startWithdrawalLoop(btn) {
      try {
        let count = 0;
        while (isWithdrawing) {
          // 1. Double check if URL has changed away from /sent/
          if (!shouldShowWithdrawButton()) {
            window.location.href = "https://www.linkedin.com/mynetwork/invitation-manager/sent/";
            break;
          }

          // 2. Check the People count to see if we reached 0
          const peopleCount = getPeopleCount();
          if (peopleCount !== null && peopleCount === 0) {
            // Settle check: wait 2.5 seconds and verify to avoid loading state race conditions
            await sleep(2500);
            if (!shouldShowWithdrawButton()) {
              window.location.href = "https://www.linkedin.com/mynetwork/invitation-manager/sent/";
              break;
            }
            const doubleCheckCount = getPeopleCount();
            if (doubleCheckCount === 0) {
              showToast("Success! All invitations have been withdrawn.");
              await storageSet({ withdraw_all_running: false });
              isWithdrawing = false;
              break;
            }
          }

          const listButtons = findListWithdrawButtons();
          if (listButtons.length === 0) {
            window.scrollTo(0, document.body.scrollHeight);
            await sleep(1500);

            const listButtonsRetry = findListWithdrawButtons();
            if (listButtonsRetry.length === 0) {
              window.scrollTo(0, 0);
              await sleep(500);
              window.scrollTo(0, document.body.scrollHeight);
              await sleep(1500);

              const listButtonsRetry2 = findListWithdrawButtons();
              if (listButtonsRetry2.length === 0) {
                showToast("Refreshing page to load more...");
                window.location.reload();
                break;
              }
            }
            continue;
          }

          const listBtn = listButtons[0];
          clickLikeUser(listBtn, "list-withdraw");

          const modalBtn = await waitFor(
            () => findModalWithdrawButton(),
            "withdraw-confirmation-modal-button",
            5000,
            150
          );

          if (!isWithdrawing) break;

          if (modalBtn) {
            clickLikeUser(modalBtn, "modal-confirm-withdraw");
            count++;
            btn.textContent = `Stop (${count})`;
            await sleep(1000);
          } else {
            showToast("Modal did not load. Retrying...");
            await sleep(1000);
          }
        }
      } catch (e) {
        console.error("[NamePaste Helper] Withdraw error", e);
        showToast("An error occurred during withdrawal");
      } finally {
        if (!isWithdrawing) {
          await storageSet({ withdraw_all_running: false });
          btn.textContent = "Withdraw All";
          btn.style.background = "#ef4444";
          btn.style.opacity = "1";
          btn.style.boxShadow = "0 8px 24px rgba(239, 68, 68, 0.25)";
        }
      }
    }

    function createWithdrawButton() {
      const btn = document.createElement("button");
      btn.id = WITHDRAW_UI_ID;
      btn.type = "button";
      btn.textContent = "Withdraw All";
      btn.setAttribute("aria-label", "Withdraw all sent invitations");
      
      btn.style.position = "fixed";
      btn.style.left = "24px";
      btn.style.top = "50%";
      btn.style.transform = "translateY(-50%)";
      btn.style.zIndex = "2147483647";
      btn.style.background = "#ef4444";
      btn.style.color = "#fff";
      btn.style.border = "none";
      btn.style.borderRadius = "10px";
      btn.style.padding = "10px 14px";
      btn.style.fontSize = "12px";
      btn.style.fontWeight = "700";
      btn.style.fontFamily = "Arial, sans-serif";
      btn.style.cursor = "pointer";
      btn.style.boxShadow = "0 8px 24px rgba(239, 68, 68, 0.25)";
      btn.style.transition = "all 0.2s ease";

      btn.addEventListener("click", async () => {
        if (isWithdrawing) {
          isWithdrawing = false;
          await storageSet({ withdraw_all_running: false });
          btn.textContent = "Stopping...";
          btn.style.opacity = "0.7";
          return;
        }

        isWithdrawing = true;
        await storageSet({ withdraw_all_running: true });
        btn.textContent = "Stop (0)";
        btn.style.background = "#4b5563";
        btn.style.boxShadow = "0 8px 24px rgba(0,0,0,0.15)";

        startWithdrawalLoop(btn).catch((e) => {
          console.error("[NamePaste Helper] Manual loop error", e);
        });
      });

      return btn;
    }

    function ensureWithdrawButton() {
      const existing = document.getElementById(WITHDRAW_UI_ID);

      if (!shouldShowWithdrawButton()) {
        if (existing) {
          existing.remove();
        }
        return;
      }

      if (existing) return;
      if (!document.body) return;

      const btn = createWithdrawButton();
      document.body.appendChild(btn);
    }

    async function checkAutoWithdraw() {
      const { withdraw_all_running = false } = await storageGet({ withdraw_all_running: false });
      if (!withdraw_all_running) return;

      if (shouldShowWithdrawButton()) {
        isWithdrawing = true;
        ensureWithdrawButton();
        const btn = document.getElementById(WITHDRAW_UI_ID);
        if (btn) {
          btn.textContent = "Stop (0)";
          btn.style.background = "#4b5563";
          btn.style.boxShadow = "0 8px 24px rgba(0,0,0,0.15)";
          startWithdrawalLoop(btn).catch((e) => {
            console.error("[NamePaste Helper] Auto loop error", e);
          });
        }
      } else if (/linkedin\.com\/(in|mynetwork\/invitation-manager)\//i.test(location.href)) {
        // Only from the pages this has always run on, not from all of LinkedIn.
        window.location.href = "https://www.linkedin.com/mynetwork/invitation-manager/sent/";
      }
    }

    function observeUrlChanges() {
      let lastHref = location.href;

      const observer = new MutationObserver(() => {
        if (location.href !== lastHref) {
          lastHref = location.href;
          setTimeout(() => {
            ensureButton();
            ensureWithdrawButton();
            checkAutoWithdraw().catch(() => {});
            updatePreview().catch(() => { });
          }, 500);
        }
      });

      observer.observe(document.documentElement || document.body, {
        childList: true,
        subtree: true
      });
    }

    function exposeDebugApi() {
      window.__namePasteHelper = {
        getProfileName,
        findDirectConnectButton,
        findMoreButton,
        findInviteModalRoot,
        findAddNoteButtonExact,
        findSendWithoutNoteButtonExact,
        findSendInviteButton,
        findTextarea,
        findMessageButton,
        findMessageBoxes,
        queryAllDeep,
        runTest: async () => {
          const built = await generateMessageFromStorage();
          if (!built.ok || built.skipped) return false;
          const res = await handleAutofillMessage(built.message, built.target);
          return res.ok;
        }
      };
    }

    async function boot() {
      await waitFor(() => document.body, "document.body", 8000, 50);
      ensureButton();
      ensureWithdrawButton();
      checkAutoWithdraw().catch(() => {});
      installMessageListener();
      observeUrlChanges();
      exposeDebugApi();
      updatePreview().catch(() => { });
      claimPostJob().catch(() => { });
    }

    boot();
  })();
}