// Conditional Access, shared parts: the level meter, the banner in a session
// that its machine limits, and the screen on a machine that is blocked.
import { useState } from "react";
import { Link } from "react-router-dom";
import { MonitorCheck, ShieldX, Smartphone } from "lucide-react";
import { useSession } from "../lib/session";
import { LEVELS, levelInfo, rank, type AccessDecision, type Level, type Risk } from "../lib/access";
import { Badge, Button, Dialog, Select, cx } from "./ui";

export function LevelMeter({ level }: { level: Level }) {
  const n = rank(level);
  return (
    <span className={cx("inline-flex items-center gap-2 whitespace-nowrap font-medium", !n && "text-bad")}>
      <span aria-hidden className="inline-flex gap-0.5">{[1, 2, 3, 4].map((x) => <i key={x} className={cx("h-[13px] w-[5px] rounded-[2px]", x <= n ? "bg-accent" : "bg-fill")} />)}</span>
      {levelInfo(level).label}
    </span>
  );
}

export function RiskBadge({ risk }: { risk: Risk | null }) {
  if (!risk) return <Badge>Unknown</Badge>;
  return <Badge tone={risk === "high" ? "bad" : risk === "medium" ? "warn" : "neutral"}>{{ low: "Low", medium: "Medium", high: "High" }[risk]}</Badge>;
}

export function LevelSelect({ value, max = "full", onChange, label, disabled }: { value: Level; max?: Level; onChange: (l: Level) => void; label?: string; disabled?: boolean }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value as Level)} aria-label={label} disabled={disabled}>
      {LEVELS.filter((l) => rank(l.id) <= rank(max)).reverse().map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
    </Select>
  );
}

/** What was compared, with the limits that decided it marked. */
export function DecisionParts({ decision: d }: { decision: AccessDecision }) {
  return (
    <ul className="space-y-1 text-[13px]">
      {d.parts.map((p, i) => (
        <li key={i} className={cx("flex justify-between gap-3 rounded-md px-2 py-1", p.level === d.level && d.level !== "full" && "bg-accent-soft font-medium")}>
          <span className="min-w-0 break-words">{p.label}</span><span className="shrink-0">{levelInfo(p.level).label}</span>
        </li>
      ))}
    </ul>
  );
}

const BANNER = "flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-warn/25 bg-warn-soft px-9 py-2 text-[13px] medium:px-6 narrow:px-4 short:px-4 short:py-1";

/** Above every page: limits of this session, and a reminder to set up MFA. */
export function SessionBanners({ settings = "/settings" }: { settings?: string }) {
  const { me } = useSession();
  const [why, setWhy] = useState(false);
  const l = me?.limit;
  const by = me?.mfa_setup_by;
  return (
    <>
      {l && (
        <div role="status" className={BANNER}>
          <MonitorCheck className="size-4 shrink-0 text-warn" />
          <span className="min-w-0 flex-1 basis-56"><b className="font-semibold">{levelInfo(l.level).label} on this machine.</b> Conditional Access limits what you can do from {l.machine.key === "unidentified" ? "a machine that can't prove which one it is" : l.machine.name}.</span>
          <Button size="sm" onClick={() => setWhy(true)}>Why?</Button>
        </div>
      )}
      {by && (
        <div role="status" className={BANNER}>
          <Smartphone className="size-4 shrink-0 text-warn" />
          <span className="min-w-0 flex-1 basis-56"><b className="font-semibold">Set up two-factor sign-in by {new Date(by).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}.</b> After that you can&apos;t continue without it.</span>
          <Link className="font-medium text-accent hover:underline" to={settings}>Set it up</Link>
        </div>
      )}
      {l && (
        <Dialog open={why} onClose={() => setWhy(false)} title="Why is this session limited?" footer={<Button variant="primary" onClick={() => setWhy(false)}>Done</Button>}>
          <p className="text-[13px] text-ink-2">The lowest limit wins.</p>
          <DecisionParts decision={l} />
          {l.machine.why.length > 0 && <div className="text-[13px]"><b className="font-semibold">Risk on {l.machine.name}</b><ul className="mt-1 list-disc space-y-0.5 pl-5 text-ink-2">{l.machine.why.map((w) => <li key={w}>{w}</li>)}</ul></div>}
          {l.machine.key === "unidentified" && <p className="text-[13px] text-ink-2">Browsers and phones can&apos;t prove which machine they&apos;re on. Use the Admin Center app or the od CLI on a computer with the Endpoint Agent for more access.</p>}
          <p className="text-[13px] text-ink-2">For more access, use a machine with a higher access level, or ask a Domain Admin to change it under Conditional Access.</p>
        </Dialog>
      )}
    </>
  );
}

/** Instead of the Admin Center on a machine that isn't allowed to use it. */
export function BlockedMachine({ name, onBack }: { name?: string; onBack: () => void }) {
  return (
    <div className="rounded-2xl border border-line bg-panel p-7 text-center shadow-xl">
      <ShieldX className="mx-auto size-9 text-bad" />
      <h1 className="mt-3 text-xl font-semibold">You can&apos;t sign in from {name ?? "this machine"}</h1>
      <p className="mt-2 mb-5 text-sm text-ink-2">Your password was right, but this machine isn&apos;t allowed to use the Admin Center. Use another machine, or ask a Domain Admin to change its access level.</p>
      <Button onClick={onBack}>Back to sign in</Button>
    </div>
  );
}
