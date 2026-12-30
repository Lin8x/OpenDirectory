//! What each kind of content is on this device.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use anyhow::{bail, Result};
use od_backup::device::{self, From, Item, Person};
use od_core::backup::{within, Content, DeviceJob, Drives, GuestMode, Guests};
use serde::Deserialize;

use crate::state::data_dir;
use crate::util;

fn notes_dir() -> PathBuf {
    device::notes_dir(&data_dir())
}

fn write_note(name: &str, text: &str) -> Result<PathBuf> {
    od_backup::private::private_dir(&notes_dir())?;
    let p = notes_dir().join(name);
    util::write_file(&p, text)?;
    Ok(p)
}

/// Things that are rebuilt on their own and only make backups bigger.
const JUNK: &[&str] = &[
    ".cache",
    ".Trash",
    "**/Trash/files",
    "**/Trash/info",
    "Library/Caches",
    "AppData/Local/Temp",
    "**/AppData/Local/Microsoft/Windows/INetCache",
    "**/AppData/Local/*/User Data/*/Cache",
    "**/AppData/Local/*/User Data/*/Code Cache",
    "**/node_modules/.cache",
];

fn paths(content: Content, paths: Vec<PathBuf>, exclude: Vec<String>) -> Item {
    Item { content, name: String::new(), from: From::Paths { paths, exclude } }
}

fn command(content: Content, name: &str, argv: &[&str], file_name: &str) -> Item {
    let argv = argv.iter().map(|a| a.to_string()).collect();
    Item { content, name: name.into(), from: From::Command { argv, file_name: file_name.into() } }
}

/// Everything a job covers here. `problems` are parts that can't be backed
/// up; the rest still is, but the run counts as failed.
pub async fn items(job: &DeviceJob, problems: &mut Vec<String>) -> Vec<Item> {
    let mut out = drives(&job.drives, &job.exclude, &mounted(), problems);
    for c in &job.contents {
        let found = match c {
            Content::Users => users(&job.exclude).await,
            Content::WholeComputer => whole(&[&job.exclude[..], &patterns(&job.drives.skip)].concat()).await,
            Content::Files if job.paths.is_empty() => Ok(vec![]),
            Content::Files => Ok(vec![paths(*c, job.paths.iter().map(PathBuf::from).collect(), job.exclude.clone())]),
            Content::Command => Ok(vec![shell(&job.command)]),
            Content::Databases => databases().await,
            Content::Containers => containers(problems).await,
            Content::Guests => guests(&job.guests).await,
            Content::ProxmoxHost => {
                let p = ["/etc", "/root", "/var/lib/pve-cluster/config.db", "/usr/local/bin", "/var/spool/cron"];
                Ok(vec![paths(*c, p.iter().map(PathBuf::from).collect(), vec![])])
            }
            Content::PhoneFiles | Content::Contacts => Ok(vec![]),
        };
        match found {
            Ok(v) => out.extend(v),
            Err(e) => problems.push(format!("{e:#}")),
        }
    }
    out
}

/// Where disks are mounted right now.
fn mounted() -> Vec<String> {
    sysinfo::Disks::new_with_refreshed_list().list().iter().map(|d| d.mount_point().to_string_lossy().into_owned()).collect()
}

fn patterns(mounts: &[String]) -> Vec<String> {
    mounts.iter().map(|m| m.replace('\\', "/")).collect()
}

/// Whole drives besides the system drive. One that isn't mounted is an empty
/// folder, which must not pass for a good backup.
fn drives(d: &Drives, exclude: &[String], mounted: &[String], problems: &mut Vec<String>) -> Vec<Item> {
    let mut out = vec![];
    for m in &d.mounts {
        if !mounted.contains(m) {
            if d.picked {
                problems.push(format!("the drive {m} isn't connected to this computer"));
            }
            continue;
        }
        let inside: Vec<String> = d.skip.iter().filter(|s| *s != m && within(s, m)).cloned().collect();
        let mut ex = [exclude, &patterns(&inside)].concat();
        ex.extend(device::own_folders(&data_dir()).map(|p| p.to_string_lossy().replace('\\', "/")));
        ex.extend(["System Volume Information", "$Recycle.Bin", "lost+found", ".Spotlight-V100", ".fseventsd"].map(String::from));
        out.push(Item { name: m.clone(), ..paths(Content::Files, vec![m.into()], ex) });
    }
    out
}

