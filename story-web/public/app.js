// Runs the page. Everything on screen follows from "now", and render() puts it there.
import { getPlan, getSuggestions } from "./api.js";
import { LIMITS } from "./limits.js";
import { openImage, openPhoto, smallCopy, tintOf } from "./photo.js";
import { saved } from "./saved.js";
import { canShare, copyText, shareStory } from "./share.js";
import { openSheet } from "./sheets.js";
import { createStage } from "./stage.js";
import { LOOKS } from "./story.js";

const $ = (id) => document.getElementById(id);
const CAPTIONS = ["captions"], SONGS = ["songs"], BOTH = ["captions", "songs"];
const PRIVACY_VERSION = "1"; // Change this when the privacy words change, and everyone is asked again.
const LOOK_FOR = { twist: "station", "other side": "bubble", confession: "hand", "to someone": "hand", short: "loud", quiet: "quiet", own: "station" };

// The start screen shows real answers for this photo.
const SAMPLE = {
  spot: { x: 540, y: 745 },
  captions: [
    { text: "Requested a spa day, not a hike", look: "station" },
    { text: "This is entirely your fault", look: "bubble" },
    { text: "Send help", look: "loud" },
    { text: "Hum rajai se bahar nahi aayenge", look: "hand" },
  ],
};

const blank = () => ({
  photo: null,
  small: "", // The copy that can be sent.
  fill: false,
  subject: null, // Where the main thing in the photo is.
  spot: null, // Where the person dragged the caption to.
  look: "", // The lettering the person chose. Empty means it follows the caption.
  sets: [], // Every answer so far: { captions, at, next, label, notes }.
  set: 0,
  seen: [],
  songs: [],
  song: null,
  running: null, // The question that is being answered: { stop, want }.
  problem: null, // { text, again }
  looksOpen: false,
  learned: false,
});
let now = blank();
let plan = "free";
let sample = null;
let sampleAt = 0;

const stage = createStage({
  frame: $("frame"), canvas: $("canvas"), handle: $("handle"), back: $("back"), next: $("next"),
  onStep: step,
  onEdit: edit,
  onMove(spot) {
    now.spot = spot;
    now.learned = true;
    render();
  },
});

const thisSet = () => now.sets[now.set];
const thisCaption = () => thisSet()?.captions[thisSet().at];

// --- Showing ---

const isBusy = (part) => Boolean(now.running?.want.includes(part));

function render() {
  const set = thisSet();
  const caption = isBusy("captions") ? null : thisCaption();
  document.body.dataset.view = !now.photo ? "start" : set || now.running ? "work" : "ready";
  document.body.classList.toggle("paid", plan === "paid");

  $("problem").hidden = !now.problem;
  $("problem-text").textContent = now.problem?.text ?? "";
  $("again").hidden = !now.problem?.again;
  if (now.photo) renderWork(set, caption);
  renderStory(caption);
}

function renderStory(caption) {
  if (now.photo) {
    const look = now.look || LOOK_FOR[caption?.angle] || "station";
    stage.show({ photo: now.photo, fill: now.fill, subject: now.subject, spot: now.spot, text: caption?.text ?? "", look, canEdit: true });
    $("canvas").setAttribute("aria-label", caption ? `Your story: ${caption.text}` : "Your photo");
  } else if (sample) {
    const { text, look } = SAMPLE.captions[sampleAt];
    stage.show({ photo: sample, fill: true, subject: null, spot: SAMPLE.spot, text, look, canEdit: false });
    $("canvas").setAttribute("aria-label", `A sample story. A pug in a blanket: ${text}`);
  }
}

function renderWork(set, caption) {
  const busy = isBusy("captions");
  $("segments").replaceChildren(...Array.from({ length: set?.captions.length ?? 5 }, (_, i) => {
    const bar = document.createElement("i");
    bar.className = !busy && i <= set?.at ? "on" : "";
    return bar;
  }));
  $("segments").classList.toggle("busy", busy);
  $("asked").textContent = !busy && set?.label ? `“${set.label}”` : "";
  $("thinking").hidden = !busy;
  $("say").textContent = caption ? `Caption ${set.at + 1} of ${set.captions.length}: ${caption.text}` : "";
  if (!tipTimer) $("tip").textContent = caption && !now.learned && set.captions.length > 1 ? "Tap for more. Drag to move." : "";

  $("asks").hidden = now.looksOpen;
  $("looks").hidden = !now.looksOpen;
  $("open-looks").setAttribute("aria-expanded", now.looksOpen);
  $("asks").replaceChildren(...askChips(set, busy));
  $("looks").replaceChildren(...lookChips());
  $("fill").setAttribute("aria-pressed", now.fill);
  $("fill").querySelector("use").setAttribute("href", now.fill ? "#i-fit" : "#i-fill");
  for (const id of ["open-looks", "open-edit", "copy", "share"]) $(id).disabled = !caption;
  $("song-name").textContent = now.song?.title ?? "Pick a song";
  $("song-list").replaceChildren(...songRows());
}

