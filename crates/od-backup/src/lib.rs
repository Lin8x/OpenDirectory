//! Device backup engine.
//!
//! Backups go into encrypted, deduplicated repositories in the restic format,
//! so if OpenDirectory is ever gone, plain `restic` and the repository
//! password still open them. Encryption happens here, on the device: a store
//! only ever sees ciphertext.
//!
//! A device only adds to a repository. Applying retention and freeing space
//! ([`Repo::remove`]) is the Management Server's job, so malware on a device
//! can't delete that device's backups.

pub mod device;
pub mod private;
pub mod store;

use std::path::{Path, PathBuf};
use std::sync::Arc;

use anyhow::{bail, Context, Result};
use chrono::{DateTime, Utc};
use rustic_core::{
    BackupOptions, CheckOptions, ConfigOptions, Credentials, Excludes, KeyOptions, LimitOption, LocalDestination, LsOptions, OpenStatus,
    PathList, PruneOptions, ReadSubsetOption, Repository, RepositoryBackends, RepositoryOptions, RestoreOptions, SnapshotOptions,
};

pub use store::{BlobStore, DirStore, Kind};

/// The size data files grow to at most, give or take one chunk (8 MiB).
const MAX_PACK: &str = "64MiB";
/// No store ever gets a file bigger than this.
pub const MAX_FILE_BYTES: usize = 128 * 1024 * 1024;

/// One finished backup in a repository.
#[derive(Debug, Clone, PartialEq)]
pub struct Backup {
    pub id: String,
    pub taken_at: DateTime<Utc>,
    pub host: String,
    pub tags: Vec<String>,
    /// Size of everything in it, before deduplication and compression.
    pub total_bytes: u64,
    /// What it added to the repository.
    pub added_bytes: u64,
    pub files: u64,
    /// Files that couldn't be read, for example because an app had them locked.
    pub unreadable: u64,
}

impl Backup {
    fn new(s: &rustic_core::repofile::SnapshotFile) -> Backup {
        let sum = s.summary.clone().unwrap_or_default();
        Backup {
            id: s.id.to_hex().as_str().to_string(),
            taken_at: DateTime::from_timestamp_millis(s.time.timestamp().as_millisecond()).unwrap_or_default(),
            host: s.hostname.clone(),
            tags: s.tags.iter().filter(|t| !t.is_empty()).cloned().collect(),
            total_bytes: sum.total_bytes_processed,
            added_bytes: sum.data_added_packed,
            files: sum.total_files_processed,
            unreadable: sum.error_count,
        }
    }
}

/// What to put in a backup.
pub enum Source<'a> {
    Paths {
        paths: &'a [PathBuf],
        /// Gitignore-style patterns to leave out.
        exclude: &'a [String],
    },
    /// Everything a program prints, stored as one file: `vzdump --stdout`, a
    /// database dump, a disk image. Nothing is written to disk on the way.
    Command { argv: &'a [String], file_name: &'a str },
}

/// An open repository.
pub struct Repo {
    store: Arc<dyn BlobStore>,
    password: String,
    cache: Option<PathBuf>,
    repo: Repository<OpenStatus>,
}

fn options(cache: Option<&Path>) -> RepositoryOptions {
    let mut o = RepositoryOptions::default();
    // Never the default cache folder: the agent runs as a system account.
    o.no_cache = cache.is_none();
    o.cache_dir = cache.map(Path::to_path_buf);
    o
}

fn handle(store: &Arc<dyn BlobStore>, cache: Option<&Path>) -> Result<Repository<()>> {
    let backends = RepositoryBackends::new(Arc::new(store::Adapter(store.clone())), None);
    Ok(Repository::new(&options(cache), &backends)?)
}

impl Repo {
    /// Whether there is a repository in this store. An error (offline, no
    /// access) is not the same as "no".
    pub fn exists(store: &dyn BlobStore) -> Result<bool> {
        Ok(!store.list(Kind::Config)?.is_empty())
    }

    pub fn open(store: Arc<dyn BlobStore>, password: &str, cache: Option<&Path>) -> Result<Repo> {
        let repo = handle(&store, cache)?.open(&Credentials::password(password)).with_context(|| format!("open {}", store.describe()))?;
        Ok(Repo { store, password: password.into(), cache: cache.map(Path::to_path_buf), repo })
    }

