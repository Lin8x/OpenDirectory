import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, RefreshCw } from "lucide-react";
import { useLocalStorage } from "../lib/hooks";
import {
  DEFAULT_GEN, MAX_LENGTH, MAX_WORDS, MIN_LENGTH, MIN_WORDS, effectiveOptions, generate, meetsPolicy, strengthBits, strengthLabel,
  type GenMode, type GenOptions, type GenPolicy,
} from "../lib/password";
import { Button, CopyButton, Input, cx } from "./ui";

let wordsCache: string[] | null = null;
async function loadWords(): Promise<string[]> {
  if (!wordsCache) wordsCache = (await import("../lib/wordlist")).EFF_LARGE;
  return wordsCache;
}

/**
 * New password box with a built-in generator: regenerate, copy, and options
 * (length, character types, avoid ambiguous characters, or a passphrase).
 * Generated passwords always meet `policy`; options the policy requires are locked on.
 * `avoid` holds the account and full name, which AD doesn't allow in a password.
 */
export function PasswordGenerator({ value, onChange, policy, avoid = [], autoGenerate = true, autoFocus, placeholder }: {
  value: string;
  onChange: (pw: string) => void;
  policy?: GenPolicy | null;
  avoid?: string[];
  autoGenerate?: boolean;
  autoFocus?: boolean;
  placeholder?: string;
}) {
  const [saved, setSaved] = useLocalStorage<GenOptions>("od.pwgen", DEFAULT_GEN);
  const o: GenOptions = { ...DEFAULT_GEN, ...saved };
  const [open, setOpen] = useState(false);
  const [words, setWords] = useState<string[] | null>(wordsCache);
  const [err, setErr] = useState<string | null>(null);
  const { opts, forced } = effectiveOptions(o, policy);
  const avoidKey = avoid.join("\n");

  const regen = useCallback(async (next: GenOptions = o) => {
    try {
      const w = next.mode === "passphrase" ? await loadWords() : null;
      if (w) setWords(w);
      onChange(generate(next, policy, w, avoid));
      setErr(null);
    } catch (e) { setErr((e as Error).message); }
  }, [JSON.stringify(o), policy?.min_length, policy?.complexity, avoidKey, onChange]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fill the box once the dialog opens, and again when the policy arrives (it may ask for more).
  const auto = useRef(autoGenerate);
  useEffect(() => {
    if (auto.current && (!value || !meetsPolicy(value, policy))) regen();
  }, [policy?.min_length, policy?.complexity]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (patch: Partial<GenOptions>) => { const next = { ...o, ...patch }; setSaved(next); regen(next); };
  const bits = strengthBits(o, policy, words?.length ?? 7776);
  const s = strengthLabel(bits);
  const typed = value !== "" && !meetsPolicy(value, policy);

  return (
    <div className="space-y-1.5">
      <div className="flex gap-2">
        <Input className="min-w-0 flex-1 font-mono" value={value} autoFocus={autoFocus} placeholder={placeholder} spellCheck={false} autoComplete="new-password"
          aria-label="New password" onChange={(e) => { auto.current = false; onChange(e.target.value); }} />
        <Button title="Generate a new password" icon={<RefreshCw className="size-3.5" />} onClick={() => { auto.current = true; regen(); }}>Generate</Button>
        <CopyButton text={value} />
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        {typed
          ? <span className="text-bad">Doesn't meet the password policy yet.</span>
          : <span className="text-ink-3">Generator: <b className={cx(s.tone === "good" ? "text-good" : s.tone === "warn" ? "text-warn" : "text-bad")}>{s.label}</b> ({Math.round(bits)} bits)</span>}
        <button type="button" className="inline-flex items-center gap-0.5 font-medium text-accent hover:underline" aria-expanded={open} onClick={() => setOpen(!open)}>
          Generator options<ChevronDown className={cx("size-3 transition", open && "rotate-180")} />
        </button>
      </div>
      {err && <p className="text-xs text-bad">{err}</p>}
      {open && (
        <div className="space-y-3 rounded-lg border border-line p-3 text-sm">
          <div role="tablist" className="inline-flex gap-0.5 rounded-lg bg-fill p-[2px]">
            {(["password", "passphrase"] as GenMode[]).map((m) => (
              <button key={m} type="button" role="tab" aria-selected={o.mode === m} onClick={() => set({ mode: m })}
                className={cx("h-[24px] rounded-[6px] px-3 text-[13px] font-medium transition", o.mode === m ? "bg-panel text-ink shadow-[0_0_0_0.5px_rgb(0_0_0/0.08),0_1px_2px_rgb(0_0_0/0.12)] dark:bg-[#636366]" : "text-ink-2 hover:text-ink")}>
                {m === "password" ? "Password" : "Passphrase"}
              </button>
            ))}
          </div>
          {o.mode === "password" ? <>
            <label className="flex items-center gap-3">
              <span className="w-16 shrink-0">Length</span>
              <input type="range" className="min-w-0 flex-1" min={Math.max(MIN_LENGTH, policy?.min_length ?? 0)} max={64} value={opts.length} onChange={(e) => set({ length: Number(e.target.value) })} />
              <div className="w-20 shrink-0"><Input type="number" min={Math.max(MIN_LENGTH, policy?.min_length ?? 0)} max={MAX_LENGTH} value={opts.length} onChange={(e) => set({ length: Number(e.target.value) })} /></div>
            </label>
            {forced.has("length") && <p className="text-xs text-ink-3">The password policy needs at least {policy?.min_length} characters.</p>}
            <div className="grid gap-1.5 sm:grid-cols-2">
              <Check label="Upper-case (A-Z)" on={opts.upper} locked={forced.has("upper")} set={(v) => set({ upper: v })} />
              <Check label="Lower-case (a-z)" on={opts.lower} locked={forced.has("lower")} set={(v) => set({ lower: v })} />
              <Check label="Numbers (0-9)" on={opts.digits} locked={forced.has("digits")} set={(v) => set({ digits: v })} />
              <Check label="Symbols (!@#$%^&*)" on={opts.symbols} locked={forced.has("symbols")} set={(v) => set({ symbols: v })} />
            </div>
            <Check label="Avoid ambiguous characters (I, O, l, 0, 1)" on={opts.avoidAmbiguous} set={(v) => set({ avoidAmbiguous: v })} />
          </> : <>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2">Words
                <div className="w-20"><Input type="number" min={MIN_WORDS} max={MAX_WORDS} value={opts.words} onChange={(e) => set({ words: Number(e.target.value) })} /></div>
              </label>
              <label className="flex items-center gap-2">Separator
                <div className="w-14"><Input className="text-center font-mono" maxLength={1} value={o.separator} onChange={(e) => set({ separator: e.target.value.slice(0, 1) })} /></div>
              </label>
            </div>
            <div className="grid gap-1.5 sm:grid-cols-2">
              <Check label="Capitalize words" on={opts.capitalize} locked={forced.has("capitalize")} set={(v) => set({ capitalize: v })} />
              <Check label="Include a number" on={opts.includeNumber} locked={forced.has("includeNumber")} set={(v) => set({ includeNumber: v })} />
            </div>
            <p className="text-xs text-ink-3">Words come from the EFF long word list. More words are added if the policy needs a longer password.</p>
          </>}
          {[...forced].some((k) => k !== "length") && <p className="text-xs text-ink-3">Greyed-out options are required by the password policy (at least three character types).</p>}
        </div>
      )}
    </div>
  );
}

function Check({ label, on, set, locked }: { label: string; on: boolean; set: (v: boolean) => void; locked?: boolean }) {
  return (
    <label className={cx("flex items-center gap-2", locked && "opacity-60")} title={locked ? "Required by the password policy" : undefined}>
      <input type="checkbox" className="size-4" checked={on} disabled={locked} onChange={(e) => set(e.target.checked)} />{label}
    </label>
  );
}
