// Draws the story. The words on screen and in the shared picture come from the same code.
export const WIDTH = 1080;
export const HEIGHT = 1920;

// Instagram puts its own buttons over the top and bottom, so captions start out between these.
const SAFE = { top: 260, bottom: 1580 };
const SIDE = 74;
const GAP = 60;
const MARGIN = 190; // Room around the words for the soft shade behind them.

/** The kinds of lettering. Sizes are in story pixels. line is the line height, lines how many it aims for. */
export const LOOKS = {
  bold: { name: "Bold", font: "Bricolage Grotesque", weight: 800, largest: 118, smallest: 68, line: 1.02, lines: 4, tight: -0.025 },
  serif: { name: "Serif", font: "Instrument Serif", weight: 400, italic: true, largest: 146, smallest: 84, line: 1, lines: 4, tight: -0.01 },
  chat: { name: "Chat", font: "system-ui", weight: 500, largest: 66, smallest: 50, line: 1.28, lines: 4, ink: "#0b0b0d", box: { paper: "#ffffff", x: 54, y: 46, corner: 62 } },
  hand: { name: "Hand", font: "Kalam", weight: 700, largest: 108, smallest: 70, line: 1.14, lines: 4 },
  loud: { name: "Loud", font: "Anton", weight: 400, upper: true, largest: 236, smallest: 104, line: 1.06, lines: 3 },
};

export const fontOf = ({ font, weight, italic }, size) => `${italic ? "italic " : ""}${weight} ${size}px "${font}", system-ui, sans-serif`;

// --- Fitting the words ---

/** Breaks text into lines no wider than room. */
export function wrap(text, room, measure) {
  const lines = [];
  for (const word of text.trim().split(/\s+/)) {
    const longer = lines.length ? `${lines.at(-1)} ${word}` : word;
    if (lines.length && measure(longer) <= room) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}

/** The same number of lines, but as even as possible, so no word is left alone. */
export function balance(text, room, measure) {
  let lines = wrap(text, room, measure);
  for (let share = 0.98; share > 0.3; share -= 0.02) {
    const next = wrap(text, room * share, measure);
    if (next.length > lines.length || next.some((line) => measure(line) > room * share)) break;
    lines = next;
  }
  return lines;
}

/** Finds the largest size that fits. measure gives the width of a text at size 1. */
export function fitText(text, look, measure) {
  const words = look.upper ? text.toLocaleUpperCase() : text;
  const room = WIDTH - 2 * SIDE - 2 * (look.box?.x ?? 0);
  const fits = (size) => {
    const lines = wrap(words, room / size, measure);
    return lines.length <= look.lines && lines.every((line) => measure(line) * size <= room);
  };
  let size = look.largest;
  while (size > look.smallest && !fits(size)) size -= 4;
  const lines = balance(words, room / size, measure);
  const widest = Math.max(...lines.map(measure));
  return { lines, size: Math.min(size, room / widest) }; // One very long word can need less than the smallest size.
}

/** Works out everything needed to draw the caption. The font must be loaded. */
export function layoutCaption(context, text, look) {
  context.font = fontOf(look, 100);
  context.letterSpacing = `${(look.tight ?? 0) * 100}px`;
  const known = new Map();
  const measure = (part) => {
    if (!known.has(part)) known.set(part, context.measureText(part).width / 100);
    return known.get(part);
  };
  const { lines, size } = fitText(text, look, measure);
  // Latin letters are centred on their capitals. Other scripts on what is really drawn.
  const sample = /^[\p{Script=Latin}\p{Script=Common}]*$/u.test(text) ? "H" : lines[0];
  const rise = (context.measureText(sample).actualBoundingBoxAscent / 100) * size;
  return {
    look, lines, size, rise,
    width: Math.max(...lines.map(measure)) * size + 2 * (look.box?.x ?? 0),
    height: rise + (lines.length - 1) * look.line * size + 2 * (look.box?.y ?? 0),
  };
}

// --- Placing the caption ---

export const clamp = (value, low, high) => (low > high ? (low + high) / 2 : Math.min(Math.max(value, low), high));

/** Keeps the whole caption inside the picture. spot is the middle of the caption. */
export const keepInside = ({ width, height }, { x, y }) => ({
  x: clamp(x, width / 2 + 24, WIDTH - width / 2 - 24),
  y: clamp(y, height / 2 + 40, HEIGHT - height / 2 - 40),
});

/** Picks a spot that leaves the main subject visible. floor is where the page's own buttons begin. All in story pixels. */
export function placeCaption(block, photo, subject, floor = SAFE.bottom) {
  const half = block.height / 2;
  const spots = [
    photo.bottom + GAP + half, // Under the photo
    photo.bottom - GAP - half, // Low on the photo
    photo.top + GAP + half, // High on the photo
    photo.top - GAP - half, // Above the photo
  ].map((y) => clamp(y, SAFE.top + half, Math.min(floor, SAFE.bottom) - half));

  const covers = (y, top, bottom) => Math.max(0, Math.min(y + half, bottom) - Math.max(y - half, top)) / block.height;
  const cost = (y, order) => {
    if (!subject) return order;
    const face = subject.top + (subject.bottom - subject.top) * 0.45; // Faces are in the upper part.
    return covers(y, subject.top, face) + covers(y, face, subject.bottom) * 0.35 + order * 0.08;
  };
  const best = spots.map((y, order) => ({ y, cost: cost(y, order) })).sort((a, b) => a.cost - b.cost)[0];
  return { x: WIDTH / 2, y: best.y };
}

// --- Drawing ---

function newCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  context.imageSmoothingQuality = "high";
  return { canvas, context };
}

