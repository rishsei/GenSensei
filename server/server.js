/**
 * GenSensei Online Web Server
 * ---------------------------
 * Multi-visitor production Node HTTP server:
 *   - Serves built static SPA (`dist/`) and `public/` assets with gzip compression
 *   - Stateless read-only Enka.Network CORS proxy (`GET /api/enka?uid=...`)
 *   - Privacy-safe: stores ZERO personal profiles on disk (each visitor keeps their own browser IndexedDB vault)
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { fetchEnkaUidPayload } from "./enkaUpstream.js";
import {
  getCloudStatus,
  registerCloudAccount,
  loginCloudAccount,
  getCloudProfile,
  saveCloudProfile,
} from "./cloudStore.js";
import { getChatStatus, runGeminiChat } from "./geminiChat.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(__dirname, "..");
const DIST_DIR = path.join(APP_ROOT, "dist");
const PUBLIC_DIR = path.join(APP_ROOT, "public");
const CLOUD_LOCAL_DIR = path.join(APP_ROOT, ".local-cloud");

// Load local `.env` if present (never overrides existing environment variables).
const ENV_FILE = path.join(APP_ROOT, ".env");
if (fs.existsSync(ENV_FILE)) {
  try {
    const raw = fs.readFileSync(ENV_FILE, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (key && process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore unreadable .env
  }
}

function parseCliArgs(argv) {
  let port = process.env.PORT !== undefined ? Number(process.env.PORT) : 3000;
  let host = process.env.HOST || "0.0.0.0";
  for (const arg of argv) {
    if (arg.startsWith("--port=")) {
      const parsed = Number(arg.slice("--port=".length));
      if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 65535) port = parsed;
    } else if (arg.startsWith("--host=")) {
      host = arg.slice("--host=".length).trim() || host;
    }
  }
  return { port, host };
}

const { port: REQUESTED_PORT, host: REQUESTED_HOST } = parseCliArgs(process.argv.slice(2));

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

const COMPRESSIBLE_EXTS = new Set([".html", ".js", ".css", ".json", ".svg", ".webmanifest"]);

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 2.2 * 1024 * 1024) {
      const err = new Error("Request body exceeds 2 MB limit");
      err.status = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error("Invalid JSON request body");
    err.status = 400;
    throw err;
  }
}

function serveStaticFile(req, res, filePath, cacheControl) {
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    return false;
  }
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] || "application/octet-stream";
  const acceptEnc = String(req.headers["accept-encoding"] || "");
  const headers = {
    "Content-Type": mime,
    "Cache-Control": cacheControl,
  };

  if (COMPRESSIBLE_EXTS.has(ext) && /\bgzip\b/i.test(acceptEnc)) {
    headers["Content-Encoding"] = "gzip";
    headers["Vary"] = "Accept-Encoding";
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(zlib.createGzip({ level: 6 })).pipe(res);
    return true;
  }

  res.writeHead(200, headers);
  fs.createReadStream(filePath).pipe(res);
  return true;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400);
    return res.end("Bad URL");
  }

  if (pathname === "/api/health" && req.method === "GET") {
    return sendJson(res, 200, {
      ok: true,
      mode: "web",
      hasEnkaProxy: true,
      hasGameData:
        fs.existsSync(path.join(DIST_DIR, "data", "game_data.json")) ||
        fs.existsSync(path.join(PUBLIC_DIR, "data", "game_data.json")),
      hasFrontendDist: fs.existsSync(path.join(DIST_DIR, "index.html")),
    });
  }

  if (pathname === "/api/enka" && (req.method === "GET" || req.method === "HEAD")) {
    if (url.searchParams.get("ping") === "1") {
      return sendJson(res, 200, { ok: true, service: "enka-proxy" });
    }
    try {
      const uid = url.searchParams.get("uid") || "";
      const payload = await fetchEnkaUidPayload(uid);
      return sendJson(res, 200, payload);
    } catch (err) {
      return sendJson(res, err.status || 400, { error: err.message });
    }
  }

  if (pathname === "/api/cloud-auth") {
    const cloudOpts = { localDir: CLOUD_LOCAL_DIR };
    if (req.method === "GET" && url.searchParams.get("ping") === "1") {
      return sendJson(res, 200, getCloudStatus(cloudOpts));
    }
    if (req.method !== "POST") {
      return sendJson(res, 405, { error: "Method not allowed" });
    }
    try {
      const body = await readJsonBody(req);
      const action = String(body.action || "").toLowerCase();
      if (action === "register") {
        return sendJson(res, 200, await registerCloudAccount(body, cloudOpts));
      }
      if (action === "login") {
        return sendJson(res, 200, await loginCloudAccount(body, cloudOpts));
      }
      return sendJson(res, 400, { error: "Unsupported action. Use register or login." });
    } catch (err) {
      return sendJson(res, err.status || 400, { error: err.message, code: err.code });
    }
  }

  if (pathname === "/api/cloud-profile") {
    const cloudOpts = { localDir: CLOUD_LOCAL_DIR };
    const authHeader = req.headers.authorization || "";
    try {
      if (req.method === "GET") {
        return sendJson(res, 200, await getCloudProfile(authHeader, cloudOpts));
      }
      if (req.method === "PUT" || req.method === "POST") {
        const body = await readJsonBody(req);
        return sendJson(res, 200, await saveCloudProfile(authHeader, body?.profile || body, cloudOpts));
      }
      return sendJson(res, 405, { error: "Method not allowed" });
    } catch (err) {
      return sendJson(res, err.status || 400, { error: err.message, code: err.code });
    }
  }

  if (pathname === "/api/chat") {
    if (req.method === "GET" && url.searchParams.get("ping") === "1") {
      return sendJson(res, 200, getChatStatus());
    }
    if (req.method !== "POST") {
      return sendJson(res, 405, { error: "Method not allowed" });
    }
    try {
      const body = await readJsonBody(req);
      return sendJson(res, 200, await runGeminiChat({ body, headers: req.headers }));
    } catch (err) {
      return sendJson(res, err.status || 400, { error: err.message, code: err.code });
    }
  }

  const relPath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const isNoStore =
    relPath === "index.html" ||
    relPath === "sw.js" ||
    relPath === "manifest.webmanifest" ||
    relPath.startsWith("data/");
  const cacheHeader = isNoStore
    ? "no-cache"
    : relPath.startsWith("assets/")
    ? "public, max-age=31536000, immutable"
    : relPath.startsWith("images/")
    ? "public, max-age=2592000, stale-while-revalidate=86400"
    : "public, max-age=86400";

  for (const baseDir of [DIST_DIR, PUBLIC_DIR]) {
    const resolved = path.resolve(baseDir, relPath);
    if ((resolved === baseDir || resolved.startsWith(baseDir + path.sep)) && serveStaticFile(req, res, resolved, cacheHeader)) {
      return;
    }
  }

  // SPA navigation fallback (never rewrite missing asset/image files into index.html)
  if (!path.extname(relPath)) {
    const indexHtml = path.join(DIST_DIR, "index.html");
    if (serveStaticFile(req, res, indexHtml, "no-cache")) {
      return;
    }
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not found. Run `npm run build` first if serving dist/.");
});

function shutdownGracefully() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 500).unref();
}

process.on("SIGINT", shutdownGracefully);
process.on("SIGTERM", shutdownGracefully);

server.listen(REQUESTED_PORT, REQUESTED_HOST, () => {
  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : REQUESTED_PORT;
  const shownHost = REQUESTED_HOST === "0.0.0.0" ? "localhost" : REQUESTED_HOST;
  console.log(`GENSENSEI_WEB_READY http://${shownHost}:${actualPort}`);
  console.log(`GenSensei web server listening on http://${REQUESTED_HOST}:${actualPort}`);
});