function chip(label, action, { icon, off, on, className } = {}) {
  const button = document.createElement("button");
  button.type = "button";
  if (icon) button.innerHTML = `<svg><use href="#${icon}"/></svg>`; // Only our own icon names.
  button.append(label);
  button.disabled = Boolean(off);
  if (on !== undefined) button.setAttribute("aria-pressed", on);
  if (className) button.className = className;
  button.addEventListener("click", action);
  return button;
}

function askChips(set, off) {
  const ask = (label) => chip(label, () => suggest({ message: label, want: CAPTIONS }), { off });
  const [first = [], second = []] = [set?.next.slice(0, 2), set?.next.slice(2)];
  const other = saved.get("language") === "hinglish" ? ["english", "In English"] : ["hinglish", "In Hinglish"];
  return [
    now.set > 0 && chip("Undo", undo, { icon: "i-undo", off }),
    ...first.map(ask),
    ...["Funnier", "Shorter", "Sweeter"].map(ask),
    chip(other[1], () => {
      setLanguage(other[0]);
      suggest({ message: "The same ideas in the new language", label: other[1], want: CAPTIONS });
    }, { off }),
    ...second.map(ask),
    chip("New ideas", newIdeas, { off }),
  ].filter(Boolean);
}

function lookChips() {
  const pick = (look) => () => {
    now.look = look;
    render();
  };
  return [
    chip("Match the words", pick(""), { on: !now.look }),
    ...Object.entries(LOOKS).map(([key, { name }]) => chip(name, pick(key), { on: now.look === key, className: `look-${key}` })),
  ];
}

let tipTimer = 0;
function tell(text) {
  clearTimeout(tipTimer);
  $("tip").textContent = text;
  tipTimer = setTimeout(() => {
    tipTimer = 0;
    render();
  }, 3500);
}

// --- Photo ---

async function usePhoto(file) {
  if (!file) return;
  for (const sheet of document.querySelectorAll("dialog[open]")) sheet.close("");
  try {
    const photo = await openPhoto(file);
    now.running?.stop.abort();
    now = Object.assign(blank(), { photo, small: smallCopy(photo), fill: photo.height / photo.width >= 1.25 });
    tintPage(photo);
    suggest();
  } catch (error) {
    console.error(error);
    now.problem = { text: "That file could not be opened as a photo. Try another one." };
  }
  render();
}

function tintPage(photo) {
  const { hue, strength } = tintOf(photo);
  document.documentElement.style.setProperty("--hue", hue);
  document.documentElement.style.setProperty("--tint", strength);
  document.querySelector("meta[name=theme-color]").content = getComputedStyle(document.body).backgroundColor;
}

for (const input of document.querySelectorAll("input[data-photo]")) {
  input.addEventListener("change", () => {
    usePhoto(input.files[0]);
    input.value = "";
  });
}
document.addEventListener("paste", ({ clipboardData }) => usePhoto(clipboardData?.files[0]));
document.addEventListener("dragover", (event) => event.preventDefault());
document.addEventListener("drop", (event) => {
  event.preventDefault();
  usePhoto(event.dataTransfer.files[0]);
});

// --- Asking ---

const agreement = () => `${plan}-${PRIVACY_VERSION}`;

/** Nothing is ever sent before this says yes. */
async function mayAsk() {
  if (saved.get("agreed") !== agreement()) {
    if (await openSheet($("privacy")) !== "yes") return false;
    saved.set("agreed", agreement());
  }
  return saved.get("code") ? true : askForCode();
}

