// Password and passphrase generator for reset password and new user dialogs.
// Every random choice uses crypto.getRandomValues (a CSPRNG) with rejection
// sampling, so no character or word is more likely than another.

export type GenMode = "password" | "passphrase";

export interface GenOptions {
  mode: GenMode;
  length: number;
  upper: boolean;
  lower: boolean;
  digits: boolean;
  symbols: boolean;
  avoidAmbiguous: boolean;
  words: number;
  separator: string;
  capitalize: boolean;
  includeNumber: boolean;
}

/** The parts of a password policy the generator must satisfy. */
export interface GenPolicy { min_length: number; complexity: boolean }

export const DEFAULT_GEN: GenOptions = {
  mode: "password", length: 20, upper: true, lower: true, digits: true, symbols: true, avoidAmbiguous: true,
  words: 5, separator: "-", capitalize: true, includeNumber: true,
};

export const MIN_LENGTH = 8; // the server refuses anything shorter
export const MAX_LENGTH = 128;
export const MIN_WORDS = 3;
export const MAX_WORDS = 20;

const SETS = {
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  lower: "abcdefghijklmnopqrstuvwxyz",
  digits: "0123456789",
  symbols: "!@#$%^&*-_=+?",
};
// Characters that are easy to misread when a password is read out or typed from paper.
const AMBIGUOUS = /[IOl01]/g;

/** Uniform random integer in [0, n) from the CSPRNG. */
export function randomInt(n: number): number {
  if (!Number.isInteger(n) || n <= 0 || n > 2 ** 32) throw new Error("randomInt: bad range");
  const limit = 2 ** 32 - (2 ** 32 % n); // reject the top slice so every value is equally likely
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % n;
  }
}

function pick(s: string): string { return s[randomInt(s.length)]; }

function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

type SetName = keyof typeof SETS;
const SET_NAMES: SetName[] = ["upper", "lower", "digits", "symbols"];

/**
 * The options actually used, after the policy is applied: long enough for the
 * policy's minimum, and with enough character types when it asks for complexity.
 * `forced` lists the options the policy switched on, so the UI can lock them.
 */
export function effectiveOptions(o: GenOptions, policy?: GenPolicy | null): { opts: GenOptions; forced: Set<string> } {
  const forced = new Set<string>();
  const opts = { ...o };
  const min = Math.max(MIN_LENGTH, policy?.min_length ?? 0);
  opts.length = Math.min(MAX_LENGTH, Math.max(min, Math.round(o.length) || DEFAULT_GEN.length));
  if (opts.length > o.length) forced.add("length");
  opts.words = Math.min(MAX_WORDS, Math.max(MIN_WORDS, Math.round(o.words) || DEFAULT_GEN.words));
  if (!SET_NAMES.some((k) => opts[k])) { opts.lower = true; forced.add("lower"); }
  if (policy?.complexity) {
    // Same rule as the server and AD: at least three of upper, lower, digits, symbols.
    for (const k of SET_NAMES) {
      if (SET_NAMES.filter((x) => opts[x]).length >= 3) break;
      if (!opts[k]) { opts[k] = true; forced.add(k); }
    }
    if (!opts.capitalize) { opts.capitalize = true; forced.add("capitalize"); }
    if (!opts.includeNumber) { opts.includeNumber = true; forced.add("includeNumber"); }
  }
  return { opts, forced };
}

function charset(k: SetName, avoidAmbiguous: boolean): string {
  return avoidAmbiguous ? SETS[k].replace(AMBIGUOUS, "") : SETS[k];
}

/** A random password: at least one character from each chosen type, the rest from all of them. */
export function generatePassword(o: GenOptions): string {
  const sets = SET_NAMES.filter((k) => o[k]).map((k) => charset(k, o.avoidAmbiguous));
  const all = sets.join("");
  const out = sets.map(pick);
  while (out.length < o.length) out.push(pick(all));
  return shuffle(out).join("");
}

/** A random passphrase of whole words; adds words until the policy's minimum length is met. */
export function generatePassphrase(o: GenOptions, words: string[], minLength: number): string {
  const parts: string[] = [];
  const build = () => parts.join(o.separator);
  while (parts.length < o.words || build().length < minLength) {
    const w = words[randomInt(words.length)];
    parts.push(o.capitalize ? w[0].toUpperCase() + w.slice(1) : w);
  }
  if (o.includeNumber) { const i = randomInt(parts.length); parts[i] += String(randomInt(10)); }
  return build();
}

/** Mirrors the server's check: length and, with complexity, three of four character types. */
export function meetsPolicy(pw: string, policy?: GenPolicy | null): boolean {
  if ([...pw].length < Math.max(MIN_LENGTH, policy?.min_length ?? 0)) return false;
  if (!policy?.complexity) return true;
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  return classes >= 3;
}

/** AD also rejects a password that contains the account name or a 3+ character part of the full name. */
export function containsName(pw: string, names: string[]): boolean {
  const lc = pw.toLowerCase();
  return names
    .flatMap((n) => [n, ...n.split(/[\s.,\-_#\t]+/)])
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t.length >= 3)
    .some((t) => lc.includes(t));
}

/** Generate until the result meets the policy and avoids the user's names. */
export function generate(o: GenOptions, policy: GenPolicy | null | undefined, words: string[] | null, avoid: string[] = []): string {
  const { opts } = effectiveOptions(o, policy);
  const min = Math.max(MIN_LENGTH, policy?.min_length ?? 0);
  for (let i = 0; i < 50; i++) {
    const pw = opts.mode === "passphrase" && words ? generatePassphrase(opts, words, min) : generatePassword(opts);
    if (meetsPolicy(pw, policy) && !containsName(pw, avoid)) return pw;
  }
  throw new Error("Couldn't generate a password that meets the policy. Try other options.");
}

/** Bits of entropy of the chosen options (what an attacker who knows the settings must search). */
export function strengthBits(o: GenOptions, policy: GenPolicy | null | undefined, wordCount: number): number {
  const { opts } = effectiveOptions(o, policy);
  if (opts.mode === "passphrase") {
    const n = Math.max(opts.words, 1);
    return n * Math.log2(wordCount) + (opts.includeNumber ? Math.log2(10 * n) : 0);
  }
  const pool = SET_NAMES.filter((k) => opts[k]).reduce((s, k) => s + charset(k, opts.avoidAmbiguous).length, 0);
  return opts.length * Math.log2(pool);
}

export function strengthLabel(bits: number): { label: string; tone: "bad" | "warn" | "good" } {
  if (bits < 40) return { label: "Weak", tone: "bad" };
  if (bits < 64) return { label: "Fair", tone: "warn" };
  return { label: "Strong", tone: "good" };
}