fn shell(cmd: &str) -> Item {
    if cfg!(windows) {
        command(Content::Command, "", &["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", cmd], "output")
    } else {
        // pipefail: `dump | gzip` must fail when the dump does.
        let sh = if Path::new("/bin/bash").exists() { vec!["/bin/bash", "-o", "pipefail", "-c", cmd] } else { vec!["/bin/sh", "-c", cmd] };
        command(Content::Command, "", &sh, "output")
    }
}

/// People in an `/etc/passwd`, with root because servers are often run as it.
#[cfg(any(target_os = "linux", test))]
fn passwd_people(text: &str) -> Vec<Person> {
    let mut v = vec![];
    for l in text.lines() {
        let f: Vec<&str> = l.split(':').collect();
        let [name, _, uid, _, gecos, home, shell] = f[..] else { continue };
        let uid: u32 = uid.parse().unwrap_or(0);
        let person = (1000..60000).contains(&uid) && !shell.ends_with("nologin") && !shell.ends_with("/false");
        if (person || name == "root") && home.len() > 1 {
            let full = gecos.split(',').next().unwrap_or("").to_string();
            v.push(Person { name: name.into(), full_name: full, home: home.into() });
        }
    }
    v
}

pub async fn people() -> Result<Vec<Person>> {
    #[cfg(target_os = "linux")]
    {
        Ok(passwd_people(&std::fs::read_to_string("/etc/passwd")?))
    }
    #[cfg(target_os = "macos")]
    {
        let o = util::run("dscl", &[".", "-list", "/Users", "NFSHomeDirectory"]).await?;
        let mut v = vec![];
        for l in o.stdout.lines() {
            let Some((name, home)) = l.split_once(char::is_whitespace) else { continue };
            let home = home.trim();
            if home.starts_with("/Users/") && Path::new(home).is_dir() {
                v.push(Person { name: name.into(), full_name: String::new(), home: home.into() });
            }
        }
        Ok(v)
    }
    #[cfg(windows)]
    {
        #[derive(Deserialize)]
        struct P {
            path: String,
            name: String,
        }
        let ps = "$p = Get-CimInstance Win32_UserProfile | Where-Object { -not $_.Special } | ForEach-Object { \
                  $n = try { (New-Object Security.Principal.SecurityIdentifier $_.SID).Translate([Security.Principal.NTAccount]).Value } catch { Split-Path $_.LocalPath -Leaf }; \
                  [pscustomobject]@{ path = $_.LocalPath; name = $n } }; ConvertTo-Json -InputObject @($p) -Compress";
        let o = util::powershell(ps, None).await?;
        if !o.ok() {
            bail!("listing the people on this computer: {}", o.message());
        }
        let v: Vec<P> = serde_json::from_str(o.stdout.trim())?;
        Ok(v.into_iter()
            .map(|p| Person { name: p.name.rsplit('\\').next().unwrap_or("").into(), full_name: String::new(), home: p.path.into() })
            .collect())
    }
}

async fn users(exclude: &[String]) -> Result<Vec<Item>> {
    let people = people().await?;
    let homes: Vec<PathBuf> = people.iter().map(|p| p.home.clone()).filter(|h| h.is_dir()).collect();
    if homes.is_empty() {
        bail!("nobody has a home folder on this device");
    }
    let mut all = homes;
    all.push(write_note("users.json", &serde_json::to_string_pretty(&people)?)?);
    // Not having the list of apps is no reason to lose people's files.
    match crate::manage::software::list().await {
        Ok(apps) => all.push(write_note("apps.json", &serde_json::to_string_pretty(&apps)?)?),
        Err(e) => tracing::warn!("backup: listing apps: {e:#}"),
    }
    Ok(vec![paths(Content::Users, all, JUNK.iter().map(|s| s.to_string()).chain(exclude.iter().cloned()).collect())])
}

