import { fetchEnkaUidPayload } from "../../server/enkaUpstream.js";

export async function handler(event) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  };
  if (event.queryStringParameters?.ping === "1") {
    return { statusCode: 200, headers, body: JSON.stringify({ ok: true, service: "enka-proxy" }) };
  }
  try {
    const uid = event.queryStringParameters?.uid || "";
    const payload = await fetchEnkaUidPayload(uid);
    return { statusCode: 200, headers, body: JSON.stringify(payload) };
  } catch (err) {
    return { statusCode: err.status || 400, headers, body: JSON.stringify({ error: err.message }) };
  }
}
