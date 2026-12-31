// npm start: runs Storytune on this computer and prints the links to open it.
// npm run design: the same, with a toolbar for leaving notes on any part of the page.
import { randomInt } from "node:crypto";
import { readFile } from "node:fs/promises";
import { homedir, networkInterfaces } from "node:os";
import { serve } from "./server.mjs";

const KEY_FILE = `${homedir()}/.config/story-suggest/gemini-key`;
const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";
const isDesign = process.argv.includes("--design");
const port = Number(process.env.PORT ?? 8787);
const code = process.env.ACCESS_CODE ?? Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join("");

const key = process.env.GEMINI_API_KEY ?? (await readFile(KEY_FILE, "utf8").catch(() => "")).trim();
if (!key) {
  console.error(`No Gemini key found. Save it in ${KEY_FILE}, then run this again.`);
  process.exit(1);
}

try {
  const options = isDesign ? { port, host: "localhost", handle: await (await import("./design.mjs")).withNotes() } : { port };
  await serve({ GEMINI_API_KEY: key, ACCESS_CODE: code, GEMINI_PLAN: process.env.GEMINI_PLAN }, options);
} catch (error) {
  console.error(error.code === "EADDRINUSE" ? `Port ${port} is already in use. Stop the other program, or run: PORT=8788 npm start` : error);
  process.exit(1);
}

const wifi = Object.values(networkInterfaces()).flat()
  .find((item) => item.family === "IPv4" && !item.internal && /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(item.address));
const link = (host) => `http://${host}:${port}/#code=${encodeURIComponent(code)}`;

console.log(`\nOn this computer:       ${link("localhost")}`);
if (isDesign) {
  console.log("\nThe notes toolbar is at the bottom right. Click it, click any part of the page, write a note, then press Send.");
  console.log("Your notes are saved in design-notes.md. Tell Claude: fix my design notes.");
} else if (wifi) {
  console.log(`On your phone (Wi-Fi):  ${link(wifi.address)}`);
  try {
    const { default: qr } = await import("qrcode-terminal");
    console.log("\nOr point the iPhone camera at this:\n");
    qr.generate(link(wifi.address), { small: true });
  } catch { /* Only there after npm install. The link above is enough. */ }
}
console.log("\nPress Ctrl+C to stop.");
