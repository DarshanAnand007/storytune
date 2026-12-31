// Small helpers for boxes that scroll from one item to the next.
const calm = matchMedia("(prefers-reduced-motion: reduce)");

/** Gives the box exactly this many items. Old items are kept, so nothing jumps when more arrive. */
export function setCount(box, count, make) {
  while (box.children.length < count) box.append(make());
  while (box.children.length > count) box.lastElementChild.remove();
}

/** While the box scrolls, tells the number of the item in its middle. */
export function watchMiddle(box, onItem) {
  box.addEventListener("scroll", () => {
    const x = box.scrollLeft + box.clientWidth / 2, y = box.scrollTop + box.clientHeight / 2;
    const number = [...box.children].findIndex((item) => item.offsetLeft + item.offsetWidth > x && item.offsetTop + item.offsetHeight > y);
    if (number >= 0) onItem(number);
  }, { passive: true });
}

/** Brings an item to the middle of its box. */
export function goTo(box, item, { jump = false } = {}) {
  box.scrollTo({
    left: item.offsetLeft - (box.clientWidth - item.offsetWidth) / 2,
    top: item.offsetTop - (box.clientHeight - item.offsetHeight) / 2,
    behavior: jump || calm.matches ? "instant" : "smooth",
  });
}
