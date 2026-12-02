import { fetchEnkaUidPayload } from "../server/enkaUpstream.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.query?.ping === "1") {
    return res.status(200).json({ ok: true, service: "enka-proxy" });
  }
  try {
    const uid = req.query?.uid || "";
    const payload = await fetchEnkaUidPayload(uid);
    return res.status(200).json(payload);
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message });
  }
}
