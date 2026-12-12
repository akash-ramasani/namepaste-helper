// Mood buttons above the message box on LinkedIn's messaging page.
// Click one and the AI drafts a reply from the conversation; anything you
// typed first is used as notes for it. The draft is put in the box for you
// to read and send yourself. Nothing here presses Send.
if (typeof window.__NAMEPASTE_CHIPS_ALIVE__ === "function" && window.__NAMEPASTE_CHIPS_ALIVE__()) {
  console.log("[NamePaste Helper] message buttons already loaded");
} else {
  const ownRuntime = chrome.runtime;
  window.__NAMEPASTE_CHIPS_ALIVE__ = () => {
    try {
      return !!ownRuntime?.id;
    } catch {
      return false;
    }
  };

  (() => {
    const TOAST_ID = "__namepaste_helper_toast__";
    const BAR_CLASS = "namepaste-chips";
    const HOST_CLASS = "namepaste-chips-host";
    const PLACEHOLDER = "Add context here (optional), then pick a mood for an AI message...";

    const SELECTORS = {
      inputContainer: ".msg-form__msg-content-container",
      inputBox: ".msg-form__contenteditable",
      receiverName: ".msg-s-profile-card__profile-title, .msg-entity-lockup__title",
      messageList: ".msg-s-message-list-content",
      messageItem: ".msg-s-event-listitem",
      messageSender: ".msg-s-message-group__profile-link, .msg-s-message-group__name",
      messageBody: ".msg-s-event-listitem__body"
    };

    const MOODS = [
      { id: "Friendly", label: "Friendly", icon: "😊" },
      { id: "Short", label: "Short", icon: "⚡" },
      { id: "Professional", label: "Professional", icon: "💼" },
      { id: "FollowUp", label: "Follow Up", icon: "👋" }
    ];

    const FAIL_TEXT = {
      no_api_key: "Add your AI API key in NamePaste Helper first",
      bad_api_key: "The AI provider rejected the API key",
      ai_network_error: "Could not reach the AI provider",
      ai_bad_reply: "The AI reply could not be read",
      refresh_required: "Extension reloaded. Refresh this page.",
      no_message_box: "Message box not found"
    };

    let enabled = true;
    let barsShown = false;
    // Per message box: the notes you typed and the draft that replaced them,
    // so picking another mood rewrites from your notes, not from the draft.
    const drafts = new WeakMap();

    function onMessagingPage() {
      return location.pathname.startsWith("/messaging");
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

    function scrapeMessages() {
      const list = document.querySelector(SELECTORS.messageList);
      if (!list) return [];

      const messages = [];
      // LinkedIn names the sender once per group of messages.
      let sender = "";
      for (const item of list.querySelectorAll(SELECTORS.messageItem)) {
        const senderEl = item.querySelector(SELECTORS.messageSender);
        const textEl = item.querySelector(SELECTORS.messageBody);
        if (senderEl?.innerText.trim()) sender = senderEl.innerText.trim();
        if (sender && textEl?.innerText.trim()) {
          messages.push({ sender, text: textEl.innerText.trim() });
        }
      }
      return messages.slice(-10);
    }

    function getReceiverName() {
      const el = document.querySelector(SELECTORS.receiverName);
      return el ? el.innerText.trim() : "";
    }

    function insertSuggestion(text, container) {
      const box = container.querySelector(SELECTORS.inputBox);
      if (!box) return false;

      box.textContent = "";
      for (const line of text.split("\n")) {
        const p = document.createElement("p");
        if (line) p.textContent = line;
        else p.appendChild(document.createElement("br"));
        box.appendChild(p);
      }

      // Tell LinkedIn the text changed, so its Send button wakes up.
      box.dispatchEvent(new Event("input", { bubbles: true }));
      box.focus();
      return true;
    }

    async function handleChipClick(mood, chip, bar, container) {
      if (bar.classList.contains("loading")) return;

      const box = container.querySelector(SELECTORS.inputBox);
      const typed = box ? box.innerText.trim() : "";
      const last = drafts.get(container);
      const userInstructions = last && typed === last.draft ? last.notes : typed;

      chip.classList.add("loading");
      bar.classList.add("loading");
      try {
        const res = await sendToBackground({
          type: "NAMEPASTE_SUGGEST_REPLY",
          messages: scrapeMessages(),
          receiverName: getReceiverName(),
          tone: mood.id,
          userInstructions
        });

        if (res.ok && res.text) {
          if (!insertSuggestion(res.text, container)) showToast(FAIL_TEXT.no_message_box);
          else drafts.set(container, { notes: userInstructions, draft: box.innerText.trim() });
        } else {
          const text = FAIL_TEXT[res.reason] || "Failed: " + (res.reason || "unknown");
          showToast(res.problem ? `${text}: ${res.problem}` : text, 8000);
        }
      } finally {
        chip.classList.remove("loading");
        bar.classList.remove("loading");
      }
    }

    function createBar(container) {
      const bar = document.createElement("div");
      bar.className = BAR_CLASS;

      for (const mood of MOODS) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "namepaste-chip";
        const icon = document.createElement("span");
        icon.textContent = mood.icon;
        chip.append(icon, " " + mood.label);
        chip.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          handleChipClick(mood, chip, bar, container);
        });
        bar.appendChild(chip);
      }
      return bar;
    }

    function setPlaceholder(container) {
      const placeholder = container.querySelector(".msg-form__placeholder, [data-placeholder]");
      if (placeholder) {
        if (placeholder.classList.contains("msg-form__placeholder")) placeholder.innerText = PLACEHOLDER;
        if (placeholder.hasAttribute("data-placeholder")) {
          placeholder.setAttribute("data-placeholder", PLACEHOLDER);
        }
      }
      const box = container.querySelector(SELECTORS.inputBox);
      if (box?.hasAttribute("data-placeholder")) box.setAttribute("data-placeholder", PLACEHOLDER);
    }

    function removeBars() {
      if (!barsShown) return;
      barsShown = false;
      for (const bar of document.querySelectorAll("." + BAR_CLASS)) bar.remove();
      for (const host of document.querySelectorAll("." + HOST_CLASS)) host.classList.remove(HOST_CLASS);
    }

    function injectBars() {
      if (!window.__NAMEPASTE_CHIPS_ALIVE__()) return;
      if (!enabled || !onMessagingPage()) {
        removeBars();
        return;
      }

      for (const container of document.querySelectorAll(SELECTORS.inputContainer)) {
        if (container.querySelector("." + BAR_CLASS)) continue;
        container.classList.add(HOST_CLASS);
        setPlaceholder(container);
        // First child, so the buttons sit above the text box.
        container.prepend(createBar(container));
        barsShown = true;
      }
    }

    // LinkedIn redraws the page constantly. Look again shortly after it
    // settles instead of on every single change.
    let pending = false;
    function scheduleInject() {
      if (pending) return;
      pending = true;
      setTimeout(() => {
        pending = false;
        try {
          injectBars();
        } catch { }
      }, 400);
    }

    try {
      chrome.storage.sync.get({ enabled: true }, (res) => {
        if (!chrome.runtime.lastError) enabled = !!res.enabled;
        scheduleInject();
      });
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "sync" && changes.enabled) {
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
