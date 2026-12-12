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

  return { LIMITS, PROVIDERS, findTags, fillTags, stripTags, fillNames };
})();
