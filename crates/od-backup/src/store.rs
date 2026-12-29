//! Where a repository's files live. The engine only needs to list, read,
//! write and delete small named files, so anything can be a store: a folder,
//! or the Management Server relaying to a backup destination.

use std::fs::{self, File};
use std::io::{ErrorKind, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::Arc;

use anyhow::{bail, Context, Result};
use bytes::Bytes;
use rustic_core::{BytesList, FileType, Id, ReadBackend, RusticError, RusticResult, WriteBackend};

/// The kinds of file in a restic repository.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Kind {
    Config,
    Key,
    Snapshot,
    Index,
    Data,
}

impl Kind {
    pub const ALL: [Kind; 5] = [Kind::Config, Kind::Key, Kind::Snapshot, Kind::Index, Kind::Data];

    /// The name restic uses for the folder (for the config, the file itself).
    pub fn as_str(self) -> &'static str {
        match self {
            Kind::Config => "config",
            Kind::Key => "keys",
            Kind::Snapshot => "snapshots",
            Kind::Index => "index",
            Kind::Data => "data",
        }
    }

    pub fn parse(s: &str) -> Option<Kind> {
        Kind::ALL.into_iter().find(|k| k.as_str() == s)
    }
}

impl From<FileType> for Kind {
    fn from(t: FileType) -> Kind {
        match t {
            FileType::Config => Kind::Config,
            FileType::Key => Kind::Key,
            FileType::Snapshot => Kind::Snapshot,
            FileType::Index => Kind::Index,
            FileType::Pack => Kind::Data,
        }
    }
}

/// Every name is the SHA-256 of the file, so a store can check what it gets.
/// The config has a fixed name and is passed as "config".
pub fn valid_name(kind: Kind, name: &str) -> bool {
    match kind {
        Kind::Config => name == "config",
        _ => name.len() == 64 && name.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')),
    }
}

pub trait BlobStore: Send + Sync + 'static {
    /// For messages, without credentials.
    fn describe(&self) -> String;
    fn list(&self, kind: Kind) -> Result<Vec<(String, u64)>>;
    fn read(&self, kind: Kind, name: &str) -> Result<Bytes>;
    fn read_range(&self, kind: Kind, name: &str, offset: u64, len: u64) -> Result<Bytes> {
        let all = self.read(kind, name)?;
        slice(&all, offset, len)
    }
    /// Must not leave a partly written file under this name.
    fn write(&self, kind: Kind, name: &str, data: Bytes) -> Result<()>;
    fn delete(&self, kind: Kind, name: &str) -> Result<()>;
}

/// `len` bytes from `offset`, or an error if the file is shorter.
pub fn slice(all: &Bytes, offset: u64, len: u64) -> Result<Bytes> {
    match offset.checked_add(len) {
        Some(end) if end <= all.len() as u64 => Ok(all.slice(offset as usize..end as usize)),
        _ => bail!("the file is shorter than expected"),
    }
}

/// A folder in restic's own layout, so `restic -r <folder>` opens it.
#[derive(Debug, Clone)]
pub struct DirStore(PathBuf);

impl DirStore {
    pub fn new(root: impl Into<PathBuf>) -> DirStore {
        DirStore(root.into())
    }

    pub fn root(&self) -> &Path {
        &self.0
    }

    fn path(&self, kind: Kind, name: &str) -> Result<PathBuf> {
        if !valid_name(kind, name) {
            bail!("{name:?} isn't a repository file name");
        }
        Ok(match kind {
            Kind::Config => self.0.join("config"),
            Kind::Data => self.0.join("data").join(&name[..2]).join(name),
            _ => self.0.join(kind.as_str()).join(name),
        })
    }
}

fn files_in(dir: &Path, kind: Kind, out: &mut Vec<(String, u64)>) -> Result<()> {
    let entries = match fs::read_dir(dir) {
        Ok(e) => e,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(()),
        Err(e) => return Err(e).with_context(|| format!("read {}", dir.display())),
    };
    for e in entries {
        let e = e?;
        let name = e.file_name().to_string_lossy().into_owned();
        if valid_name(kind, &name) {
            out.push((name, e.metadata()?.len()));
        }
    }
    Ok(())
}

impl BlobStore for DirStore {
    fn describe(&self) -> String {
        self.0.display().to_string()
    }

