//! Putting backups back: on this device or from another one, in place or into
//! a folder, or as a test that changes nothing.
//!
//! Files are first restored into a private folder and checked, then moved
//! into place, so a broken connection never leaves half a file behind.

use std::collections::BTreeMap;
use std::io::{BufReader, Read, Write};
use std::path::{Component, Path, PathBuf};
use std::process::{Command, Stdio};

use anyhow::{bail, Context, Result};
use od_core::backup::{BackupPart, Content, Existing, RestoreOptions};
use uuid::Uuid;

use super::store::space;
use super::{Host, Person, HOME, NOTES};
use crate::private::private_dir;
use crate::Repo;

pub fn restore(host: &dyn Host, repo: &Repo, parts: &[BackupPart], path: &str, o: &RestoreOptions) -> Result<String> {
    let people = host.people();
    let mut log = vec![];
    if o.test {
        log.push("Test only: nothing on this device was changed. Every file was read back and checked.".into());
    }
    let mut apps = None;
    for p in parts {
        let name = if p.item.is_empty() { String::new() } else { format!("{}: ", p.item) };
        let cx = Cx { home: host.data_dir(), repo, o, people: &people };
        let text = cx.part(p, path).with_context(|| format!("{name}not restored"))?;
        log.push(format!("{name}{text}"));
        if p.content == Content::Users && o.apps {
            apps = cx.note(&p.id, "apps.json");
        }
    }
    if o.apps {
        log.push(apps.map_or("This backup has no list of apps.".into(), |a| host.install_apps(&a, o.test)));
    }
    Ok(log.join("\n"))
}

struct Cx<'a> {
    /// The agent's private folder.
    home: PathBuf,
    repo: &'a Repo,
    o: &'a RestoreOptions,
    people: &'a [Person],
}

/// Is `program` on PATH?
fn which(program: &str) -> bool {
    std::env::var_os("PATH")
        .is_some_and(|p| std::env::split_paths(&p).any(|d| d.join(program).is_file() || d.join(format!("{program}.exe")).is_file()))
}

