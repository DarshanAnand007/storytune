// How captions are broken into lines and placed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { balance, fitText, HEIGHT, keepInside, LOOKS, placeCaption, placePhoto, WIDTH, wrap } from "../public/story.js";

const measure = (text) => text.length * 0.5; // Every letter half as wide as it is high.

test("lines are even, and no word is lost", () => {
  const text = "Officially antique, just like this ride";
  assert.deepEqual(wrap(text, 17, measure), ["Officially antique, just like this", "ride"]);
  const lines = balance(text, 17, measure);
  assert.equal(lines.length, 2);
  assert.ok(lines[1].includes(" "));
  assert.equal(lines.join(" "), text);
});
test("every look fits short, long and unbroken text on the story", () => {
  for (const look of Object.values(LOOKS)) {
    for (const text of ["Hi", "I carried the blanket the whole way", "word ".repeat(24).trim(), "a".repeat(120)]) {
      const { lines, size } = fitText(text, look, measure);
      assert.ok(Math.max(...lines.map(measure)) * size <= WIDTH - 100, `${look.name}: ${text}`);
      assert.equal(lines.join(" ").toLowerCase(), text.toLowerCase());
    }
  }
});
test("a caption goes under a wide photo, and away from a face at the bottom", () => {
  const block = { width: 700, height: 200 };
  assert.ok(placeCaption(block, { top: 400, bottom: 1100 }, null).y - 100 >= 1100);
  const { y } = placeCaption(block, { top: 0, bottom: HEIGHT }, { top: 1000, bottom: 1900 });
  assert.ok(y + 100 <= 1000);
});
test("a caption stays above the controls", () => {
  const block = { width: 700, height: 200 };
  assert.ok(placeCaption(block, { top: 0, bottom: HEIGHT }, null, 900).y + 100 <= 900);
});
test("captions cannot be dragged off the story", () => {
  const block = { width: 600, height: 200 };
  for (const spot of [{ x: -999, y: -999 }, { x: 9999, y: 9999 }]) {
    const { x, y } = keepInside(block, spot);
    assert.ok(x >= 300 && x <= WIDTH - 300 && y >= 100 && y <= HEIGHT - 100);
  }
});
test("filling the screen leaves no gaps, and keeps the subject in view", () => {
  const { left, top, width, height } = placePhoto({ width: 1600, height: 1000 }, true, { left: 0.75, right: 0.95, top: 0.2, bottom: 0.8 });
  assert.ok(left <= 0 && top <= 0 && left + width >= WIDTH && top + height >= HEIGHT);
  assert.ok(left + 0.95 * width <= WIDTH);
});
