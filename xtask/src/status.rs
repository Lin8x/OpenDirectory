//! `cargo x status`: a read-only overview of local, `origin/main` and the
//! GitHub releases. It never changes the working tree, branches or tags; the
//! only write is `git fetch`, which updates the remote-tracking refs.

use super::{cargo_version, output, paint, semver, CARGO_TOML};
use anyhow::Result;
use serde_json::{json, Value};
use std::process::Stdio;

const RELEASE_WORKFLOW: &str = "release.yml";

/// Conventional Commit types in display order. Anything else lands in "other".
const TYPES: &[&str] = &["feat", "fix", "perf", "refactor", "docs", "build", "ci", "test", "style", "chore", "revert"];

pub fn status(args: &[String]) -> Result<()> {
    let as_json = args.iter().any(|a| a == "--json");
    let offline = args.iter().any(|a| a == "--no-fetch");
    let report = collect(offline);
    if as_json {
        println!("{}", serde_json::to_string_pretty(&report)?);
    } else {
        print_report(&report);
    }
    Ok(())
}

// ------------------------------------------------------------------ git

fn git(args: &[&str]) -> Option<String> {
    output("git", args).filter(|s| !s.is_empty())
}

fn version_at(rev: &str) -> Option<String> {
    cargo_version(&git(&["show", &format!("{rev}:{CARGO_TOML}")])?)
}

fn owner_repo() -> Option<(String, String)> {
    let url = git(&["remote", "get-url", "origin"])?;
    let path = url.trim_end_matches('/').trim_end_matches(".git");
    let path = path.rsplit_once("github.com").map(|(_, p)| p)?.trim_start_matches([':', '/']);
    let (owner, repo) = path.split_once('/')?;
    Some((owner.to_string(), repo.to_string()))
}

/// Commits in `range`, grouped by Conventional Commit type (release commits left out).
fn grouped_commits(range: &str) -> (usize, Vec<(String, Vec<String>)>, Bump) {
    let log = git(&["log", range, "--no-merges", "--pretty=format:%h %s"]).unwrap_or_default();
    let mut groups: Vec<(String, Vec<String>)> = Vec::new();
    let mut bump = Bump::None;
    let mut count = 0;
    for line in log.lines() {
        let (hash, subject) = line.split_once(' ').unwrap_or((line, ""));
        if subject.starts_with("chore(release)") {
            continue;
        }
        count += 1;
        let head = subject.split_once(": ").map(|(h, _)| h).unwrap_or("");
        let breaking = head.ends_with('!') || subject.contains("BREAKING CHANGE");
        let ty = head.trim_end_matches('!').split('(').next().unwrap_or("");
        let key = if breaking {
            "breaking"
        } else if TYPES.contains(&ty) {
            ty
        } else {
            "other"
        };
        bump = bump.max(match key {
            "breaking" => Bump::Major,
            "feat" => Bump::Minor,
            _ => Bump::Patch,
        });
        match groups.iter_mut().find(|(k, _)| k == key) {
            Some((_, v)) => v.push(format!("{hash} {subject}")),
            None => groups.push((key.to_string(), vec![format!("{hash} {subject}")])),
        }
    }
    let order = |k: &str| ["breaking"].iter().chain(TYPES).chain(&["other"]).position(|t| *t == k).unwrap_or(99);
    groups.sort_by_key(|(k, _)| order(k));
    (count, groups, bump)
}

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Bump {
    None,
    Patch,
    Minor,
    Major,
}

fn bumped(v: (u64, u64, u64), b: Bump) -> String {
    match b {
        Bump::None => format!("{}.{}.{}", v.0, v.1, v.2),
        Bump::Patch => format!("{}.{}.{}", v.0, v.1, v.2 + 1),
        // Before 1.0, a breaking change bumps the minor version (as git-cliff does).
        Bump::Major if v.0 == 0 => format!("0.{}.0", v.1 + 1),
        Bump::Minor => format!("{}.{}.0", v.0, v.1 + 1),
        Bump::Major => format!("{}.0.0", v.0 + 1),
    }
}

// ------------------------------------------------------------------ GitHub

/// Reaches the GitHub REST API through `gh` when it's signed in, otherwise
/// through the public API with curl (no token, so drafts aren't visible).
struct GitHub {
    via: &'static str,
}

impl GitHub {
    fn detect() -> Option<Self> {
        if output("gh", &["auth", "status"]).is_some() {
            return Some(Self { via: "gh" });
        }
        output("curl", &["--version"]).map(|_| Self { via: "public API" })
    }