    pub fn create(store: Arc<dyn BlobStore>, password: &str, cache: Option<&Path>) -> Result<Repo> {
        if password.is_empty() {
            bail!("a repository needs a password");
        }
        if Repo::exists(&*store)? || !store.list(Kind::Key)?.is_empty() {
            bail!("{} already has a repository", store.describe());
        }
        // Files stay small enough to hold in memory and to send again after a
        // dropped connection.
        let mut config = ConfigOptions::default();
        config.set_datapack_size_limit = Some(MAX_PACK.parse().map_err(|e| anyhow::anyhow!("{e}"))?);
        let repo = handle(&store, cache)?
            .init(&Credentials::password(password), &KeyOptions::default(), &config)
            .with_context(|| format!("create a repository in {}", store.describe()))?;
        Ok(Repo { store, password: password.into(), cache: cache.map(Path::to_path_buf), repo })
    }

    pub fn open_or_create(store: Arc<dyn BlobStore>, password: &str, cache: Option<&Path>) -> Result<Repo> {
        if Repo::exists(&*store)? {
            Repo::open(store, password, cache)
        } else {
            Repo::create(store, password, cache)
        }
    }

    /// An empty repository that splits files the same way as this one, so
    /// data copied between the two is recognized instead of stored twice.
    pub fn create_like(&self, store: Arc<dyn BlobStore>) -> Result<Repo> {
        if Repo::exists(&*store)? {
            bail!("{} already has a repository", store.describe());
        }
        let mut config = self.repo.config().clone();
        config.id = rustic_core::Id::random().into();
        let repo = handle(&store, None)?.init_with_config(&Credentials::password(&self.password), &KeyOptions::default(), config)?;
        Ok(Repo { store, password: self.password.clone(), cache: None, repo })
    }

    /// The engine's index is consumed by some operations, so each one starts
    /// from a fresh handle and sees what others added meanwhile.
    fn fresh(&self) -> Result<Repository<OpenStatus>> {
        // The key itself, because deriving it from the password is slow on purpose.
        Ok(handle(&self.store, self.cache.as_deref())?.open(&Credentials::Masterkey(self.repo.key()))?)
    }

    /// Take a backup. An error means there is none to rely on, even if part
    /// of the data was already stored.
    pub fn backup(&self, host: &str, tags: &[String], what: &Source) -> Result<Backup> {
        let mut snap = SnapshotOptions::default().host(host.to_string());
        for t in tags {
            snap = snap.add_tags(t)?;
        }
        let snap = snap.to_snapshot()?;
        let repo = self.fresh()?.to_indexed_ids()?;
        let mut opts = BackupOptions::default().no_scan(true);
        let list = match what {
            Source::Paths { paths, exclude } => {
                if let Some(p) = paths.iter().find(|p| !p.is_absolute()) {
                    bail!("{} isn't a full path", p.display());
                }
                // Missing folders are normal (not everyone has a Music
                // folder), but a backup of nothing isn't a backup.
                let found: Vec<&PathBuf> = paths.iter().filter(|p| p.symlink_metadata().is_ok()).collect();
                if found.is_empty() {
                    bail!("none of the chosen files and folders exist on this device");
                }
                let mut ex = Excludes::default();
                // The engine reads plain patterns as "only these".
                ex.globs = exclude.iter().filter(|e| !e.trim().is_empty()).map(|e| format!("!{e}")).collect();
                opts = opts.excludes(ex);
                found.into_iter().collect::<PathList>()
            }
            Source::Command { argv, file_name } => {
                if argv.is_empty() {
                    bail!("no command to run");
                }
                opts = opts.stdin_command(rustic_core::CommandInput::from(argv.to_vec())).stdin_filename(file_name.to_string());
                PathList::from_string("-")?
            }
        };
        let done = Backup::new(&repo.backup(&opts, &list, snap)?);
        if matches!(what, Source::Command { .. }) && (done.unreadable > 0 || done.total_bytes == 0) {
            bail!("the command's output couldn't be read, or it printed nothing");
        }
        Ok(done)
    }

    /// Every backup, oldest first.
    pub fn list(&self) -> Result<Vec<Backup>> {
        let mut v: Vec<Backup> = self.repo.get_all_snapshots()?.iter().map(Backup::new).collect();
        v.sort_by(|a, b| a.taken_at.cmp(&b.taken_at).then_with(|| a.id.cmp(&b.id)));
        Ok(v)
    }

    /// Check that every backup's files and folders are all there. With
    /// `read_percent`, also download that share of the data, picked at random,
    /// decrypt it and compare it with its checksums.
    pub fn verify(&self, read_percent: u8) -> Result<()> {
        let mut o = CheckOptions::default();
        if read_percent > 0 {
            o.read_data = true;
            o.read_data_subset =
                if read_percent >= 100 { ReadSubsetOption::All } else { ReadSubsetOption::Percentage(f64::from(read_percent)) };
        }
        let found = self.fresh()?.check(o)?;
        if found.is_ok().is_ok() {
            return Ok(());
        }
        let list: Vec<String> = found.0.iter().map(|(_, e)| e.to_string()).collect();
        bail!("{} problem(s) in {}: {}", list.len(), self.store.describe(), list.iter().take(3).cloned().collect::<Vec<_>>().join("; "))
    }

