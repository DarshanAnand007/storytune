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
    { title: "Iktara", artist: "Kavita Seth", why: "slow and warm, like the blanket" },
    { title: "Kabira", artist: "Tochi Raina", why: "made for wandering outside" },
    { title: "Banana Pancakes", artist: "Jack Johnson", why: "a lazy day indoors" },
    { title: "Made Up Song", artist: "Nobody Real", why: "does not exist" },
  ],
  next: ["Blame the weather", "From the blanket's side", "Make it shorter"],
};

export const geminiReply = (answer) => Response.json({
  steps: [{ type: "model_output", content: [{ type: "text", text: JSON.stringify(answer) }] }],
});

const songFound = (title, artist) => Response.json({
  results: title === "Made Up Song" ? [] : [{ trackName: `${title} (From a film)`, artistName: `${artist} & Others`, trackViewUrl: `https://music.apple.com/in/song/${encodeURIComponent(title)}` }],
});

/** Takes over fetch. Returns what was asked, and lets a test decide the next answers. */
export function useFakeAi() {
  const realFetch = globalThis.fetch;
  const fake = {
    asked: [], // What was sent to Google.
    songUrls: [],
    // Like the real one, it does not repeat captions that were already seen.
    answer: (_, body) => geminiReply(body.input[0].text.includes("already seen")
      ? { ...ANSWER, captions: ANSWER.captions.map(({ angle, text }) => ({ angle, text: `${text}, again` })) }
      : ANSWER),
    song: (url) => {
      const term = new URL(url).searchParams.get("term");
      const song = ANSWER.songs.find(({ title }) => term.startsWith(title)) ?? { title: term, artist: term };
      return songFound(song.title, song.artist);
    },
  };
  globalThis.fetch = async (url, options) => {
    const { hostname } = new URL(url);
    if (hostname === "generativelanguage.googleapis.com") {
      const body = JSON.parse(options.body);
      fake.asked.push({ headers: options.headers, body, text: body.input[0].text });
      return fake.answer(fake.asked.length, body);
    }
    if (hostname === "itunes.apple.com") {
      fake.songUrls.push(String(url));
      return fake.song(String(url));
    }
    return realFetch(url, options);
  };
  return fake;
}
