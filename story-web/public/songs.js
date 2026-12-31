// The songs: a row where the one in the middle is chosen, and the full list.
import { goTo, setCount, watchMiddle } from "./scroll.js";

const PARTS = { intro: "Use the intro", verse: "Use a verse", chorus: "Use the chorus", instrumental: "Use the part without singing" };

const BARS = `<svg aria-hidden="true"><use href="#i-bars"/></svg>`;

/** What is pasted into Instagram's music search. */
export const nameOf = ({ title, artist }) => `${title} ${artist}`;

export const newList = (name, wish = "") => ({ name, wish, songs: [], at: 0, busy: false, problem: "" });
/** The song in the middle. On "Load more", the last one stays chosen. */
export const chosenIn = ({ songs, at }) => songs[Math.min(at, songs.length - 1)];

function add(parent, tag, text, className = "") {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  parent.append(element);
  return element;
}

/** onMiddle(number) and onTap(number) count one more item than there are songs: the last one loads more. */
export function createSongRow(row, { onMiddle, onTap }) {
  watchMiddle(row, onMiddle);
  function make() {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tune";
    button.addEventListener("click", () => onTap([...row.children].indexOf(button)));
    return button;
  }
  return {
    show({ songs, at, busy, problem }) {
      setCount(row, songs.length + 1, make);
      [...row.children].forEach((button, i) => {
        button.replaceChildren();
        if (songs[i]) {
          add(button, "strong", songs[i].title).insertAdjacentHTML("afterbegin", BARS);
          add(button, "span", songs[i].artist);
        } else if (busy) add(button, "strong", "Finding songs…", "shine");
        else {
          add(button, "strong", problem ? "Try again" : songs.length ? "Load more" : "Find songs");
          if (problem) add(button, "span", "No songs came back");
        }
      });
      goTo(row, row.children[Math.min(at, songs.length)], { jump: true });
    },
    go: (number) => goTo(row, row.children[number]),
  };
}

/** One song in the full list. */
export function songItem(song, isChosen, onPick) {
  const item = document.createElement("li");
  const pick = add(item, "button", "");
  pick.type = "button";
  pick.setAttribute("aria-pressed", isChosen);
  add(pick, "strong", song.title);
  add(pick, "span", song.artist);
  add(pick, "small", `${song.why}. ${PARTS[song.part]}.`);
  pick.addEventListener("click", onPick);
  if (song.link) {
    const listen = add(item, "a", "Listen");
    Object.assign(listen, { href: song.link, target: "_blank", rel: "noopener" });
    listen.setAttribute("aria-label", `Listen to ${song.title} in Apple Music`);
  }
  return item;
}
