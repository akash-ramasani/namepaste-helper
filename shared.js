// Shared by the popup, the page scripts and the background script.
// Declared with var so loading this file twice in one page is harmless.
var NamePasteShared = (() => {
  // An AI slot in a template: {AI1}, {AI2}, ... ({{AI1}} and {ai 1} also work).
  const AI_TAG_RE = /\{\{?\s*AI\s*(\d+)\s*\}?\}/gi;

  // LinkedIn's own limits, counted in characters.
  const LIMITS = {
    connect: { body: 300 },
    inmail: { subject: 200, body: 1900 }
  };

  // The key and model for each provider are kept in chrome.storage.local.
  // "ai_api_key" is the name 3.9.0 already used for the Claude key.
  const PROVIDERS = {
    anthropic: {
      label: "Claude",
      keyField: "ai_api_key",
      modelField: "ai_model_anthropic",
      defaultModel: "claude-haiku-5-5",
      keyHint: "sk-ant-..."
    },
    openai: {
      label: "OpenAI",
      keyField: "ai_openai_key",
      modelField: "ai_model_openai",
      defaultModel: "gpt-6-luna",
      keyHint: "sk-..."
    },
    gemini: {
      label: "Gemini",
      keyField: "ai_gemini_key",
      modelField: "ai_model_gemini",
      defaultModel: "gemini-3.5-flash-lite",
      keyHint: "AIza..."
    }
  };

  // Message templates for the button under each post in the feed.
  // chrome.storage.sync keeps the list of them under post_tpl_list as
  // [{ id, name }], and each one under post_tpl_<id> as
  // { subject, body, prompts }. These three are there to start with; you can
  // change them, remove them and add your own.
  const POST_ASK = "Would you be open to a short chat this week or next?";
  const POST_SUBJECT_PROMPT =
    "What their post is about, in two to six words, so that it completes the phrase: Your post about ...";
  const POST_OPENING_PROMPT =
    "One or two sentences that react to their post. Say what the post is about in specific terms taken from it, not general praise.";
  const POST_TEMPLATES = {
    investor: {
      label: "Investor",
      subject: "Your post about {AI1}",
      body: "Hi {FirstName},\n\n{AI2}\n\n{AI3}\n\n" + POST_ASK,
      prompts: {
        AI1: POST_SUBJECT_PROMPT,
        AI2: POST_OPENING_PROMPT,
        AI3:
          "Two sentences on why I am writing to them as an investor: connect what their post and profile say about the company and its stage to what my description says I invest in. If my description says nothing about investing, say plainly that I would like to learn more about what they are building."
      }
    },
    sales: {
      label: "Sales",
      subject: "Your post about {AI1}",
      body: "Hi {FirstName},\n\n{AI2}\n\n{AI3}\n\n" + POST_ASK,
      prompts: {
        AI1: POST_SUBJECT_PROMPT,
        AI2: POST_OPENING_PROMPT,
        AI3:
          "Two sentences that connect what they are working on, from their post and current role, to what I offer according to my description. Name one concrete way it could help them. No hype."
      }
    },
    job: {
      label: "Job",
      subject: "Your post about {AI1}",
      body: "Hi {FirstName},\n\n{AI2}\n\n{AI3}\n\n" + POST_ASK,
      prompts: {
        AI1: POST_SUBJECT_PROMPT,
        AI2: POST_OPENING_PROMPT,
        AI3:
          "Two sentences on why I could be a good fit for the role or team their post talks about, using my background from my description. Mention a school or past company only if their profile and my description both name it."
      }
    }
  };

  // What a template you add yourself starts with.
  const POST_STARTER = {
    subject: "Your post about {AI1}",
    body: "Hi {FirstName},\n\n{AI2}\n\n{AI3}\n\n" + POST_ASK,
    prompts: {
      AI1: POST_SUBJECT_PROMPT,
      AI2: POST_OPENING_PROMPT,
      AI3: "Two sentences on why I am writing to them. Change this to say what this template is for."
    }
  };

  const POST_LIST_KEY = "post_tpl_list";
  const POST_LIST_MAX = 20;
  const POST_NAME_MAX = 30;
  const POST_ID_RE = /^[a-z0-9_]{1,40}$/;

  function postTemplateKey(id) {
    return "post_tpl_" + id;
  }

  function postTemplateName(name) {
    return String(name || "").replace(/\s+/g, " ").trim().slice(0, POST_NAME_MAX);
  }

  // The templates shown in the Outreach menu, in order: [{ id, name }].
  // Nothing saved (or nothing usable saved) gives the three built-in ones.
  function postTemplateList(stored) {
    const out = [];
    const seen = new Set();
    for (const item of Array.isArray(stored) ? stored : []) {
      const id = String(item?.id || "");
      const name = postTemplateName(item?.name);
      if (!POST_ID_RE.test(id) || !name || seen.has(id)) continue;
      seen.add(id);
      out.push({ id, name });
      if (out.length >= POST_LIST_MAX) break;
    }
    if (out.length) return out;
    return Object.entries(POST_TEMPLATES).map(([id, info]) => ({ id, name: info.label }));
  }

  // The template to use for a post: the saved one, or for the three built-in
  // ones their own text when nothing is saved (or the saved body is empty).
  // null means there is nothing to send: an empty template you added yourself.
  function postTemplate(id, stored) {
    const builtIn = POST_TEMPLATES[id];
    if (stored && typeof stored === "object" && String(stored.body || "").trim()) {
      return {
        subject: String(stored.subject || ""),
        body: String(stored.body),
        prompts: { ...(stored.prompts || {}) }
      };
    }
    if (!builtIn) return null;
    return { subject: builtIn.subject, body: builtIn.body, prompts: { ...builtIn.prompts } };
  }

  function tagNumber(tag) {
    return parseInt(String(tag).replace(/\D/g, ""), 10) || 0;
  }

  // Every AI slot used in the given texts, without repeats: ["AI1", "AI2"].
  function findTags(...texts) {
    const seen = new Set();
    for (const text of texts) {
      for (const m of String(text || "").matchAll(AI_TAG_RE)) {
        seen.add("AI" + parseInt(m[1], 10));
      }
    }
    return [...seen].sort((a, b) => tagNumber(a) - tagNumber(b));
  }

  // Puts values[tag] in place of each slot. A slot with no value becomes "".
  function fillTags(text, values) {
    return String(text || "").replace(AI_TAG_RE, (_, n) => {
      const value = (values || {})["AI" + parseInt(n, 10)];
      return value == null ? "" : String(value);
    });
  }

  function stripTags(text) {
    return fillTags(text, {});
  }

  function fillNames(text, firstName, fullName) {
    return String(text || "")
      .replace(/\{FirstName\}/g, () => firstName)
      .replace(/\{Name\}/g, () => firstName)
      .replace(/\{FullName\}/g, () => fullName);
  }

  return {
    LIMITS, PROVIDERS, POST_TEMPLATES, POST_STARTER, POST_LIST_KEY, POST_LIST_MAX, POST_NAME_MAX, POST_ID_RE,
    postTemplateKey, postTemplateName, postTemplateList, postTemplate,
    findTags, fillTags, stripTags, fillNames
  };
})();
