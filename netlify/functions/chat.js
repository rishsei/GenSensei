import { getChatStatus, runGeminiChat } from "../../server/geminiChat.js";

export async function handler(event) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  };
  if (event.httpMethod === "GET" && event.queryStringParameters?.ping === "1") {
    return { statusCode: 200, headers, body: JSON.stringify(getChatStatus()) };
  }
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, headers, body: JSON.stringify({ error: "Method not allowed" }) };
  }
  try {
    const body = JSON.parse(event.body || "{}");
    const out = await runGeminiChat({ body, headers: event.headers });
    return { statusCode: 200, headers, body: JSON.stringify(out) };
  } catch (err) {
    return {
      statusCode: err.status || 400,
      headers,
      body: JSON.stringify({ error: err.message, code: err.code }),
    };
  }
}
