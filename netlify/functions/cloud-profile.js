import { getCloudProfile, saveCloudProfile } from "../../server/cloudStore.js";

export async function handler(event) {
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
  const auth = event.headers?.authorization || event.headers?.Authorization || "";
  try {
    if (event.httpMethod === "GET") {
      const out = await getCloudProfile(auth);
      return { statusCode: 200, headers, body: JSON.stringify(out) };
    }
    if (event.httpMethod === "PUT" || event.httpMethod === "POST") {
      const body = JSON.parse(event.body || "{}");
      const out = await saveCloudProfile(auth, body?.profile || body);
      return { statusCode: 200, headers, body: JSON.stringify(out) };
    }
    return { statusCode: 405, headers, body: JSON.stringify({ error: "Method not allowed" }) };
  } catch (err) {
    return { statusCode: err.status || 400, headers, body: JSON.stringify({ error: err.message, code: err.code }) };
  }
}
