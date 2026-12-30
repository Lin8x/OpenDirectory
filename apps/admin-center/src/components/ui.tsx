import {
  createContext, useCallback, useContext, useEffect, useState,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type CSSProperties, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from "react";
import { AlertTriangle, BookMarked, Check, CheckCircle2, Copy, Info, Lightbulb, Loader2, X, XCircle } from "lucide-react";
import type { ComplianceState, OsFamily } from "../lib/types";
import { Link as RouterLink } from "react-router-dom";
import { createPortal } from "react-dom";
import { useShape } from "../lib/windowShape";
import { GLOSSARY } from "../lib/glossary";
import { guidePath, shortTitle } from "../lib/guide";
import { useAllows, useLearnMode } from "../lib/session";
import { levelInfo, type Level } from "../lib/access";
import { isHeadCell, SortHeader, type HeadCell, type SortDir } from "./DataView";

export function cx(...c: (string | false | null | undefined)[]) { return c.filter(Boolean).join(" "); }

// ------------------------------------------------------------ buttons & inputs
type Variant = "primary" | "secondary" | "ghost" | "danger";
export function Button({ variant = "secondary", size = "md", loading, icon, children, className, disabled, needs, title, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { /** Grey it out on machines that Conditional Access limits to less than this. */ needs?: Level; variant?: Variant; size?: "sm" | "md"; loading?: boolean; icon?: ReactNode }) {
  const allows = useAllows();
  const no = !!needs && !allows(needs);
  const v = {
    primary: "bg-accent text-accent-ink shadow-[0_0.5px_1px_rgb(0_0_0/0.15),inset_0_0.5px_0_rgb(255_255_255/0.2)] hover:brightness-110 active:brightness-95",
    secondary: "bezel bg-panel text-ink hover:bg-panel-2 active:bg-fill dark:bg-[#3a3a3d] dark:hover:bg-[#444448]",
    ghost: "text-ink-2 hover:bg-fill hover:text-ink active:bg-fill",
    danger: "bg-bad text-white shadow-[0_0.5px_1px_rgb(0_0_0/0.15)] hover:brightness-110 active:brightness-95",
  }[variant];
  return (
    <button {...rest} disabled={disabled || loading || no} title={no ? `Needs a machine with ${levelInfo(needs).label.toLowerCase()}` : title}
      className={cx("od-btn inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-[filter,background-color,box-shadow] duration-100 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap",
        !no && "disabled:pointer-events-none",
        size === "sm" ? "h-[26px] px-2.5 text-[12.5px]" : "h-[30px] px-3.5 text-[13px]", v, className)}>
      {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
      {children}
    </button>
  );
}

const fieldBase = "od-field w-full rounded-md border border-black/10 bg-panel px-2.5 text-[13px] text-ink shadow-[inset_0_0.5px_1px_rgb(0_0_0/0.06)] placeholder:text-ink-3 outline-none transition-shadow focus:border-accent/60 focus:ring-[3.5px] focus:ring-accent/35 disabled:opacity-55 dark:border-white/12 dark:bg-white/5";
export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx(fieldBase, "h-[30px]", props.className)} />;
}
export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cx(fieldBase, "py-2 leading-relaxed", props.className)} />;
}
export function Select({ children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cx(fieldBase, "bezel h-[30px] border-transparent pr-7 shadow-none dark:border-transparent dark:bg-[#3a3a3d]", props.className)}>{children}</select>;
}
export function Field({ label, hint, children, term }: { label: string; hint?: ReactNode; children: ReactNode; term?: string }) {
  return (
    <label className="block space-y-1.5">
      <span className="flex items-center gap-1.5 text-[13px] font-medium text-ink">{label}{term && <TermTip term={term} />}</span>
      {children}
      {hint && <span className="block text-xs text-ink-3">{hint}</span>}
    </label>
  );
}
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
      className="inline-flex items-center gap-2 text-sm text-ink disabled:opacity-50">
      <span className={cx("relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors duration-200 shadow-[inset_0_0_0_0.5px_rgb(0_0_0/0.08)]", checked ? "bg-accent" : "bg-fill dark:bg-white/20")}>
        <span className={cx("absolute top-[2px] size-[18px] rounded-full bg-white shadow-[0_1px_2px_rgb(0_0_0/0.25),0_0_0_0.5px_rgb(0_0_0/0.06)] transition-[left] duration-200", checked ? "left-[18px]" : "left-[2px]")} />
      </span>
      {label}
    </button>
  );
}

