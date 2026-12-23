/**
 * GenSensei Gemini AI Chatbot Backend Helper
 * -------------------------------------------
 * Runtime-agnostic proxy for the Gemini Interactions API (`POST /v1/interactions`).
 * Uses native `fetch` with zero extra npm dependencies so it runs identically on:
 *   - Node / Docker / Render (`server/server.js`)
 *   - Vercel Serverless Functions (`api/chat.js`)
 *   - Netlify Functions (`netlify/functions/chat.js`)
 *   - Cloudflare Pages Functions (`functions/api/chat.js`)
 *
 * Security:
 *   - Prefers server-side `process.env.GEMINI_API_KEY` (never exposed to browsers).
 *   - Optionally accepts a visitor-supplied `x-gemini-api-key` header (BYOK) when
 *     no server key is configured or when the visitor explicitly overrides it.
 *   - Uses `store: false` so private player inventories are not retained server-side
 *     and roster/artifact edits are reflected immediately on every message.
 */

const GEMINI_INTERACTIONS_URL = "https://generativelanguage.googleapis.com/v1/interactions";
const DEFAULT_MODEL = "gemini-helium";
const ALLOWED_MODELS = new Set([
  "gemini-helium",
  "gemini-4-neon",
  "gemini-4-carbon",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
]);

const MAX_MESSAGES = 30;
const MAX_SYSTEM_CHARS = 180_000;
const MAX_MESSAGE_CHARS = 12_000;
const REQUEST_TIMEOUT_MS = 60_000;

function createHttpError(status, message, code = "CHAT_ERROR") {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

function getHeader(headers, name) {
  if (!headers) return "";
  if (typeof headers.get === "function") return headers.get(name) || headers.get(name.toLowerCase()) || "";
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) {
      return Array.isArray(v) ? String(v[0] || "") : String(v || "");
    }
  }
  return "";
}

function getEnv(env, key) {
  if (env && typeof env[key] === "string") return env[key].trim();
  if (typeof process !== "undefined" && process.env && typeof process.env[key] === "string") {
    return process.env[key].trim();
  }
  return "";
}

function resolveModel(requested, env) {
  const envDefault = getEnv(env, "GEMINI_MODEL");
  const candidate = String(requested || envDefault || DEFAULT_MODEL).trim();
  if (ALLOWED_MODELS.has(candidate)) return candidate;
  if (envDefault && ALLOWED_MODELS.has(envDefault)) return envDefault;
  return DEFAULT_MODEL;
}

export function getChatStatus({ env } = {}) {
  const hasServerKey = Boolean(getEnv(env, "GEMINI_API_KEY"));
  const model = resolveModel("", env);
  return {
    ok: true,
    configured: hasServerKey,
    provider: hasServerKey ? "gemini-server" : "byok-required",
    model,
    allowedModels: [...ALLOWED_MODELS],
  };
}

function normalizeMessagesToSteps(messages) {
  if (!Array.isArray(messages) || messages.length === 0) {
    throw createHttpError(400, "At least one chat message is required.", "EMPTY_MESSAGES");
  }
  const trimmed = messages.slice(-MAX_MESSAGES);
  const steps = [];

  for (const msg of trimmed) {
    const role = String(msg?.role || "").toLowerCase();
    const rawText = typeof msg?.text === "string" ? msg.text : typeof msg?.content === "string" ? msg.content : "";
    const text = rawText.trim().slice(0, MAX_MESSAGE_CHARS);
    if (!text) continue;

    const stepType = role === "assistant" || role === "model" ? "model_output" : "user_input";
    if (steps.length === 0 && stepType !== "user_input") {
      // Ensure conversation starts with a user turn.
      continue;
    }
    const prev = steps[steps.length - 1];
    if (prev && prev.type === stepType) {
      prev.content[0].text += `\n\n${text}`;
    } else {
      steps.push({
        type: stepType,
        content: [{ type: "text", text }],
      });
    }
  }

  if (steps.length === 0 || steps[steps.length - 1].type !== "user_input") {
    throw createHttpError(400, "The last message must be a non-empty user message.", "INVALID_LAST_TURN");
  }
  return steps;
}

