/**
 * GenSensei Chat Client
 * ----------------------
 * Calls the GenSensei `/api/chat` endpoint (Node, Vercel, Netlify, Cloudflare Pages).
 * Also supports optional visitor-supplied BYOK key stored only in localStorage,
 * with direct Gemini REST fallback when hosted on a static-only site (no `/api/chat`).
 */

const GEMINI_DIRECT_URL = "https://generativelanguage.googleapis.com/v1/interactions";
const CHAT_SETTINGS_KEY = "gensensei_chat_settings_v1";

export const CHAT_MODELS = [
  { id: "gemini-helium", label: "Gemini Helium", desc: "Fast, smart & token-efficient (Default)" },
  { id: "gemini-4-neon", label: "Gemini 4 Neon", desc: "Stronger reasoning & speed balance" },
  { id: "gemini-4-carbon", label: "Gemini 4 Carbon", desc: "Deepest theorycrafting & analysis" },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite", desc: "Ultra-fast, lowest cost" },
];

export const DEFAULT_CHAT_SETTINGS = {
  apiKey: "",
  model: "gemini-helium",
  includeSubstats: true,
  includeSpareGear: true,
  includeMaterials: true,
  includeGameRefs: true,
  respectBlacklist: true,
};

export function loadChatSettings() {
  try {
    const raw = localStorage.getItem(CHAT_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_CHAT_SETTINGS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_CHAT_SETTINGS, ...(parsed && typeof parsed === "object" ? parsed : {}) };
  } catch {
    return { ...DEFAULT_CHAT_SETTINGS };
  }
}

export function saveChatSettings(next) {
  try {
    localStorage.setItem(CHAT_SETTINGS_KEY, JSON.stringify({ ...DEFAULT_CHAT_SETTINGS, ...next }));
  } catch {
    // Ignore storage quota errors
  }
}

export async function probeChatBackend() {
  try {
    const res = await fetch("/api/chat?ping=1", { cache: "no-store" });
    if (!res.ok) return { available: false, configured: false, provider: "none", model: "gemini-helium" };
    const data = await res.json().catch(() => null);
    if (!data?.ok) return { available: false, configured: false, provider: "none", model: "gemini-helium" };
    return {
      available: true,
      configured: Boolean(data.configured),
      provider: data.provider || "none",
      model: data.model || "gemini-helium",
      allowedModels: Array.isArray(data.allowedModels) ? data.allowedModels : CHAT_MODELS.map((m) => m.id),
    };
  } catch {
    return { available: false, configured: false, provider: "none", model: "gemini-helium" };
  }
}

function extractDirectOutputText(interaction) {
  const steps = Array.isArray(interaction?.steps) ? interaction.steps : [];
  const trailing = [];
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    const step = steps[i];
    if (step?.type === "model_output") {
      const texts = (Array.isArray(step.content) ? step.content : [])
        .filter((p) => p?.type === "text" && typeof p.text === "string")
        .map((p) => p.text);
      if (texts.length) trailing.unshift(texts.join(""));
    } else if (trailing.length > 0) {
      break;
    }
  }
  return trailing.join("").trim() || (typeof interaction?.output_text === "string" ? interaction.output_text.trim() : "");
}

function toDirectSteps(messages) {
  const steps = [];
  for (const m of messages.slice(-30)) {
    const text = String(m?.text || "").trim();
    if (!text) continue;
    const type = m.role === "assistant" ? "model_output" : "user_input";
    if (steps.length === 0 && type !== "user_input") continue;
    const prev = steps[steps.length - 1];
    if (prev && prev.type === type) {
      prev.content[0].text += `\n\n${text}`;
    } else {
      steps.push({ type, content: [{ type: "text", text }] });
    }
  }
  return steps;
}

export async function sendChatMessage({
  messages,
  systemInstruction,
  model = "gemini-helium",
  apiKey = "",
  preferOwnKey = false,
  backendAvailable = true,
  signal,
}) {
  const cleanKey = String(apiKey || "").trim();
  const payload = {
    model,
    systemInstruction,
    messages: messages.map((m) => ({ role: m.role, text: m.text })),
  };

  if (backendAvailable) {
    const headers = { "Content-Type": "application/json" };
    if (cleanKey) {
      headers["x-gemini-api-key"] = cleanKey;
      if (preferOwnKey) headers["x-use-client-key"] = "1";
    }
    const res = await fetch("/api/chat", {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal,
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.reply) {
      return {
        reply: data.reply,
        model: data.model || model,
        fallbackFrom: data.fallbackFrom || null,
        keySource: data.keySource || (cleanKey ? "byok" : "server"),
        usage: data.usage || null,
      };
    }
    // Fall back to direct REST only when route doesn't exist (404/405 on static hosts) and user supplied key
    if ((res.status === 404 || res.status === 405) && cleanKey) {
      return callGeminiDirect({ messages, systemInstruction, model, apiKey: cleanKey, signal });
    }
    throw new Error(data?.error || `Chat request failed (HTTP ${res.status})`);
  }

  if (!cleanKey) {
    throw new Error(
      "The /api/chat backend is unavailable on this host. Add your own Gemini API key in AI Sensei Settings to chat directly."
    );
  }
  return callGeminiDirect({ messages, systemInstruction, model, apiKey: cleanKey, signal });
}

async function callGeminiDirect({ messages, systemInstruction, model, apiKey, signal }) {
  const res = await fetch(GEMINI_DIRECT_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      model,
      store: false,
      system_instruction: systemInstruction,
      input: toDirectSteps(messages),
    }),
    signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || `Gemini API error (HTTP ${res.status})`;
    throw new Error(msg);
  }
  const reply = extractDirectOutputText(data);
  if (!reply) throw new Error("Gemini returned an empty response.");
  return {
    reply,
    model: data?.model || model,
    keySource: "byok-direct",
    usage: data?.usage || null,
  };
}
