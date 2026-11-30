// Translations. English is the only language so far; to add one, copy
// src/locales/en.json to src/locales/<language>.json (for example de.json)
// and translate the values. The app picks the browser's or system's
// language when a file for it exists, and falls back to English for any
// string that isn't translated yet. No library needed.
import en from "../locales/en.json";

type Messages = Record<string, string>;
const files = import.meta.glob<{ default: Messages }>("../locales/*.json", { eager: true });
const catalogs: Record<string, Messages> = Object.fromEntries(
  Object.entries(files).map(([path, mod]) => [path.replace(/^.*\/(.+)\.json$/, "$1"), mod.default]),
);

function pick(): string {
  const saved = typeof localStorage !== "undefined" ? localStorage.getItem("od.language") : null;
  const wanted = saved ? [saved] : typeof navigator !== "undefined" ? [...navigator.languages] : [];
  for (const l of wanted) {
    if (catalogs[l]) return l;
    const base = l.split("-")[0];
    if (catalogs[base]) return base;
  }
  return "en";
}

export const language = pick();
const messages: Messages = { ...en, ...catalogs[language] };

/** The text for `key`, with `{name}` placeholders filled from `vars`. */
export function t(key: keyof typeof en | string, vars?: Record<string, string | number>): string {
  const s = messages[key] ?? key;
  return vars ? s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`)) : s;
}

export const languages = Object.keys(catalogs);
