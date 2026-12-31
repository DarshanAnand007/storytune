// The page with the Agentation toolbar on it, for leaving notes on any part of the design.
// Only on this computer. Nothing in this file is part of the app that people get.
import { appendFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import worker from "../src/worker.js";

const NOTES = new URL("../design-notes.md", import.meta.url);
const TOOLBAR = `
  import { createElement } from "react";
  import { createRoot } from "react-dom/client";
  import { Agentation } from "agentation";

  async function send(notes) {
    const answer = await fetch("/design-notes", { method: "POST", body: notes });
    if (!answer.ok) throw new Error("The notes were not saved");
  }
  localStorage["feedback-toolbar-settings"] ??= JSON.stringify({ autoClearAfterCopy: true }); // Sent notes are not sent again.
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  // An open sheet blocks everything around it, so the toolbar moves into the sheet.
  const show = () => root.render(createElement(Agentation, {
    appName: "Storytune", onSubmit: send, portalContainer: document.querySelector("dialog[open]"),
  }));
  for (const sheet of document.querySelectorAll("dialog")) new MutationObserver(show).observe(sheet, { attributeFilter: ["open"] });
  show();
`;

async function saveNotes(request) {
  // Other websites could also post to this computer. Only this page may.
  const isOurs = request.headers.get("Sec-Fetch-Site") === "same-origin" && /^localhost:\d+$/.test(request.headers.get("Host"));
  if (request.method !== "POST" || !isOurs) return new Response("Not allowed", { status: 403 });
  await appendFile(NOTES, `\n# Notes from ${new Date().toLocaleString("en-IN")}\n\n${await request.text()}\n`);
  return new Response("Saved");
}

/** Returns a stand-in for the worker that also serves the toolbar and saves the notes. */
export async function withNotes() {
  const { outputFiles: [toolbar] } = await build({
    stdin: { contents: TOOLBAR, resolveDir: fileURLToPath(new URL(".", import.meta.url)) },
    bundle: true, minify: true, write: false, format: "esm",
  });
  return async (request, env) => {
    const { pathname } = new URL(request.url);
    if (pathname === "/design-toolbar.js") return new Response(toolbar.text, { headers: { "Content-Type": "text/javascript; charset=utf-8" } });
    if (pathname === "/design-notes") return saveNotes(request);
    const response = await worker.fetch(request, env);
    if (pathname !== "/") return response;
    const headers = new Headers(response.headers);
    headers.set("Content-Security-Policy", headers.get("Content-Security-Policy").replace("style-src 'self'", "style-src 'self' 'unsafe-inline'"));
    const page = await response.text();
    return new Response(page.replace("</body>", `<script type="module" src="/design-toolbar.js"></script>\n</body>`), { headers });
  };
}