    /// Delete backups and free the space only they used. Nothing may be
    /// adding to the repository meanwhile.
    pub fn remove(&self, ids: &[String]) -> Result<()> {
        let ids = ids.iter().map(|i| i.parse()).collect::<Result<Vec<_>, _>>()?;
        let repo = self.fresh()?;
        if !ids.is_empty() {
            repo.delete_snapshots(&ids)?;
        }
        let mut o = PruneOptions::default();
        o.instant_delete = true;
        o.max_unused = LimitOption::Percentage(5);
        let plan = repo.prune_plan(&o)?;
        repo.prune(&o, plan)?;
        Ok(())
    }

    /// Copy backups this repository has and `to` hasn't, such as the queue of
    /// a device that was offline. Each copy is checked before this returns, so
    /// the originals may be deleted. Returns the copies.
    pub fn copy_to(&self, to: &Repo) -> Result<Vec<Backup>> {
        let all = self.repo.get_all_snapshots()?;
        let dest = to.fresh()?;
        let have = dest.get_all_snapshots()?;
        let todo: Vec<_> = dest.relevant_copy_snapshots(|_| true, &all)?.into_iter().filter(|c| c.relevant).map(|c| c.sn).collect();
        if todo.is_empty() {
            return Ok(vec![]);
        }
        let dest = dest.to_indexed_ids()?;
        self.fresh()?.to_indexed()?.copy(&dest, &todo)?;
        to.verify(0).context("check the copied backups")?;
        let have: Vec<_> = have.iter().map(|s| s.id).collect();
        let new: Vec<_> = to.fresh()?.get_all_snapshots()?.into_iter().filter(|s| !have.contains(&s.id)).collect();
        if new.len() != todo.len() {
            bail!("{} of {} queued backups arrived", new.len(), todo.len());
        }
        Ok(new.iter().map(Backup::new).collect())
    }

    /// Put `path` inside a backup (empty for everything) back under `dest`.
    /// Files already there with the same name are replaced; others stay.
    pub fn restore(&self, id: &str, path: &str, dest: &Path) -> Result<()> {
        let repo = self.fresh()?.to_indexed()?;
        let node = repo.node_from_snapshot_path(&format!("{id}:{path}"), |_| true)?;
        std::fs::create_dir_all(dest).with_context(|| format!("create {}", dest.display()))?;
        let dest = LocalDestination::new(dest.to_str().context("the folder name isn't valid text")?, true, !node.is_dir())?;
        let (o, ls) = (RestoreOptions::default(), LsOptions::default());
        let entries = repo.ls(&node, &ls)?;
        let plan = repo.prepare_restore(&o, entries.clone(), &dest, false)?;
        repo.restore(plan, &o, entries, &dest)?;
        Ok(())
    }

    /// Restore `path` (empty for everything) inside `root`, under the full
    /// path it had on the device.
    pub fn restore_tree(&self, id: &str, path: &str, root: &Path) -> Result<()> {
        let path = path.trim_matches('/');
        if path.split('/').any(|c| c == "..") {
            bail!("{path} isn't a full path");
        }
        let folder = path.is_empty() || {
            let repo = self.fresh()?.to_indexed()?;
            repo.node_from_snapshot_path(&format!("{id}:{path}"), |_| true)?.is_dir()
        };
        let dest = if folder { root.join(path) } else { root.join(path).parent().unwrap_or(root).to_path_buf() };
        self.restore(id, path, &dest)
    }

    /// Write one file of a backup somewhere without storing it first, such as
    /// a disk image into the program that restores it.
    pub fn dump(&self, id: &str, path: &str, to: &mut impl std::io::Write) -> Result<()> {
        let repo = self.fresh()?.to_indexed()?;
        let node = repo.node_from_snapshot_path(&format!("{id}:{path}"), |_| true)?;
        if node.is_dir() {
            bail!("{path} is a folder");
        }
        repo.dump(&node, to)?;
        Ok(())
    }

    /// The files and folders directly inside a folder of a backup.
    pub fn browse(&self, id: &str, path: &str) -> Result<Vec<Entry>> {
        let repo = self.fresh()?.to_indexed()?;
        let node = repo.node_from_snapshot_path(&format!("{id}:{path}"), |_| true)?;
        let mut ls = LsOptions::default();
        ls.recursive = false;
        let mut out = vec![];
        for e in repo.ls(&node, &ls)? {
            let (p, n) = e?;
            out.push(Entry { name: p.to_string_lossy().into_owned(), folder: n.is_dir(), size: n.meta.size });
        }
        Ok(out)
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Entry {
    pub name: String,
    pub folder: bool,
    pub size: u64,
}
