import { askGemini } from "./gemini.js";

const $ = (id) => document.getElementById(id);
const canvas = $("photo");
const ctx = canvas.getContext("2d");

const MAX_SIDE = 1600;
const MIN_CROP = 30;
const SEND_SIDE = 1024;
let original = null; // Full photo, kept so a crop can be undone.
let current = null; // What the canvas shows and what the model receives.
let dragStart = null;
let busy = false;

const setStatus = (text) => { $("status").textContent = text; };

function show(bitmap) {
  current = bitmap;
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  canvas.hidden = false;
  $("reset").hidden = current === original;
  $("results").hidden = true;
  $("go").disabled = busy;
}

// --- iPhone photos (HEIC), which Chrome cannot open by itself ---

async function isHeic(blob) {
  const head = new TextDecoder("latin1").decode(await blob.slice(4, 12).arrayBuffer());
  return /^ftyp(heic|heix|heim|heis|hevc|hevx|mif1|msf1)$/.test(head);
}

let heicReader = null;
function loadHeicReader() {
  heicReader ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "vendor/libheif-bundle.js";
    script.onload = () => resolve(self.libheif());
    script.onerror = () => reject(new Error("HEIC reader did not load"));
    document.head.append(script);
  });
  return heicReader;
}

async function decodeHeic(blob) {
  const reader = await loadHeicReader();
  const [image] = new reader.HeifDecoder().decode(new Uint8Array(await blob.arrayBuffer()));
  if (!image) throw new Error("No image in HEIC file");
  try {
    const pixels = new ImageData(image.get_width(), image.get_height());
    await new Promise((resolve, reject) => {
      image.display(pixels, (done) => (done ? resolve() : reject(new Error("HEIC decoding failed"))));
    });
    return await createImageBitmap(pixels);
  } finally {
    image.free();
  }
}

async function loadPhoto(blob) {
  if (busy) return;
  try {
    if (await isHeic(blob)) {
      setStatus("Opening iPhone photo…");
      original = await decodeHeic(blob);
    } else {
      original = await createImageBitmap(blob);
    }
    show(original);
    $("hint").textContent = "Drag on the picture to select only the photo.";
    setStatus("");
  } catch (error) {
    console.error(error);
    setStatus("That file could not be opened as a photo.");
  }
}

// --- Ways to add a photo ---

// Some systems give HEIC files no type, so the name is checked too.
const isPhoto = (file) => file.type.startsWith("image/") || /\.hei[cf]$/i.test(file.name);

async function useCapture(capture) {
  if (!capture) return;
  if (capture.error) return setStatus(capture.error);
  await loadPhoto(await (await fetch(capture.dataUrl)).blob());
}

chrome.storage.session.get("capture").then(({ capture }) => useCapture(capture));
chrome.storage.session.onChanged.addListener(({ capture }) => useCapture(capture?.newValue));

$("file").addEventListener("change", (event) => {
  const [file] = event.target.files;
  if (file) loadPhoto(file);
  event.target.value = "";
});

document.addEventListener("paste", (event) => {
  const file = [...event.clipboardData.files].find(isPhoto);
  if (file) loadPhoto(file);
});

document.addEventListener("dragover", (event) => event.preventDefault());
document.addEventListener("drop", (event) => {
  event.preventDefault();
  const file = [...event.dataTransfer.files].find(isPhoto);
  if (file) loadPhoto(file);
});

// --- Cropping ---

function pointOnCanvas(event) {
  const box = canvas.getBoundingClientRect();
  const clamp = (value, max) => Math.max(0, Math.min(max, value));
  return {
    x: clamp(((event.clientX - box.left) / box.width) * canvas.width, canvas.width),
    y: clamp(((event.clientY - box.top) / box.height) * canvas.height, canvas.height),
  };
}

function selection(a, b) {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x),
    h: Math.abs(a.y - b.y),
  };
}

function redraw() {
  ctx.drawImage(current, 0, 0, canvas.width, canvas.height);
}

canvas.addEventListener("pointerdown", (event) => {
  if (busy) return;
  dragStart = pointOnCanvas(event);
  canvas.setPointerCapture(event.pointerId);
});

