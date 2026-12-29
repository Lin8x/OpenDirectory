//! The repository on the Management Server, seen from the device.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use anyhow::{anyhow, bail, Result};
use bytes::Bytes;
use od_backup::{BlobStore, DirStore, Kind};
use od_client::{ApiError, Client};
use reqwest::{Method, StatusCode};
use tokio::runtime::Handle;
use uuid::Uuid;

/// Short outages are waited out here. Longer ones go to the queue.
const TRIES: u32 = 5;

pub struct ServerStore {
    client: Client,
    repo: Uuid,
    rt: Handle,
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

fn offline(e: &ApiError) -> bool {
    match e.status {
        None => true,
        // A replica answers 409; 5xx is the server or a proxy in trouble.
        Some(s) => s == StatusCode::CONFLICT || matches!(s.as_u16(), 502..=504),
    }
}

impl ServerStore {
    pub fn new(client: Client, repo: Uuid, name: &str) -> ServerStore {
        ServerStore { client, repo, rt: Handle::current(), name: name.into(), down: Default::default() }
    }

    /// Tells, after a failure, whether waiting could help.
    pub fn down(&self) -> Arc<Mutex<Option<String>>> {
        self.down.clone()
    }

    fn call(&self, method: Method, path: &str, body: Option<Bytes>) -> Result<Bytes> {
        let url = format!("/agent/backups/repos/{}/{path}", self.repo);
        let mut wait = Duration::from_secs(2);
        for n in 1.. {
            match self.rt.block_on(self.client.request_bytes(method.clone(), &url, body.clone())) {
                Ok(b) => return Ok(b),
                Err(e) if n < TRIES && offline(&e) => {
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
pub async fn lease(client: &Client, repo: Uuid) -> Result<(), NotNow> {
    let url = format!("/agent/backups/repos/{repo}/lease");
    let mut last = String::new();
    for n in 0..60 {
        match client.request_bytes(Method::POST, &url, None).await {
            Ok(_) => return Ok(()),
            Err(e) if e.status == Some(StatusCode::SERVICE_UNAVAILABLE) => {
                last = e.message;
                tokio::time::sleep(Duration::from_secs(if n < 10 { 3 } else { 30 })).await;
            }
            Err(e) if offline(&e) => return Err(NotNow::Offline(e.message)),
            Err(e) => return Err(NotNow::Refused(e.message)),
        }
    }
    Err(NotNow::Offline(last))
}

pub async fn release(client: &Client, repo: Uuid) {
    let _ = client.request_bytes(Method::DELETE, &format!("/agent/backups/repos/{repo}/lease"), None).await;
}

impl BlobStore for ServerStore {
    fn describe(&self) -> String {
        self.name.clone()
    }
    fn list(&self, kind: Kind) -> Result<Vec<(String, u64)>> {
        Ok(serde_json::from_slice(&self.call(Method::GET, kind.as_str(), None)?)?)
    }
    fn read(&self, kind: Kind, name: &str) -> Result<Bytes> {
        self.call(Method::GET, &format!("{}/{name}", kind.as_str()), None)
    }
    fn read_range(&self, kind: Kind, name: &str, offset: u64, len: u64) -> Result<Bytes> {
        self.call(Method::GET, &format!("{}/{name}?offset={offset}&len={len}", kind.as_str()), None)
    }
    fn write(&self, kind: Kind, name: &str, data: Bytes) -> Result<()> {
        self.call(Method::PUT, &format!("{}/{name}", kind.as_str()), Some(data)).map(|_| ())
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
pub fn space(path: &Path) -> Option<(u64, u64)> {
    let path = path.ancestors().find_map(|p| p.canonicalize().ok())?;
    let disks = sysinfo::Disks::new_with_refreshed_list();
    let at = |d: &sysinfo::Disk| d.mount_point().canonicalize().unwrap_or_else(|_| d.mount_point().to_path_buf());
    let d = disks.list().iter().filter(|d| path.starts_with(at(d))).max_by_key(|d| at(d).components().count())?;
    Some((d.available_space(), d.total_space()))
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
