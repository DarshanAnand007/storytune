// Uses the page like a person would, on a pretend iPhone, with a pretend AI.
// First time: npx playwright install webkit. For Chrome instead: BROWSER=chrome npm run test:browser
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";
import { chromium, devices, webkit } from "playwright";
import { serve } from "../scripts/server.mjs";
import { ANSWER, geminiReply, useFakeAi } from "./fake-ai.mjs";

const PUG = new URL("photos/1025.jpg", import.meta.url).pathname;
const AXE = new URL("../node_modules/axe-core/axe.min.js", import.meta.url).pathname;
const fake = useFakeAi();
const answer = fake.answer;
let browser, server, url;
const open = [];

before(async () => {
  console.error = () => {};
  browser = await (process.env.BROWSER === "chrome" ? chromium.launch({ channel: "chrome" }) : webkit.launch());
  server = await serve({ GEMINI_API_KEY: "key", ACCESS_CODE: "abc" }, { perMinute: 1000 });
  url = `http://localhost:${server.address().port}/`;
});
beforeEach(() => { fake.asked = []; fake.answer = answer; });
after(async () => {
  await browser.close();
  server.close();
});

/** Opens the page. share says what the phone does when the page wants to share. */
async function visit(t, { hash = "#code=abc", share = "works", device = devices["iPhone 15"] } = {}) {
  const { defaultBrowserType, ...options } = device;
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => { if (/Content Security|Refused/.test(message.text())) problems.push(message.text()); });
  await page.addInitScript((kind) => {
    window.shared = [];
    navigator.canShare = kind === "missing" ? undefined : () => true;
    navigator.share = async ({ files }) => {
      if (kind === "closed") throw new DOMException("", "AbortError");
      window.shared.push(files[0]);
    };
  }, share);
  t.after(async () => {
    await context.close();
    assert.deepEqual(problems, []);
  });
  await page.goto(url + hash);
  await page.waitForFunction(() => document.getElementById("canvas").getAttribute("aria-label").startsWith("A sample"));
  return page;
}
const choose = (page, file = PUG) => page.locator("input[data-photo]").last().setInputFiles(file);
const captionIs = (page, text) => page.waitForFunction((wanted) => document.getElementById("canvas").getAttribute("aria-label") === `Your story: ${wanted}`, text);
const tapNext = (page) => page.locator("#next").click({ position: { x: 100, y: 70 } });
async function start(t, options) {
  const page = await visit(t, options);
  await choose(page, options?.file);
  await page.click("#agree");
  await captionIs(page, ANSWER.captions[0].text);
  return page;
}

