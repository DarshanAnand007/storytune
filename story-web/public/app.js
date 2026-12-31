// Runs the page. Everything on screen follows from "now", and render() puts it there.
import { getPlan, getSuggestions } from "./api.js";
import { makeDraggable } from "./drag.js";
import { createFeed } from "./feed.js";
import { LIMITS } from "./limits.js";
import { openImage, openPhoto, smallCopy, tintOf } from "./photo.js";
import { saved } from "./saved.js";
import { canShare, copyText, shareStory } from "./share.js";
import { openSheet } from "./sheets.js";
import { chosenIn, createSongRow, nameOf, newList, songItem } from "./songs.js";
import { clamp, HEIGHT, LOOKS, makeBackdrop, storyFile, WIDTH } from "./story.js";

const $ = (id) => document.getElementById(id);
const PRIVACY_VERSION = "1"; // Change this when the privacy words change, and everyone is asked again.
const LOOK_FOR = { twist: "bold", "other side": "chat", confession: "hand", "to someone": "serif", short: "loud", quiet: "serif" };
const KINDS = {
  Hindi: "Only Hindi songs", English: "Only English songs", "90s": "Only songs from the 1990s",
  Chill: "Only calm, slow songs", Party: "Only songs to dance to",
};

const newCaption = (text, look, spot = null) => ({ text, look, spot, given: text });
const blank = () => ({
  photo: null,
  small: "", // The copy that can be sent.
  fill: false,
  subject: null, // Where the main thing in the photo is.
  backdrop: null, // The photo as a story, without words.
  floor: undefined, // How far down captions may go, so the controls never cover them.
  captions: [], // { text, look, spot, given }. spot is null until the person moves it.
  at: 0, // The caption on screen. One more than there are means the last slide.
  notes: [], // What the person told us about the photo.
  ideas: [], // Directions that fit this photo.
  asking: null, // The question for captions that is being answered: { stop, text }.
  problem: null, // { text, again }
  editing: false,
  lists: [newList("For you")], // One for each kind of songs.
  list: 0,
  leave: new AbortController(), // Stops everything when another photo comes.
});
let now = blank();
let plan = "free";
let swiped = false;
const isTouch = matchMedia("(pointer: coarse)").matches;

// The start screen shows real answers for this photo. The first one comes back at the end, so it can go round.
const SAMPLE = [
  ["You said a short ride", "chat"], ["Offline", "loud"], ["Boss ko bolna network nahi tha", "hand"],
  ["Weekend plan, they said", "serif"], ["You said a short ride", "chat"],
].map(([text, look]) => newCaption(text, look, { x: WIDTH / 2, y: 450 })); // In the sky, above the motorbike.
let sample = null;

const thisList = () => now.lists[now.list];
const feed = createFeed($("feed"), $("tail"), { onMiddle: onCaption, onTap, onDrawn: prepareFile });
const songRow = createSongRow($("tunes"), {
  onMiddle(number) {
    if (number === thisList().at) return;
    thisList().at = number;
    renderSongList();
  },
  onTap(number) {
    const list = thisList();
    if (number === list.songs.length) askSongs(list);
    else if (number === list.at) openSongs();
    else songRow.go(number);
  },
});
makeDraggable($("story"), feed, {
  isOn: () => now.editing,
  onMove(spot) {
    now.captions[now.at].spot = spot;
    render();
  },
});

// --- Showing ---

function render() {
  const { photo, captions, at, asking, editing, backdrop } = now;
  const caption = captions[at];
  document.body.dataset.view = !photo ? "start" : editing ? "edit" : captions.length || asking || thisList().songs.length ? "work" : "ready";
  document.body.classList.toggle("paid", plan === "paid");
  for (const id of ["open-edit", "share", "copy"]) $(id).disabled = !caption;
  $("fill").setAttribute("aria-pressed", now.fill);
  $("previous").disabled = at === 0;
  $("next").disabled = at === captions.length;
  renderTail();
  renderChips();
  place();
  if (photo) feed.show({ backdrop, captions, floor: now.floor });
  else if (sample) feed.show({ backdrop: sample, captions: SAMPLE, endless: true });
}

