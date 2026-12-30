//! Sample backups for the demo: endpoint jobs in every state, and a
//! Management Server job with a month of history.

use super::*;
use crate::device_backups::{repo_for, save_destination, Status, StoredDestination};
use od_core::backup::{BackupPart, Content, Job, RunReport, RunState};
use od_core::schedule::Frequency;

const GB: u64 = 1 << 30;
const DAY: i64 = 60 * 24;

/// `time` (HH:MM, local) on the last day it passed, `days` earlier.
fn clock(time: &str, days: i64) -> DateTime<Utc> {
    use chrono::{Local, NaiveTime, TimeZone};
    let (now, t) = (Local::now(), NaiveTime::parse_from_str(time, "%H:%M").unwrap_or_default());
    let days = days + i64::from(now.time() <= t);
    let at = (now.date_naive() - Duration::days(days)).and_time(t);
    Local.from_local_datetime(&at).earliest().unwrap_or(now).with_timezone(&Utc)
}

fn part(content: Content, item: &str, at: DateTime<Utc>, total: u64, added: u64, files: u64) -> BackupPart {
    let id = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
    BackupPart { id, content, item: item.into(), taken_at: at, total_bytes: total, added_bytes: added, files, unreadable: 0 }
}

/// What one backup of `host` holds. `new` is the share of changed data.
fn parts(host: &str, contents: &std::collections::BTreeSet<Content>, at: DateTime<Utc>, new: u64, r: &mut Rng) -> Vec<BackupPart> {
    // The same endpoint has about the same data every day.
    let base = host.bytes().map(u64::from).sum::<u64>() % 40 + 12;
    let mut out = vec![];
    for c in contents {
        let mut add = |item: &str, gb: u64, files: u64| {
            let total = gb * GB + r.range(1, GB);
            out.push(part(*c, item, at, total, total / 100 * new + r.range(1, GB / 8), files + r.range(0, 90)));
        };
        match c {
            Content::Guests => {
                for (item, gb) in [("101 hq-dc-01", 64), ("102 erp-app", 118), ("103 erp-db", 210), ("110 wiki", 22)] {
                    add(item, gb, 1);
                }
            }
            Content::ProxmoxHost => add("", 1, 640),
            Content::WholeComputer => add("", base * 6, 214_000),
            Content::Databases => add("PostgreSQL", 86, 1),
            Content::Containers => add("", 9, 5_300),
            Content::Contacts => add("", 0, 1),
            _ => add("", base, 48_000),
        }
    }
    out
}

fn add_run(s: &AppState, repo: Uuid, job: &Job, at: DateTime<Utc>, parts: &[BackupPart]) -> Result<Uuid> {
    let id = Uuid::new_v4();
    let c = s.db.lock();
    c.execute(
        "INSERT INTO backup_runs(id, repo_id, job_id, job_name, taken_at, parts) VALUES (?, ?, ?, ?, ?, ?)",
        rusqlite::params![id.to_string(), repo.to_string(), job.id.to_string(), job.name, ts(at), serde_json::to_string(parts)?],
    )?;
    // Only its size is ever looked at.
    c.execute(
        "INSERT INTO backup_blobs(repo_id, kind, name, size, at) VALUES (?, 'data', ?, ?, ?)",
        rusqlite::params![repo.to_string(), id.simple().to_string(), parts.iter().map(|p| p.added_bytes as i64).sum::<i64>(), ts(at)],
    )?;
    Ok(id)
}