canvas.addEventListener("pointermove", (event) => {
  if (!dragStart) return;
  const { x, y, w, h } = selection(dragStart, pointOnCanvas(event));
  redraw();
  ctx.fillStyle = "rgb(0 0 0 / 50%)";
  ctx.beginPath();
  ctx.rect(0, 0, canvas.width, canvas.height);
  ctx.rect(x, y, w, h);
  ctx.fill("evenodd");
});

canvas.addEventListener("pointerup", async (event) => {
  if (!dragStart) return;
  const { x, y, w, h } = selection(dragStart, pointOnCanvas(event));
  dragStart = null;
  redraw();
  if (w < MIN_CROP || h < MIN_CROP) return;
  const scale = current.width / canvas.width;
  show(await createImageBitmap(
    current,
    Math.round(x * scale),
    Math.round(y * scale),
    Math.round(w * scale),
    Math.round(h * scale),
  ));
});

canvas.addEventListener("pointercancel", () => {
  dragStart = null;
  redraw();
});

$("reset").addEventListener("click", () => { if (!busy) show(original); });

// --- Suggestions ---

function captionItem(text) {
  const item = document.createElement("li");
  const label = document.createElement("span");
  const button = document.createElement("button");
  label.textContent = text;
  button.type = "button";
  button.textContent = "Copy";
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = "Copied";
    } catch {
      button.textContent = "Failed";
    }
    setTimeout(() => { button.textContent = "Copy"; }, 1500);
  });
  item.append(label, button);
  return item;
}

function songItem({ title, artist }) {
  const item = document.createElement("li");
  const label = document.createElement("span");
  const link = document.createElement("a");
  label.textContent = `${title} – ${artist}`;
  link.textContent = "Search";
  link.href = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${title} ${artist}`)}`;
  link.target = "_blank";
  link.rel = "noreferrer";
  item.append(label, link);
  return item;
}

async function photoAsBase64() {
  // Drawing on a new canvas shrinks the photo and leaves out hidden details such as location.
  const scale = Math.min(1, SEND_SIDE / Math.max(canvas.width, canvas.height));
  const small = new OffscreenCanvas(Math.round(canvas.width * scale), Math.round(canvas.height * scale));
  small.getContext("2d").drawImage(canvas, 0, 0, small.width, small.height);
  const blob = await small.convertToBlob({ type: "image/jpeg", quality: 0.8 });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 32768) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  }
  return btoa(binary);
}

$("go").addEventListener("click", async () => {
  if (!current || busy) return;
  const { geminiKey } = await chrome.storage.local.get("geminiKey");
  if (!geminiKey) {
    $("settings").open = true;
    $("key").focus();
    setStatus("Add your Gemini API key first.");
    return;
  }

  busy = true;
  $("go").disabled = true;
  $("results").hidden = true;
  const started = Date.now();
  const showTime = () => setStatus(`Asking Gemini… ${Math.round((Date.now() - started) / 1000)}s`);
  showTime();
  const timer = setInterval(showTime, 1000);
  let message = "";

  try {
    const { details, mood, captions, songs } = await askGemini(
      geminiKey,
      await photoAsBase64(),
      { style: $("style").value, language: $("language").value, request: $("request").value },
    );
    $("summary").textContent = `Sees: ${details.join(", ")}. Mood: ${mood}.`;
    $("captions").replaceChildren(...captions.map(captionItem));
    $("songs").replaceChildren(...songs.map(songItem));
    $("results").hidden = false;
  } catch (error) {
    console.error(error);
    message = error.message || "Something went wrong. Please try again.";
  } finally {
    clearInterval(timer);
    setStatus(message);
    busy = false;
    $("go").disabled = false;
  }
});

// --- API key, saved only in this Chrome profile ---

async function showKeyState() {
  const { geminiKey } = await chrome.storage.local.get("geminiKey");
  $("key-state").textContent = geminiKey ? "Key saved" : "No key saved";
  $("remove-key").hidden = !geminiKey;
  $("settings").open = !geminiKey;
}

$("key-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const geminiKey = $("key").value.trim();
  if (!geminiKey) return;
  await chrome.storage.local.set({ geminiKey });
  $("key").value = "";
  setStatus("");
  showKeyState();
});

$("remove-key").addEventListener("click", async () => {
  await chrome.storage.local.remove("geminiKey");
  showKeyState();
});

showKeyState();
