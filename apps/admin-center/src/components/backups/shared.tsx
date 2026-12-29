// Small pieces that several backup screens use.
import { DAYS, STATE, scheduleText, type RestorePoint, type Schedule, type State, type Frequency, type Unit } from "../../lib/backups";
import { Badge, Field, Input, Select, cx } from "../ui";

export const NEW_SCHEDULE: Schedule = { frequency: "daily", time: "02:00", weekday: 6, day_of_month: 1, every: 4, unit: "hours", cron: "0 2 * * 1-5" };

export function StateBadge({ state }: { state: State }) {
  return <Badge tone={STATE[state].tone}>{STATE[state].label}</Badge>;
}

/** Four figures in a row, two by two on a narrow window. */
export function Stats({ items }: { items: { value: React.ReactNode; label: string; tone?: "good" | "warn" | "bad"; onClick?: () => void; active?: boolean }[] }) {
  return (
    <section className="elev-1 mb-5 grid grid-cols-4 overflow-hidden rounded-xl bg-panel narrow:grid-cols-2">
      {items.map((i) => {
        const body = <><div className={cx("text-lg font-semibold leading-6 tracking-[-0.01em]", i.tone && { good: "text-good", warn: "text-warn", bad: "text-bad" }[i.tone])}>{i.value}</div><div className="text-xs text-ink-3">{i.label}</div></>;
        const cls = "border-l border-line/70 px-4 py-3 text-left first:border-l-0";
        return i.onClick ? <button key={i.label} aria-pressed={i.active} onClick={i.onClick} className={cx(cls, "hover:bg-fill/60", i.active && "bg-accent-soft")}>{body}</button> : <div key={i.label} className={cls}>{body}</div>;
      })}
    </section>
  );
}

/** One bar per day, oldest first. */
export function Strip({ days, label }: { days: ("good" | "warn" | "bad" | "none")[]; label: string }) {
  return (
    <div className="mt-1 flex gap-[3px]" role="img" aria-label={label} title={label}>
      {days.map((d, i) => <i key={i} className={cx("h-3 w-[5px] rounded-[1.5px]", { good: "bg-good", warn: "bg-warn", bad: "bg-bad", none: "bg-fill" }[d])} />)}
    </div>
  );
}

const lastDays = (n: number) => Array.from({ length: n }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (n - 1 - i)); return d.toDateString(); });
export function byDay(n: number, runs: { at: string; ok: boolean }[]): ("good" | "warn" | "bad" | "none")[] {
  return lastDays(n).map((day) => {
    const of = runs.filter((r) => new Date(r.at).toDateString() === day);
    return !of.length ? "none" : of.every((r) => r.ok) ? "good" : of.some((r) => r.ok) ? "warn" : "bad";
  });
}
export const pointDays = (points: RestorePoint[]) => byDay(7, points.map((p) => ({ at: p.taken_at, ok: !p.problem })));

export function ScheduleFields({ value: s, onChange, clock }: { value: Schedule; onChange: (s: Schedule) => void; clock: string }) {
  const set = (v: Partial<Schedule>) => onChange({ ...s, ...v });
  const num = (e: React.ChangeEvent<HTMLInputElement>, max: number) => Math.min(max, Math.max(1, Math.round(Number(e.target.value)) || 1));
  return (
    <div className="relative grid gap-3 sm:grid-cols-2 narrow:grid-cols-1">
      <Field label="Frequency"><Select value={s.frequency} onChange={(e) => set({ frequency: e.target.value as Frequency })}>
        <option value="hourly">Every hour</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option>
        <option value="every">Custom interval</option><option value="cron">Cron expression</option><option value="manual">Manual only</option>
      </Select></Field>
      {s.frequency === "weekly" && <Field label="Day"><Select value={s.weekday} onChange={(e) => set({ weekday: Number(e.target.value) })}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</Select></Field>}
      {s.frequency === "monthly" && <Field label="Day of the month" hint="31 is the last day."><Input type="number" min={1} max={31} value={s.day_of_month} onChange={(e) => set({ day_of_month: num(e, 31) })} /></Field>}
      {["daily", "weekly", "monthly"].includes(s.frequency) && <Field label={`Start time (${clock})`}><Input type="time" value={s.time} onChange={(e) => e.target.value && set({ time: e.target.value })} /></Field>}
      {s.frequency === "every" && <Field label="Every" hint={s.unit === "minutes" ? "At least 5 minutes." : undefined}><span className="flex gap-2">
        <Input type="number" min={1} value={s.every} onChange={(e) => set({ every: num(e, 999) })} aria-label="Number" />
        <Select value={s.unit} onChange={(e) => set({ unit: e.target.value as Unit })} aria-label="Unit"><option value="minutes">minutes</option><option value="hours">hours</option><option value="days">days</option><option value="weeks">weeks</option><option value="months">months</option></Select>
      </span></Field>}
      {s.frequency === "cron" && <Field label="Cron expression" hint={`Minute, hour, day, month and weekday, in the ${clock}. ${s.cron === "0 2 * * 1-5" ? "This one runs at 02:00 on weekdays." : ""}`}><Input className="font-mono" value={s.cron} onChange={(e) => set({ cron: e.target.value })} /></Field>}
      <p className="sr-only" aria-live="polite">{scheduleText(s)}</p>
    </div>
  );
}

/** A row of choices where one is on. */
export function Choice<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: [T, string][]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex max-w-full flex-wrap gap-0.5 rounded-lg bg-fill p-[2px]">
      {options.map(([id, text]) => (
        <button key={id} type="button" role="radio" aria-checked={value === id} onClick={() => onChange(id)}
          className={cx("h-[24px] rounded-[6px] px-3 text-[13px] font-medium transition", value === id ? "bg-panel text-ink shadow-[0_0_0_0.5px_rgb(0_0_0/0.08),0_1px_2px_rgb(0_0_0/0.12)] dark:bg-[#636366]" : "text-ink-2 hover:text-ink")}>{text}</button>
      ))}
    </div>
  );
}

/** A checkbox or radio button with a title and a line of explanation. */
export function Option({ type = "checkbox", name, checked, onChange, title, about, disabled, children }:
  { type?: "checkbox" | "radio"; name?: string; checked: boolean; onChange: () => void; title: React.ReactNode; about?: React.ReactNode; disabled?: boolean; children?: React.ReactNode }) {
  return (
    <div className={cx("rounded-lg border px-3 py-2", checked ? "border-accent/50 bg-accent-soft/40" : "border-line", disabled && "opacity-55")}>
      <label className={cx("flex items-start gap-2.5 text-[13px]", !disabled && "cursor-pointer")}>
        <input type={type} name={name} checked={checked} disabled={disabled} onChange={onChange} className="mt-0.5 size-4 shrink-0" />
        <span className="min-w-0"><span className="font-medium">{title}</span>{about && <span className="block text-xs leading-relaxed text-ink-3">{about}</span>}</span>
      </label>
      {checked && children && <div className="mt-2.5 space-y-3 pl-6">{children}</div>}
    </div>
  );
}

export function Facts({ rows }: { rows: [string, React.ReactNode][] }) {
  return <dl className="divide-y divide-line/60 text-[13px]">{rows.map(([k, v]) => <div key={k} className="flex gap-4 py-1.5"><dt className="w-36 shrink-0 text-ink-3 narrow:w-28">{k}</dt><dd className="selectable min-w-0 break-words">{v}</dd></div>)}</dl>;
}