    fn get(&self, path: &str) -> std::result::Result<Value, String> {
        let out = if self.via == "gh" {
            super::cmd("gh", &["api", path]).stderr(Stdio::piped()).output()
        } else {
            let url = format!("https://api.github.com/{path}");
            super::cmd(
                "curl",
                &[
                    "-sS",
                    "-f",
                    "--max-time",
                    "15",
                    "-H",
                    "Accept: application/vnd.github+json",
                    "-H",
                    "User-Agent: opendirectory-xtask",
                    &url,
                ],
            )
            .stderr(Stdio::piped())
            .output()
        };
        let out = out.map_err(|e| e.to_string())?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(if err.is_empty() { format!("{} failed ({})", self.via, out.status) } else { err });
        }
        serde_json::from_slice(&out.stdout).map_err(|e| format!("unexpected reply from GitHub: {e}"))
    }
}

fn s(v: &Value, k: &str) -> String {
    v.get(k).and_then(Value::as_str).unwrap_or_default().to_string()
}

fn b(v: &Value, k: &str) -> bool {
    v.get(k).and_then(Value::as_bool).unwrap_or(false)
}

fn release_json(r: &Value) -> Value {
    let assets: Vec<String> = r["assets"].as_array().into_iter().flatten().map(|a| s(a, "name")).collect();
    json!({
        "tag": s(r, "tag_name"),
        "name": s(r, "name"),
        "version": semver(&s(r, "tag_name")).map(|v| format!("{}.{}.{}", v.0, v.1, v.2)),
        "date": s(r, "published_at").get(..10).unwrap_or_default(),
        "channel": if b(r, "prerelease") { "beta" } else { "stable" },
        "url": s(r, "html_url"),
        "asset_count": assets.len(),
        "has_sha256sums": assets.iter().any(|a| a == "SHA256SUMS"),
        "has_sha256sums_asc": assets.iter().any(|a| a == "SHA256SUMS.asc"),
    })
}

fn github_section(gh: &GitHub, owner: &str, repo: &str) -> Value {
    let releases = match gh.get(&format!("repos/{owner}/{repo}/releases?per_page=30")) {
        Ok(v) => v.as_array().cloned().unwrap_or_default(),
        Err(e) => return json!({ "reachable": false, "via": gh.via, "error": e }),
    };
    let published: Vec<&Value> = releases.iter().filter(|r| !b(r, "draft")).collect();
    let stable = published.iter().filter(|r| !b(r, "prerelease")).max_by_key(|r| s(r, "published_at")).copied();
    let beta = published
        .iter()
        .filter(|r| b(r, "prerelease"))
        .filter(|r| !stable.is_some_and(|st| s(r, "published_at") <= s(st, "published_at")))
        .max_by_key(|r| s(r, "published_at"))
        .copied();
    let drafts: Vec<Value> = releases.iter().filter(|r| b(r, "draft")).map(release_json).collect();

    // Release PRs: open PRs whose title or branch says release.
    let release_prs: Value = match gh.get(&format!("repos/{owner}/{repo}/pulls?state=open&per_page=50")) {
        Ok(v) => v
            .as_array()
            .into_iter()
            .flatten()
            .filter(|p| {
                let title = s(p, "title").to_lowercase();
                let branch = p["head"]["ref"].as_str().unwrap_or_default().to_lowercase();
                title.starts_with("chore(release)") || title.contains("release") || branch.contains("release")
            })
            .map(|p| json!({ "number": p["number"], "title": s(p, "title"), "url": s(p, "html_url") }))
            .collect::<Vec<_>>()
            .into(),
        Err(e) => json!({ "error": e }),
    };

    // Release workflow runs: anything still running, and failures among the latest runs.
    let runs: Value = match gh.get(&format!("repos/{owner}/{repo}/actions/workflows/{RELEASE_WORKFLOW}/runs?per_page=10")) {
        Ok(v) => {
            let all = v["workflow_runs"].as_array().cloned().unwrap_or_default();
            let pick = |r: &Value| {
                json!({
                    "title": s(r, "display_title"),
                    "branch": s(r, "head_branch"),
                    "commit": s(r, "head_sha").get(..7).unwrap_or_default(),
                    "status": s(r, "status"),
                    "conclusion": r["conclusion"],
                    "started": s(r, "run_started_at"),
                    "url": s(r, "html_url"),
                })
            };
            let running: Vec<Value> = all.iter().filter(|r| s(r, "status") != "completed").map(pick).collect();
            // A failure only matters until a later run of the same workflow succeeds.
            let failed: Vec<Value> = all
                .iter()
                .filter(|r| s(r, "status") == "completed")
                .take_while(|r| s(r, "conclusion") != "success")
                .filter(|r| matches!(s(r, "conclusion").as_str(), "failure" | "timed_out" | "startup_failure"))
                .map(pick)
                .collect();
            let last = all.first().map(pick);
            json!({ "running": running, "failed": failed, "latest": last })
        }
        Err(e) => json!({ "error": e }),
    };

    json!({
        "reachable": true,
        "via": gh.via,
        "repo": format!("{owner}/{repo}"),
        "latest_stable": stable.map(release_json),
        "newer_prerelease": beta.map(release_json),
        "drafts": drafts,
        "drafts_visible": gh.via == "gh",
        "release_prs": release_prs,
        "release_workflow": runs,
    })
}

