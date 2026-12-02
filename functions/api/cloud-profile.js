import { getCloudProfile, saveCloudProfile } from "../../server/cloudStore.js";

export async function onRequest(context) {
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
  const auth = context.request.headers.get("authorization") || "";
  try {
    if (context.request.method === "GET") {
      const out = await getCloudProfile(auth);
      return new Response(JSON.stringify(out), { status: 200, headers });
    }
    if (context.request.method === "PUT" || context.request.method === "POST") {
      const body = await context.request.json().catch(() => ({}));
      const out = await saveCloudProfile(auth, body?.profile || body);
      return new Response(JSON.stringify(out), { status: 200, headers });
    }
    return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message, code: err.code }), { status: err.status || 400, headers });
  }
}