async fn whole(exclude: &[String]) -> Result<Vec<Item>> {
    let mut ex: Vec<String> = exclude.to_vec();
    ex.extend(device::own_folders(&data_dir()).map(|p| p.to_string_lossy().replace('\\', "/")));
    if cfg!(target_os = "linux") {
        // Not files on a disk, or refilled at start.
        for d in
            ["/proc", "/sys", "/dev", "/run", "/tmp", "/var/tmp", "/mnt", "/media", "/lost+found", "/swapfile", "/swap.img", "/var/cache"]
        {
            ex.push(d.into());
        }
        return Ok(vec![paths(Content::WholeComputer, vec!["/".into()], ex)]);
    }
    if cfg!(target_os = "macos") {
        for d in
            ["/System", "/Volumes", "/dev", "/private/var/vm", "/private/tmp", "/private/var/folders", "/.Spotlight-V100", "/.fseventsd"]
        {
            ex.push(d.into());
        }
        return Ok(vec![paths(Content::WholeComputer, vec!["/".into()], ex)]);
    }
    ex.extend(["pagefile.sys", "swapfile.sys", "hiberfil.sys", "System Volume Information", "$Recycle.Bin"].map(String::from));
    let drive = std::env::var("SystemDrive").unwrap_or("C:".into());
    Ok(vec![paths(Content::WholeComputer, vec![format!("{drive}\\").into()], ex)])
}

/// Database servers running here, dumped with their own tools so the copy is
/// consistent while they are in use.
async fn databases() -> Result<Vec<Item>> {
    #[allow(unused_mut)] // none on Windows yet
    let mut v = vec![];
    #[cfg(unix)]
    {
        let running = |names: &[&str]| {
            let mut s = sysinfo::System::new();
            s.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
            s.processes().values().any(|p| names.contains(&&*p.name().to_string_lossy()))
        };
        // A server inside a container is backed up with the container.
        if running(&["postgres", "postmaster"]) && util::which("pg_dumpall") {
            let argv: &[&str] = if util::which("runuser") {
                &["runuser", "-u", "postgres", "--", "pg_dumpall"]
            } else {
                &["sudo", "-n", "-u", "postgres", "pg_dumpall"]
            };
            v.push(command(Content::Databases, "PostgreSQL", argv, "postgresql.sql"));
        }
        if running(&["mysqld", "mariadbd"]) {
            if let Some(t) = ["mariadb-dump", "mysqldump"].into_iter().find(|t| util::which(t)) {
                let argv = [t, "--all-databases", "--single-transaction", "--routines", "--events", "--triggers"];
                v.push(command(Content::Databases, "MySQL", &argv, "mysql.sql"));
            }
        }
        if running(&["mongod"]) && util::which("mongodump") {
            v.push(command(Content::Databases, "MongoDB", &["mongodump", "--archive", "--quiet"], "mongodb.archive"));
        }
        if running(&["redis-server", "valkey-server"]) {
            if let Some(t) = ["redis-cli", "valkey-cli"].into_iter().find(|t| util::which(t)) {
                v.push(command(Content::Databases, "Redis", &[t, "--rdb", "-"], "redis.rdb"));
            }
        }
    }
    Ok(v)
}

/// Docker or Podman: every container's settings and its volumes. Images come
/// from their registry again.
async fn containers(problems: &mut Vec<String>) -> Result<Vec<Item>> {
    let Some(tool) = ["docker", "podman"].into_iter().find(|t| util::which(t)) else { return Ok(vec![]) };
    let ids = util::run(tool, &["ps", "-aq"]).await?;
    if !ids.ok() {
        // Installed but not started: nothing is running that could change.
        tracing::info!("backup: {tool}: {}", ids.message());
        return Ok(vec![]);
    }
    let ids: Vec<&str> = ids.stdout.split_whitespace().collect();
    if ids.is_empty() {
        return Ok(vec![]);
    }
    let o = util::run(tool, &[&["inspect"], &ids[..]].concat()).await?;
    if !o.ok() {
        bail!("{tool} inspect: {}", o.message());
    }
    let mut all = vec![];
    let mut hidden = vec![];
    for (path, volume) in mounts(&o.stdout)? {
        match volume {
            _ if path.exists() => all.push(path),
            Some(name) => hidden.push(name),
            None => tracing::info!("backup: {} is no longer there", path.display()),
        }
    }
    if !hidden.is_empty() {
        // Docker Desktop keeps volumes on the disk of its own virtual machine.
        problems.push(format!(
            "These {tool} volumes were not backed up, because {tool} keeps them where this computer can't read them: {}. Use a bind mount, or a job with a command that exports them",
            hidden.join(", ")
        ));
    }
    all.push(write_note("containers.json", &o.stdout)?);
    Ok(vec![paths(Content::Containers, all, vec![])])
}

