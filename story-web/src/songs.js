// Checks with Apple's free song search that songs are real. Only song names are sent.
import { PARTS } from "./prompt.js";

const MAX_SONGS = 7;
const DAY = 86_400;

const plain = (text) => text.normalize("NFKD").toLowerCase().replace(/\(.*?\)|[^\p{L}\p{N}]/gu, "");

const oneLine = (text) => text.replace(/\s+/g, " ").trim();

/** Drops songs that were already offered as "Title by Singer". Only the title counts: many film songs have several singers. */
export function tidySongs(songs, heard) {
  const known = new Set(heard.map((song) => plain(song.slice(0, song.lastIndexOf(" by ")))));
  return songs
    .map(({ title, artist, why, part }) => ({
      title: oneLine(title), artist: oneLine(artist), why: oneLine(why).replace(/\.$/, ""), part: PARTS.includes(part) ? part : "chorus",
    }))
    .filter(({ title }) => {
      const key = plain(title);
      if (known.has(key)) return false;
      known.add(key);
      return true;
    });
}

/** Returns the song with a link to listen, or null if Apple does not know it. */
async function findSong(song) {
  const singer = song.artist.split(/,|&| and | feat/i)[0];
  if (!plain(song.title) || !plain(singer)) return null;
  const query = new URLSearchParams({ term: `${song.title} ${singer}`, entity: "song", limit: "10", country: "IN" });
  const response = await fetch(`https://itunes.apple.com/search?${query}`, {
    signal: AbortSignal.timeout(4000),
    cf: { cacheTtl: DAY, cacheEverything: true }, // Apple allows about 20 searches a minute.
  });
  if (!response.ok) throw new Error(`Song search answered ${response.status}`);
  const { results } = await response.json();
  const match = results.find((found) =>
    plain(found.trackName).startsWith(plain(song.title)) && plain(found.artistName).includes(plain(singer)));
  if (!match) return null;
  return {
    ...song,
    link: /^https:\/\/music\.apple\.com\//.test(match.trackViewUrl) ? match.trackViewUrl : "",
    explicit: match.trackExplicitness === "explicit",
  };
}

/** Real songs come first, clean ones before explicit ones. Songs that could not be checked have no link and only fill the gaps. */
export async function keepRealSongs(songs) {
  const checks = await Promise.allSettled(songs.map(findSong));
  const real = checks.filter(({ value }) => value).map(({ value }) => value).sort((a, b) => a.explicit - b.explicit);
  const unchecked = songs.filter((_, i) => checks[i].status === "rejected").map((song) => ({ ...song, link: "" }));
  return [...real, ...unchecked].slice(0, MAX_SONGS).map(({ explicit, ...song }) => song);
}