/** The slide after the last caption. */
function renderTail() {
  const { asking, problem, captions } = now;
  $("tail-text").textContent = asking?.text ?? problem?.text ?? (captions.length ? "Want more?" : "Nothing was sent. This photo is only on your phone.");
  $("tail-text").classList.toggle("shine", Boolean(asking));
  $("tail-go").hidden = Boolean(asking);
  $("tail-go").textContent = problem ? "Try again" : captions.length ? "More ideas" : "Get captions";
  $("own").hidden = Boolean(asking) || captions.length > 0;
}

function chip(label, action, { on, className = "" } = {}) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.className = className;
  if (on !== undefined) button.setAttribute("aria-pressed", on);
  button.addEventListener("click", action);
  return button;
}

function renderChips() {
  const change = (label) => chip(label, () => askCaptions({ message: label }));
  const other = saved.get("language") === "hinglish" ? "english" : "hinglish";
  $("changes").replaceChildren(
    ...["Funnier", "Shorter", "Sweeter"].map(change),
    chip(other === "english" ? "In English" : "In Hinglish", () => setLanguage(other)),
    ...now.ideas.map(change),
  );
  $("looks").replaceChildren(...Object.entries(LOOKS).map(([look, { name }]) => chip(name, () => {
    now.captions[now.at].look = look;
    render();
  }, { on: now.captions[now.at]?.look === look, className: `look-${look}` })));
}

/** Puts the story where the controls leave room for it. */
function place() {
  const { view } = document.body.dataset;
  const { offsetWidth, offsetHeight } = $("story");
  const isBeside = $("tray").offsetLeft >= offsetWidth; // Phones on their side.
  const free = view === "ready" || isBeside ? $("app").offsetHeight : $("tray").offsetTop;
  const isKeyboardOpen = visualViewport.height < innerHeight * 0.8;
  document.body.classList.toggle("typing", isKeyboardOpen);
  let y = 0, scale = 1;
  if (isBeside) now.floor = HEIGHT;
  else if (view === "edit" || isKeyboardOpen) { // All of it is visible. With the keyboard open, it stays close to the words.
    const top = $("bar").offsetHeight + 10;
    const room = free - top - 16;
    scale = clamp(room / offsetHeight, isKeyboardOpen ? 0.6 : 0, 1);
    const height = offsetHeight * scale;
    const words = ((feed.current()?.spot.y ?? HEIGHT / 2) / HEIGHT) * height;
    y = top + (height <= room ? (room - height) / 2 : clamp(room / 2 - words, room - height, 0));
  } else if (now.photo) {
    const size = WIDTH / offsetWidth;
    // Wide photos have empty room at the top. On phones the story moves up into it, to show more of its lower part.
    if (offsetWidth > innerWidth - 2) y = -clamp(1610 / size - free, 0, Math.max(0, now.backdrop.photo.top / size - 64));
    if (view === "work" && !$("ask").contains(document.activeElement)) now.floor = Math.round((free - y) * size) - 30;
  }
  $("app").style.setProperty("--y", `${y}px`);
  $("app").style.setProperty("--scale", scale);
  $("app").style.setProperty("--free", `${free}px`);
}

let tipTimer = 0;
function tell(text, seconds = 3.5) {
  clearTimeout(tipTimer);
  $("tip").textContent = text;
  tipTimer = setTimeout(() => { $("tip").textContent = ""; }, seconds * 1000);
}

// --- Photo ---

async function usePhoto(file) {
  if (!file) return;
  for (const sheet of document.querySelectorAll("dialog[open]")) sheet.close("");
  let photo;
  try {
    photo = await openPhoto(file);
  } catch (error) {
    console.error(error);
    return tell("That file could not be opened as a photo. Try another one.", 6);
  }
  now.leave.abort();
  now.asking?.stop.abort();
  now = Object.assign(blank(), { photo, small: smallCopy(photo), fill: photo.height / photo.width >= 1.25 });
  const { hue, strength } = tintOf(photo);
  document.documentElement.style.setProperty("--hue", hue);
  document.documentElement.style.setProperty("--tint", strength);
  showPhoto();
  feed.go(0, { jump: true });
  showSongs();
  render();
  if (await mayAsk() && now.photo === photo) {
    askCaptions();
    askSongs(thisList());
  }
}

