#!/usr/bin/env sh
# Lists every UI mockup in mockups/ and whether it's current or stale. Read-only.
#
#   ./scripts/mockup-status.sh            table plus one summary line
#   ./scripts/mockup-status.sh --json     the same as JSON
#
# A mockup is stale when one of its source files changed since the commit it was
# approved at, or when it's older than MOCKUP_MAX_RELEASES minor releases (3) or
# MOCKUP_MAX_DAYS days (90). Exits with 1 if any approved mockup is stale, so CI
# can warn about it. See mockups/README.md.
set -eu
ROOT=$(cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"
command -v python3 >/dev/null 2>&1 || { echo "mockup-status needs python3 (or use scripts/mockup-status.ps1)" >&2; exit 2; }
exec python3 -I - "$@" <<'PY'
import datetime, glob, json, os, re, subprocess, sys

as_json = "--json" in sys.argv[1:]
max_days = int(os.environ.get("MOCKUP_MAX_DAYS", "90"))
max_releases = int(os.environ.get("MOCKUP_MAX_RELEASES", "3"))

def git(*args):
    try:
        return subprocess.run(["git", *args], capture_output=True, text=True, check=True).stdout.strip()
    except (subprocess.CalledProcessError, FileNotFoundError):
        return ""

def minor(v):
    m = re.match(r"v?(\d+)\.(\d+)", v or "")
    return (int(m.group(1)), int(m.group(2))) if m else None

tags = {minor(t) for t in git("tag", "--list", "v*").split() if minor(t)}
rows = []
for path in sorted(glob.glob("mockups/*/mockup.json")):
    name = os.path.basename(os.path.dirname(path))
    try:
        m = json.load(open(path, encoding="utf-8"))
    except (OSError, ValueError) as e:
        rows.append({"name": name, "state": "broken", "detail": f"can't read mockup.json: {e}"})
        continue
    status = m.get("status", "draft")
    sources = m.get("sources") or []
    r = {"name": name, "status": status, "artifact": m.get("artifact") or "", "approved_at": m.get("approved_at"),
         "approved_version": m.get("approved_version"), "approved_commit": m.get("approved_commit"), "changes": []}
    if status == "superseded":
        r["state"], r["detail"] = "superseded", "replaced by " + (m.get("superseded_by") or "?")
    elif not r["artifact"] or not sources:
        r["state"], r["detail"] = "missing link", "not published" if not r["artifact"] else "no source files listed"
    elif status != "approved":
        r["state"], r["detail"] = "draft", "waiting for approval"
    else:
        reasons = []
        commit = r["approved_commit"]
        if commit:
            log = git("log", "--format=%h %s", f"{commit}..HEAD", "--", *sources)
            r["changes"] = [l for l in log.splitlines() if l]
            if r["changes"]:
                reasons.append(f"{len(r['changes'])} commit(s) changed its source files")
        else:
            reasons.append("no approval commit recorded")
        if r["approved_at"]:
            try:
                age = (datetime.date.today() - datetime.date.fromisoformat(r["approved_at"][:10])).days
                if age > max_days:
                    reasons.append(f"approved {age} days ago")
            except ValueError:
                pass
        base = minor(r["approved_version"])
        if base:
            newer = sum(1 for t in tags if t > base)
            if newer >= max_releases:
                reasons.append(f"{newer} minor releases since {r['approved_version']}")
        r["state"] = "stale" if reasons else "current"
        r["detail"] = "; ".join(reasons) if reasons else f"approved {r['approved_at']} at {r['approved_version']} ({commit})"
    rows.append(r)

count = lambda s: sum(1 for r in rows if r.get("state") == s)
parts = [f"{count(s)} {s}" for s in ("current", "stale", "draft", "missing link", "superseded", "broken") if count(s)]
summary = f"Mockups: {len(rows)} total" + (" (" + ", ".join(parts) + ")" if parts else "")
stale = any(r.get("state") == "stale" and r.get("status") == "approved" for r in rows)

if as_json:
    print(json.dumps({"mockups": rows, "summary": summary, "stale": stale}, indent=2))
else:
    if not rows:
        print("No mockups yet (mockups/*/mockup.json).")
    for r in rows:
        print(f"{r['name']:<22} {r.get('state', '?'):<13} {r.get('detail', '')}")
        if r.get("artifact"):
            print(f"{'':<22} {r['artifact']}")
        for c in r.get("changes", [])[:10]:
            print(f"{'':<22}   {c}")
    print(summary)
sys.exit(1 if stale else 0)
PY
