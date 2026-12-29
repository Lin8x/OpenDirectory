//! The engine against real folders: what goes in must come out, and anything
//! that isn't a good backup must be an error.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use anyhow::{bail, Result};
use bytes::Bytes;
use od_backup::{BlobStore, DirStore, Kind, Repo, Source};
use rand::RngCore;

struct Tmp(PathBuf);
impl Tmp {
    fn new() -> Tmp {
        let p = std::env::temp_dir().join(format!("od-backup-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&p).unwrap();
        Tmp(p)
    }
    fn dir(&self, n: &str) -> PathBuf {
        let p = self.0.join(n);
        fs::create_dir_all(&p).unwrap();
        p
    }
    fn store(&self, n: &str) -> Arc<dyn BlobStore> {
        Arc::new(DirStore::new(self.dir(n)))
    }
}
impl Drop for Tmp {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn noise(n: usize) -> Vec<u8> {
    let mut v = vec![0; n];
    rand::thread_rng().fill_bytes(&mut v);
    v
}

fn home(t: &Tmp) -> PathBuf {
    let h = t.dir("home");
    fs::create_dir_all(h.join("Documents/Ünï")).unwrap();
    fs::create_dir_all(h.join("Cache")).unwrap();
    fs::write(h.join("Documents/plan.txt"), "the plan").unwrap();
    fs::write(h.join("Documents/Ünï/photo.bin"), noise(3_000_000)).unwrap();
    fs::write(h.join("Documents/empty"), "").unwrap();
    fs::write(h.join("Cache/junk"), noise(100_000)).unwrap();
    h
}

fn paths(p: &[PathBuf]) -> Source<'_> {
    Source::Paths { paths: p, exclude: &[] }
}

fn find(root: &Path, name: &str) -> Option<PathBuf> {
    for e in fs::read_dir(root).ok()?.flatten() {
        let p = e.path();
        if p.file_name().is_some_and(|n| n == name) {
            return Some(p);
        }
        if let Some(f) = p.is_dir().then(|| find(&p, name)).flatten() {
            return Some(f);
        }
    }
    None
}

#[test]
fn round_trip_dedup_and_exclude() {
    let t = Tmp::new();
    let h = home(&t);
    let src = [h.clone(), h.join("not-there")];
    let repo = Repo::create(t.store("repo"), "pw", None).unwrap();
    let ex = ["Cache".to_string()];
    let a = repo.backup("PC-1", &["users".into()], &Source::Paths { paths: &src, exclude: &ex }).unwrap();
    assert_eq!((a.files, a.unreadable, a.host.as_str(), &a.tags[..]), (3, 0, "PC-1", &["users".to_string()][..]));
    assert!(a.added_bytes > 2_900_000);
    // Nothing changed but one small file, so almost nothing is stored.
    fs::write(h.join("Documents/plan.txt"), "a better plan").unwrap();
    let b = repo.backup("PC-1", &["users".into()], &Source::Paths { paths: &src, exclude: &ex }).unwrap();
    assert!(b.added_bytes < 50_000, "{}", b.added_bytes);
    assert_eq!(b.total_bytes, a.total_bytes + 5);
    repo.verify(100).unwrap();

    // Both versions come back, and what was left out isn't there.
    for (id, plan) in [(&a.id, "the plan"), (&b.id, "a better plan")] {
        let out = t.dir(&format!("out-{id}"));
        repo.restore(id, "", &out).unwrap();
        assert_eq!(fs::read_to_string(find(&out, "plan.txt").unwrap()).unwrap(), plan);
        assert_eq!(fs::read(find(&out, "photo.bin").unwrap()).unwrap(), fs::read(h.join("Documents/Ünï/photo.bin")).unwrap());
        assert!(find(&out, "empty").is_some() && find(&out, "junk").is_none());
    }
}

#[test]
fn removing_backups_frees_space_and_keeps_the_rest() {
    let t = Tmp::new();
    let d = t.dir("d");
    let repo = Repo::create(t.store("repo"), "pw", None).unwrap();
    let size = || DirStore::new(t.dir("repo")).list(Kind::Data).unwrap().iter().map(|f| f.1).sum::<u64>();
    let mut taken = vec![];
    for i in 0..3 {
        fs::write(d.join("big"), noise(2_000_000)).unwrap();
        fs::write(d.join("n"), i.to_string()).unwrap();
        taken.push(repo.backup("h", &[], &paths(std::slice::from_ref(&d))).unwrap());
    }
    let before = size();
    repo.remove(&[taken[0].id.clone(), taken[1].id.clone()]).unwrap();
    assert!(size() < before / 2, "{} of {before}", size());
    assert_eq!(repo.list().unwrap().into_iter().map(|b| b.id).collect::<Vec<_>>(), [taken[2].id.clone()]);
    repo.verify(100).unwrap();
    let out = t.dir("out");
    repo.restore(&taken[2].id, "", &out).unwrap();
    assert_eq!(fs::read(find(&out, "big").unwrap()).unwrap(), fs::read(d.join("big")).unwrap());
}

/// A server that can go away.
struct Flaky(DirStore, Arc<AtomicBool>);
impl Flaky {
    fn up(&self) -> Result<()> {
        if self.1.load(Ordering::SeqCst) {
            Ok(())
        } else {
            bail!("can't reach the server")
        }
    }
}
impl BlobStore for Flaky {
    fn describe(&self) -> String {
        "server".into()
    }
    fn list(&self, k: Kind) -> Result<Vec<(String, u64)>> {
        self.up()?;
        self.0.list(k)
    }
    fn read(&self, k: Kind, n: &str) -> Result<Bytes> {
        self.up()?;
        self.0.read(k, n)
    }
    fn write(&self, k: Kind, n: &str, d: Bytes) -> Result<()> {
        self.up()?;
        self.0.write(k, n, d)
    }
    fn delete(&self, _: Kind, _: &str) -> Result<()> {
        bail!("devices can't delete backups")
    }
}

#[test]
fn queues_while_offline_and_catches_up() {
    let t = Tmp::new();
    let h = home(&t);
    let online = Arc::new(AtomicBool::new(true));
    let store: Arc<dyn BlobStore> = Arc::new(Flaky(DirStore::new(t.dir("server")), online.clone()));
    let server = Repo::create(store.clone(), "pw", None).unwrap();
    server.backup("PC", &[], &paths(std::slice::from_ref(&h))).unwrap();
    let queue = server.create_like(t.store("queue")).unwrap();

    online.store(false, Ordering::SeqCst);
    assert!(server.backup("PC", &[], &paths(std::slice::from_ref(&h))).is_err());
    // Offline must never look like "no repository yet".
    assert!(Repo::exists(&*store).is_err());
    assert!(Repo::open_or_create(store.clone(), "pw", None).is_err());
    fs::write(h.join("Documents/plan.txt"), "written offline").unwrap();
    let q = queue.backup("PC", &["job".into()], &paths(std::slice::from_ref(&h))).unwrap();
    assert!(queue.copy_to(&server).is_err());

    online.store(true, Ordering::SeqCst);
    let before = DirStore::new(t.dir("server")).list(Kind::Data).unwrap().iter().map(|f| f.1).sum::<u64>();
    let sent = queue.copy_to(&server).unwrap();
    assert_eq!(sent.len(), 1);
    // It keeps the time it was taken, not the time it arrived.
    assert_eq!((sent[0].taken_at, &sent[0].tags), (q.taken_at, &q.tags));
    let grew = DirStore::new(t.dir("server")).list(Kind::Data).unwrap().iter().map(|f| f.1).sum::<u64>() - before;
    assert!(grew < 100_000, "data the server has was sent again: {grew}");
    assert!(queue.copy_to(&server).unwrap().is_empty(), "sending twice makes no duplicates");
    let out = t.dir("out");
    server.restore(&sent[0].id, "", &out).unwrap();
    assert_eq!(fs::read_to_string(find(&out, "plan.txt").unwrap()).unwrap(), "written offline");
    assert!(server.remove(&[sent[0].id.clone()]).is_err());
}

#[test]
fn damage_wrong_password_and_nothing_to_back_up_are_errors() {
    let t = Tmp::new();
    let h = home(&t);
    let repo = Repo::create(t.store("repo"), "pw", None).unwrap();
    repo.backup("h", &[], &paths(std::slice::from_ref(&h))).unwrap();
    assert!(Repo::open(t.store("repo"), "other", None).is_err());
    assert!(Repo::create(t.store("repo"), "pw", None).is_err());
    assert!(repo.backup("h", &[], &paths(&[h.join("nope")])).is_err());
    assert!(repo.backup("h", &[], &paths(&["relative".into()])).is_err());

    // Flip one byte of the biggest file.
    let s = DirStore::new(t.dir("repo"));
    let (name, _) = s.list(Kind::Data).unwrap().into_iter().max_by_key(|f| f.1).unwrap();
    let p = t.dir("repo").join("data").join(&name[..2]).join(&name);
    let good = fs::read(&p).unwrap();
    let mut bad = good.clone();
    bad[good.len() / 2] ^= 1;
    fs::write(&p, &bad).unwrap();
    assert!(repo.verify(100).is_err());
    fs::remove_file(&p).unwrap();
    assert!(repo.verify(0).is_err(), "a missing file shows without reading the data");
    fs::write(&p, &good).unwrap();
    repo.verify(100).unwrap();
}

#[cfg(unix)]
#[test]
fn command_output_and_failures() {
    let t = Tmp::new();
    let repo = Repo::create(t.store("repo"), "pw", None).unwrap();
    let sh = |c: &str| ["sh".to_string(), "-c".into(), c.into()];
    let run = |c: &str| repo.backup("pve", &["vm-100".into()], &Source::Command { argv: &sh(c), file_name: "vm-100.vma" });
    let ok = run("head -c 5000000 /dev/zero; echo end").unwrap();
    assert_eq!(ok.total_bytes, 5_000_004);
    let out = t.dir("out");
    repo.restore(&ok.id, "", &out).unwrap();
    assert!(fs::read(find(&out, "vm-100.vma").unwrap()).unwrap().ends_with(b"end\n"));
    let mut whole = vec![];
    repo.dump(&ok.id, "vm-100.vma", &mut whole).unwrap();
    assert_eq!(whole.len(), 5_000_004);
    assert!(run("echo half a dump; exit 3").is_err());
    assert!(run("true").is_err(), "no output is not a backup");
    assert!(repo.backup("pve", &[], &Source::Command { argv: &["/no/such/program".into()], file_name: "x" }).is_err());
}

#[test]
fn browse_and_restore_one_folder() {
    let t = Tmp::new();
    let h = home(&t);
    let repo = Repo::create(t.store("repo"), "pw", None).unwrap();
    let b = repo.backup("h", &[], &paths(std::slice::from_ref(&h))).unwrap();
    let top = repo.browse(&b.id, "").unwrap();
    assert_eq!(top.len(), 1, "{top:?}");
    let docs = if cfg!(windows) { return } else { format!("{}/Documents", h.display()) };
    let mut names: Vec<_> = repo.browse(&b.id, &docs).unwrap().into_iter().map(|e| (e.name, e.folder, e.size)).collect();
    names.sort();
    assert_eq!(names, [("empty".into(), false, 0), ("plan.txt".into(), false, 8), ("Ünï".into(), true, names[2].2)]);
    let out = t.dir("out");
    fs::write(out.join("mine"), "stays").unwrap();
    repo.restore(&b.id, &docs, &out).unwrap();
    assert_eq!(fs::read_to_string(out.join("plan.txt")).unwrap(), "the plan");
    assert_eq!(fs::read_to_string(out.join("mine")).unwrap(), "stays");
    let one = t.dir("one");
    repo.restore(&b.id, &format!("{docs}/plan.txt"), &one).unwrap();
    assert_eq!(fs::read_to_string(find(&t.dir("one"), "plan.txt").unwrap()).unwrap(), "the plan");
}
