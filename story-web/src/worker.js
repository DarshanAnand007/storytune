// The front door. Checks every request and puts the security headers on every answer.
import { LIMITS } from "../public/limits.js";
import { AiError } from "./gemini.js";
import { LANGUAGES } from "./prompt.js";
import { suggest } from "./suggest.js";

const MAX_BODY_BYTES = 1_500_000;
const HEADERS = {
  "Content-Security-Policy": [
    "default-src 'none'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self'",
    "font-src 'self'",
    "img-src 'self' blob:",
    "connect-src 'self'",
    "manifest-src 'self'",
    "form-action 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join("; "),
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Referrer-Policy": "no-referrer",
  "Strict-Transport-Security": "max-age=31536000",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex",
};

const json = (status, body) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Compares hashes, so the time taken does not show how much of the code was right. */
async function sameText(a, b) {
  const hash = async (text) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  const [x, y] = await Promise.all([hash(a), hash(b)]);
  return x.reduce((difference, byte, i) => difference | (byte ^ y[i]), 0) === 0;
}

const isText = (value, length) => typeof value === "string" && value.length <= length;
const isTextList = (value, count, length) =>
  Array.isArray(value) && value.length <= count && value.every((item) => isText(item, length));

/** Returns only the fields we know, or null if any of them is wrong. */
function readInput({ image, language, want, messages = [], shown = [], heard = [], current = "" }) {
  const valid =
    typeof image === "string" && /^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(image) && // A JPEG
    typeof language === "string" && Object.hasOwn(LANGUAGES, language) &&
    Array.isArray(want) && want.length > 0 && want.every((part) => part === "captions" || part === "songs") &&
    isTextList(messages, LIMITS.messages, LIMITS.messageLength) &&
    isTextList(shown, LIMITS.shown, LIMITS.captionLength) &&
    isTextList(heard, LIMITS.heard, LIMITS.songLength) &&
    isText(current, LIMITS.captionLength);
  return valid ? { image, language, want, messages, shown, heard, current } : null;
}

async function handleSuggest(request, env) {
  if (request.method !== "POST") return json(405, { error: "Use POST." });
  if (!env.GEMINI_API_KEY || !env.ACCESS_CODE) return json(500, { error: "The server is not set up yet." });

  // Counted before the code is checked, so nobody can keep guessing codes.
  const visitor = request.headers.get("CF-Connecting-IP") ?? "local";
  const { success } = await env.LIMITER.limit({ key: visitor });
  if (!success) return json(429, { error: "That was a lot in one minute. Wait a moment, then try again." });

  if (!(await sameText(request.headers.get("X-Access-Code") ?? "", env.ACCESS_CODE))) {
    return json(401, { error: "That access code is not right." });
  }

  const size = Number(request.headers.get("Content-Length"));
  if (!size || size > MAX_BODY_BYTES) return json(413, { error: "That photo is too large." });

  let input = null;
  try {
    input = readInput(await request.json());
  } catch { /* Handled below: it was not JSON. */ }
  if (!input) return json(400, { error: "That request was not valid." });

  try {
    return json(200, await suggest(env.GEMINI_API_KEY, input));
  } catch (error) {
    if (error instanceof AiError) return json(error.status, { error: error.message });
    console.error("Unexpected problem:", error.name);
    return json(500, { error: "Something went wrong. Please try again." });
  }
}

function route(request, env) {
  const { pathname } = new URL(request.url);
  if (pathname === "/api/suggest") return handleSuggest(request, env);
  // The privacy sheet uses the stricter words unless the paid plan is set.
  if (pathname === "/api/settings") return json(200, { plan: env.GEMINI_PLAN === "paid" ? "paid" : "free" });
  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request, env) {
    const response = await route(request, env);
    const safe = new Response(response.body, response);
    for (const [name, value] of Object.entries(HEADERS)) safe.headers.set(name, value);
    return safe;
  },
};
