// A button under each post in the feed, next to Send. Pick one of your
// templates (Investor, Sales, Job or your own) and the author's profile opens
// in a new tab.
// There the message is written from the post and the profile and put in the
// message box for you to read and send yourself. Nothing here presses Send.
if (typeof window.__NAMEPASTE_FEED_ALIVE__ === "function" && window.__NAMEPASTE_FEED_ALIVE__()) {
  console.log("[NamePaste Helper] post buttons already loaded");
} else {
  const ownRuntime = chrome.runtime;
  window.__NAMEPASTE_FEED_ALIVE__ = () => {
    try {
      return !!ownRuntime?.id;
    } catch {
      return false;
    }
  };
  // Buttons left behind by a copy of this script from before a reload.
  for (const old of document.querySelectorAll(".namepaste-post-btn, #__namepaste_post_menu__")) old.remove();

  (() => {
    const TOAST_ID = "__namepaste_helper_toast__";
    const MENU_ID = "__namepaste_post_menu__";
    const BTN_CLASS = "namepaste-post-btn";
    const shared = NamePasteShared;

    // LinkedIn's class names change with every release, so posts are found
    // by the labels it gives screen readers.
    const SEND = 'a[aria-label="Send"], button[aria-label="Send"]';
    const POST_MENU = 'button[aria-label^="Open control menu for post by "]';
    const POST_MENU_PREFIX = "Open control menu for post by ";
    const POST_TEXT = '[data-testid="expandable-text-box"]';
    // Comments are drawn with the same markup as the post text.
    const COMMENTS = '[componentkey^="commentsSectionContainer"], [data-testid*="commentList"]';

    const FAIL_TEXT = {
      refresh_required: "Extension reloaded. Refresh this page.",
      no_author: "Could not find who wrote this post",
      no_post_text: "This post has no text to work from",
      bad_post: "Could not read this post"
    };

    let enabled = true;
    // The templates in the menu, as set up in the popup: [{ id, name }].
    let templates = shared.postTemplateList(null);
    // The menu that is open, if any: { el, button, off }.
    let openMenu = null;

    function norm(v) {
      return String(v || "").replace(/\s+/g, " ").trim();
    }

    function showToast(msg, ms = 4000) {
      document.getElementById(TOAST_ID)?.remove();
      const div = document.createElement("div");
      div.id = TOAST_ID;
      div.className = "namepaste-toast";
      div.textContent = msg;
      document.body.appendChild(div);
      setTimeout(() => div.remove(), ms);
    }

    function sendToBackground(msg) {
      return new Promise((resolve) => {
        try {
          chrome.runtime.sendMessage(msg, (res) => {
            if (chrome.runtime.lastError) {
              resolve({ ok: false, reason: "refresh_required" });
              return;
            }
            resolve(res || { ok: false, reason: "no_response" });
          });
        } catch {
          resolve({ ok: false, reason: "refresh_required" });
        }
      });
    }

    // The post a Send button belongs to: the smallest block around it that
    // has the post's "..." menu. Send buttons elsewhere (the message box)
    // have no Comment or Repost next to them and are left alone.
    function postOf(send) {
      const bar = send.parentElement;
      if (!bar || !bar.querySelector('[aria-label="Comment"], [aria-label="Repost"]')) return null;
      let cur = bar;
      for (let i = 0; i < 15 && cur && cur !== document.body; i++, cur = cur.parentElement) {
        const menus = cur.querySelectorAll(POST_MENU);
        if (menus.length === 1) return cur;
        if (menus.length > 1) return null;
      }
      return null;
    }

    function authorName(post) {
      const label = post.querySelector(POST_MENU)?.getAttribute("aria-label") || "";
      return norm(label.slice(POST_MENU_PREFIX.length));
    }

    function linkLabel(link) {
      return norm(
        link.getAttribute("aria-label") ||
        link.querySelector("[aria-label]")?.getAttribute("aria-label") ||
        link.querySelector("img[alt]")?.getAttribute("alt")
      ).toLowerCase();
    }

    // The author's profile address. A post can also link to whoever liked
    // or reposted it, so the link must carry the author's own name.
    // Posts by company pages have no such link and get no button.
    function authorProfileUrl(post, name) {
      const want = name.toLowerCase();
      if (!want) return "";
      for (const link of post.querySelectorAll('a[href*="/in/"]')) {
        if (link.closest(COMMENTS)) continue;
        const label = linkLabel(link);
        const isAuthor =
          label === want ||
          label.startsWith(want + " ") ||
          label.startsWith(`view ${want}’`) ||
          label.startsWith(`view ${want}'`);
        if (!isAuthor) continue;
        const m = String(link.href || "").match(/^https:\/\/www\.linkedin\.com\/in\/[^/?#]+/i);
        if (m) return m[0] + "/";
      }
      return "";
    }

    // The whole post text. LinkedIn keeps all of it in the page even while
    // it shows only the first lines with "... more".
    function postText(post) {
      const box = [...post.querySelectorAll(POST_TEXT)].find((el) => !el.closest(COMMENTS));
      if (!box) return "";
      let text = String(box.innerText || box.textContent || "");
      const more = box.querySelector('[data-testid="expandable-text-button"]');
      const moreText = String(more?.innerText || more?.textContent || "");
      if (moreText && text.endsWith(moreText)) text = text.slice(0, -moreText.length);
      return text
        .replace(/…\s*(see )?more\s*$/i, "")
        .replace(/[ \t ]+/g, " ")
        .replace(/ ?\n ?/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
    }

    function closeMenu() {
      if (!openMenu) return;
      const { el, button, off } = openMenu;
      openMenu = null;
      off();
      el.remove();
      button.setAttribute("aria-expanded", "false");
    }

    function placeMenu(el, button) {
      const rect = button.getBoundingClientRect();
      const width = el.offsetWidth;
      const height = el.offsetHeight;
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
      // Below the button, or above it when there is no room below.
      const below = rect.bottom + 6;
      const top = below + height <= window.innerHeight - 8 ? below : Math.max(8, rect.top - height - 6);
      el.style.left = left + "px";
      el.style.top = top + "px";
    }

    function showMenu(button, post) {
      const sameButton = openMenu?.button === button;
      closeMenu();
      if (sameButton) return;

      const name = authorName(post);
      const el = document.createElement("div");
      el.id = MENU_ID;
      el.className = "namepaste-post-menu";
      el.setAttribute("role", "menu");
      el.setAttribute("aria-label", "Message template");

      const title = document.createElement("div");
      title.className = "namepaste-post-menu-title";
      title.textContent = name ? `Message ${name} about this post` : "Message the author about this post";
      el.appendChild(title);

      const list = document.createElement("div");
      list.className = "namepaste-post-menu-list";
      for (const template of templates) {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "namepaste-post-menu-item";
        item.setAttribute("role", "menuitem");
        item.dataset.template = template.id;
        item.textContent = template.name;
        item.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          closeMenu();
          startOutreach(button, post, template);
        });
        list.appendChild(item);
      }
      el.appendChild(list);

      const note = document.createElement("div");
      note.className = "namepaste-post-menu-note";
      note.textContent =
        "Opens their profile and fills in the message. You check it and send it. Templates are set up in NamePaste Helper.";
      el.appendChild(note);

      document.body.appendChild(el);
      placeMenu(el, button);
      button.setAttribute("aria-expanded", "true");

      const onDown = (e) => {
        if (!el.contains(e.target) && !button.contains(e.target)) closeMenu();
      };
      const onKey = (e) => {
        if (e.key !== "Escape") return;
        closeMenu();
        button.focus();
      };
      const onScroll = (e) => {
        if (!el.contains(e.target)) closeMenu();
      };
      document.addEventListener("mousedown", onDown, true);
      document.addEventListener("keydown", onKey, true);
      window.addEventListener("scroll", onScroll, true);
      window.addEventListener("resize", closeMenu);
      const off = () => {
        document.removeEventListener("mousedown", onDown, true);
        document.removeEventListener("keydown", onKey, true);
        window.removeEventListener("scroll", onScroll, true);
        window.removeEventListener("resize", closeMenu);
      };
      openMenu = { el, button, off };
      el.querySelector(".namepaste-post-menu-item")?.focus();
    }

    async function startOutreach(button, post, template) {
      if (button.disabled) return;
      // Read now, not when the button was drawn: the post may have changed.
      const name = authorName(post);
      const profileUrl = authorProfileUrl(post, name);
      if (!name || !profileUrl) {
        showToast(FAIL_TEXT.no_author);
        return;
      }
      const text = postText(post);
      if (!text) {
        showToast(FAIL_TEXT.no_post_text);
        return;
      }

      button.disabled = true;
      button.classList.add("loading");
      try {
        const res = await sendToBackground({
          type: "NAMEPASTE_POST_OUTREACH",
          templateId: template.id,
          authorName: name,
          profileUrl,
          postText: text
        });
        if (res.ok) showToast(`Opening ${name}'s profile for the ${template.name} message...`);
        else showToast(FAIL_TEXT[res.reason] || "Could not open the profile");
      } finally {
        button.disabled = false;
        button.classList.remove("loading");
      }
    }

    function createButton(post) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = BTN_CLASS;
      button.setAttribute("aria-label", "Write a message to the author about this post");
      button.setAttribute("aria-haspopup", "menu");
      button.setAttribute("aria-expanded", "false");
      button.title = "NamePaste Helper: write a message about this post";

      const icon = document.createElement("span");
      icon.className = "namepaste-post-btn-icon";
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = "✉";
      const label = document.createElement("span");
      label.textContent = "Outreach";
      button.append(icon, label);

      button.addEventListener("click", (e) => {
        // The post itself is clickable: keep this click to ourselves.
        e.preventDefault();
        e.stopPropagation();
        showMenu(button, post);
      });
      return button;
    }

    function removeButtons() {
      closeMenu();
      for (const button of document.querySelectorAll("." + BTN_CLASS)) button.remove();
    }

    function injectButtons() {
      if (!window.__NAMEPASTE_FEED_ALIVE__()) return;
      if (!enabled) {
        removeButtons();
        return;
      }
      if (openMenu && !openMenu.button.isConnected) closeMenu();

      for (const send of document.querySelectorAll(SEND)) {
        if (send.nextElementSibling?.classList.contains(BTN_CLASS)) continue;
        const post = postOf(send);
        if (!post || post.querySelector("." + BTN_CLASS)) continue;
        // Only posts written by a person with a profile to open.
        if (!authorProfileUrl(post, authorName(post))) continue;
        send.after(createButton(post));
      }
    }

    // The feed adds and removes posts as you scroll. Look again shortly
    // after it settles instead of on every single change.
    let pending = false;
    function scheduleInject() {
      if (pending) return;
      pending = true;
      setTimeout(() => {
        pending = false;
        try {
          injectButtons();
        } catch { }
      }, 400);
    }

    try {
      chrome.storage.sync.get({ enabled: true, [shared.POST_LIST_KEY]: null }, (res) => {
        if (chrome.runtime.lastError) return;
        enabled = !!res.enabled;
        templates = shared.postTemplateList(res[shared.POST_LIST_KEY]);
        scheduleInject();
      });
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== "sync") return;
        if (changes[shared.POST_LIST_KEY]) {
          templates = shared.postTemplateList(changes[shared.POST_LIST_KEY].newValue);
          // An open menu would show the old list.
          closeMenu();
        }
        if (changes.enabled) {
          enabled = !!changes.enabled.newValue;
          scheduleInject();
        }
      });
    } catch { }

    new MutationObserver(scheduleInject).observe(document.documentElement, {
      childList: true,
      subtree: true
    });
    scheduleInject();
  })();
}
