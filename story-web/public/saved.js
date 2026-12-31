// The only things kept on the phone: the access code, the language, and the yes to the privacy sheet.
const NAMES = ["code", "language", "agreed"];
const memory = {}; // Used when the browser does not allow saving.

export const saved = {
  get(name) {
    try { return localStorage.getItem(name) ?? ""; } catch { return memory[name] ?? ""; }
  },
  set(name, value) {
    memory[name] = value;
    try { localStorage.setItem(name, value); } catch { /* Kept until the page closes. */ }
  },
  forget(names = NAMES) {
    for (const name of names) {
      delete memory[name];
      try { localStorage.removeItem(name); } catch { /* Nothing was saved. */ }
    }
  },
};