async function askForCode(note = "The person who gave you this link has it.") {
  $("code-note").textContent = note;
  $("code").value = "";
  const code = await openSheet($("code-sheet")) === "yes" && $("code").value.trim();
  if (code) saved.set("code", code);
  return Boolean(code);
}

/** message is what the person wants. typed means they wrote it, so its facts are remembered for later. */
async function suggest({ message = "", typed = false, label = message, want = BOTH } = {}) {
  const { photo } = now;
  now.problem = null;
  if (!(await mayAsk()) || now.photo !== photo) return render();

  now.running?.stop.abort();
  const run = { stop: new AbortController(), want };
  now.running = run;
  now.looksOpen = false;
  showThinking(run);
  render();

  const notes = thisSet()?.notes ?? [];
  const again = () => suggest({ message, typed, label, want });
  try {
    const answer = await getSuggestions(saved.get("code"), {
      image: now.small,
      language: saved.get("language") || "english",
      want,
      messages: [...notes, message].filter(Boolean).slice(-LIMITS.messages),
      shown: now.seen.slice(-LIMITS.shown),
      current: message ? thisCaption()?.text ?? "" : "",
    }, run.stop.signal);
    if (now.running !== run) return;
    now.running = null;
    if (answer.songs) now.songs = answer.songs;
    if (answer.captions) {
      now.subject ??= answer.subject;
      now.seen.push(...answer.captions.map(({ text }) => text));
      now.sets = [...now.sets.slice(0, now.set + 1), {
        captions: answer.captions, at: 0, next: answer.next, label, notes: typed ? [...notes, message] : notes,
      }];
      now.set = now.sets.length - 1;
    }
  } catch (error) {
    if (now.running !== run) return; // Stopped, because something newer was asked.
    now.running = null;
    if (error.status === 401) {
      saved.forget(["code"]);
      if (await askForCode("That code was not right. Check it and try again.")) return again();
    }
    now.problem = { text: error.message, again };
  }
  render();
}

const newIdeas = () => suggest({ message: now.sets.length ? "Completely new ideas" : "", label: "New ideas", want: CAPTIONS });

function showThinking(run) {
  const steps = [[0, "Looking at your photo"], [5000, "Finding better words"], [11000, "Google is slow today"]];
  for (const [after, text] of steps) {
    setTimeout(() => { if (now.running === run) $("thinking-text").textContent = text; }, after);
  }
}

for (const [form, field, want] of [["ask", "ask-text", BOTH], ["song-ask", "song-text", SONGS]]) {
  $(form).addEventListener("submit", (event) => {
    event.preventDefault();
    const message = $(field).value.trim();
    if (!message) return $(field).focus();
    $(field).value = "";
    $(field).blur(); // Closes the keyboard, so the story can be seen.
    suggest({ message, typed: true, want });
  });
}
$("again").addEventListener("click", () => now.problem?.again());
$("get").addEventListener("click", () => suggest());

// --- Going through captions, and changing them ---

function step(by) {
  const set = thisSet();
  if (!set || isBusy("captions")) return;
  now.learned = true;
  if (set.captions[set.at + by]) set.at += by;
  else if (now.sets[now.set + by]) {
    now.set += by;
    thisSet().at = by > 0 ? 0 : thisSet().captions.length - 1;
  } else if (by > 0) return newIdeas();
  render();
}

function undo() {
  now.set -= 1;
  render();
}

document.addEventListener("keydown", ({ key, target }) => {
  if (target.closest("input, textarea, dialog")) return;
  if (key === "ArrowRight") step(1);
  if (key === "ArrowLeft") step(-1);
});

/** Changes the caption on screen, or starts one by hand when there is none yet. */
async function edit() {
  const caption = thisCaption();
  $("edit-text").value = caption?.text ?? "";
  const done = openSheet($("edit-sheet"));
  $("edit-text").focus();
  if (await done !== "yes") return;
  const text = $("edit-text").value.replace(/\s+/g, " ").trim();
  if (!text) return;
  if (caption) caption.text = text;
  else now.sets = [{ captions: [{ text, angle: "own" }], at: 0, next: [], label: "", notes: [] }];
  now.problem = null;
  render();
}
$("own").addEventListener("click", edit);
$("open-edit").addEventListener("click", edit);
$("edit-text").addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.isComposing) return;
  event.preventDefault();
  $("edit-sheet").close("yes");
});

