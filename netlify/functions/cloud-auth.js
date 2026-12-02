import { getCloudStatus, registerCloudAccount, loginCloudAccount } from "../../server/cloudStore.js";

export async function handler(event) {
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
  if (event.httpMethod === "GET" && event.queryStringParameters?.ping === "1") {
    return { statusCode: 200, headers, body: JSON.stringify(getCloudStatus()) };
  }
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, headers, body: JSON.stringify({ error: "Method not allowed" }) };
  }
  try {
    const body = JSON.parse(event.body || "{}");
    const action = String(body.action || "").toLowerCase();
    const out =
      action === "register"
        ? await registerCloudAccount(body)
        : action === "login"
        ? await loginCloudAccount(body)
        : null;
    if (!out) return { statusCode: 400, headers, body: JSON.stringify({ error: "Unsupported action." }) };
    return { statusCode: 200, headers, body: JSON.stringify(out) };
  } catch (err) {
    return { statusCode: err.status || 400, headers, body: JSON.stringify({ error: err.message, code: err.code }) };
  }
}