/// Volumes, folders and compose files that `docker inspect` names, each
/// with the name of the volume if it is one.
fn mounts(inspect: &str) -> Result<BTreeMap<PathBuf, Option<String>>> {
    let v: Vec<serde_json::Value> = serde_json::from_str(inspect)?;
    let mut out = BTreeMap::new();
    for c in &v {
        for m in c["Mounts"].as_array().into_iter().flatten() {
            let kind = m["Type"].as_str().unwrap_or("");
            let Some(src) = m["Source"].as_str().map(on_host).filter(|s| absolute(s)) else { continue };
            // Mapped system folders belong to the computer, not the container.
            let system = ["/", "/proc", "/sys", "/dev", "/run", "/var/run", "/etc", "/usr", "/tmp"]
                .iter()
                .any(|s| src == *s || (*s != "/" && *s != "/etc" && src.starts_with(&format!("{s}/"))));
            if kind == "volume" {
                let name = m["Name"].as_str().unwrap_or(&src).to_string();
                out.insert(PathBuf::from(src), Some(name));
            } else if kind == "bind" && !system {
                out.entry(PathBuf::from(src)).or_insert(None);
            }
        }
        if let Some(f) = c["Config"]["Labels"]["com.docker.compose.project.config_files"].as_str() {
            for p in f.split(',').filter(|p| absolute(p)) {
                out.entry(PathBuf::from(p)).or_insert(None);
            }
        }
    }
    Ok(out)
}

/// Linux paths too: on Windows, Docker names volumes by the path in its
/// virtual machine.
fn absolute(p: &str) -> bool {
    p.starts_with('/') || Path::new(p).is_absolute()
}

/// The path on this computer of a folder that Docker Desktop shows as its
/// virtual machine sees it.
fn on_host(p: &str) -> String {
    if let Some(rest) = p.strip_prefix("/run/desktop/mnt/host/") {
        let (drive, rest) = rest.split_once('/').unwrap_or((rest, ""));
        if drive.len() == 1 {
            return format!("{}:\\{}", drive.to_uppercase(), rest.replace('/', "\\"));
        }
    }
    match p.strip_prefix("/host_mnt/") {
        Some(rest) => format!("/{rest}"),
        None => p.into(),
    }
}

/// The VMs and containers a job covers on this Proxmox VE host.
async fn guests(which: &Guests) -> Result<Vec<Item>> {
    let o = util::run("pvesh", &["get", "/cluster/resources", "--type", "vm", "--output-format", "json"]).await?;
    if !o.ok() {
        bail!("listing the Proxmox guests: {}", o.message());
    }
    let node = sysinfo::System::host_name().unwrap_or_default();
    let v = guest_items(&o.stdout, node.split('.').next().unwrap_or(""), which)?;
    if v.is_empty() {
        tracing::info!("backup: this job covers no guests on this Proxmox host");
    }
    Ok(v)
}