$("open-looks").addEventListener("click", () => {
  now.looksOpen = !now.looksOpen;
  render();
});
$("fill").addEventListener("click", () => {
  now.fill = !now.fill;
  render();
});
$("copy").addEventListener("click", async () => {
  try {
    await copyText(thisCaption().text);
    tell("Caption copied");
  } catch {
    tell("Copying is not allowed here");
  }
});

// --- Songs ---

function note(text) {
  const row = document.createElement("li");
  row.className = "note";
  row.textContent = text;
  return row;
}

function songRows() {
  if (isBusy("songs")) return [note("Finding songs…")];
  if (now.problem) return [note(now.problem.text), ...now.songs.map(songRow)];
  return now.songs.length ? now.songs.map(songRow) : [note("No songs yet. Ask for some below.")];
}

function songRow(song) {
  const row = document.createElement("li");
  const words = document.createElement("div");
  const title = document.createElement("strong");
  const artist = document.createElement("span");
  const why = document.createElement("small");
  title.textContent = song.title;
  artist.textContent = song.artist;
  why.textContent = song.why;
  words.append(title, artist, why);
  const chosen = now.song === song;
  row.classList.toggle("chosen", chosen);
  row.append(words, ...(song.link ? [listenLink(song)] : []), chip(chosen ? "Copied" : "Use", () => useSong(song), { on: chosen }));
  return row;
}

function listenLink({ title, link }) {
  const listen = document.createElement("a");
  Object.assign(listen, { href: link, target: "_blank", rel: "noopener", textContent: "Listen" });
  listen.setAttribute("aria-label", `Listen to ${title} in Apple Music`);
  return listen;
}

async function useSong(song) {
  now.song = song;
  await copyText(`${song.title} ${song.artist}`).catch(() => {}); // The name can still be typed by hand.
  render();
}
$("open-songs").addEventListener("click", () => {
  render();
  openSheet($("songs-sheet"));
});

// --- Sharing ---

$("share").addEventListener("click", async () => {
  try {
    const file = await stage.getFile();
    const result = await shareStory(file);
    if (result === "shared" && now.song) tell(`In Instagram: stickers, Music, then paste “${now.song.title}”`);
    if (result === "saved") tell("Saved to your downloads");
    if (result !== "hold") return;
    $("save-image").src = URL.createObjectURL(file);
    await openSheet($("save-sheet"));
    URL.revokeObjectURL($("save-image").src);
  } catch (error) {
    console.error(error);
    tell("That did not work. Please try again.");
  }
});
$("share-text").textContent = canShare || matchMedia("(pointer: coarse)").matches ? "Share story" : "Download story";

// --- Privacy and language ---

for (const button of document.querySelectorAll("[data-open=privacy]")) {
  button.addEventListener("click", async () => {
    if (await openSheet($("privacy")) === "yes") saved.set("agreed", agreement());
  });
}
$("forget").addEventListener("click", () => {
  saved.forget();
  location.replace("/");
});

function setLanguage(language) {
  saved.set("language", language);
  for (const input of document.querySelectorAll("input[name=language]")) input.checked = input.value === language;
}
$("language").addEventListener("change", ({ target }) => setLanguage(target.value));
if (saved.get("language")) setLanguage(saved.get("language"));

// --- Start ---

// A link can bring the access code along: …/#code=abc. It is saved, then taken out of the address.
const linkCode = new URLSearchParams(location.hash.slice(1)).get("code");
if (linkCode) {
  saved.set("code", linkCode);
  history.replaceState(null, "", "/");
}

// Keeps the page above the keyboard, which covers part of the screen on iPhones.
function fitScreen() {
  if (visualViewport.scale > 1.01) return; // Zoomed in by the person.
  document.documentElement.style.setProperty("--screen", `${visualViewport.height}px`);
  document.documentElement.style.setProperty("--screen-top", `${visualViewport.offsetTop}px`);
}
visualViewport.addEventListener("resize", fitScreen);
visualViewport.addEventListener("scroll", fitScreen);
fitScreen();

plan = await getPlan();
render();
sample = await openImage("/sample.jpg").catch(() => null);
render();
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  setInterval(() => {
    if (now.photo || document.hidden || document.querySelector("dialog[open]")) return;
    sampleAt = (sampleAt + 1) % SAMPLE.captions.length;
    render();
  }, 3400);
}