/** Fills the picture with a soft, dark copy of the photo. Shrinking and growing it again is the blur. */
function paintBlur(context, photo) {
  const scale = Math.max(9 / photo.width, 16 / photo.height);
  let small = newCanvas(9, 16);
  small.context.drawImage(photo.source, (9 - photo.width * scale) / 2, (16 - photo.height * scale) / 2, photo.width * scale, photo.height * scale);
  for (const times of [4, 16]) {
    const larger = newCanvas(9 * times, 16 * times);
    larger.context.drawImage(small.canvas, 0, 0, 9 * times, 16 * times);
    small = larger;
  }
  context.drawImage(small.canvas, 0, 0, WIDTH, HEIGHT);
  context.fillStyle = "rgb(0 0 0 / 34%)";
  context.fillRect(0, 0, WIDTH, HEIGHT);
}

/** Where the photo goes, in story pixels. subject holds shares of the photo, or null. */
export function placePhoto(photo, fill, subject) {
  if (fill) {
    const scale = Math.max(WIDTH / photo.width, HEIGHT / photo.height);
    const width = photo.width * scale, height = photo.height * scale;
    let left = (WIDTH - width) / 2, top = (HEIGHT - height) / 2;
    if (subject) { // Moves only as far as needed to keep the subject in view.
      left = clamp(clamp(left, 40 - subject.left * width, WIDTH - 40 - subject.right * width), WIDTH - width, 0);
      top = clamp(clamp(top, SAFE.top - subject.top * height, HEIGHT - 40 - subject.bottom * height), HEIGHT - height, 0);
    }
    return { left, top, width, height, corner: 0 };
  }
  const wide = photo.height / photo.width < 1.2; // Wide photos lie on the background like a print.
  const scale = Math.min((WIDTH - (wide ? 96 : 0)) / photo.width, HEIGHT / photo.height);
  const width = photo.width * scale, height = photo.height * scale;
  return { left: (WIDTH - width) / 2, top: (wide ? 800 : HEIGHT / 2) - height / 2, width, height, corner: wide ? 44 : 0 };
}

