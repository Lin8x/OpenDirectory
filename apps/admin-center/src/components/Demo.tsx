// The demo directory: a sandbox with sample data. These pieces show that
// it's a demo, offer its sample sign-ins, and reset or leave it.
import { useState } from "react";
import { FlaskConical, LogIn, RotateCcw } from "lucide-react";
import { desktop, isDesktop, post } from "../lib/api";
import { useSession } from "../lib/session";
import { Button, Confirm, cx, useToast } from "./ui";

/** Set by the start screen so the first sign-in happens by itself. */
export const DEMO_AUTOLOGIN_KEY = "od.demo.autologin";

/** Whether the open directory is the demo directory. */
export function useDemo() {
  const { setup } = useSession();
  return setup?.demo ?? null;
}

/** A small purple capsule, like a status badge in macOS. */
export function DemoBadge({ className }: { className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1 rounded-full bg-[#af52de]/12 px-2 py-0.5 text-[11px] font-semibold text-[#8944ab] dark:bg-[#bf5af2]/20 dark:text-[#da8fff]", className)}>
      <FlaskConical className="size-3" strokeWidth={2.25} />Demo
    </span>
  );
}

/** A bar above every page while the demo directory is open. */
export function DemoBanner({ compact }: { compact?: boolean }) {
  const demo = useDemo();
  const { setConnection } = useSession();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  if (!demo) return null;
  return (
    <div className={cx("flex items-center gap-3 border-b border-[#af52de]/20 bg-[#af52de]/[0.07] text-[13px] dark:bg-[#bf5af2]/[0.12]", compact ? "px-3 py-1" : "px-9 py-2")}>
      <DemoBadge />
      <span className="min-w-0 flex-1 truncate text-ink-2">
        Sample data in a sandbox. Your real directory isn't touched, and the computers are simulated.
      </span>
      {isDesktop && (
        <>
          <Button size="sm" variant="ghost" icon={<RotateCcw className="size-3.5" />} onClick={() => setConfirm(true)}>Reset demo</Button>
          <Button size="sm" variant="ghost" onClick={async () => setConnection(await desktop.disconnect())}>Exit demo</Button>
        </>
      )}
      <Confirm open={confirm} onClose={() => setConfirm(false)} title="Reset the demo?" confirmLabel="Reset demo" danger
        body="Everything you changed in the demo is erased and the sample data is created again. Your real directory isn't affected."
        onConfirm={async () => {
          try {
            sessionStorage.setItem(DEMO_AUTOLOGIN_KEY, "1");
            setConnection(await desktop.resetDemo());
            toast("good", "The demo was reset.");
          } catch (e) { toast("bad", String(e)); }
        }} />
    </div>
  );
}

/** On the sign-in page: one-click sign-in as each sample account. */
export function DemoSignIn({ onError }: { onError: (e: string) => void }) {
  const demo = useDemo();
  const { signIn } = useSession();
  const [busy, setBusy] = useState<string | null>(null);
  if (!demo) return null;
  const go = async (username: string) => {
    setBusy(username);
    try {
      const r = await post<{ token: string }>("/auth/login", { username, password: demo.password });
      await signIn(r.token);
    } catch (e) { onError((e as Error).message); setBusy(null); }
  };
  return (
    <div className="mt-5 border-t border-line pt-4">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-semibold">Sign in as a sample account</span>
        <DemoBadge />
      </div>
      <ul className="mt-2 divide-y divide-line overflow-hidden rounded-xl border border-line">
        {demo.accounts.map((a) => (
          <li key={a.username}>
            <button type="button" disabled={!!busy} onClick={() => void go(a.username)} className="flex w-full items-center gap-3 px-3 py-2 text-left transition hover:bg-fill disabled:opacity-60">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium">{a.display_name} <span className="font-normal text-ink-3">{a.username}</span></div>
                <div className="text-xs leading-snug text-ink-3">{a.description}</div>
              </div>
              <span className="text-xs text-accent">{busy === a.username ? "Signing in…" : <LogIn className="size-4" />}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-ink-3">Every sample account, users included, has the password <span className="selectable font-mono">{demo.password}</span>.</p>
    </div>
  );
}