impl Cx<'_> {
    fn part(&self, p: &BackupPart, path: &str) -> Result<String> {
        match p.content {
            Content::Databases | Content::Guests | Content::Command => self.stream(p),
            Content::Contacts => self.contacts(p),
            _ => self.files(p, path),
        }
    }

    /// Standard files that any contacts app imports.
    fn contacts(&self, p: &BackupPart) -> Result<String> {
        let dir = match self.o.folder.trim() {
            "" => Path::new("/storage/emulated/0/Download"),
            f if Path::new(f).is_absolute() => Path::new(f),
            f => bail!("{f} isn't a full path"),
        };
        let found: Vec<(&str, String)> =
            ["contacts.vcf", "call-history.csv"].into_iter().filter_map(|n| Some((n, self.note(&p.id, n)?))).collect();
        if found.is_empty() {
            bail!("the backup has no contacts");
        }
        let count = found[0].1.matches("BEGIN:VCARD").count();
        if self.o.test {
            return Ok(format!("{count} contact(s), would be saved in {}", dir.display()));
        }
        std::fs::create_dir_all(dir)?;
        let mut names = vec![];
        for (n, text) in found {
            let dst = dir.join(n);
            let dst = if dst.exists() { beside(&dst) } else { dst };
            std::fs::write(&dst, text)?;
            names.push(dst.file_name().unwrap_or_default().to_string_lossy().into_owned());
        }
        let to = dir.display();
        Ok(match count {
            0 => format!("saved in {to}: {}", names.join(", ")),
            _ => format!("{count} contact(s) saved in {to}. Open \"{}\" on the phone to import them", names[0]),
        })
    }

    /// A file OpenDirectory wrote into the backup next to people's files.
    fn note(&self, id: &str, name: &str) -> Option<String> {
        let dirs = [
            self.home.clone(),
            PathBuf::from("/var/lib/opendirectory-agent"),
            PathBuf::from("/Library/Application Support/OpenDirectory/agent"),
            PathBuf::from("C:/ProgramData/OpenDirectory/agent"),
        ];
        dirs.iter().find_map(|d| {
            let mut out = vec![];
            for p in [inside(d), d.to_string_lossy().replace('\\', "/").trim_matches('/').to_string()] {
                if self.repo.dump(id, &format!("{p}/{HOME}/{NOTES}/{name}"), &mut out).is_ok() {
                    return String::from_utf8(out).ok();
                }
                out.clear();
            }
            None
        })
    }

    fn files(&self, p: &BackupPart, path: &str) -> Result<String> {
        let Cx { repo, o, people, .. } = *self;
        let folder = match o.folder.trim() {
            "" => None,
            f if Path::new(f).is_absolute() => Some(PathBuf::from(f)),
            f => bail!("{f} isn't a full path"),
        };
        let everything = path.trim_matches('/').is_empty();
        if folder.is_none() && everything && matches!(p.content, Content::WholeComputer | Content::ProxmoxHost) {
            // Overwriting a running system's own files leaves it broken.
            bail!(
            "a whole computer can't be restored over the one that is running. Choose a folder to restore it to, or pick the files you need"
        );
        }

        // Whose files go where.
        let mut map: Vec<(PathBuf, PathBuf)> = vec![];
        let mut owner = None;
        if folder.is_none() && p.content == Content::Users {
            let old: Vec<Person> = self.note(&p.id, "users.json").and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
            let wanted = |h: &str| {
                everything || Path::new(path.trim_matches('/')).starts_with(h) || Path::new(h).starts_with(path.trim_matches('/'))
            };
            let old: Vec<Person> = old.into_iter().filter(|u| wanted(&inside(&u.home))).collect();
            if !o.as_user.is_empty() {
                let to = people.iter().find(|x| x.name.eq_ignore_ascii_case(&o.as_user));
                let to = to.with_context(|| format!("{} has no account on this device", o.as_user))?;
                let [from] = &old[..] else { bail!("choose one person's files to put in {}'s home folder", o.as_user) };
                map.push((inside(&from.home).into(), to.home.clone()));
                owner = Some(to.clone());
            } else {
                let mut missing = vec![];
                for u in &old {
                    match people.iter().find(|x| x.name.eq_ignore_ascii_case(&u.name)) {
                        Some(x) => map.push((inside(&u.home).into(), x.home.clone())),
                        None => missing.push(u.name.clone()),
                    }
                }
                if !missing.is_empty() {
                    bail!(
                        "{} has no account on this device. Create it first, choose another account, or restore to a folder",
                        missing.join(", ")
                    );
                }
            }
        }

        let near = match &folder {
            // Same disk, so files are moved and not copied again.
            Some(f) if !o.test => {
                new_folder(f)?;
                f.clone()
            }
            _ => self.home.clone(),
        };
        if everything {
            if let Some((free, total)) = space(&near) {
                if free < p.total_bytes + total / 20 {
                    bail!("not enough free space: the backup needs {}, and {} is free", size(p.total_bytes), size(free));
                }
            }
        }
        let staging = Staging::new(&near)?;
        repo.restore_tree(&p.id, path, &staging.0)?;

        let stopped = if p.content == Content::Containers && folder.is_none() && !o.test { stop_containers() } else { vec![] };
        let mut done = Placed::default();
        let placed = place(&staging.0, Path::new(""), &mut done, o, &|rel: &Path| {
            if rel.components().any(|c| c.as_os_str() == NOTES) && p.content == Content::Users {
                return None;
            }
            Some(match &folder {
                Some(f) => f.join(rel),
                None => match map.iter().find_map(|(from, to)| rel.strip_prefix(from).ok().map(|r| to.join(r))) {
                    Some(t) => t,
                    None => native(rel),
                },
            })
        });
        start_containers(&stopped);
        placed?;
        if let (Some(u), false) = (&owner, o.test) {
            for f in &done.written {
                give_to(f, u);
            }
        }
        Ok(done.summary(o.test))
    }

    fn stream(&self, p: &BackupPart) -> Result<String> {
        let Cx { repo, o, .. } = *self;
        let name = stream_name(repo, p)?;
        let into = if o.folder.trim().is_empty() { loader(p, &name, o)? } else { None };
        if o.test {
            let mut c = Count(0);
            repo.dump(&p.id, &name, &mut c)?;
            return Ok(match into {
                Some((_, what)) => format!("{}, would be {what}", size(c.0)),
                None => format!("{}, would be saved as {name}", size(c.0)),
            });
        }
        let Some((argv, what)) = into else {
            let dir = match o.folder.trim() {
                "" => self.home.join("restored"),
                f if Path::new(f).is_absolute() => PathBuf::from(f),
                f => bail!("{f} isn't a full path"),
            };
            if o.folder.trim().is_empty() {
                private_dir(&dir)?;
            } else {
                new_folder(&dir)?;
            }
            if let Some((free, _)) = space(&dir).filter(|(free, _)| *free < p.total_bytes) {
                bail!("not enough free space: the backup needs {}, and {} is free", size(p.total_bytes), size(free));
            }
            let mut dst = dir.join(&name);
            if dst.symlink_metadata().is_ok() {
                match o.existing {
                    Existing::Skip => return Ok(format!("{} is already there", dst.display())),
                    Existing::KeepBoth => dst = beside(&dst),
                    Existing::Replace => {}
                }
            }
            let tmp = dir.join(format!(".od-{}", Uuid::new_v4()));
            let write = || -> Result<()> {
                let mut n = std::fs::OpenOptions::new();
                n.write(true).create_new(true);
                #[cfg(unix)]
                std::os::unix::fs::OpenOptionsExt::mode(&mut n, 0o600);
                let mut f = n.open(&tmp)?;
                repo.dump(&p.id, &name, &mut f)?;
                f.sync_all()?;
                Ok(std::fs::rename(&tmp, &dst)?)
            };
            write().inspect_err(|_| drop(std::fs::remove_file(&tmp)))?;
            return Ok(format!("saved as {}", dst.display()));
        };
        let mut child = Command::new(&argv[0])
            .args(&argv[1..])
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
            .with_context(|| format!("start {}", argv[0]))?;
        // Read what it says while it works, or a chatty program blocks.
        let mut err = child.stderr.take().context("no stderr")?;
        let said = std::thread::spawn(move || {
            let mut s = vec![];
            let _ = err.read_to_end(&mut s);
            String::from_utf8_lossy(&s).trim().to_string()
        });
        let mut stdin = child.stdin.take().context("no stdin")?;
        let sent = repo.dump(&p.id, &name, &mut stdin);
        drop(stdin);
        let status = child.wait()?;
        let said = said.join().unwrap_or_default();
        if !status.success() {
            let tail: Vec<&str> = said.lines().rev().take(5).collect();
            bail!("{} failed: {}", argv[0], tail.into_iter().rev().collect::<Vec<_>>().join("; "));
        }
        sent?;
        Ok(what)
    }
}

