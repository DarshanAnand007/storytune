// Moving the caption with a finger, the mouse or the arrow keys.
import { WIDTH } from "./story.js";

const SNAP = 26; // How close to the middle a dragged caption locks onto it.
const KEYS = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] };

/** isOn() says if moving is allowed now. onMove(spot) is called when the caption was let go. */
export function makeDraggable(story, feed, { isOn, onMove }) {
  let drag = null, wasDrag = false;

  story.addEventListener("pointerdown", (event) => {
    wasDrag = false;
    if (!isOn() || !event.isPrimary || event.button || !event.target.closest(".words")) return;
    drag = { x: event.clientX, y: event.clientY, from: feed.current().spot };
  });
  story.addEventListener("pointermove", ({ clientX, clientY, pointerId }) => {
    if (!drag) return;
    const right = clientX - drag.x, down = clientY - drag.y;
    if (!wasDrag && Math.hypot(right, down) < 6) return;
    if (!wasDrag) story.setPointerCapture(pointerId);
    wasDrag = true;
    const scale = WIDTH / story.getBoundingClientRect().width;
    const spot = { x: drag.from.x + right * scale, y: drag.from.y + down * scale };
    const middle = Math.abs(spot.x - WIDTH / 2) < SNAP;
    if (middle) spot.x = WIDTH / 2;
    feed.move(spot);
    story.classList.add("moving");
    story.classList.toggle("middle", middle);
  });
  function drop() {
    if (drag && wasDrag) onMove(feed.current().spot);
    drag = null;
    story.classList.remove("moving", "middle");
  }
  story.addEventListener("pointerup", drop);
  story.addEventListener("pointercancel", drop);
  // The browser reports a click after a drag. That one must not count as a tap.
  story.addEventListener("click", (event) => {
    if (wasDrag && event.detail) event.stopPropagation();
  }, true);

  story.addEventListener("keydown", (event) => {
    const by = KEYS[event.key];
    if (!isOn() || !by) return;
    event.preventDefault();
    event.stopPropagation();
    const { x, y } = feed.current().spot;
    onMove(feed.move({ x: x + by[0], y: y + by[1] }));
  });
}
