// The captions, one screen each. Scrolling moves the words, and the photo stays still.
import { goTo, setCount, watchMiddle } from "./scroll.js";
import { clamp, fontOf, HEIGHT, keepInside, layoutCaption, LOOKS, placeCaption, WIDTH, wordsPicture } from "./story.js";

const NEAR = 2; // Captions further away than this are not drawn, which saves memory.
const share = (part, whole) => `${(part / whole) * 100}%`;

/** onMiddle(at): another caption is on screen. onTap(): it was tapped. onDrawn(): its picture changed. */
export function createFeed(box, tail, { onMiddle, onTap, onDrawn }) {
  const pen = document.createElement("canvas").getContext("2d"); // Only measures.
  const drawn = new WeakMap(); // What each slide shows: { key, words, block, spot }
  let story = { captions: [] }, at = 0;
  let goal = null; // Where go() is scrolling to, until it is there or a hand takes over.

  watchMiddle(box, (number) => {
    if (number === goal) goal = null;
    if (number === at) return;
    at = number;
    fill();
    onMiddle(at);
  });
  for (const type of ["pointerdown", "wheel"]) box.addEventListener(type, () => { goal = null; }, { passive: true });

  function makeSlide() {
    const slide = document.createElement("div");
    slide.className = "slide";
    return slide;
  }

  function makeWords() {
    const words = document.createElement("button");
    words.type = "button";
    words.className = "words";
    words.addEventListener("click", onTap);
    return words;
  }

  function place({ words, block, spot }) {
    words.style.left = share(spot.x, WIDTH);
    words.style.top = share(spot.y, HEIGHT);
    words.style.width = share(block.width, WIDTH);
    words.style.height = share(block.height, HEIGHT);
  }

  /** Draws one caption, unless exactly this is already there. */
  async function draw(slide, number) {
    const { backdrop, floor, captions } = story;
    const caption = captions[number];
    const { text, look, spot } = caption;
    const key = [caption, text, look, spot, backdrop, floor];
    const old = drawn.get(slide);
    if (old?.key.every((part, i) => part === key[i])) return;

    const item = { key, words: old?.words ?? makeWords(), block: null, spot: null };
    drawn.set(slide, item);
    // Always asked for: Safari can say the letters are ready before it can draw them.
    if (text) await document.fonts.load(fontOf(LOOKS[look], 100), text).catch(() => {});
    if (drawn.get(slide) !== item) return; // Something newer came.

    if (text) {
      item.block = layoutCaption(pen, text, LOOKS[look]);
      item.spot = spot ? keepInside(item.block, spot) : placeCaption(item.block, backdrop.photo, backdrop.subject, floor);
      const picture = wordsPicture(backdrop, item.block, item.spot);
      picture.style.width = share(picture.width, item.block.width);
      if (old?.key[0] !== caption) picture.className = "arrive";
      item.words.replaceChildren(picture);
      item.words.setAttribute("aria-label", `Caption ${number + 1}: ${text}. Tap to change it.`);
      place(item);
    }
    if (!text) slide.replaceChildren();
    else if (item.words.parentNode !== slide) slide.replaceChildren(item.words);
    if (number === at) onDrawn();
  }

  function fill() {
    setCount(box, story.captions.length + (story.endless ? 0 : 1), makeSlide);
    [...box.children].forEach((slide, number) => {
      if (number < story.captions.length && Math.abs(number - at) <= NEAR) return draw(slide, number);
      drawn.delete(slide);
      if (number < story.captions.length) slide.replaceChildren();
      else if (tail.parentNode !== slide) slide.replaceChildren(tail);
    });
  }

  const feed = {
    /** story: { backdrop, captions, floor, endless }. The last slide holds the tail, unless the story is endless. */
    show(newStory) {
      story = newStory;
      at = Math.min(at, story.captions.length);
      fill();
    },
    go(number, options) {
      if (options?.jump) at = number;
      goal = number === at ? null : number;
      goTo(box, box.children[number], options);
    },
    /** Goes forward or back. Two quick steps count as two. */
    step(by) {
      const from = goal ?? at, to = clamp(from + by, 0, box.children.length - 1);
      if (to !== from) feed.go(to);
    },
    /** The caption on screen as it was drawn, or undefined. */
    current: () => (drawn.get(box.children[at])?.block ? drawn.get(box.children[at]) : undefined),
    /** Moves the words without drawing them again. */
    move(spot) {
      const item = feed.current();
      item.spot = keepInside(item.block, spot);
      place(item);
      return item.spot;
    },
    get at() { return at; },
  };
  new ResizeObserver(() => { if (box.children[at]) feed.go(at, { jump: true }); }).observe(box);
  return feed;
}
