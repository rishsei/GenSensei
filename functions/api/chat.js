import { getChatStatus, runGeminiChat } from "../../server/geminiChat.js";

export async function onRequest(context) {
  const url = new URL(context.request.url);
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  };
  const env = context.env || {};
  if (context.request.method === "GET" && url.searchParams.get("ping") === "1") {
    return new Response(JSON.stringify(getChatStatus({ env })), { status: 200, headers });
  }
  if (context.request.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers });
  }
  try {
    const body = await context.request.json().catch(() => ({}));
    const out = await runGeminiChat({ body, headers: context.request.headers, env });
    return new Response(JSON.stringify(out), { status: 200, headers });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message, code: err.code }), {
      status: err.status || 400,
      headers,
    });
  }
}
