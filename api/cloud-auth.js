import { getCloudStatus, registerCloudAccount, loginCloudAccount } from "../server/cloudStore.js";

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 2.2 * 1024 * 1024) throw Object.assign(new Error("Request body too large"), { status: 413 });
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  return raw ? JSON.parse(raw) : {};
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "GET" && req.query?.ping === "1") {
    return res.status(200).json(getCloudStatus());
  }
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const body = await readJsonBody(req);
    const action = String(body.action || "").toLowerCase();
    if (action === "register") {
      const out = await registerCloudAccount(body);
      return res.status(200).json(out);
    }
    if (action === "login") {
      const out = await loginCloudAccount(body);
      return res.status(200).json(out);
    }
    return res.status(400).json({ error: "Unsupported action. Use register or login." });
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message, code: err.code });
  }
}