// ------------------------------------------------------------------ collect

fn collect(offline: bool) -> Value {
    let fetch = if offline {
        json!({ "ran": false })
    } else {
        let ok = super::cmd("git", &["fetch", "--quiet", "--tags", "origin"]).stdout(Stdio::null()).status().is_ok_and(|s| s.success());
        json!({ "ran": true, "ok": ok })
    };

    let has_main = git(&["rev-parse", "-q", "--verify", "origin/main"]).is_some();
    let counts = has_main.then(|| git(&["rev-list", "--left-right", "--count", "HEAD...origin/main"])).flatten();
    let (ahead, behind) = counts
        .as_deref()
        .and_then(|c| c.split_once(char::is_whitespace))
        .map(|(a, b)| (a.trim().parse::<u64>().ok(), b.trim().parse::<u64>().ok()))
        .unwrap_or((None, None));
    let dirty: Vec<String> = output("git", &["status", "--porcelain"]).unwrap_or_default().lines().map(str::to_string).collect();

    let local = json!({
        "branch": git(&["rev-parse", "--abbrev-ref", "HEAD"]),
        "version": version_at("HEAD").or_else(|| std::fs::read_to_string(CARGO_TOML).ok().and_then(|t| cargo_version(&t))),
        "latest_tag": git(&["describe", "--tags", "--abbrev=0", "--match", "v[0-9]*"]),
        "commit": git(&["log", "-1", "--format=%h %s"]),
        "uncommitted_changes": dirty.len(),
        "ahead_of_origin_main": ahead,
        "behind_origin_main": behind,
    });
    let main = json!({
        "version": has_main.then(|| version_at("origin/main")).flatten(),
        "commit": has_main.then(|| git(&["log", "-1", "--format=%h %s (%cs)", "origin/main"])).flatten(),
    });

    let github = match (offline, owner_repo()) {
        (true, _) => json!({ "reachable": false, "skipped": "--no-fetch" }),
        (false, None) => json!({ "reachable": false, "error": "origin isn't a GitHub remote" }),
        (false, Some((o, r))) => match GitHub::detect() {
            Some(gh) => github_section(&gh, &o, &r),
            None => json!({ "reachable": false, "error": "neither `gh` nor `curl` is installed" }),
        },
    };

    // The release tag to measure from: the newest stable GitHub release, or
    // (offline / unreachable) the newest local tag that is an ancestor of main.
    let release_tag = github["latest_stable"]["tag"].as_str().map(str::to_string).or_else(|| {
        let base = if has_main { "origin/main" } else { "HEAD" };
        git(&["describe", "--tags", "--abbrev=0", "--match", "v[0-9]*", base])
    });
    let target = if has_main { "origin/main" } else { "HEAD" };
    let pending = release_tag.as_deref().map(|tag| {
        let known = git(&["rev-parse", "-q", "--verify", &format!("refs/tags/{tag}")]).is_some();
        let (count, groups, bump) = if known { grouped_commits(&format!("{tag}..{target}")) } else { (0, vec![], Bump::None) };
        let main_v = main["version"].as_str().or(local["version"].as_str()).and_then(semver);
        let rel_v = semver(tag);
        // release.yml publishes whatever version main declares once it has no
        // release, so an already-bumped main wins over a computed bump.
        let next = match (main_v, rel_v) {
            (Some(m), Some(r)) if m > r => Some(format!("{}.{}.{}", m.0, m.1, m.2)),
            (_, Some(r)) if bump != Bump::None => Some(bumped(r, bump)),
            _ => None,
        };
        json!({
            "since_tag": tag,
            "tag_known_locally": known,
            "commits": count,
            "groups": groups.iter().map(|(k, v)| json!({ "type": k, "commits": v })).collect::<Vec<_>>(),
            "next_version": next,
        })
    });

    let summary = summary(&local, &main, &github, pending.as_ref(), release_tag.as_deref());
    json!({ "fetch": fetch, "local": local, "main": main, "github": github, "pending": pending, "summary": summary })
}

