// A simulated remote shell for the demo directory's sample endpoints. It
// behaves like a terminal (line editing, history, Ctrl+C, clear) and answers
// common admin commands from the endpoint's inventory. Nothing runs anywhere.
import type { Endpoint } from "./types";
import type { ShellConn } from "./shell";
import { bytes as fmtBytes } from "./format";

const enc = new TextEncoder();
const GRAY = "\x1b[90m", RESET = "\x1b[0m", BOLD = "\x1b[1m", BLUE = "\x1b[34m", GREEN = "\x1b[32m", CYAN = "\x1b[36m", YELLOW = "\x1b[33m", RED = "\x1b[31m";

function upFor(secs: number) {
  const d = Math.floor(secs / 86400), h = Math.floor((secs % 86400) / 3600), m = Math.floor((secs % 3600) / 60);
  return { d, h, m, text: `${d > 0 ? `${d} day${d === 1 ? "" : "s"}, ` : ""}${h}:${String(m).padStart(2, "0")}` };
}

export function openDemoShell(e: Endpoint, onData: (d: Uint8Array) => void, onClose: () => void, container?: { name: string }): ShellConn {
  const inv = e.inventory;
  const win = e.os === "windows" && !container;
  const mac = e.os === "macos" && !container;
  const host = container ? container.name : e.hostname;
  const lhost = host.toLowerCase();
  const ip = inv.interfaces[0]?.ips[0] ?? "10.20.0.10";
  const nic = inv.interfaces[0]?.name ?? "eth0";
  const services = e.hostname === "HQ-DB-01" ? ["postgresql@16-main"] : e.hostname.includes("WEB") || e.hostname.includes("DOCK") ? ["docker", "nginx"] : [];
  let cwd = win ? "C:\\Windows\\system32" : container ? "/app" : "/root";
  let line = "", cursorHist = -1, closed = false;
  const hist: string[] = [];
  const out = (s: string) => { if (!closed) onData(enc.encode(s.replace(/\r?\n/g, "\r\n"))); };
  const prompt = () => out(win ? `PS ${cwd}> ` : container ? `${cwd} # ` : mac ? `root@${host} ${cwd === "/root" ? "~" : cwd} # ` : `${GREEN}root@${lhost}${RESET}:${BLUE}${cwd === "/root" ? "~" : cwd}${RESET}# `);
  const up = upFor(inv.uptime_secs);
  const now = new Date();

  const commands: Record<string, (args: string[]) => string> = {
    help: () => `${BOLD}Demo shell${RESET}: a simulated console on a sample endpoint. Try:\n  ${win
      ? "hostname, whoami, ipconfig, Get-Service, Get-Process, Get-PSDrive, systeminfo, Get-HotFix, Get-LocalUser, Test-NetConnection, dir, cls, exit"
      : "hostname, whoami, uptime, uname -a, ip a, df -h, free -h, ps aux, systemctl status, cat /etc/os-release, ls, docker ps, journalctl, clear, exit"}\n`,
    hostname: () => `${host}\n`,
    whoami: () => (win ? "nt authority\\system\n" : "root\n"),
    pwd: () => `${cwd}\n`,
    date: () => `${now.toString()}\n`,
    "get-date": () => `\n${now.toLocaleString()}\n\n`,
    echo: (a) => `${a.join(" ")}\n`,
    "write-host": (a) => `${a.join(" ").replace(/^["']|["']$/g, "")}\n`,
    uptime: () => ` ${now.toTimeString().slice(0, 8)} up ${up.text},  1 user,  load average: 0.42, 0.37, 0.31\n`,
    uname: (a) => (a.includes("-a") ? `${mac ? "Darwin" : "Linux"} ${lhost} ${inv.kernel_version} #1 SMP PREEMPT_DYNAMIC ${inv.arch} GNU/Linux\n` : `${mac ? "Darwin" : "Linux"}\n`),
    id: () => "uid=0(root) gid=0(root) groups=0(root)\n",
    cat: (a) => {
      if (a[0] === "/etc/os-release") return `PRETTY_NAME="${inv.os_name} ${inv.os_version}"\nNAME="${inv.os_name}"\nVERSION="${inv.os_version}"\nHOME_URL="https://example.org/"\n`;
      if (a[0] === "/etc/hostname") return `${lhost}\n`;
      return a[0] ? `cat: ${a[0]}: No such file or directory\n` : "";
    },
    ls: () => (cwd === "/root" ? `${BLUE}backups${RESET}  install.log  ${BLUE}scripts${RESET}  support-bundle.tar.gz\n` : container ? `${BLUE}config${RESET}  ${BLUE}dist${RESET}  package.json  server.js\n` : `${BLUE}bin${RESET}  ${BLUE}etc${RESET}  ${BLUE}home${RESET}  ${BLUE}opt${RESET}  ${BLUE}srv${RESET}  ${BLUE}tmp${RESET}  ${BLUE}usr${RESET}  ${BLUE}var${RESET}\n`),
    cd: (a) => {
      const t = a[0] ?? (win ? cwd : "/root");
      cwd = t === "~" ? "/root" : t === ".." ? (cwd.replace(/[\\/][^\\/]+$/, "") || "/") : t.startsWith("/") || /^[a-z]:/i.test(t) ? t : `${cwd.replace(/[\\/]$/, "")}${win ? "\\" : "/"}${t}`;
      return "";
    },
    df: () => `Filesystem      Size  Used Avail Use% Mounted on\n${inv.disks.map((d) => {
      const used = d.total_bytes - d.free_bytes;
      return `/dev/nvme0n1p2  ${fmtBytes(d.total_bytes).padStart(5)} ${fmtBytes(used).padStart(5)} ${fmtBytes(d.free_bytes).padStart(5)}  ${Math.round((used / d.total_bytes) * 100)}% ${d.mount}`;
    }).join("\n")}\ntmpfs           ${fmtBytes(inv.memory_bytes / 2).padStart(5)}     0 ${fmtBytes(inv.memory_bytes / 2).padStart(5)}   0% /dev/shm\n`,
    free: () => {
      const t = inv.memory_bytes, u = Math.round(t * 0.43);
      return `               total        used        free      shared  buff/cache   available\nMem:     ${fmtBytes(t).padStart(11)} ${fmtBytes(u).padStart(11)} ${fmtBytes(t * 0.21).padStart(11)}       112Mi ${fmtBytes(t * 0.36).padStart(11)} ${fmtBytes(t - u).padStart(11)}\nSwap:          2.0Gi          0B       2.0Gi\n`;
    },
    ip: () => `1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536 state UNKNOWN\n    inet 127.0.0.1/8 scope host lo\n2: ${nic}: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 state UP\n    link/ether ${inv.interfaces[0]?.mac ?? "00:00:00:00:00:00"} brd ff:ff:ff:ff:ff:ff\n    inet ${ip}/24 brd ${ip.replace(/\.\d+$/, ".255")} scope global ${nic}\n`,
    ifconfig: () => `${nic}: flags=8863<UP,BROADCAST,RUNNING,MULTICAST> mtu 1500\n\tether ${inv.interfaces[0]?.mac}\n\tinet ${ip} netmask 0xffffff00 broadcast ${ip.replace(/\.\d+$/, ".255")}\n\tstatus: active\n`,
    ps: () => `USER         PID %CPU %MEM    VSZ   RSS TTY      STAT START   TIME COMMAND\nroot           1  0.0  0.1 167740 12960 ?        Ss   Nov12   0:41 /sbin/init\nroot         845  0.0  0.0  15436  9216 ?        Ss   Nov12   0:00 sshd: /usr/sbin/sshd -D\nroot        1204  0.1  0.1 724152 16384 ?        Ssl  Nov12   2:13 /usr/bin/od-agent run\n${services.includes("postgresql@16-main") ? "postgres    2210  3.4  1.6 4325616 2150400 ?    Ss   Nov12  51:09 postgres: 16/main: checkpointer\n" : ""}${services.includes("nginx") ? "www-data    3301  0.4  0.0  56120 40960 ?        S    Nov12   6:30 nginx: worker process\n" : ""}root        9001  0.0  0.0  10072  3328 pts/0    R+   ${now.toTimeString().slice(0, 5)}   0:00 ps aux\n`,
    systemctl: (a) => {
      const name = (a[1] ?? "opendirectory-agent").replace(/\.service$/, "");
      if (a[0] !== "status") return `${GRAY}Try: systemctl status ${services[0] ?? "sshd"}${RESET}\n`;
      const failed = name === "nginx" && e.hostname === "RTM-DOCK-01";
      return `${failed ? `${RED}×${RESET}` : `${GREEN}●${RESET}`} ${name}.service\n     Loaded: loaded (/usr/lib/systemd/system/${name}.service; enabled; preset: enabled)\n     Active: ${failed ? `${RED}failed${RESET} (Result: exit-code) since ${now.toDateString()}` : `${GREEN}active (running)${RESET} since ${new Date(Date.now() - inv.uptime_secs * 1000).toDateString()}; ${up.d ? `${up.d} day${up.d === 1 ? "" : "s"}` : `${up.h}h ${up.m}min`} ago`}\n   Main PID: ${failed ? "4120 (code=exited, status=1/FAILURE)" : "1204"}\n${failed ? `\n${now.toDateString()} ${lhost} nginx[4120]: nginx: [emerg] bind() to 0.0.0.0:80 failed (98: Address already in use)\n` : ""}`;
    },
    journalctl: () => `${GRAY}-- Logs begin at ${new Date(Date.now() - inv.uptime_secs * 1000).toDateString()} --${RESET}\n${now.toDateString()} ${lhost} od-agent[1204]: checked in, 0 jobs\n${now.toDateString()} ${lhost} sshd[845]: Accepted publickey for root from 10.20.1.5 port 52144\n${now.toDateString()} ${lhost} od-agent[1204]: applied 6 settings, all compliant\n`,
    docker: (a) => (services.includes("docker") && a[0] === "ps"
      ? `CONTAINER ID   IMAGE                                  STATUS        PORTS                   NAMES\n4f1c2a9e8b7d   ghcr.io/harborline/portal:2.14.0       Up 6 days     0.0.0.0:443->8443/tcp   portal-web\n9a8b7c6d5e4f   ghcr.io/harborline/portal:2.14.0       Up 6 days                             portal-worker\n1b2c3d4e5f6a   redis:7.4-alpine                       Up 6 days     6379/tcp                redis\n`
      : services.includes("docker") ? `${GRAY}Try: docker ps${RESET}\n` : "bash: docker: command not found\n"),
    // ---- PowerShell
    ipconfig: () => `\nWindows IP Configuration\n\n\nEthernet adapter ${nic}:\n\n   Connection-specific DNS Suffix  . : corp.harborline.example\n   IPv4 Address. . . . . . . . . . . : ${ip}\n   Subnet Mask . . . . . . . . . . . : 255.255.255.0\n   Default Gateway . . . . . . . . . : ${ip.replace(/\.\d+$/, ".1")}\n\n`,
    "get-service": () => `\nStatus   Name               DisplayName\n------   ----               -----------\nRunning  BITS               Background Intelligent Transfer Ser...\n${e.hostname === "HQ-PRINT-01" ? "Running" : "Stopped"}  Spooler            Print Spooler\nRunning  LanmanServer       Server\nRunning  OpenDirectoryAgent OpenDirectory Endpoint Agent\nStopped  TermService        Remote Desktop Services\nRunning  WinDefend          Microsoft Defender Antivirus Service\nRunning  wuauserv           Windows Update\n\n`,
    "get-process": () => `\n Handles  NPM(K)    PM(K)      WS(K)     CPU(s)     Id  SI ProcessName\n -------  ------    -----      -----     ------     --  -- -----------\n    2912     118   215420     248112     612.30   2840   0 MsMpEng\n    1874      84   140220     166504      88.14   6120   1 explorer\n    3310     162   812004     839680    1204.66   7344   1 firefox\n     402      22    18300      24112      12.02   3100   0 od-agent\n    1203      55    64220      71904      44.91    912   0 svchost\n\n`,
    "get-psdrive": () => `\nName           Used (GB)     Free (GB) Provider      Root\n----           ---------     --------- --------      ----\n${inv.disks.map((d) => `${d.mount.slice(0, 1).padEnd(15)}${String(Math.round((d.total_bytes - d.free_bytes) / 2 ** 30)).padStart(9)}${String(Math.round(d.free_bytes / 2 ** 30)).padStart(14)} FileSystem    ${d.mount}`).join("\n")}\n\n`,
    systeminfo: () => `\nHost Name:                 ${host}\nOS Name:                   Microsoft ${inv.os_name}\nOS Version:                ${inv.kernel_version}\nSystem Manufacturer:       ${inv.manufacturer}\nSystem Model:              ${inv.model}\nProcessor(s):              ${inv.cpu_model}\nTotal Physical Memory:     ${Math.round(inv.memory_bytes / 2 ** 20).toLocaleString()} MB\nDomain:                    corp.harborline.example\nSystem Boot Time:          ${new Date(Date.now() - inv.uptime_secs * 1000).toLocaleString()}\n\n`,
    "get-hotfix": () => `\nSource        Description      HotFixID      InstalledBy          InstalledOn\n------        -----------      --------      -----------          -----------\n${host.padEnd(14)}Security Update  KB5044284     NT AUTHORITY\\SYSTEM  10/9/2026\n${host.padEnd(14)}Update           KB5043080     NT AUTHORITY\\SYSTEM  9/11/2026\n\n`,
    "get-localuser": () => `\nName               Enabled Description\n----               ------- -----------\nAdministrator      False   Built-in account for administering the computer/domain\nGuest              False   Built-in account for guest access to the computer/domain\nhl-admin           True    Local administrator managed by OpenDirectory (LAPS)\n\n`,
    "test-netconnection": (a) => `\nComputerName     : ${a[0] ?? "internetbeacon.msedge.net"}\nRemoteAddress    : 10.20.1.10\nInterfaceAlias   : ${nic}\nSourceAddress    : ${ip}\nPingSucceeded    : True\nPingReplyDetails (RTT) : 1 ms\n\n`,
    dir: () => `\n    Directory: ${cwd}\n\nMode                 LastWriteTime         Length Name\n----                 -------------         ------ ----\nd-----         11/12/2026   2:04 AM                drivers\nd-----         11/12/2026   2:04 AM                LogFiles\n-a----         11/12/2026   2:01 AM         412160 notepad.exe\n\n`,
  };
  const alias: Record<string, string> = { gsv: "get-service", gps: "get-process", ls: win ? "dir" : "ls", cls: "clear", top: "ps", gci: "dir", "get-childitem": "dir", "get-computerinfo": "systeminfo", "get-netipconfiguration": "ipconfig", "uptime.exe": "uptime" };

  const run = (raw: string) => {
    const cmd = raw.trim();
    if (!cmd) return;
    hist.unshift(cmd);
    const [first, ...args] = cmd.split(/\s+/);
    let name = first.toLowerCase();
    name = alias[name] ?? name;
    if (name === "clear") { out("\x1b[2J\x1b[H"); return; }
    if (name === "exit" || name === "logout") { closed = true; setTimeout(onClose, 50); return "exit"; }
    if (win && name === "uptime") { out(`\nDays: ${up.d}  Hours: ${up.h}  Minutes: ${up.m}\n\n`); return; }
    const f = commands[name];
    if (f) { out(f(args)); return; }
    if (cmd.startsWith("sudo ")) { run(cmd.slice(5)); return; }
    out(win
      ? `${RED}${first} : The term '${first}' is not recognized as a name of a cmdlet, function, script file, or executable program.${RESET}\n${GRAY}(Demo shell: type help for the commands it knows.)${RESET}\n`
      : `${mac ? "zsh" : "bash"}: ${first}: command not found\n${GRAY}(Demo shell: type help for the commands it knows.)${RESET}\n`);
  };

  // Greeting, like a real session.
  setTimeout(() => {
    out(win
      ? `Windows PowerShell\nCopyright (C) Microsoft Corporation. All rights reserved.\n\n${YELLOW}Demo directory: this console is simulated. Type help to see what it knows.${RESET}\n\n`
      : `${container ? "" : `${inv.os_name} ${inv.os_version} (${inv.kernel_version})\n\nLast login: ${new Date(Date.now() - 3600_000 * 20).toUTCString()} from 10.20.1.5\n`}${YELLOW}Demo directory: this console is simulated. Type ${CYAN}help${YELLOW} to see what it knows.${RESET}\n\n`);
    prompt();
  }, 250);

  const redraw = (next: string) => { out("\b \b".repeat(line.length)); line = next; out(line); };
  return {
    send: (d: string) => {
      if (closed) return;
      if (d === "\x1b[A") { if (cursorHist + 1 < hist.length) { cursorHist++; redraw(hist[cursorHist]); } return; }
      if (d === "\x1b[B") { if (cursorHist > 0) { cursorHist--; redraw(hist[cursorHist]); } else { cursorHist = -1; redraw(""); } return; }
      if (d.startsWith("\x1b")) return;
      for (const ch of d) {
        if (ch === "\r") {
          out("\r\n");
          const r = run(line);
          line = ""; cursorHist = -1;
          if (r === "exit") return;
          prompt();
        } else if (ch === "\x7f" || ch === "\b") {
          if (line) { line = line.slice(0, -1); out("\b \b"); }
        } else if (ch === "\x03") {
          out("^C\r\n"); line = ""; prompt();
        } else if (ch === "\x0c") {
          out("\x1b[2J\x1b[H"); prompt(); out(line);
        } else if (ch >= " ") {
          line += ch; out(ch);
        }
      }
    },
    resize: () => {},
    close: () => { if (!closed) { closed = true; setTimeout(onClose, 20); } },
  };
}