    fn list(&self, kind: Kind) -> Result<Vec<(String, u64)>> {
        // An unplugged disk or a share that isn't mounted must be an error. If
        // it looked like an empty repository, a new one would be started.
        fs::metadata(&self.0).with_context(|| format!("open {}", self.0.display()))?;
        let mut out = vec![];
        match kind {
            Kind::Config => match fs::metadata(self.0.join("config")) {
                Ok(m) => out.push(("config".into(), m.len())),
                Err(e) if e.kind() == ErrorKind::NotFound => {}
                Err(e) => return Err(e.into()),
            },
            Kind::Data => {
                for i in 0..=255u8 {
                    files_in(&self.0.join("data").join(hex::encode([i])), kind, &mut out)?;
                }
            }
            _ => files_in(&self.0.join(kind.as_str()), kind, &mut out)?,
        }
        Ok(out)
    }

    fn read(&self, kind: Kind, name: &str) -> Result<Bytes> {
        let p = self.path(kind, name)?;
        Ok(fs::read(&p).with_context(|| format!("read {}", p.display()))?.into())
    }

    fn read_range(&self, kind: Kind, name: &str, offset: u64, len: u64) -> Result<Bytes> {
        let p = self.path(kind, name)?;
        let mut f = File::open(&p).with_context(|| format!("open {}", p.display()))?;
        f.seek(SeekFrom::Start(offset))?;
        let mut buf = vec![0; len as usize];
        f.read_exact(&mut buf).with_context(|| format!("read {}", p.display()))?;
        Ok(buf.into())
    }

    fn write(&self, kind: Kind, name: &str, data: Bytes) -> Result<()> {
        let p = self.path(kind, name)?;
        let dir = p.parent().context("no parent folder")?;
        fs::create_dir_all(dir).with_context(|| format!("create {}", dir.display()))?;
        let tmp = dir.join(format!("{name}.partial"));
        let written = (|| -> std::io::Result<()> {
            let mut f = File::create(&tmp)?;
            f.write_all(&data)?;
            f.sync_all()?;
            fs::rename(&tmp, &p)
        })();
        if written.is_err() {
            let _ = fs::remove_file(&tmp);
        }
        written.with_context(|| format!("write {}", p.display()))
    }

    fn delete(&self, kind: Kind, name: &str) -> Result<()> {
        let p = self.path(kind, name)?;
        fs::remove_file(&p).with_context(|| format!("delete {}", p.display()))
    }
}

/// Lets the engine use a [`BlobStore`].
pub(crate) struct Adapter(pub Arc<dyn BlobStore>);

fn name(t: FileType, id: &Id) -> String {
    match t {
        FileType::Config => "config".into(),
        _ => id.to_hex().as_str().to_string(),
    }
}

fn fail(e: anyhow::Error) -> Box<RusticError> {
    // One line with the whole chain, which is what people get to see.
    RusticError::with_source(rustic_core::ErrorKind::Backend, format!("{e:#}"), std::io::Error::other(format!("{e:#}")))
}

impl std::fmt::Debug for Adapter {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0.describe())
    }
}

impl ReadBackend for Adapter {
    fn location(&self) -> String {
        self.0.describe()
    }

    fn list_with_size(&self, t: FileType) -> RusticResult<Vec<(Id, u32)>> {
        let mut out = vec![];
        for (n, size) in self.0.list(t.into()).map_err(fail)? {
            let id = if t == FileType::Config { Id::default() } else { n.parse()? };
            out.push((id, u32::try_from(size).unwrap_or(u32::MAX)));
        }
        Ok(out)
    }

    fn read_full(&self, t: FileType, id: &Id) -> RusticResult<Bytes> {
        self.0.read(t.into(), &name(t, id)).map_err(fail)
    }

    fn read_partial(&self, t: FileType, id: &Id, _cacheable: bool, offset: u32, length: u32) -> RusticResult<Bytes> {
        self.0.read_range(t.into(), &name(t, id), offset.into(), length.into()).map_err(fail)
    }

    fn warmup_path(&self, t: FileType, id: &Id) -> String {
        name(t, id)
    }
}

impl WriteBackend for Adapter {
    fn write_bytes(&self, t: FileType, id: &Id, _cacheable: bool, content: BytesList) -> RusticResult<()> {
        let mut parts = content.into_vec();
        let data = if parts.len() == 1 {
            parts.remove(0)
        } else {
            let mut all = Vec::with_capacity(parts.iter().map(Bytes::len).sum());
            parts.iter().for_each(|p| all.extend_from_slice(p));
            all.into()
        };
        self.0.write(t.into(), &name(t, id), data).map_err(fail)
    }

    fn remove(&self, t: FileType, id: &Id, _cacheable: bool) -> RusticResult<()> {
        self.0.delete(t.into(), &name(t, id)).map_err(fail)
    }
}