fn summary(local: &Value, main: &Value, github: &Value, pending: Option<&Value>, release_tag: Option<&str>) -> String {
    let release = release_tag.and_then(semver).map(|v| format!("{}.{}.{}", v.0, v.1, v.2));
    let lv = local["version"].as_str().unwrap_or("?");
    let mv = main["version"].as_str();
    let mut notes: Vec<String> = Vec::new();

    let ahead = local["ahead_of_origin_main"].as_u64().unwrap_or(0);
    let behind = local["behind_origin_main"].as_u64().unwrap_or(0);
    match (ahead, behind) {
        (0, 0) => {}
        (a, 0) => notes.push(format!("local is {a} commit(s) ahead of main")),
        (0, b) => notes.push(format!("local is {b} commit(s) behind main")),
        (a, b) => notes.push(format!("local and main have diverged ({a} ahead, {b} behind)")),
    }
    if local["uncommitted_changes"].as_u64().unwrap_or(0) > 0 {
        notes.push("local has uncommitted changes".into());
    }
    if let Some(b) = local["branch"].as_str().filter(|b| *b != "main") {
        notes.push(format!("local is on `{b}`, not main"));
    }

    let commits = pending.and_then(|p| p["commits"].as_u64()).unwrap_or(0);
    let next = pending.and_then(|p| p["next_version"].as_str());
    let head = match (mv, release.as_deref()) {
        (Some(m), Some(r)) if m == r && commits == 0 && notes.is_empty() => format!("Up to date: local = main = release {r}"),
        (Some(m), Some(r)) if m == r && commits == 0 => format!("main = release {r}"),
        (Some(m), Some(r)) if semver(m) > semver(r) => {
            let wf = &github["release_workflow"];
            let state = if wf["running"].as_array().is_some_and(|a| !a.is_empty()) {
                "the release workflow is running"
            } else if wf["failed"].as_array().is_some_and(|a| !a.is_empty()) {
                "the release workflow failed"
            } else if github["reachable"].as_bool() == Some(true) {
                "no release workflow is running for it"
            } else {
                "GitHub wasn't checked"
            };
            let extra = if commits > 0 { format!(" ({commits} commit(s) since release {r})") } else { String::new() };
            format!("main is at {m} but the latest release is {r}{extra}; {state}")
        }
        (_, Some(r)) => match next {
            Some(n) => format!("main is {commits} commit(s) ahead of release {r} → next would be {n}"),
            None => format!("main is {commits} commit(s) ahead of release {r}"),
        },
        (_, None) => format!("No release found; local is at {lv}"),
    };
    if github["reachable"].as_bool() != Some(true) {
        notes.push(if github["skipped"].is_string() { "GitHub skipped (--no-fetch)".into() } else { "GitHub unreachable".into() });
    }
    if notes.is_empty() {
        head
    } else {
        format!("{head} · {}", notes.join(" · "))
    }
}

// ------------------------------------------------------------------ text output