/** Fades the new picture in over the old one. */
function showPhoto() {
  if (now.photo) now.backdrop = makeBackdrop(now.photo, now);
  const { canvas, tiny } = now.backdrop ?? sample;
  const old = [...$("photo").children];
  canvas.addEventListener("animationend", () => old.forEach((picture) => picture.remove()), { once: true });
  $("photo").append(canvas);
  $("photo").setAttribute("aria-label", now.photo ? "Your photo" : "A sample story: a motorbike on a mountain road in Spiti");
  $("glow").getContext("2d").drawImage(tiny, 0, 0);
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
const hasAgreed = () => saved.get("agreed") === agreement() && Boolean(saved.get("code"));

/** Nothing is ever sent before this says yes. */
async function mayAsk() {
  if (saved.get("agreed") !== agreement()) {
    if (await openSheet($("privacy")) !== "yes") return false;
    saved.set("agreed", agreement());
  }
  return saved.get("code") ? true : askForCode("The person who gave you this link has it.");
}

let codeQuestion = null; // Two answers can say the code is wrong, but it is asked for once.
function askForCode(note) {
  codeQuestion ??= (async () => {
    $("code-note").textContent = note;
    $("code").value = "";
    const code = await openSheet($("code-sheet")) === "yes" && $("code").value.trim();
    if (code) saved.set("code", code);
    codeQuestion = null;
    return Boolean(code);
  })();
  return codeQuestion;
}

async function ask(question, signal) {
  const code = saved.get("code");
  try {
    return await getSuggestions(code, { image: now.small, language: saved.get("language") || "english", ...question }, signal);
  } catch (error) {
    if (error.status !== 401) throw error;
    const isNew = saved.get("code") !== code;
    if (!isNew && !(await askForCode("That code was not right. Check it and try again."))) throw error;
    return ask(question, signal);
  }
}

const newest = (texts, count) => texts.filter(Boolean).slice(-count);

/** message is what the person wants. typed means they wrote it, so its facts are remembered for later. */
async function askCaptions({ message = "", typed = false, label = message, stay = false } = {}) {
  const story = now;
  document.activeElement?.blur(); // Closes the keyboard, so the story can be seen.
  if (!(await mayAsk()) || story !== now) return;
  story.asking?.stop.abort();
  const first = story.captions.length;
  const run = { stop: new AbortController(), text: label ? `${label}…` : first ? "More ideas…" : "Looking at your photo…" };
  const onScreen = story.captions[Math.min(story.at, first - 1)];
  Object.assign(story, { asking: run, problem: null });
  for (const [after, text] of [[5000, "Finding better words…"], [11_000, "Google is slow today…"]]) {
    setTimeout(() => {
      run.text = text;
      if (now.asking === run) renderTail();
    }, after);
  }
  render();
  if (!stay) feed.go(first);
  try {
    const answer = await ask({
      want: ["captions"],
      messages: newest([...story.notes, message], LIMITS.messages),
      shown: newest(story.captions.map(({ given }) => given), LIMITS.shown),
      current: message ? onScreen?.text ?? "" : "",
    }, run.stop.signal);
    if (story.asking !== run || story !== now) return;
    story.captions.push(...answer.captions.map(({ text, angle }) => newCaption(text, LOOK_FOR[angle])));
    story.ideas = answer.next;
    if (typed) story.notes.push(message);
    if (!story.subject) {
      story.subject = answer.subject;
      if (story.fill) showPhoto(); // Now the main thing can be kept in view.
      else story.backdrop.subject = makeBackdrop(story.photo, story).subject;
    }
    $("say").textContent = `${answer.captions.length} new captions.`;
    if (!swiped) tell(isTouch ? "Swipe up for more captions" : "Scroll for more captions", 5);
  } catch (error) {
    if (story.asking !== run || story !== now) return; // Something newer was asked.
    story.problem = { text: error.message, again: () => askCaptions({ message, typed, label, stay }) };
    $("say").textContent = error.message;
  }
  story.asking = null;
  render();
  if (!stay && story.at !== first) feed.go(first);
}
const moreCaptions = (stay) => askCaptions({ message: now.captions.length ? "Completely new ideas" : "", label: "", stay });

async function askSongs(list) {
  const story = now;
  if (list.busy || !(await mayAsk()) || story !== now || list.busy) return;
  Object.assign(list, { busy: true, problem: "" });
  showSongs();
  try {
    const { songs } = await ask({
      want: ["songs"],
      messages: newest([...story.notes, list.wish], LIMITS.messages),
      heard: newest(list.songs.map(({ title, artist }) => `${title} by ${artist}`), LIMITS.heard),
    }, story.leave.signal);
    list.songs.push(...songs);
    if (!songs.length) list.problem = "No other songs came back. Try another kind.";
  } catch (error) {
    list.problem = error.message;
  }
  list.busy = false;
  if (story === now) showSongs();
}

$("ask-text").addEventListener("focus", () => tell(""));
const isAboutSongs = (text) => /\b(songs?|music|singers?|tracks?|gaan[aeo]|gane)\b/i.test(text);
for (const [form, field] of [["ask", "ask-text"], ["song-ask", "song-text"]]) {
  // A tap on a chip must not close the keyboard first, because that would move the chip away.
  $(form).addEventListener("mousedown", (event) => { if (event.target !== $(field)) event.preventDefault(); });
  $(form).addEventListener("submit", (event) => {
    event.preventDefault();
    const message = $(field).value.trim();
    if (!message) return;
    $(field).value = "";
    $(field).blur();
    if (form === "ask" && !isAboutSongs(message)) askCaptions({ message, typed: true, label: `“${message}”` });
    else openList(message, message);
  });
}
$("tail-go").addEventListener("click", () => {
  if (now.problem) now.problem.again();
  else moreCaptions();
  if (!thisList().songs.length) askSongs(thisList());
});

// --- Going through the captions ---

function onCaption(at) {
  if (!now.photo) return;
  now.at = at;
  if (at > 0 && !swiped) {
    swiped = true;
    tell("");
  }
  render();
  prepareFile();
  // New ideas are fetched while the last caption is being read.
  if (at > 0 && at >= now.captions.length - 1 && !now.asking && !now.problem && hasAgreed()) moreCaptions(true);
}
$("previous").addEventListener("click", () => feed.step(-1));
$("next").addEventListener("click", () => feed.step(1));
document.addEventListener("keydown", (event) => {
  if (!now.photo || event.composedPath()[0].closest?.("input, textarea, dialog")) return;
  if (now.editing) {
    if (event.key === "Escape") finishEdit();
    return;
  }
  const to = { ArrowLeft: -1, ArrowRight: 1 }[event.key], by = { ArrowUp: -1, ArrowDown: 1 }[event.key];
  if (!to && !by) return;
  event.preventDefault();
  if (by) feed.step(by);
  else songRow.go(clamp(thisList().at + to, 0, thisList().songs.length));
});

// --- Changing a caption ---

function onTap() {
  if (!now.photo) return;
  if (now.editing) $("edit-text").focus();
  else startEdit();
}
function startEdit() {
  now.editing = true;
  tell("");
  $("edit-text").value = now.captions[now.at].text;
  render();
  feed.current()?.words.focus({ preventScroll: true });
}
function finishEdit() {
  const caption = now.captions[now.at];
  caption.text = caption.text.replace(/\s+/g, " ").trim() || caption.given; // Emptied by accident: the old words come back.
  if (!caption.text) now.captions.splice(now.at, 1);
  now.editing = false;
  $("edit-text").blur();
  render();
  feed.current()?.words.focus({ preventScroll: true });
}
$("open-edit").addEventListener("click", startEdit);
$("done").addEventListener("click", finishEdit);
$("own").addEventListener("click", () => {
  now.problem = null;
  now.captions = [newCaption("", "bold")];
  now.at = 0;
  startEdit();
  $("edit-text").focus();
});
$("edit-text").addEventListener("input", ({ target }) => {
  now.captions[now.at].text = target.value;
  render();
});
$("edit-text").addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.isComposing) return;
  event.preventDefault();
  finishEdit();
});

