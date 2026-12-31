// Runs the worker on this computer, with small stand-ins for the parts Cloudflare gives it.
import { readdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname } from "node:path";
import worker from "../src/worker.js";

const PUBLIC = new URL("../public/", import.meta.url);
const MAX_BODY_BYTES = 2_000_000;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
};

async function openFile(request) {
  const { pathname } = new URL(request.url);
  const name = pathname === "/" ? "index.html" : pathname.slice(1);
  const type = TYPES[extname(name)];
  // Only names that really are in the public folder can be opened.
  const names = await readdir(PUBLIC, { recursive: true });
  if (!type || !names.includes(name)) return new Response("Not found", { status: 404 });
  return new Response(await readFile(new URL(name, PUBLIC)), { headers: { "Content-Type": type, "Cache-Control": "no-store" } });
}

function makeLimiter(perMinute) {
  let times = [];
  return {
    async limit() {
      times = times.filter((time) => time > Date.now() - 60_000);
      if (times.length >= perMinute) return { success: false };
      times.push(Date.now());
      return { success: true };
    },
  };
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** settings: { GEMINI_API_KEY, ACCESS_CODE, GEMINI_PLAN }. Port 0 picks a free one. handle can wrap the worker. */
export function serve(settings, { port = 0, host, perMinute = 15, handle = worker.fetch } = {}) {
  const env = { ...settings, LIMITER: makeLimiter(perMinute), ASSETS: { fetch: openFile } };
  const server = createServer(async (req, res) => {
    try {
      const body = await readBody(req);
      if (!body) return res.writeHead(413).end();
      const request = new Request(new URL(req.url, "http://localhost"), {
        method: req.method,
        headers: Object.entries(req.headers).filter(([, value]) => typeof value === "string"),
        body: ["GET", "HEAD"].includes(req.method) ? undefined : body,
      });
      const response = await handle(request, env);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      console.error(error);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => resolve(server));
  });
}
