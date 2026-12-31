// The server: who gets in, what is sent on, and what comes back. Nothing is sent to Google.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { tidyCaptions } from "../src/suggest.js";
import worker from "../src/worker.js";
import { ANSWER, apple, fakeAi, geminiReply } from "./fake-ai.mjs";

const realSongs = apple.answer;
let fake, allowed, logged;
beforeEach(() => {
  fake = fakeAi("secret-key");
  Object.assign(apple, { urls: [], answer: realSongs });
  allowed = true;
  logged = [];
  console.error = (...parts) => logged.push(parts.join(" "));
});

const env = {
  GEMINI_API_KEY: "secret-key", ACCESS_CODE: "right",
  LIMITER: { limit: async () => ({ success: allowed }) },
  ASSETS: { fetch: async () => new Response("page") },
};
const input = { image: "/9j/AAAA", language: "hinglish", want: ["captions", "songs"], messages: ["it's Bruno's first winter"] };
async function send(body = input, { code = "right", method = "POST", length, settings = env } = {}) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  const response = await worker.fetch(new Request("https://x.test/api/suggest", {
    method, body: method === "GET" ? undefined : text,
    headers: { "X-Access-Code": code, "Content-Length": String(length ?? text.length) },
  }), settings);
  const reply = await response.text();
  return { status: response.status, headers: response.headers, text: reply, json: JSON.parse(reply) };
}

test("gives captions, songs and the subject, and passes on the poster's words", async () => {
  const { status, json } = await send();
  assert.equal(status, 200);
  assert.equal(json.captions.length, 6);
  assert.deepEqual(json.subject, { top: 0.09, left: 0.33, bottom: 0.94, right: 0.78 });
  assert.match(fake.asked[0].text, /Hinglish[\s\S]*- it's Bruno's first winter/);
  assert.equal(fake.asked[0].body.store, false);
});
test("ideas the page already offers are left out", async () => {
  assert.deepEqual((await send()).json.next, ["Blame the weather", "From the blanket's side"]);
});
test("made-up songs are dropped, and a broken song search does no harm", async () => {
  const { songs } = (await send()).json;
  assert.deepEqual(songs.map(({ title }) => title), ["Iktara", "Kabira", "Banana Pancakes", "Phir Le Aya Dil", "Riptide", "Ilahi", "Bloom"]);
  assert.deepEqual(songs[0], { title: "Iktara", artist: "Kavita Seth", why: "slow and warm, like the blanket", part: "chorus", link: "https://music.apple.com/in/song/Iktara" });
  assert.ok(apple.urls.every((url) => !url.includes("9j")));
  apple.answer = () => new Response("", { status: 403 });
  assert.ok((await send()).json.songs.every(({ link }) => link === ""));
});
test("Load more: songs that were already offered are not given again", async () => {
  fake.answer = () => geminiReply(ANSWER);
  const { songs } = (await send({ ...input, want: ["songs"], heard: ["Iktara by Amit Trivedi", "Riptide by Vance Joy"] })).json;
  assert.deepEqual(songs.map(({ title }) => title), ["Kabira", "Banana Pancakes", "Phir Le Aya Dil", "Ilahi", "Bloom", "Kun Faya Kun"]);
  assert.match(fake.asked[0].text, /already offered[^]*- Iktara by Amit Trivedi/);
});
test("a link that is not Apple Music is never passed on", async () => {
  apple.answer = () => Response.json({ results: [{ trackName: "Iktara", artistName: "Kavita Seth", trackViewUrl: "javascript:alert(1)" }] });
  assert.equal((await send()).json.songs[0].link, "");
});
test("only what is wanted is asked for", async () => {
  const songsOnly = (await send({ ...input, want: ["songs"] })).json;
  assert.deepEqual(Object.keys(songsOnly), ["songs"]);
  const captionsOnly = (await send({ ...input, want: ["captions"] })).json;
  assert.ok(!captionsOnly.songs);
  assert.ok(!fake.asked[1].body.response_format.schema.properties.songs);
});
test("captions are tidied, and ones already seen do not come back", () => {
  const captions = ["“Tea first.”", "tea first", "Seen it", "", "a".repeat(121), "Wait..."].map((text) => ({ text, angle: "x" }));
  assert.deepEqual(tidyCaptions(captions, ["Seen it!"]), [{ text: "Tea first", angle: "twist" }, { text: "Wait...", angle: "twist" }]);
});
test("a wrong or missing code never reaches Google", async () => {
  for (const code of ["", "wrong", "righ", "right1"]) assert.equal((await send(input, { code })).status, 401);
  assert.equal(fake.asked.length, 0);
});
test("too many tries are stopped, even with the right code", async () => {
  allowed = false;
  assert.equal((await send()).status, 429);
  assert.equal(fake.asked.length, 0);
});
test("bad input is refused", async () => {
  const bad = ["{", "null", "[]", { image: "iVBORw0" }, { image: "/9j/<x>" }, { image: 5 }, { language: "__proto__" }, { language: ["english"] },
    { want: [] }, { want: ["keys"] }, { want: "songs" }, { messages: "x" }, { messages: [1] }, { messages: Array(7).fill("a") },
    { messages: ["a".repeat(201)] }, { shown: Array(21).fill("a") }, { shown: ["a".repeat(121)] }, { heard: Array(43).fill("a") }, { heard: ["a".repeat(161)] }, { current: {} }];
  for (const change of bad) {
    const body = typeof change === "string" ? change : { ...input, ...change };
    assert.equal((await send(body)).status, 400, JSON.stringify(change));
  }
  assert.equal((await send(input, { length: 9_000_000 })).status, 413);
  assert.equal((await send(input, { method: "GET" })).status, 405);
  assert.equal(fake.asked.length, 0);
});
test("a server without a key or code stays closed", async () => {
  for (const name of ["GEMINI_API_KEY", "ACCESS_CODE"]) {
    assert.equal((await send(input, { settings: { ...env, [name]: undefined }, code: "" })).status, 500);
  }
});
test("another try is made when Google is busy or gives a broken answer", async () => {
  for (const broken of [() => Response.json({}, { status: 503 }), () => geminiReply({ captions: "x" }), () => new Response("<html>")]) {
    fake.asked = [];
    fake.answer = (count) => (count < 3 ? broken() : geminiReply(ANSWER));
    assert.equal((await send()).status, 200);
    assert.notEqual(fake.asked[0].body.model, fake.asked[1].body.model);
  }
  fake.asked = [];
  fake.answer = () => Response.json({}, { status: 503 });
  assert.equal((await send()).status, 503);
  assert.equal(fake.asked.length, 3);
});
test("answers and logs never show the key, or what was sent", async () => {
  fake.answer = () => Response.json({ error: { message: "bad secret-key for Bruno" } }, { status: 403 });
  const { status, text } = await send();
  assert.equal(status, 502);
  assert.equal(fake.asked.length, 1);
  assert.doesNotMatch(text + logged.join(), /secret-key|Bruno/);
});
test("every answer has the security headers, and the plan defaults to the strict one", async () => {
  const get = (path, settings = env) => worker.fetch(new Request(`https://x.test${path}`), settings);
  for (const headers of [(await get("/")).headers, (await get("/api/settings")).headers, (await send()).headers]) {
    assert.match(headers.get("Content-Security-Policy"), /default-src 'none'/);
    assert.equal(headers.get("X-Content-Type-Options"), "nosniff");
  }
  assert.deepEqual(await (await get("/api/settings")).json(), { plan: "free" });
  assert.deepEqual(await (await get("/api/settings", { ...env, GEMINI_PLAN: "paid" })).json(), { plan: "paid" });
});