// ------------------------------------------------------------------ files

/// A path inside a snapshot, as a path on this device.
fn native(inside: &Path) -> PathBuf {
    if !cfg!(windows) {
        return Path::new("/").join(inside);
    }
    let mut c = inside.components().filter_map(|c| match c {
        Component::Normal(n) => Some(n.to_string_lossy().into_owned()),
        _ => None,
    });
    let drive = c.next().unwrap_or_default();
    let mut p = PathBuf::from(format!("{}:\\", drive.trim_end_matches(':')));
    p.extend(c);
    p
}

/// `/home/avery` or `C:\Users\avery`, as the engine stores it.
fn inside(home: &Path) -> String {
    home.to_string_lossy().replace('\\', "/").replace(':', "").trim_matches('/').to_string()
}

/// Deletes a private folder when it goes out of scope.
/// The folder an admin typed. On Windows everyone can open a new folder at
/// the top of a disk, so one made there is for administrators only.
fn new_folder(p: &Path) -> Result<()> {
    if cfg!(windows) && !p.exists() && p.parent().is_some_and(|d| d.parent().is_none()) {
        return private_dir(p);
    }
    std::fs::create_dir_all(p).with_context(|| format!("create {}", p.display()))
}

struct Staging(PathBuf);
impl Staging {
    fn new(near: &Path) -> Result<Staging> {
        let p = near.join(format!(".od-restore-{}", Uuid::new_v4()));
        private_dir(&p)?;
        Ok(Staging(p))
    }
}
impl Drop for Staging {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[derive(Default)]
struct Placed {
    new: u64,
    same: u64,
    replaced: u64,
    renamed: u64,
    skipped: u64,
    bytes: u64,
    /// For handing them to their new owner.
    written: Vec<PathBuf>,
}

impl Placed {
    fn summary(&self, test: bool) -> String {
        let mut t = vec![format!("{} file(s), {}", self.new + self.same + self.replaced + self.renamed + self.skipped, size(self.bytes))];
        let mut add = |n: u64, now: &str, would: &str| {
            if n > 0 {
                t.push(format!("{n} {}", if test { would } else { now }));
            }
        };
        add(self.new, "restored", "would be restored");
        add(self.same, "already up to date", "already up to date");
        add(self.replaced, "replaced", "would replace what is there now");
        add(self.renamed, "restored next to a newer version", "would be restored next to what is there now");
        add(self.skipped, "left alone because something is already there", "would be left alone because something is already there");
        t.join(", ")
    }
}

/// Move what was restored to where `to` says. Links on this device are never
/// followed, so nobody can point a restore at someone else's files.
fn place(root: &Path, rel: &Path, out: &mut Placed, o: &RestoreOptions, to: &dyn Fn(&Path) -> Option<PathBuf>) -> Result<()> {
    let mut entries: Vec<_> = std::fs::read_dir(root.join(rel))?.collect::<std::io::Result<_>>()?;
    entries.sort_by_key(|e| e.file_name());
    for e in entries {
        let rel = rel.join(e.file_name());
        let Some(dst) = to(&rel) else { continue };
        let src = e.path();
        let meta = src.symlink_metadata()?;
        let there = dst.symlink_metadata().ok();
        if meta.is_dir() {
            match &there {
                Some(t) if !t.is_dir() => bail!("{} is in the way: it isn't a folder", dst.display()),
                Some(_) => {}
                None if o.test => {}
                None => {
                    std::fs::create_dir_all(&dst).with_context(|| format!("create {}", dst.display()))?;
                    like(&dst, &meta);
                    out.written.push(dst.clone());
                }
            }
            place(root, &rel, out, o, to)?;
            if there.is_none() && !o.test {
                times(&dst, &meta);
            }
            continue;
        }
        out.bytes += if meta.is_file() { meta.len() } else { 0 };
        let mut target = dst.clone();
        if let Some(t) = &there {
            if same(&src, &meta, &dst, t) {
                out.same += 1;
                continue;
            }
            match o.existing {
                Existing::Skip => {
                    out.skipped += 1;
                    continue;
                }
                Existing::Replace if t.is_dir() => bail!("{} is in the way: it is a folder", dst.display()),
                Existing::Replace => out.replaced += 1,
                Existing::KeepBoth => {
                    target = beside(&dst);
                    out.renamed += 1;
                }
            }
        } else {
            out.new += 1;
        }
        if !o.test {
            put(&src, &meta, &target).with_context(|| format!("write {}", target.display()))?;
            out.written.push(target);
        }
    }
    Ok(())
}

fn same(a: &Path, am: &std::fs::Metadata, b: &Path, bm: &std::fs::Metadata) -> bool {
    if am.file_type().is_symlink() {
        return bm.file_type().is_symlink() && std::fs::read_link(a).ok() == std::fs::read_link(b).ok();
    }
    if !am.is_file() || !bm.is_file() || am.len() != bm.len() {
        return false;
    }
    let (Ok(a), Ok(b)) = (std::fs::File::open(a), std::fs::File::open(b)) else { return false };
    let (mut a, mut b) = (BufReader::new(a), BufReader::new(b));
    let (mut x, mut y) = ([0u8; 65536], [0u8; 65536]);
    loop {
        let Ok(n) = a.read(&mut x) else { return false };
        if n == 0 {
            return true;
        }
        if b.read_exact(&mut y[..n]).is_err() || x[..n] != y[..n] {
            return false;
        }
    }
}

/// `report (restored 2026-12-29).pdf`
fn beside(p: &Path) -> PathBuf {
    let stem = p.file_stem().unwrap_or_default().to_string_lossy().into_owned();
    let ext = p.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
    let day = chrono::Local::now().format("%Y-%m-%d");
    (1..)
        .map(|i| if i == 1 { format!("{stem} (restored {day}){ext}") } else { format!("{stem} (restored {day}, {i}){ext}") })
        .map(|n| p.with_file_name(n))
        .find(|n| n.symlink_metadata().is_err())
        .unwrap_or_else(|| p.to_path_buf())
}

fn put(src: &Path, meta: &std::fs::Metadata, dst: &Path) -> Result<()> {
    if let Some(d) = dst.parent() {
        std::fs::create_dir_all(d)?;
    }
    // On Windows a moved file keeps the permissions of the private folder, so
    // it is copied and gets those of the folder it lands in.
    if !cfg!(windows) && std::fs::rename(src, dst).is_ok() {
        return Ok(());
    }
    let tmp = dst.with_file_name(format!(".od-{}", Uuid::new_v4()));
    let copy = || -> Result<()> {
        if meta.file_type().is_symlink() {
            #[cfg(unix)]
            std::os::unix::fs::symlink(std::fs::read_link(src)?, &tmp)?;
            #[cfg(windows)]
            std::os::windows::fs::symlink_file(std::fs::read_link(src)?, &tmp)?;
        } else if meta.is_file() {
            std::fs::copy(src, &tmp)?;
            like(&tmp, meta);
            times(&tmp, meta);
        } else {
            // Sockets and pipes are made again by the program that uses them.
            return Ok(());
        }
        std::fs::rename(&tmp, dst)?;
        Ok(())
    };
    let r = copy();
    if r.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    r
}

/// The owner and permissions it had in the backup.
fn like(p: &Path, m: &std::fs::Metadata) {
    #[cfg(unix)]
    {
        use std::os::unix::fs::{lchown, MetadataExt};
        // Owner first: changing it clears setuid.
        let _ = lchown(p, Some(m.uid()), Some(m.gid()));
        let _ = std::fs::set_permissions(p, m.permissions());
    }
    #[cfg(not(unix))]
    let _ = (p, m);
}

fn times(p: &Path, m: &std::fs::Metadata) {
    if let (Ok(t), Ok(f)) = (m.modified(), std::fs::File::open(p)) {
        let _ = f.set_modified(t);
    }
}

fn give_to(p: &Path, u: &Person) {
    #[cfg(unix)]
    {
        use std::os::unix::fs::{lchown, MetadataExt};
        if let Ok(h) = u.home.metadata() {
            let _ = lchown(p, Some(h.uid()), Some(h.gid()));
        }
    }
    #[cfg(not(unix))]
    let _ = (p, u);
}

fn size(b: u64) -> String {
    let (mut v, mut u) = (b as f64, "bytes");
    for n in ["KB", "MB", "GB", "TB"] {
        if v < 1000.0 {
            break;
        }
        v /= 1000.0;
        u = n;
    }
    if u == "bytes" {
        format!("{b} bytes")
    } else {
        format!("{v:.1} {u}")
    }
}

// ------------------------------------------------------------------ containers

fn container_tool() -> Option<&'static str> {
    ["docker", "podman"].into_iter().find(|t| which(t))
}

