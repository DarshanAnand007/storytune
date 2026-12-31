// Uses the page like a person would, on a pretend iPhone, with a pretend AI. The tests run side by side.
// First time: npx playwright install webkit. For Chrome instead: BROWSER=chrome npm run test:browser
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, describe, test } from "node:test";
import { chromium, devices, webkit } from "playwright";
import { serve } from "../scripts/server.mjs";
import { ANSWER, fakeAi, geminiReply } from "./fake-ai.mjs";

const PUG = new URL("photos/1025.jpg", import.meta.url).pathname;
const AXE = readFileSync(new URL("../node_modules/axe-core/axe.min.js", import.meta.url), "utf8");
const [FIRST, SECOND, THIRD] = ANSWER.captions.map(({ text }) => text);
const busy = () => Response.json({}, { status: 503 });
let browser, visits = 0;

before(async () => {
  console.error = () => {};
  browser = await (process.env.BROWSER === "chrome" ? chromium.launch({ channel: "chrome" }) : webkit.launch());
});
after(() => browser.close());

/** Opens the page with its own server and pretend AI. share says what the phone does when the page wants to share. */
async function visit(t, { hash = "#code=abc", share = "works", device = devices["iPhone 15"], keyboard } = {}) {
  const key = `key-${visits += 1}`;
  const fake = fakeAi(key);
  const server = await serve({ GEMINI_API_KEY: key, ACCESS_CODE: "abc" }, { perMinute: 1000 });
  const url = `http://localhost:${server.address().port}/`;
  const { defaultBrowserType, ...options } = device;
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  const problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => { if (/Content Security|Refused/.test(message.text())) problems.push(message.text()); });
  await page.addInitScript((kind) => {
    window.shared = [];
    window.copied = [];
    navigator.canShare = kind === "missing" ? undefined : () => true;
    navigator.share = async ({ files }) => {
      if (kind === "closed") throw new DOMException("", "AbortError");
      window.shared.push(files[0]);
    };
    navigator.clipboard.writeText = async (text) => { window.copied.push(text); };
  }, share);
  t.after(async () => {
    await context.close();
    server.close();
    assert.deepEqual(problems, []);
  });
  await page.goto(url + hash);
  await page.waitForSelector(".words canvas"); // The sample.
  return { page, fake, url };
}

const choose = (page, file = PUG) => page.locator("input[data-photo]").last().setInputFiles(file);
/** Waits until this caption is on screen, and the scrolling has stopped. */
const captionIs = (page, text) => page.waitForFunction((wanted) => {
  const feed = document.getElementById("feed");
  const slide = feed.children[Math.round(feed.scrollTop / feed.clientHeight)];
  const label = slide.querySelector(".words")?.getAttribute("aria-label");
  return Math.abs(feed.scrollTop - slide.offsetTop) < 2 && label?.replace(/^Caption \d+: |\. Tap to change it\.$/g, "") === wanted;
}, text);
/** Like a finger, this can only pass one caption at a time. */
const scroll = (page, by = 1) => page.evaluate(async (steps) => {
  const feed = document.getElementById("feed");
  for (let i = 0; i < Math.abs(steps); i += 1) {
    feed.scrollBy({ top: Math.sign(steps) * feed.clientHeight, behavior: "instant" });
    await new Promise(requestAnimationFrame);
  }
}, by);
const songIs = (page, title) => page.waitForFunction((wanted) => {
  const row = document.getElementById("tunes"), middle = row.scrollLeft + row.clientWidth / 2;
  return [...row.children].find((tune) => Math.abs(tune.offsetLeft + tune.offsetWidth / 2 - middle) < 3)?.querySelector("strong").textContent === wanted;
}, title);
const says = (page, id, words) => page.waitForFunction(([name, text]) => document.getElementById(name).textContent.includes(text), [id, words]);
const songNames = (page) => page.locator("#song-list strong").allTextContents();

async function start(t, options) {
  const visited = await visit(t, options);
  await choose(visited.page, options?.file);
  await visited.page.click("#agree");
  await captionIs(visited.page, FIRST);
  await songIs(visited.page, "Iktara");
  return visited;
}

