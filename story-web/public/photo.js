// Opens photos on the phone. Nothing here sends anything.
import { decodeHeic, isHeic } from "./heic.js";

const WORK_SIDE = 2400; // Sharp enough for a story, small enough to move smoothly.
const SEND_SIDE = 1024;

function redraw(source, width, height, longest) {
  const scale = Math.min(1, longest / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext("2d");
  context.imageSmoothingQuality = "high";
  context.fillStyle = "#fff"; // Behind pictures with see-through parts.
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const asPhoto = (canvas) => ({ source: canvas, width: canvas.width, height: canvas.height });

/** Opens a picture at a web address. Returns { source, width, height }. */
export async function openImage(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return asPhoto(redraw(image, image.naturalWidth, image.naturalHeight, WORK_SIDE));
}

/** Opens any photo the browser knows, plus the iPhone's HEIC. */
export async function openPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    return await openImage(url);
  } catch (error) {
    if (!(await isHeic(file))) throw error;
    const bitmap = await decodeHeic(file);
    const photo = asPhoto(redraw(bitmap, bitmap.width, bitmap.height, WORK_SIDE));
    bitmap.close();
    return photo;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The small copy that can be sent. Redrawing leaves out hidden details such as the location. */
export function smallCopy({ source, width, height }) {
  return redraw(source, width, height, SEND_SIDE).toDataURL("image/jpeg", 0.8).split(",")[1];
}

/** The photo's overall colour as an OKLCH hue and strength, used to tint the page. */
export function tintOf({ source }) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 16;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(source, 0, 0, 16, 16);
  const { data } = context.getImageData(0, 0, 16, 16);
  let a = 0, b = 0;
  for (let i = 0; i < data.length; i += 4) {
    const [red, green, blue] = [data[i], data[i + 1], data[i + 2]].map((value) => (value / 255) ** 2.2);
    const l = Math.cbrt(0.4122 * red + 0.5363 * green + 0.0514 * blue);
    const m = Math.cbrt(0.2119 * red + 0.6807 * green + 0.1074 * blue);
    const s = Math.cbrt(0.0883 * red + 0.2817 * green + 0.63 * blue);
    a += 1.978 * l - 2.4286 * m + 0.4506 * s;
    b += 0.0259 * l + 0.7828 * m - 0.8087 * s;
  }
  const pixels = data.length / 4;
  return {
    hue: Math.round((Math.atan2(b, a) * 180) / Math.PI + 360) % 360,
    strength: Math.min(0.032, Math.hypot(a, b) / pixels).toFixed(3),
  };
}