// ------------------------------------------------------------ surfaces
/** A white glyph on a small colored tile. The color is the section's (--sec, set by the page frame) unless one is given. */
export function Tile({ children, color, className }: { children: ReactNode; color?: string; className?: string }) {
  return <span aria-hidden className={cx("tile", className)} style={color ? { "--sec": color } as CSSProperties : undefined}>{children}</span>;
}

export function Card({ title, icon, color, actions, children, className, padded = true, subtitle }:
  { title?: ReactNode; icon?: ReactNode; color?: string; actions?: ReactNode; children: ReactNode; className?: string; padded?: boolean; subtitle?: ReactNode }) {
  return (
    <section className={cx("elev-1 rounded-xl bg-panel", className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 border-b border-line/70 px-4 py-3">
          <div><h3 className="flex items-center gap-2 text-[13px] font-semibold">{icon && <Tile color={color}>{icon}</Tile>}{title}</h3>{subtitle && <p className="text-xs text-ink-3 mt-0.5">{subtitle}</p>}</div>
          <div className="flex items-center gap-2">{actions}</div>
        </header>
      )}
      <div className={padded ? "p-4" : ""}>{children}</div>
    </section>
  );
}

/** A "Guide: <chapter>" link to the bundled Beginner's Guide. `to` is "slug" or "slug#section". */
export function GuideLink({ to, className }: { to: string; className?: string }) {
  const [raw, section] = to.split("#");
  const slug = raw === "README" ? "" : raw;
  return (
    <RouterLink to={guidePath(slug, section)} className={cx("inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline", className)}>
      <BookMarked className="size-3.5" />{slug ? `Guide: ${shortTitle(slug)}` : "Beginner's Guide"}
    </RouterLink>
  );
}

export function PageHeader({ title, subtitle, actions, term, guide }: { title: string; subtitle?: ReactNode; actions?: ReactNode; term?: string; guide?: string }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3 narrow:mb-4 short:mb-3">
      <div className="min-w-0">
        <h1 className="flex flex-wrap items-baseline gap-x-3 text-[26px] font-bold leading-8 tracking-[-0.022em] narrow:text-[22px] narrow:leading-7 short:text-[19px] short:leading-6">{title}{guide && <GuideLink to={guide} />}</h1>
        {subtitle && <p className="mt-1 text-[13px] text-ink-3 max-w-3xl very-short:hidden">{subtitle}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">{actions}</div>
      {term && <div className="w-full very-short:hidden"><Explain term={term} /></div>}
    </div>
  );
}

export function Badge({ tone = "neutral", children, className }: { tone?: "neutral" | "accent" | "good" | "warn" | "bad"; children: ReactNode; className?: string }) {
  const t = {
    neutral: "bg-fill text-ink-2 border-transparent",
    accent: "bg-accent-soft text-accent border-transparent",
    good: "bg-good-soft text-good border-transparent",
    warn: "bg-warn-soft text-warn border-transparent",
    bad: "bg-bad-soft text-bad border-transparent",
  }[tone];
  return <span className={cx("inline-flex items-center gap-1 rounded-full border px-2 py-[1px] text-[11px] font-semibold whitespace-nowrap", t, className)}>{children}</span>;
}

export function StatusDot({ online }: { online: boolean }) {
  return <span className={cx("inline-block size-2 rounded-full", online ? "bg-good shadow-[0_0_0_3px_var(--good-soft)]" : "bg-ink-3/50")} />;
}

export function Spinner({ className }: { className?: string }) { return <Loader2 className={cx("size-4 animate-spin text-ink-3", className)} />; }

/**
 * A loading placeholder. Most loads finish in well under a quarter second, so
 * the spinner only appears after a short delay: a fast page change shows
 * nothing instead of a spinner that blinks on and off. The space is reserved
 * either way so the page doesn't jump.
 */