fn print_report(r: &Value) {
    let dim = |s: &str| paint("2", s);
    let title = |s: &str| println!("\n{}", paint("1", s));
    let row = |k: &str, v: String| println!("  {}{v}", dim(&format!("{k:<22}")));
    let opt = |v: &Value| v.as_str().map(str::to_string).unwrap_or_else(|| "—".into());

    if r["fetch"]["ran"] == json!(true) && r["fetch"]["ok"] != json!(true) {
        println!("{}", paint("33", "! git fetch failed; showing the last fetched state of origin."));
    } else if r["fetch"]["ran"] == json!(false) {
        println!("{}", dim("--no-fetch: using the last fetched state, GitHub not contacted."));
    }

    let l = &r["local"];
    title("Local");
    row("Branch", opt(&l["branch"]));
    row("Version", opt(&l["version"]));
    row("Latest tag", opt(&l["latest_tag"]));
    row("Commit", opt(&l["commit"]));
    let dirty = l["uncommitted_changes"].as_u64().unwrap_or(0);
    row("Uncommitted changes", if dirty == 0 { "none".into() } else { paint("33", &format!("{dirty} file(s)")) });
    row(
        "vs origin/main",
        match (l["ahead_of_origin_main"].as_u64(), l["behind_origin_main"].as_u64()) {
            (Some(0), Some(0)) => "in sync".into(),
            (Some(a), Some(b)) => paint("33", &format!("{a} ahead, {b} behind")),
            _ => "no origin/main".into(),
        },
    );

    let m = &r["main"];
    title("main on GitHub (origin/main)");
    row("Version", opt(&m["version"]));
    row("Commit", opt(&m["commit"]));

    let g = &r["github"];
    title("Latest release");
    if g["reachable"] != json!(true) {
        let why = g["skipped"]
            .as_str()
            .map(|s| format!("skipped ({s})"))
            .or_else(|| g["error"].as_str().map(|e| format!("can't reach GitHub: {e}")));
        println!("  {}", paint("33", &why.unwrap_or_else(|| "can't reach GitHub".into())));
    } else {
        println!("  {}", dim(&format!("via {} · {}", opt(&g["via"]), opt(&g["repo"]))));
        let rel = |label: &str, v: &Value| {
            if v.is_null() {
                row(label, "none".into());
                return;
            }
            row(label, format!("{} · {} · {}", opt(&v["tag"]), opt(&v["date"]), opt(&v["channel"])));
            let sums = if v["has_sha256sums_asc"] == json!(true) {
                paint("32", "SHA256SUMS.asc attached")
            } else {
                paint("33", "SHA256SUMS.asc missing")
            };
            row("", format!("{} assets · {sums}", v["asset_count"]));
        };
        rel("Newest stable", &g["latest_stable"]);
        if !g["newer_prerelease"].is_null() {
            rel("Newer pre-release", &g["newer_prerelease"]);
        }
    }

    title("Waiting to be released");
    match r["pending"].as_object() {
        None => println!("  {}", dim("no release tag to compare against")),
        Some(p) => {
            if p["tag_known_locally"] != json!(true) {
                println!("  {}", paint("33", &format!("tag {} isn't in this clone; run without --no-fetch", opt(&p["since_tag"]))));
            }
            row("Since", format!("{} ({} commit(s), release commits not counted)", opt(&p["since_tag"]), p["commits"]));
            for grp in p["groups"].as_array().into_iter().flatten() {
                let list = grp["commits"].as_array().cloned().unwrap_or_default();
                println!("  {}", paint("1", &format!("{} ({})", opt(&grp["type"]), list.len())));
                for c in list {
                    println!("    {}", c.as_str().unwrap_or_default());
                }
            }
            row("Next version", opt(&p["next_version"]));
        }
    }
    if g["reachable"] == json!(true) {
        let drafts = g["drafts"].as_array().cloned().unwrap_or_default();
        row(
            "Draft releases",
            if g["drafts_visible"] != json!(true) {
                dim("not visible without `gh auth login`")
            } else if drafts.is_empty() {
                "none".into()
            } else {
                drafts.iter().map(|d| opt(&d["tag"])).collect::<Vec<_>>().join(", ")
            },
        );
        let prs = &g["release_prs"];
        row(
            "Open release PRs",
            match prs.as_array() {
                Some(a) if a.is_empty() => "none".into(),
                Some(a) => a.iter().map(|p| format!("#{} {}", p["number"], opt(&p["title"]))).collect::<Vec<_>>().join("; "),
                None => paint("33", &format!("couldn't check: {}", opt(&prs["error"]))),
            },
        );
        let wf = &g["release_workflow"];
        if let Some(e) = wf["error"].as_str() {
            row("Release workflow", paint("33", &format!("couldn't check: {e}")));
        } else {
            let line = |x: &Value| format!("{} ({} {}) {}", opt(&x["title"]), opt(&x["branch"]), opt(&x["commit"]), dim(&opt(&x["url"])));
            let running = wf["running"].as_array().cloned().unwrap_or_default();
            let failed = wf["failed"].as_array().cloned().unwrap_or_default();
            if running.is_empty() && failed.is_empty() {
                let last = &wf["latest"];
                row(
                    "Release workflow",
                    if last.is_null() {
                        "no runs".into()
                    } else {
                        format!("nothing running · last run {}: {}", opt(&last["title"]), opt(&last["conclusion"]))
                    },
                );
            }
            for x in &running {
                row("Running", paint("36", &line(x)));
            }
            for x in &failed {
                row("Failed", paint("31", &line(x)));
            }
        }
    }

    println!("\n{} {}", paint("1;34", "==>"), paint("1", r["summary"].as_str().unwrap_or_default()));
}