// --- Songs ---

const openSongs = () => openSheet($("songs-sheet"));
$("all-songs").addEventListener("click", openSongs);

function showSongs() {
  songRow.show(thisList());
  renderSongList();
}

function renderSongList() {
  const list = thisList();
  $("song-list").replaceChildren(...list.songs.map((song, i) => songItem(song, song === chosenIn(list), () => {
    list.at = i;
    $("songs-sheet").close();
    songRow.go(i);
    copySong();
  })));
  $("song-note").textContent = list.busy ? "Finding songs…" : list.problem;
  $("song-note").classList.toggle("shine", list.busy);
  $("more-songs").hidden = list.busy;
  $("more-songs").textContent = list.songs.length ? "Load more" : "Find songs";
  const names = [...new Set([...now.lists.map(({ name }) => name), ...Object.keys(KINDS)])];
  $("kinds").replaceChildren(...names.map((name) => chip(name, () => openList(name, KINDS[name]), { on: name === list.name })));
}

function openList(name, wish) {
  let number = now.lists.findIndex((list) => list.name === name);
  if (number < 0) number = now.lists.push(newList(name, wish)) - 1;
  now.list = number;
  showSongs();
  if (!thisList().songs.length) askSongs(thisList());
}
$("more-songs").addEventListener("click", () => askSongs(thisList()));

