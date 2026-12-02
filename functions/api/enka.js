import { fetchEnkaUidPayload } from "../../server/enkaUpstream.js";

export async function onRequest(context) {
  const url = new URL(context.request.url);
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  };
  if (url.searchParams.get("ping") === "1") {
    return new Response(JSON.stringify({ ok: true, service: "enka-proxy" }), { status: 200, headers });
  }
  try {
    const uid = url.searchParams.get("uid") || "";
    const payload = await fetchEnkaUidPayload(uid);
    return new Response(JSON.stringify(payload), { status: 200, headers });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: err.status || 400, headers });
  }
}
