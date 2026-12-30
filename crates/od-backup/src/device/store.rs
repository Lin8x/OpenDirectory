//! The repository on the Management Server, seen from the device.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use anyhow::{anyhow, bail, Result};
use bytes::Bytes;
use uuid::Uuid;

use super::{Failure, Host};
use crate::{BlobStore, DirStore, Kind};

/// Short outages are waited out here. Longer ones go to the queue.
const TRIES: u32 = 5;

pub struct ServerStore {
    host: Arc<dyn Host>,
    repo: Uuid,
    /// For messages.
    name: String,
    /// Set when the server or the destination behind it stopped answering.
    down: Arc<Mutex<Option<String>>>,
}

/// Why the server can't take a backup right now.
#[derive(Debug, PartialEq)]
pub enum NotNow {
    /// No server reachable, or only a read-only replica.
    Offline(String),
    /// Reachable, but something is wrong that waiting won't fix.
    Refused(String),
}

impl From<NotNow> for anyhow::Error {
    fn from(e: NotNow) -> Self {
        match e {
            NotNow::Offline(e) | NotNow::Refused(e) => anyhow!("{e}"),
        }
    }
}

fn offline(e: &Failure) -> bool {
    match e.status {
        None => true,
        // A replica answers 409; 5xx is the server or a proxy in trouble.
        Some(s) => s == 409 || matches!(s, 502..=504),
    }
}

impl ServerStore {
    pub fn new(host: Arc<dyn Host>, repo: Uuid, name: &str) -> ServerStore {
        ServerStore { host, repo, name: name.into(), down: Default::default() }
    }

    /// Tells, after a failure, whether waiting could help.
    pub fn down(&self) -> Arc<Mutex<Option<String>>> {
        self.down.clone()
    }

    fn gave_up(&self) -> bool {
        self.down.lock().unwrap_or_else(|p| p.into_inner()).is_some()
    }

    fn call(&self, method: &str, path: &str, body: Option<Bytes>) -> Result<Bytes> {
        let url = format!("/agent/backups/repos/{}/{path}", self.repo);
        let mut wait = Duration::from_secs(2);
        for n in 1.. {
            match self.host.call(method, &url, body.clone()) {
                Ok(b) => return Ok(b),
                // Once it was given up on, the rest of the run can only fail.
                Err(e) if n < TRIES && offline(&e) && !self.gave_up() => {
                    tracing::debug!("backup: {e}; trying again");
                    std::thread::sleep(wait);
                    wait *= 2;
                }
                Err(e) => {
                    if offline(&e) {
                        *self.down.lock().unwrap_or_else(|p| p.into_inner()) = Some(e.message.clone());
                    }
                    return Err(anyhow!("{e}"));
                }
            }
        }
        unreachable!()
    }
}

/// Reserve the repository, waiting while the server cleans up old backups.
pub fn lease(host: &dyn Host, repo: Uuid) -> Result<(), NotNow> {
    let url = format!("/agent/backups/repos/{repo}/lease");
    let mut last = String::new();
    for n in 0..60 {
        match host.call("POST", &url, None) {
            Ok(_) => return Ok(()),
            Err(e) if e.status == Some(503) => {
                last = e.message;
                std::thread::sleep(Duration::from_secs(if n < 10 { 3 } else { 30 }));
            }
            Err(e) if offline(&e) => return Err(NotNow::Offline(e.message)),
            Err(e) => return Err(NotNow::Refused(e.message)),
        }
    }
    Err(NotNow::Offline(last))
}

pub fn release(host: &dyn Host, repo: Uuid) {
    let _ = host.call("DELETE", &format!("/agent/backups/repos/{repo}/lease"), None);
}

impl BlobStore for ServerStore {
    fn describe(&self) -> String {
        self.name.clone()
    }
    fn list(&self, kind: Kind) -> Result<Vec<(String, u64)>> {
        Ok(serde_json::from_slice(&self.call("GET", kind.as_str(), None)?)?)
    }
    fn read(&self, kind: Kind, name: &str) -> Result<Bytes> {
        self.call("GET", &format!("{}/{name}", kind.as_str()), None)
    }
    fn read_range(&self, kind: Kind, name: &str, offset: u64, len: u64) -> Result<Bytes> {
        self.call("GET", &format!("{}/{name}?offset={offset}&len={len}", kind.as_str()), None)
    }
    fn write(&self, kind: Kind, name: &str, data: Bytes) -> Result<()> {
        self.call("PUT", &format!("{}/{name}", kind.as_str()), Some(data)).map(|_| ())
    }
    fn delete(&self, _: Kind, _: &str) -> Result<()> {
        Err(anyhow!("a device can't delete backups"))
    }
}

/// The queue on the device's own disk. It stops before the disk is full: a
/// computer without free space is worse than a late backup.
pub struct QueueStore {
    inner: DirStore,
    root: PathBuf,
}

impl QueueStore {
    pub fn new(root: PathBuf) -> QueueStore {
        QueueStore { inner: DirStore::new(root.clone()), root }
    }
}

/// Free and total bytes of the disk that holds `path`.
#[cfg(unix)]
pub fn space(path: &Path) -> Option<(u64, u64)> {
    use std::os::unix::ffi::OsStrExt;
    let path = path.ancestors().find(|p| p.exists())?;
    let c = std::ffi::CString::new(path.as_os_str().as_bytes()).ok()?;
    let mut st: libc::statvfs = unsafe { std::mem::zeroed() };
    // SAFETY: `c` is a valid C string and `st` a writable statvfs.
    if unsafe { libc::statvfs(c.as_ptr(), &mut st) } != 0 {
        return None;
    }
    #[allow(clippy::unnecessary_cast)] // the field types differ per platform
    Some((st.f_bavail as u64 * st.f_frsize as u64, st.f_blocks as u64 * st.f_frsize as u64))
}

#[cfg(windows)]
pub fn space(path: &Path) -> Option<(u64, u64)> {
    use std::os::windows::ffi::OsStrExt;
    let path = path.ancestors().find(|p| p.exists())?;
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain([0]).collect();
    let (mut free, mut total) = (0u64, 0u64);
    // SAFETY: `wide` ends in a zero and both numbers are writable.
    let ok =
        unsafe { windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW(wide.as_ptr(), &mut free, &mut total, std::ptr::null_mut()) };
    (ok != 0).then_some((free, total))
}

impl BlobStore for QueueStore {
    fn describe(&self) -> String {
        "the queue on this device".into()
    }
    fn list(&self, kind: Kind) -> Result<Vec<(String, u64)>> {
        self.inner.list(kind)
    }
    fn read(&self, kind: Kind, name: &str) -> Result<Bytes> {
        self.inner.read(kind, name)
    }
    fn read_range(&self, kind: Kind, name: &str, offset: u64, len: u64) -> Result<Bytes> {
        self.inner.read_range(kind, name, offset, len)
    }
    fn write(&self, kind: Kind, name: &str, data: Bytes) -> Result<()> {
        if let Some((free, total)) = space(&self.root).filter(|_| kind == Kind::Data) {
            if free < data.len() as u64 + total / 10 {
                bail!("the backup can't wait on this device: less than 10% of its disk is free");
            }
        }
        self.inner.write(kind, name, data)
    }
    fn delete(&self, kind: Kind, name: &str) -> Result<()> {
        self.inner.delete(kind, name)
    }
}
