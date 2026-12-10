// The remote session time limit (Settings › Remote access): a quiet "Ends at"
// note while a session is open, and a warning in the last 5 minutes. The
// server ends the session at the limit; this only tells the technician.
import { useEffect, useState } from "react";
import { Timer } from "lucide-react";
import { useQuery } from "../lib/hooks";
import { cx } from "./ui";

const WARN_MS = 5 * 60_000;

export function SessionLimit({ startedAt, dark }: { startedAt: number; dark?: boolean }) {
  const q = useQuery<{ session_max_minutes: number }>("/remote/settings");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 15_000); return () => clearInterval(t); }, []);
  const mins = q.data?.session_max_minutes ?? 0;
  if (!mins) return null;
  const end = startedAt + mins * 60_000;
  const left = end - now;
  const at = new Date(end).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const warn = left <= WARN_MS;
  return (
    <span className={cx("inline-flex items-center gap-1 whitespace-nowrap text-xs", warn ? "font-medium text-warn" : dark ? "text-white/60" : "text-ink-3")}
      title="Remote sessions end automatically at the time limit set in Settings › Remote access. Reconnect to start a new one.">
      <Timer className="size-3.5" />
      {warn ? `Ends in ${Math.max(1, Math.ceil(left / 60_000))} min (time limit)` : `Ends at ${at}`}
    </span>
  );
}