export function Loading({ label = "Loading…", delay = 250 }: { label?: string; delay?: number }) {
  const [show, setShow] = useState(delay <= 0);
  useEffect(() => { if (delay <= 0) return; const t = setTimeout(() => setShow(true), delay); return () => clearTimeout(t); }, [delay]);
  return (
    <div role="status" aria-busy="true" className={cx("flex items-center justify-center gap-2 py-16 text-sm text-ink-3 transition-opacity duration-150", show ? "opacity-100" : "opacity-0")}>
      <Spinner />{label}
    </div>
  );
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-lg bg-bad-soft px-3 py-2.5 text-[13px] text-bad">
      <XCircle className="size-4 shrink-0" /><span className="flex-1">{message}</span>
      {onRetry && <Button size="sm" onClick={onRetry}>Retry</Button>}
    </div>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: string; body: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <Tile className="tile-3d mb-3 size-14">{icon}</Tile>
      <h3 className="text-[15px] font-semibold">{title}</h3>
      <p className="mt-1 max-w-md text-[13px] text-ink-3">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Learn-mode explanation box for a glossary term. Hidden when Learn mode is off. */
export function Explain({ term, children }: { term?: string; children?: ReactNode }) {
  const { learn } = useLearnMode();
  if (!learn) return null;
  const t = term ? GLOSSARY[term] : undefined;
  return (
    <div className="anim-fade flex gap-3 rounded-[10px] bg-accent-soft/70 px-3.5 py-3 text-[13px] leading-relaxed text-ink-2 short:py-2 very-short:hidden">
      <Lightbulb className="mt-0.5 size-4 shrink-0 text-accent" />
      <div>
        {t && <><span className="font-semibold text-ink">{t.term}{t.adName ? <span className="font-normal text-ink-3"> · AD: {t.adName}</span> : null}</span><br />{t.long}</>}
        {children}
      </div>
    </div>
  );
}

/** Small (i) tooltip with a term's short definition. */
export function TermTip({ term }: { term: string }) {
  const t = GLOSSARY[term];
  if (!t) return null;
  return (
    <span className="group relative inline-flex">
      <Info className="size-3.5 text-ink-3 hover:text-accent" />
      <span className="material elev-3 pointer-events-none absolute left-1/2 top-5 z-50 w-64 -translate-x-1/2 rounded-[10px] p-2.5 text-xs font-normal leading-relaxed text-ink-2 opacity-0 transition group-hover:opacity-100">
        <b className="text-ink">{t.term}</b> · {t.short}
      </span>
    </span>
  );
}

export function Callout({ tone = "info", title, children }: { tone?: "info" | "warn" | "good"; title?: ReactNode; children: ReactNode }) {
  const map = {
    info: ["border-transparent bg-accent-soft/70", <Info key="i" className="size-4 text-accent" />],
    warn: ["border-transparent bg-warn-soft", <AlertTriangle key="w" className="size-4 text-warn" />],
    good: ["border-transparent bg-good-soft", <CheckCircle2 key="g" className="size-4 text-good" />],
  } as const;
  const [cls, icon] = map[tone];
  return (
    <div className={cx("flex gap-3 rounded-[10px] border px-3.5 py-3 text-[13px] leading-relaxed text-ink-2", cls)}>
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div>{title && <div className="font-semibold text-ink">{title}</div>}{children}</div>
    </div>
  );
}

// ------------------------------------------------------------ overlays
// Open dialogs and drawers, newest last: Escape closes only the top one
// (a picker opened from a drawer closes without closing the drawer).
const layers: symbol[] = [];
function useEscape(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const me = Symbol("layer");
    layers.push(me);
    const h = (e: KeyboardEvent) => { if (e.key === "Escape" && layers[layers.length - 1] === me) onClose(); };
    window.addEventListener("keydown", h);
    return () => { window.removeEventListener("keydown", h); layers.splice(layers.indexOf(me), 1); };
  }, [open, onClose]);
}