describe("Storytune", { concurrency: 5 }, () => {
  test("nothing is sent before the yes, and Not now keeps the photo on the phone", async (t) => {
    const { page, fake, url } = await visit(t);
    assert.equal(page.url(), url); // The code is no longer in the address.
    await choose(page);
    await page.waitForSelector("#privacy[open]");
    await page.click("#decline");
    await says(page, "tail-text", "Nothing was sent");
    await page.click("#own");
    await page.fill("#edit-text", "My own words");
    await page.click("#done");
    await captionIs(page, "My own words");
    await scroll(page); // Reaching the end must not ask by itself.
    await says(page, "tail-text", "Want more?");
    assert.equal(fake.asked.length, 0);
    await page.click("#tail-go"); // Now the AI is needed, so it asks again.
    await page.click("#agree");
    await captionIs(page, FIRST);
    assert.ok(fake.asked.length > 0);
  });

  test("the yes and the code are remembered, and can be deleted", async (t) => {
    const { page, url } = await start(t);
    await page.goto(url);
    await choose(page);
    await captionIs(page, FIRST);
    await page.click("#open-more");
    await page.locator("#more-sheet [data-open=privacy]").click();
    await page.click("#forget");
    await page.waitForSelector(".panel.start:visible");
    assert.equal(await page.evaluate(() => localStorage.length), 0);
  });

  test("a wrong code is asked for again, once for both questions", async (t) => {
    const { page } = await visit(t, { hash: "" });
    await choose(page);
    await page.click("#agree");
    await page.fill("#code", "nope");
    await page.keyboard.press("Enter");
    await says(page, "code-note", "not right");
    await page.fill("#code", "abc");
    await page.keyboard.press("Enter");
    await captionIs(page, FIRST);
    await songIs(page, "Iktara");
    assert.equal(await page.locator("dialog[open]").count(), 0);
  });

  test("scrolling, arrow keys and buttons go through the captions", async (t) => {
    const { page } = await start(t, { device: { viewport: { width: 1280, height: 800 } } });
    await scroll(page);
    await captionIs(page, SECOND);
    await page.keyboard.press("ArrowDown");
    await captionIs(page, THIRD);
    await page.click("#previous");
    await captionIs(page, SECOND);
    await page.click("#next");
    await captionIs(page, THIRD);
    await page.keyboard.press("ArrowUp"); // Two quick steps count as two.
    await page.keyboard.press("ArrowUp");
    await captionIs(page, FIRST);
  });

  test("new ideas load while the last caption is read, without moving it", async (t) => {
    const { page, fake } = await start(t);
    const asked = fake.asked.length;
    await scroll(page, 5);
    await captionIs(page, ANSWER.captions[5].text);
    await page.waitForFunction(() => document.querySelectorAll(".slide").length === 13);
    await captionIs(page, ANSWER.captions[5].text);
    assert.equal(fake.asked.length, asked + 1);
    await scroll(page);
    await captionIs(page, `${FIRST}, again`);
  });

  test("a follow-up remembers facts, knows the caption on screen, and keeps the older ones above", async (t) => {
    const { page, fake } = await start(t);
    const normal = fake.answer;
    fake.answer = () => geminiReply({ ...ANSWER, captions: ["Bruno said no", "Bruno wants tea", "Not my winter"].map((text) => ({ angle: "twist", text })) });
    await scroll(page);
    await captionIs(page, SECOND);
    await page.fill("#ask-text", "it's Bruno's first winter");
    await page.keyboard.press("Enter");
    await captionIs(page, "Bruno said no");
    assert.match(fake.asked.at(-1).text, new RegExp(`On screen when they sent the newest message: ${SECOND}`));
    fake.answer = normal;
    await page.focus("#ask-text");
    await page.getByRole("button", { name: "Funnier" }).click();
    await captionIs(page, `${FIRST}, again`);
    const { text } = fake.asked.at(-1);
    assert.match(text, /- it's Bruno's first winter\n- Funnier/);
    assert.match(text, /already seen[^]*- Bruno wants tea/);
    await scroll(page, -3);
    await captionIs(page, "Bruno said no");
  });

  test("a caption can be rewritten, and emptying it brings the old words back", async (t) => {
    const { page } = await start(t);
    await page.locator(".words").first().click();
    await page.fill("#edit-text", "  Changed\nby me ");
    await page.keyboard.press("Enter");
    await captionIs(page, "Changed by me");
    await page.click("#open-edit");
    await page.fill("#edit-text", " ");
    await page.click("#done");
    await captionIs(page, FIRST);
  });

  test("a caption can be dragged, and moved with the arrow keys", async (t) => {
    const { page } = await start(t);
    await page.click("#open-edit");
    await page.waitForTimeout(600); // The story steps back.
    const words = page.locator(".words").first();
    const from = await words.boundingBox();
    await page.mouse.move(from.x + 40, from.y + 20);
    await page.mouse.down();
    await page.mouse.move(from.x + 40, from.y - 60, { steps: 5 });
    await page.mouse.up();
    const to = await words.boundingBox();
    assert.ok(Math.abs(from.y - to.y - 80) < 4, `${from.y} ${to.y}`);
    assert.notEqual(await page.evaluate(() => document.activeElement.id), "edit-text"); // A drag is not a tap.
    await words.focus();
    await page.keyboard.press("ArrowUp");
    await page.waitForFunction((y) => document.querySelector(".words").getBoundingClientRect().y < y - 2, to.y);
  });

  test("the shared picture is exactly what was on screen, and the song is copied", async (t) => {
    const { page } = await start(t);
    await page.click("#open-edit");
    await page.getByRole("button", { name: "Hand" }).click();
    await page.click("#done");
    await page.waitForTimeout(700);
    await page.click("#share");
    await page.waitForFunction(() => window.shared.length === 1);
    assert.deepEqual(await page.evaluate(() => window.copied), ["Iktara Kavita Seth"]);
    await says(page, "tip", "“Iktara” is copied");
    const { size, type, difference } = await page.evaluate(async () => {
      const shared = await createImageBitmap(window.shared[0]);
      const paint = (draw) => {
        const context = Object.assign(document.createElement("canvas"), { width: 1080, height: 1920 }).getContext("2d");
        draw(context);
        return context.getImageData(0, 0, 1080, 1920).data;
      };
      const story = document.getElementById("photo").getBoundingClientRect();
      const words = document.querySelector(".words canvas"), box = words.getBoundingClientRect(), scale = 1080 / story.width;
      const seen = paint((context) => {
        context.drawImage(document.querySelector("#photo canvas"), 0, 0);
        context.drawImage(words, (box.x - story.x) * scale, (box.y - story.y) * scale, box.width * scale, box.height * scale);
      });
      const sent = paint((context) => context.drawImage(shared, 0, 0));
      return {
        size: [shared.width, shared.height], type: window.shared[0].type,
        difference: seen.reduce((sum, value, i) => sum + Math.abs(value - sent[i]), 0) / seen.length,
      };
    });
    assert.deepEqual([size, type], [[1080, 1920], "image/jpeg"]);
    assert.ok(difference < 0.95, `They differ by ${difference}`); // Moved by 2 pixels, it would be about 1.1.
  });

  test("closing the share menu is not an error, and phones without it can still save", async (t) => {
    const { page: closed } = await start(t, { share: "closed" });
    await closed.click("#share");
    await closed.waitForTimeout(200);
    assert.equal(await closed.locator("#save-sheet[open]").count(), 0);
    const { page: missing } = await start(t, { share: "missing" });
    await missing.click("#share");
    await missing.waitForSelector("#save-sheet[open]");
    await missing.waitForFunction(() => document.getElementById("save-image").naturalWidth === 1080);
  });

  test("filling the screen changes the picture", async (t) => {
    const { page } = await start(t);
    const picture = () => page.evaluate(() => [...document.querySelectorAll("#photo canvas")].at(-1).toDataURL("image/jpeg", 0.3));
    const first = await picture();
    await page.click("#open-more");
    await page.click("#fill");
    assert.notEqual(await picture(), first);
    await page.waitForFunction(() => document.querySelectorAll("#photo canvas").length === 1); // The old one is gone.
  });

  test("7 songs are shown, and Load more brings others", async (t) => {
    const { page, fake } = await start(t);
    await page.click("#all-songs");
    const first = await songNames(page);
    assert.equal(first.length, 7);
    assert.ok(!first.includes("Made Up Song"));
    await page.click("#more-songs");
    await page.waitForFunction(() => document.querySelectorAll("#song-list li").length === 14);
    const all = await songNames(page);
    assert.deepEqual(all.slice(0, 7), first);
    assert.equal(new Set(all).size, 14);
    assert.match(fake.asked.at(-1).text, /already offered[^]*- Iktara by Kavita Seth/);
    await page.locator("#song-list button").nth(8).click(); // Picking one closes the list and copies the name.
    await songIs(page, all[8]);
    assert.deepEqual(await page.evaluate(() => window.copied), [`${all[8]} Tochi Raina`]);
  });

  test("the song in the middle of the row is the chosen one, and the row can load more too", async (t) => {
    const { page } = await start(t);
    await page.evaluate(() => {
      const row = document.getElementById("tunes"), tune = row.children[2];
      row.scrollTo({ left: tune.offsetLeft - (row.clientWidth - tune.offsetWidth) / 2, behavior: "instant" });
    });
    await songIs(page, "Banana Pancakes");
    await page.focus("#ask-text"); // Hides the songs while typing.
    await page.waitForSelector("#tunes", { state: "hidden" });
    await page.evaluate(() => { document.activeElement.blur(); });
    await songIs(page, "Banana Pancakes");
    await page.click("#share");
    await page.waitForFunction(() => window.copied[0] === "Banana Pancakes Jack Johnson");
    await page.evaluate(() => { document.getElementById("tunes").lastElementChild.click(); });
    await page.waitForFunction(() => document.getElementById("tunes").children.length === 15);
  });

  test("other kinds of songs get their own list, and captions stay as they are", async (t) => {
    const { page, fake } = await start(t);
    await page.click("#all-songs");
    await page.getByRole("button", { name: "Hindi" }).click();
    await page.waitForFunction(() => document.querySelectorAll("#song-list li").length === 7);
    assert.match(fake.asked.at(-1).text, /Only songs are needed now[^]*- Only Hindi songs/);
    await page.fill("#song-text", "sad Arijit");
    await page.keyboard.press("Enter");
    await page.waitForSelector("#kinds [aria-pressed=true]:text('sad Arijit')");
    await page.waitForFunction(() => document.querySelectorAll("#song-list li").length === 7);
    const asked = fake.asked.length;
    await page.getByRole("button", { name: "For you" }).click(); // Still there, so nothing is asked.
    assert.equal(fake.asked.length, asked);
    await page.locator("#songs-sheet [data-close]").click();
    await captionIs(page, FIRST);
    await page.fill("#ask-text", "only 90s songs please"); // The other field understands it as well.
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.getElementById("tunes").children.length === 8);
    assert.match(fake.asked.at(-1).text, /Only songs are needed now[^]*- only 90s songs please/);
    await captionIs(page, FIRST);
  });

  test("songs that fail leave the captions alone, and can be tried again", async (t) => {
    const { page, fake } = await visit(t);
    const normal = fake.answer;
    fake.answer = (count, body) => (body.input[0].text.includes("Only songs") ? busy() : normal(count, body));
    await choose(page);
    await page.click("#agree");
    await captionIs(page, FIRST);
    await songIs(page, "Try again");
    fake.answer = normal;
    await page.evaluate(() => { document.getElementById("tunes").firstElementChild.click(); });
    await songIs(page, "Iktara");
  });

  test("when Google is busy the photo stays, and Try again works", async (t) => {
    const { page, fake } = await visit(t);
    const normal = fake.answer;
    fake.answer = busy;
    await choose(page);
    await page.click("#agree");
    await says(page, "tail-text", "very busy");
    fake.answer = normal;
    await page.click("#tail-go");
    await captionIs(page, FIRST);
    await songIs(page, "Iktara");
  });

  test("another photo starts again, and stops what was still being asked", async (t) => {
    const { page, fake } = await start(t);
    const normal = fake.answer;
    fake.answer = async (count, body) => {
      await new Promise((resolve) => { setTimeout(resolve, 700); });
      return normal(count, body);
    };
    await page.fill("#ask-text", "it's Bruno's first winter");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(100);
    fake.answer = normal;
    await choose(page, new URL("photos/237.jpg", import.meta.url).pathname);
    await captionIs(page, FIRST);
    await page.waitForTimeout(900);
    assert.equal(await page.locator(".slide").count(), 7);
    assert.doesNotMatch(fake.asked.at(-1).text, /Bruno/);
  });

  test("iPhone HEIC photos open, and a file that is not a photo is explained", async (t) => {
    const { page } = await start(t, { file: new URL("photos/iphone.heic", import.meta.url).pathname });
    await choose(page, { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
    await says(page, "tip", "could not be opened");
    await captionIs(page, FIRST); // The old photo is still there.
  });

  test("a photo taken with the phone turned is upright, and its hidden details are not sent", async (t) => {
    const photo = readFileSync(PUG); // 900 wide, 700 high. The added details say who took it, and: turn me by 90 degrees.
    const tag = Buffer.from("ffe100364578696600004d4d002a000000080002010f0002000000080000002601120003000000010006000000000000" + Buffer.from("HIDDEN!\0").toString("hex"), "hex");
    const { page, fake } = await start(t, { file: { name: "turned.jpg", mimeType: "image/jpeg", buffer: Buffer.concat([photo.subarray(0, 2), tag, photo.subarray(2)]) } });
    const sent = Buffer.from(fake.asked[0].body.input[1].data, "base64");
    const size = await page.evaluate(async (data) => {
      const image = new Image();
      image.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))]));
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    }, sent.toString("base64"));
    assert.deepEqual(size, [700, 900]);
    assert.ok(!sent.includes("HIDDEN!"));
  });

  for (const [width, height] of [[320, 480], [375, 548], [430, 740], [734, 343], [820, 1106], [1280, 800]]) {
    test(`everything fits on a screen of ${width} by ${height}`, async (t) => {
      const { page } = await start(t, { device: { ...devices["iPhone 15"], viewport: { width, height } } });
      const boxes = async (...names) => Promise.all(names.map(async (name) => ({ name, ...await page.locator(name).first().boundingBox() })));
      for (const { name, ...box } of await boxes("#share", "#all-songs", "#ask-text", "#open-edit", "#open-more", ".words")) {
        assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width + 1 && box.y + box.height <= height + 1, `${name}: ${JSON.stringify(box)}`);
      }
      await page.waitForTimeout(600); // The story moves into place.
      const [words, tunes, card, frame] = await boxes(".words", "#tunes", "#story", "#app");
      if (width > 560) assert.ok(Math.abs(card.y - frame.y) < 1, "The card left its place");
      assert.ok(words.y + words.height <= tunes.y || words.x + words.width <= tunes.x, "The controls cover the caption");
      await page.click("#open-edit");
      await page.waitForTimeout(600);
      const [story, tray] = await boxes("#story", "#tray"); // All of the story can be seen while editing.
      assert.ok(story.y >= 0 && (story.y + story.height <= tray.y + 1 || story.x + story.width <= tray.x), JSON.stringify([story, tray]));
    });
  }

  test("every screen passes the accessibility check", async (t) => {
    const { page } = await visit(t);
    const check = async (name) => {
      await page.waitForTimeout(600);
      await page.evaluate(AXE);
      const { violations } = await page.evaluate(() => window.axe.run());
      assert.deepEqual(violations.map(({ id, nodes }) => `${name}: ${id} ${nodes[0].html}`), []);
    };
    await check("start");
    await choose(page);
    await check("privacy");
    await page.click("#agree");
    await captionIs(page, FIRST);
    await check("story");
    await page.click("#open-edit");
    await check("edit");
    await page.click("#done");
    await page.click("#open-more");
    await check("more");
    await page.locator("#more-sheet [data-close]").click();
    await page.click("#all-songs");
    await check("songs");
  });
});
