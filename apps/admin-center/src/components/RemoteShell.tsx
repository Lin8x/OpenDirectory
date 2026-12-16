// Interactive terminal on an endpoint (xterm.js), relayed through the server.
import { useEffect, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { Plug, PlugZap } from "lucide-react";
import { openShell, type ShellConn } from "../lib/shell";
import { openDemoShell } from "../lib/demoShell";
import { useDemo } from "./Demo";
import type { Endpoint } from "../lib/types";
import { Button, Callout, cx } from "./ui";
import { SessionLimit } from "./SessionLimit";

export function RemoteShell({ endpoint, container, autoConnect, fill }: { endpoint: Endpoint; container?: { id: string; name: string; command: string }; autoConnect?: boolean; /** Fill the parent's height (a session tab). */ fill?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const term = useRef<Terminal | null>(null);
  const conn = useRef<ShellConn | null>(null);
  const [state, setState] = useState<"idle" | "connecting" | "open" | "closed">("idle");
  const [err, setErr] = useState<string | null>(null);
  const [openedAt, setOpenedAt] = useState(0);
  const demo = useDemo();

  useEffect(() => () => { conn.current?.close(); term.current?.dispose(); conn.current = null; term.current = null; }, []);
  // Deferred so React's development double-mount doesn't open two sessions.
  useEffect(() => {
    if (!autoConnect) return;
    const t = setTimeout(() => void connect(), 0);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const connect = async () => {
    setErr(null); setState("connecting");
    if (!term.current) {
      const t = new Terminal({ fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", fontSize: 13, cursorBlink: true, theme: { background: "#0f1218" }, scrollback: 5000 });
      const fit = new FitAddon(); t.loadAddon(fit); t.open(host.current!); fit.fit();
      new ResizeObserver(() => { try { fit.fit(); conn.current?.resize(t.cols, t.rows); } catch { /* hidden */ } }).observe(host.current!);
      t.onData((d) => conn.current?.send(d));
      term.current = t;
    }
    const t = term.current;
    t.writeln(`\x1b[90mConnecting to ${container ? `container ${container.name} on ` : ""}${endpoint.hostname}${endpoint.online ? "" : " (offline: it connects when the endpoint next checks in)"}…\x1b[0m`);
    try {
      const onClose = () => { setState("closed"); t.writeln("\r\n\x1b[90m[session ended]\x1b[0m"); };
      conn.current = demo
        ? openDemoShell(endpoint, (d) => t.write(d), onClose, container && { name: container.name })
        : await openShell(endpoint.id, t.cols, t.rows, (d) => t.write(d), onClose, container && { id: container.id, command: container.command });
      setState("open"); setOpenedAt(Date.now()); t.focus();
    } catch (e) { setErr((e as Error).message); setState("closed"); }
  };

  return (
    <div className={fill ? "flex h-full flex-col gap-3" : "space-y-3"}>
      <div className="flex flex-wrap items-center gap-2">
        {state === "open" ? <Button icon={<PlugZap className="size-4" />} onClick={() => conn.current?.close()}>Disconnect</Button>
          : <Button variant="primary" icon={<Plug className="size-4" />} loading={state === "connecting"} onClick={connect}>{state === "closed" ? "Reconnect" : container ? "Open console" : "Open remote shell"}</Button>}
        <span className="text-xs text-ink-3">{container ? `${container.command || "bash or sh"} inside ${container.name}` : `${endpoint.os === "windows" ? "PowerShell" : "Login shell"} as ${endpoint.os === "windows" ? "SYSTEM" : "root"}`} · every session is recorded in the audit log</span>
        {state === "open" && !demo && <SessionLimit startedAt={openedAt} />}
      </div>
      {err && <Callout tone="warn">{err}</Callout>}
      <div ref={host} className={cx(fill ? "min-h-0 flex-1" : "h-[460px]", "overflow-hidden rounded-xl border border-line bg-[#0f1218] p-2")} />
    </div>
  );
}
