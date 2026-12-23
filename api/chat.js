import { getChatStatus, runGeminiChat } from "../server/geminiChat.js";

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1.5 * 1024 * 1024) {
      throw Object.assign(new Error("Request body exceeds 1.5 MB limit"), { status: 413 });
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  return raw ? JSON.parse(raw) : {};
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "GET" && req.query?.ping === "1") {
    return res.status(200).json(getChatStatus());
  }
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const body = await readJsonBody(req);
    const out = await runGeminiChat({ body, headers: req.headers });
    return res.status(200).json(out);
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message, code: err.code });
  }
}
