// The panels that slide up from the bottom.
for (const sheet of document.querySelectorAll("dialog")) {
  sheet.addEventListener("click", ({ target }) => {
    if (target === sheet) sheet.close(""); // A tap outside closes it.
  });
}

/** Opens a sheet. Gives back the value of the button that closed it, or "" if it was dismissed. */
export function openSheet(sheet) {
  sheet.returnValue = "";
  sheet.showModal();
  return new Promise((resolve) => {
    sheet.addEventListener("close", () => resolve(sheet.returnValue), { once: true });
  });
}
for (const button of document.querySelectorAll("[data-close]")) button.addEventListener("click", () => button.closest("dialog").close(""));