pub async fn seed(s: &AppState, api: &Api, eps: &[(Uuid, &Machine)], ou: &impl Fn(&str) -> Option<Uuid>, r: &mut Rng) -> Result<()> {
    let ep = |h: &str| eps.iter().find(|(_, b)| b.host == h).map(|(i, _)| *i);
    let folder = std::path::absolute(&s.info.data_dir)?.join("demo-backups");
    // Saved directly: the page's own way tries the storage first.
    let store = |name: &str, d: Value| -> Result<Uuid> {
        let id = Uuid::new_v4();
        save_destination(s, &StoredDestination { id, name: name.into(), destination: serde_json::from_value(d)? })?;
        Ok(id)
    };
    std::fs::create_dir_all(&folder)?;
    let nas = store("Backup NAS", json!({ "type": "local", "path": folder }))?;
    let offsite = store(
        "Off-site storage",
        json!({
            "type": "s3", "endpoint": "https://s3.example.com", "region": "eu-west-1", "bucket": "harborline-backups",
            "prefix": "endpoints", "access_key": "DEMO", "secret_key": "demo"
        }),
    )?;
    let daily = |time: &str| json!({ "frequency": "daily", "time": time });
    let keep = json!({ "last": 3, "daily": 7, "weekly": 4, "monthly": 6 });

    for (name, scope, what, to, schedule, enabled) in [
        (
            "Staff computers",
            json!({ "type": "org_units", "ids": [ou("Laptops"), ou("Desktops")] }),
            json!({ "preset": "peoples_files" }),
            vec![nas, offsite],
            daily("12:30"),
            true,
        ),
        (
            "Office servers",
            json!({ "type": "endpoints", "ids": [ep("HQ-FS-01"), ep("HQ-WEB-01"), ep("HQ-DB-01")] }),
            json!({ "preset": "disaster_recovery" }),
            vec![nas],
            daily("01:00"),
            true,
        ),
        (
            "Virtual machines",
            json!({ "type": "endpoints", "ids": [ep(PROXMOX)] }),
            json!({ "preset": "virtual_machines" }),
            vec![nas, offsite],
            daily("02:30"),
            true,
        ),
        (
            "Rotterdam containers",
            json!({ "type": "endpoints", "ids": [ep("RTM-DOCK-01")] }),
            json!({ "contents": ["containers"] }),
            vec![offsite],
            json!({ "frequency": "every", "every": 4, "unit": "hours" }),
            true,
        ),
        (
            "Warehouse scanners",
            json!({ "type": "org_units", "ids": [ou("Handhelds")] }),
            json!({ "contents": ["phone_files"] }),
            vec![nas],
            json!({ "frequency": "weekly", "time": "20:00", "weekday": 6 }),
            false,
        ),
    ] {
        api.post(
            "/device-backups/jobs",
            json!({ "name": name, "enabled": enabled, "scope": scope, "what": what, "destinations": to, "schedule": schedule, "keep": keep }),
        )
        .await?;
    }

    let views = api.get("/device-backups/jobs").await?;
    for j in s.db.backup_jobs()? {
        let covered = views.as_array().into_iter().flatten().find(|v| v["id"] == json!(j.id)).map(|v| v["devices"].clone());
        for d in covered.iter().flat_map(|v| v.as_array().into_iter().flatten()) {
            let eid = id(d)?;
            let Some((_, b)) = eps.iter().find(|(i, _)| *i == eid) else { continue };
            let contents: std::collections::BTreeSet<Content> = serde_json::from_value(d["contents"].clone())?;
            if !j.enabled || contents.is_empty() || d["agent_too_old"] == json!(true) {
                continue;
            }
            let Some(e) = s.db.get_endpoint(eid)? else { continue };
            for (n, dest) in j.destinations.iter().enumerate() {
                let repo = repo_for(s, &e, *dest)?;
                let away = b.offline_for.unwrap_or(0);
                let mut newest = None;
                // As the retention policy leaves them: 7 daily, then weekly.
                for (i, days) in [0, 1, 2, 3, 4, 5, 6, 13, 20, 27].into_iter().enumerate().rev() {
                    let at = match j.schedule.frequency {
                        Frequency::Every => ago(days * DAY + 60 * 4),
                        _ => clock(&j.schedule.time, days) + Duration::minutes(r.range(0, 5) as i64 + n as i64),
                    };
                    let failing = b.host == "HQ-FS-01" && days < 3;
                    if at > ago(away) || failing {
                        continue;
                    }
                    let run = add_run(s, repo.id, &j, at, &parts(b.host, &contents, at, if i == 9 { 55 } else { 1 }, r))?;
                    newest = Some((run, at));
                }
                let Some((run_id, at)) = newest else { continue };
                let (state, message, failures, waiting) = match b.host {
                    "HQ-FS-01" => (RunState::Failed, "The volume D:\\ couldn't be read: the device is not ready", 3, None),
                    "RTM-DOCK-01" => (RunState::Queued, "The Management Server can't be reached", 0, Some(ago(60 * 3))),
                    _ => (RunState::Done, "", 0, None),
                };
                let ran = if state == RunState::Done { at } else { waiting.unwrap_or(clock(&j.schedule.time, 0)) };
                s.db.save_backup_status(&Status {
                    last: RunReport {
                        run_id,
                        job_id: j.id,
                        repo_id: repo.id,
                        state,
                        started_at: ran,
                        message: message.into(),
                        parts: vec![],
                        next_run_at: Some(clock(&j.schedule.time, -1)),
                    },
                    at: ran,
                    last_success_at: Some(at),
                    failures,
                    waiting_since: waiting,
                    late: false,
                })?;
                s.db.lock().execute(
                    "UPDATE backup_repos SET verified_at = ? WHERE id = ?",
                    [ts(ago(DAY * r.range(1, 6) as i64)), repo.id.to_string()],
                )?;
            }
        }
    }
    server(s, api, nas, r).await
}

