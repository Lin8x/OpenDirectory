//! Device backups on this computer. The work itself is in
//! `od_backup::device`; this says what there is to back up.

mod apps;
mod sources;

use std::path::PathBuf;
use std::sync::{Arc, OnceLock};
use std::time::Duration;

use anyhow::{Context, Result};
use bytes::Bytes;
use od_backup::device::{Failure, Host, Item, Person, Runner};
use od_client::{ApiError, Client};
use od_core::backup::{BackupPart, DeviceJob, RestoreOptions};
use reqwest::Method;
use tokio::runtime::Handle;
use tokio::sync::Notify;
use uuid::Uuid;

use crate::state::data_dir;

static RUNNER: OnceLock<Arc<Runner>> = OnceLock::new();
static WAKE: Notify = Notify::const_new();

struct Computer {
    client: Client,
    endpoint_id: String,
    rt: Handle,
}

fn failure(e: ApiError) -> Failure {
    Failure { status: e.status.map(|s| s.as_u16()), message: e.message }
}

impl Host for Computer {
    fn data_dir(&self) -> PathBuf {
        data_dir()
    }
    fn endpoint_id(&self) -> String {
        self.endpoint_id.clone()
    }
    fn hostname(&self) -> String {
        sysinfo::System::host_name().unwrap_or_default()
    }
    fn call(&self, method: &str, path: &str, body: Option<Bytes>) -> Result<Bytes, Failure> {
        let m = Method::from_bytes(method.as_bytes()).map_err(|e| Failure { status: None, message: e.to_string() })?;
        self.rt.block_on(self.client.request_bytes(m, path, body)).map_err(failure)
    }
    fn post(&self, path: &str, body: &serde_json::Value) -> Result<(), Failure> {
        self.rt.block_on(self.client.request(Method::POST, path, Some(body))).map(|_| ()).map_err(failure)
    }
    fn items(&self, job: &DeviceJob, problems: &mut Vec<String>) -> Vec<Item> {
        self.rt.block_on(sources::items(job, problems))
    }
    fn people(&self) -> Vec<Person> {
        self.rt.block_on(sources::people()).unwrap_or_default()
    }
    fn install_apps(&self, list: &str, test: bool) -> String {
        match serde_json::from_str(list) {
            Ok(l) => self.rt.block_on(apps::install(l, test)),
            Err(_) => "The list of apps in this backup can't be read.".into(),
        }
    }
}

pub fn start(client: Client, endpoint_id: String) {
    let host = Computer { client, endpoint_id, rt: Handle::current() };
    let runner = RUNNER.get_or_init(|| Arc::new(Runner::new(Arc::new(host)))).clone();
    tokio::spawn(async move {
        loop {
            let r = runner.clone();
            if let Err(e) = tokio::task::spawn_blocking(move || r.pass()).await {
                tracing::error!("the backup engine stopped unexpectedly: {e}");
            }
            tokio::select! {
                _ = tokio::time::sleep(Duration::from_secs(60)) => {}
                _ = WAKE.notified() => {}
            }
        }
    });
}

/// A backup or restore is running.
pub fn busy() -> bool {
    RUNNER.get().is_some_and(|r| r.busy())
}

pub fn set_jobs(jobs: &[DeviceJob]) {
    if RUNNER.get().is_some_and(|r| r.set_jobs(jobs)) {
        WAKE.notify_one();
    }
}

pub async fn restore(repo: Uuid, parts: Vec<BackupPart>, path: String, options: RestoreOptions) -> Result<String> {
    let r = RUNNER.get().context("the agent is still starting")?.clone();
    tokio::task::spawn_blocking(move || r.restore(repo, &parts, &path, &options)).await.context("the backup engine stopped unexpectedly")?
}