fn guest_items(json: &str, node: &str, which: &Guests) -> Result<Vec<Item>> {
    #[derive(Deserialize)]
    struct G {
        vmid: u32,
        #[serde(default)]
        name: String,
        node: String,
        #[serde(rename = "type")]
        kind: String,
    }
    let mut all: Vec<G> = serde_json::from_str(json)?;
    all.retain(|g| g.node == node && which.includes(g.vmid));
    all.sort_by_key(|g| g.vmid);
    let mode = match which.mode {
        GuestMode::Snapshot => "snapshot",
        GuestMode::Suspend => "suspend",
        GuestMode::Stop => "stop",
    };
    Ok(all
        .into_iter()
        .map(|g| {
            let (id, ext) = (g.vmid.to_string(), if g.kind == "lxc" { "tar" } else { "vma" });
            // Not compressed here: that would hide what hasn't changed.
            let argv = ["vzdump", &id, "--stdout", "1", "--mode", mode, "--compress", "0", "--quiet", "1"];
            command(Content::Guests, &format!("{id} {}", g.name), &argv, &format!("{}-{id}.{ext}", g.kind))
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use od_core::backup::GuestPick;

    use super::*;

    #[test]
    fn people_are_not_services() {
        let p = passwd_people("root:x:0:0:root:/root:/bin/bash\ndaemon:x:1:1::/usr/sbin:/usr/sbin/nologin\navery:x:1000:1000:Avery Chen,,,:/home/avery:/bin/zsh\nnobody:x:65534:65534::/nonexistent:/bin/sh\nsvc:x:1001:1001::/srv:/usr/sbin/nologin\n");
        assert_eq!(p.iter().map(|p| p.name.as_str()).collect::<Vec<_>>(), ["root", "avery"]);
        assert_eq!(p[1].full_name, "Avery Chen");
    }

    #[test]
    fn container_mounts() {
        let j = r#"[{"Mounts":[{"Type":"volume","Name":"db","Source":"/var/lib/docker/volumes/db/_data"},{"Type":"bind","Source":"/srv/app"},
            {"Type":"bind","Source":"/var/run/docker.sock"},{"Type":"bind","Source":"/"},{"Type":"bind","Source":"/etc/app"},{"Type":"tmpfs","Source":""}],
            "Config":{"Labels":{"com.docker.compose.project.config_files":"/srv/compose.yml"}}},{"Mounts":[],"Config":{"Labels":null}}]"#;
        let m = mounts(j).unwrap();
        let want = [("/etc/app", None), ("/srv/app", None), ("/srv/compose.yml", None), ("/var/lib/docker/volumes/db/_data", Some("db"))];
        assert_eq!(m, want.map(|(p, v)| (PathBuf::from(p), v.map(String::from))).into());
        // Folders as Docker Desktop names them on Windows and macOS.
        assert_eq!(on_host("/run/desktop/mnt/host/c/apps/web"), r"C:\apps\web");
        assert_eq!(on_host("/host_mnt/Users/avery/web"), "/Users/avery/web");
        assert_eq!(on_host("/srv/app"), "/srv/app");
    }

    #[test]
    fn picked_drives_must_be_there() {
        let names = |l: &[&str]| l.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        let mut d = Drives { mounts: names(&["/srv", "/mnt/usb"]), skip: names(&["/srv/db", "/home"]), picked: true };
        let mut problems = vec![];
        let v = drives(&d, &names(&["*.tmp"]), &names(&["/", "/srv"]), &mut problems);
        assert_eq!((v.len(), v[0].name.as_str()), (1, "/srv"));
        let From::Paths { exclude, .. } = &v[0].from else { panic!() };
        assert!(exclude.contains(&"/srv/db".into()) && exclude.contains(&"*.tmp".into()) && !exclude.contains(&"/home".into()));
        assert!(problems.len() == 1 && problems[0].contains("/mnt/usb"));
        // A built-in disk that is gone was replaced, not forgotten.
        d.picked = false;
        drives(&d, &[], &names(&["/srv"]), &mut problems);
        assert_eq!(problems.len(), 1);
    }

    #[test]
    fn proxmox_guests_of_this_node() {
        let j = r#"[{"vmid":200,"name":"dns","node":"pve-01","type":"lxc"},{"vmid":100,"name":"erp","node":"pve-01","type":"qemu","status":"stopped"},{"vmid":300,"node":"pve-02","type":"qemu"}]"#;
        let g = guest_items(j, "pve-01", &Guests::default()).unwrap();
        assert_eq!(g.iter().map(|i| i.name.as_str()).collect::<Vec<_>>(), ["100 erp", "200 dns"]);
        let From::Command { argv, file_name } = &g[1].from else { panic!() };
        assert_eq!((argv[1].as_str(), file_name.as_str()), ("200", "lxc-200.tar"));
        let but = |pick| Guests { pick, ids: [100].into(), mode: GuestMode::Stop };
        let names = |w: &Guests| guest_items(j, "pve-01", w).unwrap().into_iter().map(|i| i.name).collect::<Vec<_>>();
        assert_eq!(names(&but(GuestPick::Only)), ["100 erp"]);
        assert_eq!(names(&but(GuestPick::Except)), ["200 dns"]);
        let From::Command { argv, .. } = &guest_items(j, "pve-01", &but(GuestPick::Only)).unwrap()[0].from else { panic!() };
        assert!(argv.join(" ").contains("--mode stop"));
    }
}