/// Containers must not write to their volumes while those are replaced.
fn stop_containers() -> Vec<String> {
    let Some(tool) = container_tool() else { return vec![] };
    let Ok(o) = Command::new(tool).args(["ps", "-q"]).output() else { return vec![] };
    let ids: Vec<String> = String::from_utf8_lossy(&o.stdout).split_whitespace().map(String::from).collect();
    if !ids.is_empty() {
        let _ = Command::new(tool).arg("stop").args(&ids).output();
    }
    ids
}

fn start_containers(ids: &[String]) {
    if let (Some(tool), false) = (container_tool(), ids.is_empty()) {
        let _ = Command::new(tool).arg("start").args(ids).output();
    }
}

// ------------------------------------------------------------------ databases, guests, commands

/// The one file in a snapshot made from a command's output.
fn stream_name(repo: &Repo, p: &BackupPart) -> Result<String> {
    let l = repo.browse(&p.id, "")?;
    l.into_iter().find(|e| !e.folder).map(|e| e.name).context("the backup is empty")
}

struct Count(u64);
impl Write for Count {
    fn write(&mut self, b: &[u8]) -> std::io::Result<usize> {
        self.0 += b.len() as u64;
        Ok(b.len())
    }
    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

/// The program that loads it, and what to say afterwards. `None` saves the
/// file instead.
fn loader(p: &BackupPart, name: &str, o: &RestoreOptions) -> Result<Option<(Vec<String>, String)>> {
    let v = |a: &[&str]| a.iter().map(|s| s.to_string()).collect::<Vec<_>>();
    if p.content == Content::Databases {
        // Loading a dump over live databases replaces them.
        if o.existing != Existing::Replace {
            return Ok(None);
        }
        let argv = match p.item.as_str() {
            "PostgreSQL" if which("runuser") => v(&["runuser", "-u", "postgres", "--", "psql", "-q", "-d", "postgres"]),
            "PostgreSQL" => v(&["sudo", "-n", "-u", "postgres", "psql", "-q", "-d", "postgres"]),
            "MySQL" => v(&[if which("mariadb") { "mariadb" } else { "mysql" }]),
            "MongoDB" => v(&["mongorestore", "--archive", "--drop", "--quiet"]),
            _ => return Ok(None),
        };
        return Ok(Some((argv, "loaded into the database server".into())));
    }
    if p.content != Content::Guests {
        return Ok(None);
    }
    if !which("qm") {
        bail!("this device isn't a Proxmox VE host. Choose a folder to save the VM's backup file to");
    }
    let old = p.item.split(' ').next().unwrap_or("").to_string();
    old.parse::<u32>().context("the backup has no VM ID")?;
    let used = Path::new("/etc/pve/.vmlist");
    let taken = guest_ids(&std::fs::read_to_string(used).unwrap_or_default()).contains_key(&old);
    let (id, force) = match (taken, o.existing) {
        (false, _) => (old.clone(), false),
        (true, Existing::Replace) => (old.clone(), true),
        (true, Existing::Skip) => bail!("VM ID {old} is in use"),
        (true, Existing::KeepBoth) => {
            let n = Command::new("pvesh").args(["get", "/cluster/nextid"]).output()?;
            let n = String::from_utf8_lossy(&n.stdout).trim().trim_matches('"').to_string();
            n.parse::<u32>().context("asking Proxmox for a free VM ID")?;
            (n, false)
        }
    };
    let mut argv = if name.starts_with("lxc") { v(&["pct", "restore", &id, "-"]) } else { v(&["qmrestore", "-", &id]) };
    if force {
        argv.extend(v(&["--force", "1"]));
    }
    if id != old {
        // A copy next to the original needs its own network addresses.
        argv.extend(v(&["--unique", "1"]));
    }
    Ok(Some((argv, format!("restored as {id}, not started"))))
}

fn guest_ids(vmlist: &str) -> BTreeMap<String, serde_json::Value> {
    serde_json::from_str::<serde_json::Value>(vmlist).ok().and_then(|v| serde_json::from_value(v["ids"].clone()).ok()).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dir() -> PathBuf {
        let d = std::env::temp_dir().join(format!("od-restore-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    fn run(existing: Existing, test: bool) -> (PathBuf, Placed) {
        let d = dir();
        for (f, t) in
            [("from/a/new", "n"), ("from/a/same", "s"), ("from/a/both.txt", "backup"), ("to/a/same", "s"), ("to/a/both.txt", "now")]
        {
            std::fs::create_dir_all(d.join(f).parent().unwrap()).unwrap();
            std::fs::write(d.join(f), t).unwrap();
        }
        let mut out = Placed::default();
        let o = RestoreOptions { existing, test, ..Default::default() };
        let to = d.join("to");
        place(&d.join("from"), Path::new(""), &mut out, &o, &|r| Some(to.join(r))).unwrap();
        (d, out)
    }
    fn names(d: &Path) -> usize {
        std::fs::read_dir(d.join("to/a")).unwrap().count()
    }

    #[test]
    fn existing_files() {
        let text = |d: &Path| std::fs::read_to_string(d.join("to/a/both.txt")).unwrap();
        let (d, p) = run(Existing::KeepBoth, false);
        assert_eq!((p.new, p.same, p.renamed, names(&d), text(&d).as_str()), (1, 1, 1, 4, "now"));
        let (d, p) = run(Existing::Replace, false);
        assert_eq!((p.replaced, names(&d), text(&d).as_str()), (1, 3, "backup"));
        let (d, p) = run(Existing::Skip, false);
        assert_eq!((p.skipped, names(&d), text(&d).as_str()), (1, 3, "now"));
        let (d, p) = run(Existing::Replace, true);
        assert_eq!((p.replaced, p.new, names(&d), text(&d).as_str()), (1, 1, 2, "now"), "a test changes nothing");
    }

    #[cfg(unix)]
    #[test]
    fn links_are_not_followed() {
        let d = dir();
        std::fs::create_dir_all(d.join("from/docs")).unwrap();
        std::fs::write(d.join("from/docs/x"), "x").unwrap();
        std::fs::create_dir_all(d.join("elsewhere")).unwrap();
        std::fs::create_dir_all(d.join("to")).unwrap();
        std::os::unix::fs::symlink(d.join("elsewhere"), d.join("to/docs")).unwrap();
        let to = d.join("to");
        let o = RestoreOptions { existing: Existing::Replace, ..Default::default() };
        assert!(place(&d.join("from"), Path::new(""), &mut Placed::default(), &o, &|r| Some(to.join(r))).is_err());
        assert_eq!(std::fs::read_dir(d.join("elsewhere")).unwrap().count(), 0);
    }

    #[test]
    fn proxmox_ids_in_use() {
        let l = guest_ids(r#"{"version":5,"ids":{"100":{"node":"pve-01","type":"qemu","version":3}}}"#);
        assert!(l.contains_key("100") && !l.contains_key("101"));
        assert!(guest_ids("").is_empty());
    }
}