/** Instagram has no way to pass on a song, so its name is copied to be pasted there. */
function copySong() {
  const song = chosenIn(thisList());
  if (!song) return;
  copyText(nameOf(song)).then(
    () => tell(`“${song.title}” is copied. In Instagram, tap stickers, then Music, and paste it.`, 9),
    () => tell(`In Instagram, tap stickers, then Music, and look for “${song.title}”.`, 9),
  );
}

// --- Sharing ---

let file = null, fileTimer = 0;
/** Makes the picture ahead of time, because iPhones only allow sharing right after a tap. */
function prepareFile() {
  file = null;
  clearTimeout(fileTimer);
  fileTimer = setTimeout(getFile, 400);
}
function getFile() {
  clearTimeout(fileTimer);
  const words = now.photo && feed.current();
  if (words) file ??= storyFile(now.backdrop, words.block, words.spot);
  return file;
}
$("share").addEventListener("click", async () => {
  copySong();
  try {
    const picture = await getFile();
    if (await shareStory(picture) !== "hold") return;
    $("save-image").src = URL.createObjectURL(picture);
    await openSheet($("save-sheet"));
    URL.revokeObjectURL($("save-image").src);
  } catch (error) {
    console.error(error);
    prepareFile();
    tell("That did not work. Please try again.");
  }
});
$("share-text").textContent = canShare || isTouch ? "Share" : "Save";

// --- More: language, copying, filling, privacy ---

$("open-more").addEventListener("click", () => openSheet($("more-sheet")));
$("copy").addEventListener("click", () => {
  $("more-sheet").close();
  copyText(now.captions[now.at].text).then(() => tell("Caption copied"), () => tell("Copying is not allowed here"));
});
$("fill").addEventListener("click", () => {
  $("more-sheet").close();
  now.fill = !now.fill;
  showPhoto();
  render();
});
for (const button of document.querySelectorAll("[data-open=privacy]")) {
  button.addEventListener("click", async () => {
    $("more-sheet").close();
    if (await openSheet($("privacy")) === "yes") saved.set("agreed", agreement());
  });
}
$("forget").addEventListener("click", () => {
  saved.forget();
  location.replace("/");
});

function showLanguage() {
  const language = saved.get("language") || "english";
  for (const input of document.querySelectorAll(".switch input")) input.checked = input.value === language;
}
function setLanguage(language) {
  saved.set("language", language);
  showLanguage();
  $("more-sheet").close();
  if (now.captions.length) askCaptions({ message: "The same ideas in the new language", label: language === "english" ? "In English" : "In Hinglish" });
}
for (const field of document.querySelectorAll(".switch")) field.addEventListener("change", ({ target }) => setLanguage(target.value));
showLanguage();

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
const watcher = new ResizeObserver(render);
for (const id of ["tray", "app"]) watcher.observe($(id));

plan = await getPlan();
render();
const samplePhoto = await openImage("/sample.jpg").catch(() => null);
if (samplePhoto) {
  sample = makeBackdrop(samplePhoto, { fill: true, subject: null });
  if (!now.photo) showPhoto();
  render();
}
setInterval(() => {
  if (now.photo || !sample || document.hidden || document.querySelector("dialog[open]")) return;
  if (feed.at === SAMPLE.length - 1) feed.go(0, { jump: true });
  feed.go(feed.at + 1);
}, 3200);