/// The Management Server's own job and its history.
async fn server(s: &AppState, api: &Api, repository: Uuid, r: &mut Rng) -> Result<()> {
    let plan = api
        .post(
            "/backups/plans",
            json!({
                "name": "Management Server", "repository": repository, "schedule": { "frequency": "daily", "time": "03:00" },
                "retention": { "keep_last": 14, "max_age_days": 0 }, "encrypt": true, "passphrase": PASSWORD, "enabled": true
            }),
        )
        .await?;
    let plan = id(&plan)?;
    let name = |at: DateTime<Utc>| format!("opendirectory-{DOMAIN}-{}.odbackup", at.format("%Y%m%d-%H%M%S"));
    let add = |kind: &str, at: DateTime<Utc>, secs: i64, by: &str, retry: u32, bytes: u64, error: &str, removed: Vec<String>| {
        let end = at + Duration::seconds(secs);
        let ok = error.is_empty();
        let mut log = vec![json!({ "at": at, "text": "Started" })];
        if ok {
            log.push(json!({ "at": at + Duration::seconds(1), "text": format!("{} the backup file", if kind == "backup" { "Created and encrypted" } else { "Opened and checked" }) }));
            log.push(json!({ "at": end, "text": "Finished" }));
        } else {
            log.push(json!({ "at": end, "text": format!("Failed: {error}") }));
        }
        let run = Uuid::new_v4();
        let data = json!({
            "id": run, "kind": kind, "ok": ok, "started_at": at, "finished_at": end, "by": by, "retry": retry, "repository": "Backup NAS",
            "file": if ok { name(if kind == "check" { clock("03:00", 2) } else { at }) } else { String::new() }, "bytes": bytes, "encrypted": ok,
            "contents": ok.then(|| json!({ "users": 44, "groups": 21, "endpoints": 24, "policies": 14 })),
            "server_version": env!("CARGO_PKG_VERSION"), "error": error, "removed": removed, "log": log
        });
        s.db.add_backup_plan_run(plan, run, at, &data.to_string())
    };
    let made = |day: i64| clock("03:00", day);
    for day in (0..30).rev() {
        let at = made(day);
        let bytes = 186_000 + (30 - day as u64) * 950 + r.range(0, 700);
        let removed = if day < 16 { vec![name(made(day + 14))] } else { vec![] };
        if day == 9 {
            add("backup", at, 21, "Schedule", 0, 0, "The repository can't be reached: connection timed out", vec![])?;
            add("backup", at + Duration::minutes(5), 4, "Schedule", 1, bytes, "", removed)?;
        } else {
            add("backup", at, 3 + r.range(0, 2) as i64, "Schedule", 0, bytes, "", removed)?;
        }
    }
    add("check", clock("03:00", 2) + Duration::hours(6), 2, ACCOUNTS[0].username, 0, 213_000, "", vec![])?;
    if let Some(mut p) = crate::api::backups::load_all(s)?.into_iter().find(|p| p.id == plan) {
        let last = made(0);
        p.created_at = ago(41 * DAY);
        p.last_run_at = Some(last);
        p.last_success_at = Some(last);
        p.last_ok = Some(true);
        p.last_message = format!("Stored {}", name(last));
        s.db.upsert_backup_plan(p.id, &p.name, &s.sealer.seal(&serde_json::to_vec(&p)?)?)?;
    }
    Ok(())
}

/// "Back up now" on a demo endpoint finishes right away.
pub fn simulate(s: &AppState, endpoint: Uuid) -> Result<()> {
    let due: Vec<String> = {
        let c = s.db.lock();
        let mut st = c.prepare("SELECT job_id FROM backup_run_now WHERE endpoint_id = ?")?;
        let v = st.query_map([endpoint.to_string()], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
        v
    };
    if due.is_empty() {
        return Ok(());
    }
    s.db.lock().execute("DELETE FROM backup_run_now WHERE endpoint_id = ?", [endpoint.to_string()])?;
    let Some(e) = s.db.get_endpoint(endpoint)? else { return Ok(()) };
    let mut r = Rng(Utc::now().timestamp() as u64);
    for j in s.db.backup_jobs()?.into_iter().filter(|j| due.contains(&j.id.to_string())) {
        let contents = j.what.for_device(e.id, crate::device_backups::platform(&e), &e.inventory.disks).contents;
        for dest in &j.destinations {
            let (repo, now) = (repo_for(s, &e, *dest)?, Utc::now());
            let run_id = add_run(s, repo.id, &j, now, &parts(&e.hostname, &contents, now, 0, &mut r))?;
            s.db.save_backup_status(&Status {
                last: RunReport {
                    run_id,
                    job_id: j.id,
                    repo_id: repo.id,
                    state: RunState::Done,
                    started_at: now,
                    message: String::new(),
                    parts: vec![],
                    next_run_at: Some(now + Duration::days(1)),
                },
                at: now,
                last_success_at: Some(now),
                failures: 0,
                waiting_since: None,
                late: false,
            })?;
        }
    }
    Ok(())
}

/// Folders to click through when choosing what to restore.
pub fn browse(path: &str) -> Vec<Value> {
    let folder = |n: &str| json!({ "name": n, "folder": true, "size": 0 });
    let file = |n: &str, size: u64| json!({ "name": n, "folder": false, "size": size });
    match path.split('/').filter(|p| !p.is_empty()).count() {
        0 => vec![folder("Desktop"), folder("Documents"), folder("Pictures")],
        1 => vec![
            folder("Projects"),
            file("Budget 2027.xlsx", 84_120),
            file("Meeting notes.docx", 31_744),
            file("Route plan.pdf", 1_204_224),
        ],
        2 => vec![file("Checklist.txt", 2_310), file("Overview.pptx", 4_718_592)],
        _ => vec![],
    }
}
