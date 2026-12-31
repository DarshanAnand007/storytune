// The story on screen: shows it, and handles tapping, swiping and dragging.
import { drawStory, fontOf, HEIGHT, keepInside, layoutCaption, LOOKS, makeBackdrop, placeCaption, WIDTH } from "./story.js";

const SNAP = 26; // How close to the middle a dragged caption locks onto it.
const APPEAR_MS = 170;
const calm = matchMedia("(prefers-reduced-motion: reduce)");

async function loadFont(look, text) {
  // Always asked for: check() can say yes in Safari before the letters can be drawn.
  await document.fonts.load(fontOf(LOOKS[look], 100), text).catch(() => {}); // Falls back to the phone's own font.
}

/** onStep(1 or -1), onEdit(), onMove(spot) tell the page what the person did. */
export function createStage({ frame, canvas, handle, back, next, onStep, onEdit, onMove }) {
  const context = canvas.getContext("2d", { alpha: false });
  let story = {};
  let backdrop = null, block = null, spot = null;
  let shown = 1, waiting = 0, file = null, fileTimer = 0;

  function draw() {
    waiting = 0;
    if (backdrop) drawStory(context, backdrop, block, spot, shown);
  }
  const drawSoon = () => { waiting ||= requestAnimationFrame(draw); };

  function appear() {
    if (calm.matches) return drawSoon();
    const started = performance.now();
    const tick = (time) => {
      shown = Math.min(1, Math.max(0, (time - started) / APPEAR_MS));
      draw();
      if (shown < 1) waiting = requestAnimationFrame(tick);
    };
    cancelAnimationFrame(waiting);
    shown = 0;
    waiting = requestAnimationFrame(tick);
  }

  /** Puts the button that can be dragged exactly over the caption. */
  function moveHandle() {
    handle.hidden = !block || !story.canEdit;
    if (handle.hidden) return;
    handle.setAttribute("aria-label", `Caption: ${story.text}. Tap to edit. Drag or use the arrow keys to move.`);
    handle.style.left = `${((spot.x - block.width / 2) / WIDTH) * 100}%`;
    handle.style.top = `${((spot.y - block.height / 2) / HEIGHT) * 100}%`;
    handle.style.width = `${(block.width / WIDTH) * 100}%`;
    handle.style.height = `${(block.height / HEIGHT) * 100}%`;
  }

  /** Makes the picture ahead of time, because iPhones only allow sharing right after a tap. */
  function prepareFile() {
    file = null;
    clearTimeout(fileTimer);
    fileTimer = setTimeout(getFile, 400);
  }

  function getFile() {
    clearTimeout(fileTimer);
    file ??= new Promise((resolve, reject) => {
      cancelAnimationFrame(waiting);
      shown = 1;
      draw();
      canvas.toBlob(
        (blob) => (blob ? resolve(new File([blob], "story.jpg", { type: "image/jpeg" })) : reject(new Error("No picture"))),
        "image/jpeg",
        0.92,
      );
    });
    return file;
  }

  /** story: { photo, fill, subject, text, look, spot, canEdit }. spot is null until the person moves the caption. */
  async function show(newStory) {
    const old = story;
    story = newStory;
    if (Object.keys(newStory).every((name) => newStory[name] === old[name])) return;
    const { photo, fill, subject, text, look } = newStory;
    if (photo !== old.photo || fill !== old.fill || subject !== old.subject) backdrop = makeBackdrop(photo, { fill, subject });
    if (text) await loadFont(look, text);
    if (story !== newStory) return; // Something newer came while the font was loading.

    block = text ? layoutCaption(context, text, LOOKS[look]) : null;
    spot = block && (newStory.spot ? keepInside(block, newStory.spot) : placeCaption(block, backdrop.photo, backdrop.subject));
    moveHandle();
    if (text && (text !== old.text || look !== old.look)) appear();
    else drawSoon();
    prepareFile();
  }

  // --- Dragging the caption ---

  let drag = null, wasDrag = false; // The browser also reports a click after a drag. That one must not count.

  function moveTo(x, y) {
    spot = keepInside(block, { x, y });
    const middle = Math.abs(spot.x - WIDTH / 2) < SNAP;
    if (middle) spot.x = WIDTH / 2;
    frame.classList.toggle("middle", middle);
    moveHandle();
    drawSoon();
  }

  handle.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button) return;
    wasDrag = false;
    handle.setPointerCapture(event.pointerId);
    drag = { x: event.clientX, y: event.clientY, from: spot, moved: false };
  });
  handle.addEventListener("pointermove", ({ clientX, clientY }) => {
    if (!drag) return;
    const right = clientX - drag.x, down = clientY - drag.y;
    if (!drag.moved && Math.hypot(right, down) < 6) return;
    drag.moved = true;
    frame.classList.add("moving");
    const scale = WIDTH / frame.clientWidth;
    moveTo(drag.from.x + right * scale, drag.from.y + down * scale);
  });
  function endDrag() {
    if (drag?.moved) {
      wasDrag = true;
      onMove(spot);
    }
    drag = null;
    frame.classList.remove("moving", "middle");
  }
  handle.addEventListener("pointerup", endDrag);
  handle.addEventListener("pointercancel", endDrag);
  handle.addEventListener("click", ({ detail }) => {
    if (!wasDrag || detail === 0) onEdit(); // 0 means a key was pressed.
  });
  handle.addEventListener("keydown", (event) => {
    const move = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[event.key];
    if (!move) return;
    event.preventDefault();
    event.stopPropagation();
    spot = keepInside(block, { x: spot.x + move[0], y: spot.y + move[1] });
    onMove(spot);
  });

  // --- Going through the captions ---

  let touch = null, wasSwipe = false;
  frame.addEventListener("pointerdown", ({ target, isPrimary, clientX, clientY }) => {
    wasSwipe = false;
    touch = isPrimary && target !== handle ? { x: clientX, y: clientY } : null;
  });
  frame.addEventListener("pointerup", ({ clientX, clientY }) => {
    if (!touch) return;
    const right = clientX - touch.x, down = clientY - touch.y;
    touch = null;
    if (Math.abs(right) < 40 || Math.abs(right) < Math.abs(down) * 1.5) return;
    wasSwipe = true;
    onStep(right < 0 ? 1 : -1);
  });
  for (const [button, by] of [[back, -1], [next, 1]]) {
    button.addEventListener("click", ({ detail }) => {
      if (!wasSwipe || detail === 0) onStep(by);
    });
  }

  return { show, getFile };
}
