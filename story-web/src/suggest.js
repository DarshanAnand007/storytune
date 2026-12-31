// Photo in, captions and songs out.
import { LIMITS } from "../public/limits.js";
import { askGemini } from "./gemini.js";
import { ANGLES, messageFor, RULES, schemaFor } from "./prompt.js";
import { keepRealSongs } from "./songs.js";

const plain = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const oneLine = (text) => text.replace(/\s+/g, " ").trim();

/** Takes out quotation marks, and drops captions that are empty, too long or already seen. */
export function tidyCaptions(captions, shown = []) {
  const seen = new Set(shown.map(plain));
  return captions
    .map(({ text, angle }) => ({
      text: oneLine(text).replace(/^["“”']+|["“”']+$/g, "").replace(/(?<!\.)\.$/, ""),
      angle: ANGLES.includes(angle) ? angle : ANGLES[0],
    }))
    .filter(({ text }) => {
      const key = plain(text);
      if (!key || text.length > LIMITS.captionLength || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

/** The page always offers these itself, so they are not worth showing twice. */
const isGeneral = (text) => /\b(funn|short|long|sweet|romantic|tone|english|hinglish|hindi)/i.test(text);

/** The model's box, as shares of the photo's width and height. Null when it makes no sense. */
function readBox([top, left, bottom, right]) {
  const inside = [top, left, bottom, right].every((value) => value >= 0 && value <= 1000);
  if (!inside || bottom <= top || right <= left) return null;
  return { top: top / 1000, left: left / 1000, bottom: bottom / 1000, right: right / 1000 };
}

/** Throws when something is missing, so the second model is asked. */
function readAnswer(found, { want, shown }) {
  const answer = {};
  if (want.includes("captions")) {
    answer.captions = tidyCaptions(found.captions, shown);
    if (answer.captions.length < 2) throw new Error("Too few captions");
    answer.subject = readBox(found.box_2d);
    answer.next = found.next.map(oneLine).filter((text) => text && text.length <= 32 && !isGeneral(text));
  }
  if (want.includes("songs")) {
    answer.songs = found.songs.map(({ title, artist, why }) => ({ title: oneLine(title), artist: oneLine(artist), why: oneLine(why) }));
  }
  return answer;
}

/** input: { image, language, want, messages, shown, current }, already checked by the worker. */
export async function suggest(key, { image, ...input }) {
  const request = { rules: RULES, message: messageFor(input), image, schema: schemaFor(input.want) };
  const answer = await askGemini(key, request, (found) => readAnswer(found, input));
  if (answer.songs) answer.songs = await keepRealSongs(answer.songs);
  return answer;
}
