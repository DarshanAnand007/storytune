// Gets the words and the picture out of the page.
export async function copyText(text) {
  try {
    return await navigator.clipboard.writeText(text);
  } catch { /* Not on https, or not allowed. The older way below still works. */ }
  const box = document.createElement("textarea");
  box.value = text;
  box.className = "unseen";
  box.readOnly = true; // Keeps the keyboard closed.
  const place = document.querySelector("dialog[open]") ?? document.body; // Only an open sheet can hold the selection.
  place.append(box);
  box.select();
  const copied = document.execCommand("copy");
  box.remove();
  if (!copied) throw new Error("Copy failed");
}

const testFile = new File(["x"], "story.jpg", { type: "image/jpeg" });
export const canShare = Boolean(navigator.canShare?.({ files: [testFile] }));
const isTouch = matchMedia("(pointer: coarse)").matches;

/** Returns what happened: "shared", "closed", "saved" or "hold" (the person has to save it by hand). */
export async function shareStory(file) {
  if (canShare) {
    try {
      await navigator.share({ files: [file] });
      return "shared";
    } catch (error) {
      if (error.name === "AbortError") return "closed";
    }
  }
  if (isTouch) return "hold";
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  return "saved";
}