export function Dialog({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEscape(open, onClose);
  if (!open) return null;
  return (
    <div className="anim-fade fixed inset-x-0 top-0 z-50 grid h-[var(--app-height,100dvh)] grid-rows-[minmax(0,1fr)] place-items-center bg-black/25 p-4 dark:bg-black/45 narrow:place-items-end narrow:p-0 short:p-2" onMouseDown={onClose}>
      <div className={cx("anim-pop elev-3 flex max-h-[88%] w-full flex-col rounded-2xl bg-panel dark:bg-[#252528] narrow:anim-sheet narrow:max-h-[92%] narrow:max-w-none narrow:rounded-b-none narrow:pb-[env(safe-area-inset-bottom)] short:max-h-full", wide ? "max-w-3xl" : "max-w-lg")} onMouseDown={(e) => e.stopPropagation()}>
        <header className="flex items-center justify-between gap-3 px-5 pb-2 pt-4">
          <h2 className="text-[15px] font-bold tracking-[-0.01em]">{title}</h2>
          <button onClick={onClose} className="grid size-[22px] place-items-center rounded-full bg-fill text-ink-3 hover:text-ink" aria-label="Close"><X className="size-3" strokeWidth={2.5} /></button>
        </header>
        <div className="overflow-y-auto px-5 pb-4 pt-2 space-y-4">{children}</div>
        {footer && <footer className="flex justify-end gap-2 border-t border-line/70 px-5 py-3.5">{footer}</footer>}
      </div>
    </div>
  );
}

/**
 * A dropdown menu. Next to its button on most windows; on a phone-shaped
 * (narrow) window it opens as a bottom sheet over a dimmed backdrop, so it
 * never hangs off the screen. Tapping outside, Cancel or Esc closes it.
 * `className` positions and sizes the dropdown (for example "left-0 top-9 w-[360px]").
 */
export function MenuPanel({ onClose, className, children, label }: { onClose: () => void; className?: string; children: ReactNode; label?: string }) {
  const narrow = useShape() === "narrow";
  useEscape(true, onClose);
  if (!narrow) {
    return <div role="menu" aria-label={label} className={cx("anim-pop material elev-3 absolute z-40 max-h-[min(70vh,calc(var(--app-height,100dvh)-120px))] max-w-[calc(100vw-16px)] overflow-y-auto rounded-xl p-1.5 text-ink", className)}>{children}</div>;
  }
  // Rendered at the top of the page so no parent clips it. Its mousedown never
  // reaches the click-outside handlers of the button that opened it.
  const keep = (e: { nativeEvent: Event; stopPropagation: () => void }) => { e.stopPropagation(); e.nativeEvent.stopPropagation(); };
  return createPortal(
    <div className="anim-fade fixed inset-x-0 top-0 z-[60] h-[var(--app-height,100dvh)] bg-black/30" onMouseDown={(e) => { keep(e); onClose(); }}>
      <div role="menu" aria-label={label} onMouseDown={keep}
        className="anim-sheet elev-3 absolute inset-x-2 bottom-2 flex max-h-[80%] flex-col rounded-2xl bg-panel p-1.5 pb-[calc(6px+env(safe-area-inset-bottom))] text-ink dark:bg-[#252528] [&_[role=menuitem]]:min-h-11">
        <div className="min-h-0 overflow-y-auto">{children}</div>
        <button type="button" onClick={onClose} className="mt-1.5 min-h-11 w-full rounded-xl border-t border-line text-[15px] font-semibold text-accent">Cancel</button>
      </div>
    </div>,
    document.body,
  );
}

export function Drawer({ open, onClose, title, subtitle, children, actions }: { open: boolean; onClose: () => void; title: ReactNode; subtitle?: ReactNode; children: ReactNode; actions?: ReactNode }) {
  useEscape(open, onClose);
  if (!open) return null;
  return (
    <div className="anim-fade fixed inset-x-0 top-0 z-40 h-[var(--app-height,100dvh)] bg-black/15 dark:bg-black/35" onMouseDown={onClose}>
      <aside className="anim-slide elev-3 absolute bottom-2 right-2 top-2 flex w-[calc(100%-1rem)] max-w-xl flex-col overflow-hidden rounded-2xl bg-panel dark:bg-[#232326] narrow:anim-sheet narrow:inset-x-0 narrow:bottom-0 narrow:top-[8%] narrow:w-full narrow:max-w-none narrow:rounded-b-none narrow:pb-[env(safe-area-inset-bottom)] short:bottom-1 short:top-1" onMouseDown={(e) => e.stopPropagation()}>
        <header className="flex items-start justify-between gap-3 border-b border-line/70 px-5 py-4 narrow:px-4 short:py-2">
          <div className="min-w-0"><h2 className="truncate text-[17px] font-bold tracking-[-0.015em]">{title}</h2>{subtitle && <div className="mt-0.5 text-[13px] text-ink-3">{subtitle}</div>}</div>
          <div className="flex items-center gap-1">{actions}<button onClick={onClose} className="ml-1 grid size-[22px] place-items-center rounded-full bg-fill text-ink-3 hover:text-ink" aria-label="Close"><X className="size-3" strokeWidth={2.5} /></button></div>
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-4 narrow:px-4 short:py-2">{children}</div>
      </aside>
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: ReactNode }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div role="tablist" className="mb-5 inline-flex max-w-full flex-wrap gap-0.5 rounded-lg bg-fill p-[2px] narrow:flex-nowrap narrow:overflow-x-auto short:mb-3">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
          className={cx("inline-flex h-[24px] shrink-0 items-center gap-1.5 rounded-[6px] px-3 text-[13px] font-medium transition", value === t.id ? "bg-panel text-ink shadow-[0_0_0_0.5px_rgb(0_0_0/0.08),0_1px_2px_rgb(0_0_0/0.12)] dark:bg-[#636366]" : "text-ink-2 hover:text-ink")}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------ toasts & confirm
type Toast = { id: number; tone: "good" | "bad" | "info"; text: string };
const ToastCtx = createContext<(tone: Toast["tone"], text: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((tone: Toast["tone"], text: string) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, tone, text }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), tone === "bad" ? 6000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed right-4 top-4 z-[60] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="anim-banner material elev-3 pointer-events-auto flex items-start gap-3 rounded-[18px] px-3.5 py-3">
            <span className={cx("grid size-8 shrink-0 place-items-center rounded-[9px] text-white", t.tone === "good" ? "bg-good" : t.tone === "bad" ? "bg-bad" : "bg-accent")}>
              {t.tone === "good" ? <Check className="size-4" strokeWidth={2.5} /> : t.tone === "bad" ? <X className="size-4" strokeWidth={2.5} /> : <Info className="size-4" strokeWidth={2.25} />}
            </span>
            <div className="min-w-0 flex-1 leading-snug">
              <div className="flex items-baseline justify-between gap-2"><span className="text-[13px] font-semibold">OpenDirectory</span><span className="text-[11px] text-ink-3">now</span></div>
              <div className="mt-0.5 text-[13px] text-ink-2">{t.text}</div>
            </div>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function Confirm({ open, title, body, confirmLabel = "Confirm", danger, onConfirm, onClose }:
  { open: boolean; title: string; body: ReactNode; confirmLabel?: string; danger?: boolean; onConfirm: () => Promise<void> | void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onClose={onClose} title={title}
      footer={<><Button onClick={onClose}>Cancel</Button>
        <Button variant={danger ? "danger" : "primary"} loading={busy} onClick={async () => { setBusy(true); try { await onConfirm(); onClose(); } finally { setBusy(false); } }}>{confirmLabel}</Button></>}>
      <div className="text-sm text-ink-2 leading-relaxed">{body}</div>
    </Dialog>
  );
}

export function CopyButton({ text, label }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button size="sm" variant="ghost" icon={done ? <Check className="size-3.5 text-good" /> : <Copy className="size-3.5" />}
      onClick={async () => { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }}>
      {label ?? (done ? "Copied" : "Copy")}
    </Button>
  );
}

export function CodeBlock({ code, label }: { code: string; label?: string }) {
  return (
    <div className="overflow-hidden rounded-[10px] border border-line/70 bg-panel-2">
      <div className="flex items-center justify-between border-b border-line/70 px-3 py-1.5 text-xs font-medium text-ink-3">
        <span>{label}</span><CopyButton text={code} />
      </div>
      <pre className="selectable whitespace-pre-wrap break-all px-3 py-2.5 font-mono text-[12.5px] leading-relaxed text-ink">{code}</pre>
    </div>
  );
}

// ------------------------------------------------------------ domain visuals
export function OsIcon({ os, className }: { os: OsFamily; className?: string }) {
  const c = cx("size-4 shrink-0", className);
  if (os === "windows") return <svg viewBox="0 0 24 24" className={c} fill="#0a7cd6"><path d="M3 5.5 10.5 4.4v7.1H3zM11.5 4.3 21 3v8.5h-9.5zM3 12.5h7.5v7.1L3 18.5zM11.5 12.5H21V21l-9.5-1.3z" /></svg>;
  if (os === "android") return <svg viewBox="0 0 24 24" className={c} fill="#3ddc84"><path d="M17.6 9.48l1.84-3.18a.38.38 0 0 0-.66-.38l-1.86 3.22a11.5 11.5 0 0 0-9.84 0L5.22 5.92a.38.38 0 0 0-.66.38L6.4 9.48A10.8 10.8 0 0 0 1 18h22a10.8 10.8 0 0 0-5.4-8.52zM7 15.25a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5zm10 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5z" /></svg>;
  if (os === "macos") return <svg viewBox="0 0 24 24" className={c} fill="currentColor"><path d="M16.4 12.6c0-2.4 2-3.6 2.1-3.6-1.1-1.7-2.9-1.9-3.5-1.9-1.5-.2-2.9.9-3.7.9-.8 0-1.9-.9-3.2-.8-1.6 0-3.1 1-4 2.4-1.7 3-.4 7.4 1.2 9.8.8 1.2 1.8 2.5 3 2.4 1.2 0 1.7-.8 3.1-.8 1.5 0 1.9.8 3.2.8 1.3 0 2.2-1.2 3-2.4.9-1.4 1.3-2.7 1.3-2.8 0 0-2.5-1-2.5-4zM14 5.5c.7-.8 1.1-1.9 1-3-1 0-2.1.7-2.8 1.5-.6.7-1.2 1.8-1 2.9 1 .1 2.1-.6 2.8-1.4z" /></svg>;
  return <svg viewBox="0 0 24 24" className={c}><circle cx="12" cy="12" r="10" fill="#f5b014" /><path d="M8 16.5c1-1.5 1.3-3 1.3-4.6 0-1.8 1.2-3.4 2.7-3.4s2.7 1.6 2.7 3.4c0 1.6.3 3.1 1.3 4.6" stroke="#1d1d1d" strokeWidth="1.6" fill="none" strokeLinecap="round" /><circle cx="10.8" cy="10.8" r=".8" fill="#1d1d1d" /><circle cx="13.2" cy="10.8" r=".8" fill="#1d1d1d" /></svg>;
}

export const complianceTone: Record<ComplianceState, "good" | "accent" | "warn" | "bad" | "neutral"> = {
  compliant: "good", applied: "accent", non_compliant: "warn", failed: "bad", unsupported: "neutral",
};
export const complianceLabel: Record<ComplianceState, string> = {
  compliant: "Compliant", applied: "Applied", non_compliant: "Non-compliant", failed: "Failed", unsupported: "Unsupported",
};

export function Avatar({ name, className }: { name: string; className?: string }) {
  const hue = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  const letters = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?";
  return <span className={cx("avatar grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold text-white", className)} style={{ backgroundColor: `hsl(${hue} 55% 48%)` }}>{letters}</span>;
}

/**
 * Table shell. Head cells can be plain labels or `{ label, sort }`; pass the
 * list's `view` from useListView and those headers become click-to-sort.
 */
export function Table({ head, children, empty, view }: {
  head: (ReactNode | HeadCell)[]; children: ReactNode; empty?: ReactNode;
  view?: { sort: { key: string; dir: SortDir } | null; toggleSort: (k: string) => void };
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr className="border-b border-line text-left text-[11.5px] font-semibold text-ink-3">
          {head.map((h, i) => {
            if (!isHeadCell(h)) return <th key={i} className="px-4 py-2 font-semibold">{h}</th>;
            const active = !!view && !!h.sort && view.sort?.key === h.sort;
            return (
              <th key={i} className={cx("px-4 py-2 font-semibold whitespace-nowrap", h.className)}
                aria-sort={active ? (view!.sort!.dir === "asc" ? "ascending" : "descending") : undefined}>
                {view && h.sort ? <SortHeader label={h.label} active={active} dir={view.sort?.dir} onClick={() => view.toggleSort(h.sort!)} /> : h.label}
              </th>
            );
          })}
        </tr></thead>
        <tbody className="divide-y divide-line/70">{children}</tbody>
      </table>
      {empty}
    </div>
  );
}
export function Row({ children, onClick, selected }: { children: ReactNode; onClick?: () => void; selected?: boolean }) {
  return <tr onClick={onClick} className={cx("transition-colors", onClick && "cursor-pointer hover:bg-fill/60", selected && "bg-accent-soft")}>{children}</tr>;
}
export function Td({ children, className }: { children?: ReactNode; className?: string }) {
  return <td className={cx("px-4 py-2.5 align-middle", className)}>{children}</td>;
}
