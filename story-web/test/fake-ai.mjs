// Stands in for Google and Apple in the tests, so nothing leaves this computer.
export const ANSWER = {
  sees: ["pug", "blanket", "muddy path"],
  moment: "The walk was a mistake.",
  box_2d: [90, 330, 940, 780],
  captions: [
    { angle: "twist", text: "Asked for fresh air, got frozen" },
    { angle: "other side", text: "This is entirely your fault" },
    { angle: "confession", text: "I carried the blanket the whole way" },
    { angle: "to someone", text: "Bring hot tea when you come" },
    { angle: "short", text: "Send help" },
    { angle: "quiet", text: "Cold mud on the hem" },
  ],
  songs: [
    { title: "Iktara", artist: "Kavita Seth", why: "slow and warm, like the blanket", part: "chorus" },
    { title: "Kabira", artist: "Tochi Raina", why: "made for wandering outside", part: "verse" },
    { title: "Banana Pancakes", artist: "Jack Johnson", why: "a lazy day indoors", part: "intro" },
    { title: "Made Up Song", artist: "Nobody Real", why: "does not exist", part: "chorus" },
    { title: "Phir Le Aya Dil", artist: "Rekha Bhardwaj", why: "soft and a little sad", part: "chorus" },
    { title: "Riptide", artist: "Vance Joy", why: "light steps on a path", part: "intro" },
    { title: "Ilahi", artist: "Mohit Chauhan", why: "for getting out of the house", part: "chorus" },
    { title: "Bloom", artist: "The Paper Kites", why: "quiet, like cold air", part: "instrumental" },
    { title: "Kun Faya Kun", artist: "Javed Ali", why: "calm and slow", part: "verse" },
  ],
  next: ["Blame the weather", "From the blanket's side", "Make it shorter"],
};

export const geminiReply = (answer) => Response.json({
  steps: [{ type: "model_output", content: [{ type: "text", text: JSON.stringify(answer) }] }],
});

const songFound = (title, artist) => Response.json({
  results: title.startsWith("Made Up Song") ? [] : [{ trackName: `${title} (From a film)`, artistName: `${artist} & Others`, trackViewUrl: `https://music.apple.com/in/song/${encodeURIComponent(title)}` }],
});

// Like the real one, it does not repeat captions or songs that were already seen.
function answerLikeGoogle(_, { input: [{ text }] }) {
  const again = (words) => (text.includes(words) ? ", again" : "");
  return geminiReply({
    ...ANSWER,
    captions: ANSWER.captions.map((caption) => ({ ...caption, text: caption.text + again("already seen") })),
    songs: ANSWER.songs.map((song) => ({ ...song, title: song.title + again("already offered") })),
  });
}

export const apple = {
  urls: [], // What was looked up.
  answer(url) {
    const term = new URL(url).searchParams.get("term");
    const song = ANSWER.songs.find(({ title }) => term.startsWith(title));
    return songFound(term.replace(` ${song.artist.split(",")[0]}`, ""), song.artist);
  },
};

const fakes = new Map();
/** A pretend Google for everything that is asked with this key, so tests can run side by side. */
export function fakeAi(key) {
  const fake = { asked: [], answer: answerLikeGoogle };
  fakes.set(key, fake);
  return fake;
}

const realFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  const { hostname } = new URL(url);
  if (hostname === "generativelanguage.googleapis.com") {
    const fake = fakes.get(options.headers["x-goog-api-key"]);
    const body = JSON.parse(options.body);
    fake.asked.push({ headers: options.headers, body, text: body.input[0].text });
    return fake.answer(fake.asked.length, body);
  }
  if (hostname === "itunes.apple.com") {
    apple.urls.push(String(url));
    return apple.answer(String(url));
  }
  return realFetch(url, options);
};