function extractOutputText(interaction) {
  const steps = Array.isArray(interaction?.steps) ? interaction.steps : [];
  const trailingParts = [];

  for (let i = steps.length - 1; i >= 0; i -= 1) {
    const step = steps[i];
    if (step?.type === "model_output") {
      const content = Array.isArray(step.content) ? step.content : [];
      const texts = content
        .filter((p) => p?.type === "text" && typeof p.text === "string")
        .map((p) => p.text);
      if (texts.length) trailingParts.unshift(texts.join(""));
    } else if (trailingParts.length > 0) {
      break;
    }
  }

  if (trailingParts.length > 0) return trailingParts.join("").trim();
  if (typeof interaction?.output_text === "string" && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  return "";
}

function parseUpstreamError(status, payload, rawText) {
  const msg =
    payload?.error?.message ||
    payload?.message ||
    (typeof rawText === "string" ? rawText.slice(0, 300) : "") ||
    `Gemini API error (HTTP ${status})`;

  if (status === 401 || status === 403 || /api key/i.test(msg)) {
    return createHttpError(
      401,
      "Invalid or unauthorized Gemini API key. Check GEMINI_API_KEY on the server or update your key in Chatbot Settings.",
      "INVALID_API_KEY"
    );
  }
  if (status === 429) {
    return createHttpError(
      429,
      "Gemini API rate limit or quota reached. Please wait a moment and try again.",
      "RATE_LIMITED"
    );
  }
  if (status === 503) {
    return createHttpError(
      503,
      "This Gemini model is temporarily experiencing high demand. Retry in a moment or switch to Gemini 3.5 Flash-Lite in Settings.",
      "SERVICE_UNAVAILABLE"
    );
  }
  if (status === 404) {
    return createHttpError(404, `Model or endpoint not found: ${msg}`, "NOT_FOUND");
  }
  return createHttpError(status >= 400 && status < 600 ? status : 502, msg, "UPSTREAM_ERROR");
}

const FALLBACK_MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];

async function callSingleModel({ apiKey, model, systemInstruction, inputSteps }) {
  const requestPayload = {
    model,
    store: false,
    input: inputSteps,
  };
  if (systemInstruction) {
    requestPayload.system_instruction = systemInstruction;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let upstreamRes;
  let rawText = "";
  let parsed = null;
  try {
    upstreamRes = await fetch(GEMINI_INTERACTIONS_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(requestPayload),
      signal: controller.signal,
    });
    rawText = await upstreamRes.text();
    try {
      parsed = rawText ? JSON.parse(rawText) : null;
    } catch {
      parsed = null;
    }
  } catch (err) {
    if (err?.name === "AbortError") {
      throw createHttpError(504, "Gemini request timed out. Try a shorter prompt or switch to Gemini 3.5 Flash-Lite.", "TIMEOUT");
    }
    throw createHttpError(502, `Could not reach Gemini API: ${err?.message || "Network error"}`, "NETWORK_ERROR");
  } finally {
    clearTimeout(timeout);
  }

  if (!upstreamRes.ok) {
    throw parseUpstreamError(upstreamRes.status, parsed, rawText);
  }

  const reply = extractOutputText(parsed);
  if (!reply) {
    throw createHttpError(502, "Gemini returned an empty response. Please try rephrasing your question.", "EMPTY_REPLY");
  }

  return { reply, model: parsed?.model || model, usage: parsed?.usage || null };
}

export async function runGeminiChat({ body, headers, env } = {}) {
  const serverKey = getEnv(env, "GEMINI_API_KEY");
  const clientKey = getHeader(headers, "x-gemini-api-key").trim();
  const preferClientKey = getHeader(headers, "x-use-client-key") === "1";

  const apiKey = preferClientKey && clientKey ? clientKey : serverKey || clientKey;
  if (!apiKey) {
    throw createHttpError(
      401,
      "No Gemini API key configured. Set GEMINI_API_KEY on the server or add your own free Google AI Studio key inside AI Sensei Settings.",
      "MISSING_API_KEY"
    );
  }

  const keySource = apiKey === serverKey && !(preferClientKey && clientKey) ? "server" : "byok";
  const requestedModel = resolveModel(body?.model, env);
  const systemInstruction = String(body?.systemInstruction || body?.system_instruction || "")
    .trim()
    .slice(0, MAX_SYSTEM_CHARS);
  const inputSteps = normalizeMessagesToSteps(body?.messages);

  const candidates = [requestedModel, ...FALLBACK_MODELS.filter((m) => m !== requestedModel)];
  let lastErr = null;

  for (const candidateModel of candidates) {
    try {
      const out = await callSingleModel({
        apiKey,
        model: candidateModel,
        systemInstruction,
        inputSteps,
      });
      return {
        ok: true,
        reply: out.reply,
        model: out.model,
        fallbackFrom: candidateModel !== requestedModel ? requestedModel : null,
        keySource,
        usage: out.usage,
      };
    } catch (err) {
      lastErr = err;
      // Only retry with a fallback model on temporary high demand (503) or quota/rate limit (429).
      if (err?.status !== 503 && err?.status !== 429) {
        throw err;
      }
    }
  }

  throw lastErr || createHttpError(503, "All Gemini models are temporarily unavailable. Please try again shortly.", "SERVICE_UNAVAILABLE");
}