/** Paints the photo once, so moving the caption stays smooth. */
export function makeBackdrop(photo, { fill, subject }) {
  const { canvas, context } = newCanvas(WIDTH, HEIGHT);
  const { left, top, width, height, corner } = placePhoto(photo, fill, subject);
  if (width < WIDTH || height < HEIGHT) paintBlur(context, photo);
  context.save();
  if (corner) {
    context.shadowColor = "rgb(0 0 0 / 40%)";
    context.shadowBlur = 60;
    context.shadowOffsetY = 18;
    context.beginPath();
    context.roundRect(left, top, width, height, corner);
    context.fill();
    context.shadowColor = "transparent";
    context.clip();
  }
  context.drawImage(photo.source, left, top, width, height);
  context.restore();

  const tiny = document.createElement("canvas");
  tiny.width = 27;
  tiny.height = 48;
  const tinyContext = tiny.getContext("2d", { willReadFrequently: true });
  tinyContext.drawImage(canvas, 0, 0, 27, 48);

  return {
    canvas,
    tiny, // For the glow around the story.
    photo: { top: Math.max(0, top), bottom: Math.min(HEIGHT, top + height) },
    subject: subject && {
      x: left + ((subject.left + subject.right) / 2) * width,
      top: top + subject.top * height,
      bottom: top + subject.bottom * height,
    },
    /** How bright the picture is behind a block, from 0 to 1. */
    brightness({ width: wide, height: high }, { x, y }) {
      const from = [Math.floor(((x - wide / 2) / WIDTH) * 27), Math.floor(((y - high / 2) / HEIGHT) * 48)].map((value) => Math.max(0, value));
      const { data } = tinyContext.getImageData(from[0], from[1], Math.max(1, Math.round((wide / WIDTH) * 27)), Math.max(1, Math.round((high / HEIGHT) * 48)));
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      return sum / (data.length / 4) / 255;
    },
  };
}

/** Darkens the photo softly behind white words, just enough to read them. */
function paintShade(context, { width, height }, brightness) {
  const strength = clamp(1 - 0.4 / brightness, 0.16, 0.6);
  context.save();
  context.scale(width / 2 + MARGIN, height / 2 + MARGIN);
  const shade = context.createRadialGradient(0, 0, 0, 0, 0, 1);
  shade.addColorStop(0, `rgb(0 0 0 / ${strength})`);
  shade.addColorStop(0.55, `rgb(0 0 0 / ${strength * 0.8})`);
  shade.addColorStop(1, "rgb(0 0 0 / 0)");
  context.fillStyle = shade;
  context.fillRect(-1, -1, 2, 2);
  context.restore();
}

function paintBox(context, { look: { box }, width, height }, pointAt) {
  context.fillStyle = box.paper;
  context.beginPath();
  context.roundRect(-width / 2, -height / 2, width, height, Math.min(box.corner, height / 2));
  context.fill();
  if (!pointAt) return;
  // Two small dots lead to the one who is talking.
  const side = pointAt.x < 0 ? -1 : 1, up = pointAt.y < 0 ? -1 : 1;
  for (const [x, y, size] of [[width / 2 - 60, height / 2 + 2, 25], [width / 2 - 30, height / 2 + 42, 11]]) {
    context.beginPath();
    context.arc(side * x, up * y, size, 0, Math.PI * 2);
    context.fill();
  }
}

function paintWords(context, backdrop, block, spot) {
  const { look, lines, size, rise, height } = block;
  context.save();
  context.translate(spot.x, spot.y);
  if (look.box) {
    const { subject } = backdrop;
    paintBox(context, block, subject && { x: subject.x - spot.x, y: (subject.top * 2 + subject.bottom) / 3 - spot.y });
  } else {
    paintShade(context, block, backdrop.brightness(block, spot));
    context.shadowColor = "rgb(0 0 0 / 30%)";
    context.shadowBlur = 28;
  }
  context.font = fontOf(look, size);
  context.letterSpacing = `${(look.tight ?? 0) * size}px`;
  context.fillStyle = look.ink ?? "#ffffff";
  context.textAlign = "center";
  context.textBaseline = "alphabetic";
  const first = -height / 2 + (look.box?.y ?? 0) + rise;
  lines.forEach((line, i) => context.fillText(line, 0, first + i * look.line * size));
  context.restore();
}

/** Only the words, on a see-through picture with room around them, so they can scroll over the photo. */
export function wordsPicture(backdrop, block, spot) {
  const { canvas, context } = newCanvas(Math.ceil(block.width + 2 * MARGIN), Math.ceil(block.height + 2 * MARGIN));
  context.translate(canvas.width / 2 - spot.x, canvas.height / 2 - spot.y);
  paintWords(context, backdrop, block, spot);
  return canvas;
}

/** The finished story, ready to share. */
export async function storyFile(backdrop, block, spot) {
  const { canvas, context } = newCanvas(WIDTH, HEIGHT);
  context.drawImage(backdrop.canvas, 0, 0);
  paintWords(context, backdrop, block, spot);
  const blob = await new Promise((resolve) => { canvas.toBlob(resolve, "image/jpeg", 0.92); });
  if (!blob) throw new Error("No picture");
  return new File([blob], "story.jpg", { type: "image/jpeg" });
}
