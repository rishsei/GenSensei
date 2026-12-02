import { getCloudStatus, registerCloudAccount, loginCloudAccount } from "../../server/cloudStore.js";

export async function onRequest(context) {
  const url = new URL(context.request.url);
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
  if (context.request.method === "GET" && url.searchParams.get("ping") === "1") {
    return new Response(JSON.stringify(getCloudStatus()), { status: 200, headers });
  }
  if (context.request.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers });
  }
  try {
    const body = await context.request.json().catch(() => ({}));
    const action = String(body.action || "").toLowerCase();
    const out =
      action === "register"
        ? await registerCloudAccount(body)
        : action === "login"
        ? await loginCloudAccount(body)
        : null;
    if (!out) return new Response(JSON.stringify({ error: "Unsupported action." }), { status: 400, headers });
    return new Response(JSON.stringify(out), { status: 200, headers });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message, code: err.code }), { status: err.status || 400, headers });
  }
}