test("nothing is sent before the yes, and Not now keeps the photo on the phone", async (t) => {
  const page = await visit(t);
  assert.equal(page.url(), url); // The code is no longer in the address.
  await choose(page);
  await page.waitForSelector("#privacy[open]");
  await page.click("#decline");
  await page.waitForSelector(".panel.ready:visible");
  assert.equal(fake.asked.length, 0);
  await page.click("#own");
  await page.fill("#edit-text", "My own words");
  await page.click("#edit-sheet .main");
  await captionIs(page, "My own words");
  assert.equal(fake.asked.length, 0);
  await page.getByRole("button", { name: "Funnier" }).click(); // Now the AI is needed, so it asks again.
  await page.click("#agree");
  await captionIs(page, ANSWER.captions[0].text);
  assert.equal(fake.asked.length, 1);
});
test("the yes and the code are remembered, and can be deleted", async (t) => {
  const page = await start(t);
  await page.goto(url);
  await choose(page);
  await captionIs(page, ANSWER.captions[0].text);
  await page.locator(".left [data-open=privacy]").click();
  await page.click("#forget");
  await page.waitForSelector(".panel.start:visible");
  assert.equal(await page.evaluate(() => localStorage.length), 0);
});
test("a wrong code is asked for again", async (t) => {
  const page = await visit(t, { hash: "" });
  await choose(page);
  await page.click("#agree");
  await page.fill("#code", "nope");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.getElementById("code-note").textContent.includes("not right"));
  await page.fill("#code", "abc");
  await page.keyboard.press("Enter");
  await captionIs(page, ANSWER.captions[0].text);
});
test("tapping, swiping and arrow keys go through the captions", async (t) => {
  const page = await start(t);
  await tapNext(page);
  await captionIs(page, ANSWER.captions[1].text);
  await page.locator("#back").click({ position: { x: 20, y: 70 } });
  await captionIs(page, ANSWER.captions[0].text);
  const { x, y, width } = await page.locator("#frame").boundingBox();
  await page.mouse.move(x + width - 30, y + 60);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 64, { steps: 4 });
  await page.mouse.up();
  await captionIs(page, ANSWER.captions[1].text);
  await page.keyboard.press("ArrowRight");
  await captionIs(page, ANSWER.captions[2].text);
});
test("a follow-up remembers facts, knows the caption on screen, and can be undone", async (t) => {
  const page = await start(t);
  fake.answer = () => geminiReply({ ...ANSWER, captions: ["Bruno said no", "Bruno wants tea", "Not my winter"].map((text) => ({ angle: "twist", text })) });
  await page.fill("#ask-text", "it's Bruno's first winter");
  await page.keyboard.press("Enter");
  await captionIs(page, "Bruno said no");
  assert.equal(await page.textContent("#asked"), "“it's Bruno's first winter”");
  fake.answer = answer;
  await page.getByRole("button", { name: "Funnier" }).click();
  await captionIs(page, `${ANSWER.captions[0].text}, again`);
  const { text } = fake.asked.at(-1);
  assert.match(text, /- it's Bruno's first winter\n- Funnier/);
  assert.match(text, /On screen when they sent the newest message: Bruno said no/);
  assert.match(text, /already seen[\s\S]*- Bruno wants tea/);
  await page.getByRole("button", { name: "Undo" }).click();
  await captionIs(page, "Bruno said no");
});
test("going past the last caption brings new ideas", async (t) => {
  const page = await start(t);
  for (let i = 0; i < 6; i += 1) await tapNext(page);
  await page.waitForFunction(() => document.getElementById("asked").textContent === "“New ideas”");
  assert.equal(fake.asked.length, 2);
});
test("the caption can be dragged, moved with keys and edited", async (t) => {
  const page = await start(t);
  const place = () => page.locator("#handle").boundingBox();
  const from = await place();
  await page.mouse.move(from.x + 40, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y - 100, { steps: 5 });
  await page.mouse.up();
  const to = await place();
  assert.ok(Math.abs(from.y - to.y - 120) < 4);
  assert.equal(await page.locator("#edit-sheet[open]").count(), 0); // A drag is not a tap.
  await page.focus("#handle");
  await page.keyboard.press("ArrowUp");
  await page.waitForFunction((y) => document.getElementById("handle").getBoundingClientRect().y < y - 2, to.y);
  await page.click("#handle");
  await page.fill("#edit-text", "  Changed\nby me ");
  await page.keyboard.press("Enter");
  await captionIs(page, "Changed by me");
});
test("lettering and filling the screen change the picture", async (t) => {
  const page = await start(t);
  const picture = async () => { await page.waitForTimeout(350); return page.evaluate(() => document.getElementById("canvas").toDataURL("image/jpeg", 0.5)); };
  const first = await picture();
  await page.click("#open-looks");
  await page.getByRole("button", { name: "Loud" }).click();
  const loud = await picture();
  assert.notEqual(loud, first);
  await page.click("#fill");
  assert.notEqual(await picture(), loud);
});
test("a song is copied, and other songs can be asked for without losing the captions", async (t) => {
  const page = await start(t);
  await page.click("#open-songs");
  assert.equal(await page.locator("#song-list li").count(), 3); // The made-up one is gone.
  await page.getByRole("button", { name: "Use", exact: true }).first().click();
  await page.waitForFunction(() => document.getElementById("song-name").textContent === "Iktara");
  fake.answer = () => Response.json({}, { status: 503 });
  await page.fill("#song-text", "90s");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => /busy/.test(document.getElementById("song-list").textContent));
  await page.locator("#songs-sheet header button").click();
  await captionIs(page, ANSWER.captions[0].text);
});
test("Share gives the phone a full-size story picture", async (t) => {
  const page = await start(t);
  await page.click("#share");
  await page.waitForFunction(() => window.shared.length === 1);
  const file = await page.evaluate(async () => {
    const { width, height } = await createImageBitmap(window.shared[0]);
    return { width, height, type: window.shared[0].type };
  });
  assert.deepEqual(file, { width: 1080, height: 1920, type: "image/jpeg" });
});
test("closing the share menu is not an error, and phones without it can still save", async (t) => {
  const closed = await start(t, { share: "closed" });
  await closed.click("#share");
  await closed.waitForTimeout(200);
  assert.equal(await closed.locator("#save-sheet[open]").count(), 0);
  const missing = await start(t, { share: "missing" });
  await missing.click("#share");
  await missing.waitForSelector("#save-sheet[open]");
  await missing.waitForFunction(() => document.getElementById("save-image").naturalWidth === 1080);
});
test("when Google is busy the photo stays, and Try again works", async (t) => {
  const page = await visit(t);
  fake.answer = () => Response.json({}, { status: 503 });
  await choose(page);
  await page.click("#agree");
  await page.waitForSelector("#problem:visible");
  fake.answer = answer;
  await page.click("#again");
  await captionIs(page, ANSWER.captions[0].text);
  assert.equal(await page.isVisible("#problem"), false);
});
test("iPhone HEIC photos open, and a file that is not a photo is explained", async (t) => {
  const page = await start(t, { file: new URL("photos/iphone.heic", import.meta.url).pathname });
  await choose(page, { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await page.waitForFunction(() => /could not be opened/.test(document.getElementById("problem-text").textContent));
  await captionIs(page, ANSWER.captions[0].text); // The old photo is still there.
});
test("a photo taken with the phone turned is upright, and its hidden details are not sent", async (t) => {
  const photo = readFileSync(PUG); // 900 wide, 700 high. The added tag says: turn me by 90 degrees.
  const tag = Buffer.from("ffe100224578696600004d4d002a00000008000101120003000000010006000000000000", "hex");
  const page = await start(t, { file: { name: "turned.jpg", mimeType: "image/jpeg", buffer: Buffer.concat([photo.subarray(0, 2), tag, photo.subarray(2)]) } });
  const sent = Buffer.from(fake.asked[0].body.input[1].data, "base64");
  const size = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))]));
    await image.decode();
    return [image.naturalWidth, image.naturalHeight];
  }, sent.toString("base64"));
  assert.deepEqual(size, [700, 900]);
  assert.ok(!sent.includes(Buffer.from("GPS")));
});
test("everything fits on small and large screens", async (t) => {
  for (const viewport of [{ width: 320, height: 480 }, { width: 375, height: 548 }, { width: 430, height: 740 }, { width: 734, height: 343 }, { width: 1280, height: 800 }]) {
    const page = await start(t, { device: { ...devices["iPhone 15"], viewport } });
    const { width, height } = viewport;
    for (const id of ["share", "open-songs", "ask-text", "copy", "frame"]) {
      const box = await page.locator(`#${id}`).boundingBox();
      assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width + 1 && box.y + box.height <= height + 1, `${id} at ${width}x${height}: ${JSON.stringify(box)}`);
    }
  }
});
test("every screen passes the accessibility check", async (t) => {
  const page = await visit(t);
  const check = async (name) => {
    await page.waitForTimeout(350);
    await page.evaluate(readFileSync(AXE, "utf8"));
    const { violations } = await page.evaluate(() => window.axe.run());
    assert.deepEqual(violations.map(({ id, nodes }) => `${name}: ${id} ${nodes[0].html}`), []);
  };
  await check("start");
  await choose(page);
  await check("privacy");
  await page.click("#agree");
  await captionIs(page, ANSWER.captions[0].text);
  await check("story");
  await page.click("#open-looks");
  await check("lettering");
  await page.click("#open-songs");
  await check("songs");
});
