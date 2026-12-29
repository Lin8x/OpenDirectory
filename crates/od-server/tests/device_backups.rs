//! Device backups through the relay: a device backs up, can't touch what is
//! stored, retention removes old backups, and other devices see nothing.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use anyhow::{anyhow, Result};
use bytes::Bytes;
use od_backup::{BlobStore, Kind, Repo, Source};
use od_client::{Client, ServerTarget};
use reqwest::Method;
use serde_json::{json, Value};
use uuid::Uuid;

/// What the Endpoint Agent does, without the agent.
struct Relay(Client, String, tokio::runtime::Handle);
impl Relay {
    fn call(&self, m: Method, path: String, body: Option<Bytes>) -> Result<Bytes> {
        self.2.block_on(self.0.request_bytes(m, &format!("/agent/backups/repos/{}/{path}", self.1), body)).map_err(|e| anyhow!("{e}"))
    }
}
impl BlobStore for Relay {
    fn describe(&self) -> String {
        "server".into()
    }
    fn list(&self, k: Kind) -> Result<Vec<(String, u64)>> {
        Ok(serde_json::from_slice(&self.call(Method::GET, k.as_str().into(), None)?)?)
    }
    fn read(&self, k: Kind, n: &str) -> Result<Bytes> {
        self.call(Method::GET, format!("{}/{n}", k.as_str()), None)
    }
    fn read_range(&self, k: Kind, n: &str, o: u64, l: u64) -> Result<Bytes> {
        self.call(Method::GET, format!("{}/{n}?offset={o}&len={l}", k.as_str()), None)
    }
    fn write(&self, k: Kind, n: &str, d: Bytes) -> Result<()> {
        self.call(Method::PUT, format!("{}/{n}", k.as_str()), Some(d)).map(|_| ())
    }
    fn delete(&self, k: Kind, n: &str) -> Result<()> {
        self.call(Method::DELETE, format!("{}/{n}", k.as_str()), None).map(|_| ())
    }
}

async fn with_repo<T: Send + 'static>(c: &Client, repo: &Value, f: impl FnOnce(Repo) -> T + Send + 'static) -> T {
    let store = Arc::new(Relay(c.clone(), repo["id"].as_str().unwrap().into(), tokio::runtime::Handle::current()));
    // The server may be removing old backups; then a device has to wait.
    let lease = format!("/agent/backups/repos/{}/lease", repo["id"].as_str().unwrap());
    while let Err(e) = c.request_bytes(Method::POST, &lease, None).await {
        assert_eq!(e.status.unwrap(), 503);
        tokio::time::sleep(std::time::Duration::from_millis(200)).await;
    }
    let pw = repo["password"].as_str().unwrap().to_string();
    tokio::task::spawn_blocking(move || f(Repo::open_or_create(store, &pw, None).unwrap())).await.unwrap()
}

struct World {
    dir: PathBuf,
    _server: od_server::RunningServer,
    target: ServerTarget,
    admin: Client,
}

async fn world() -> World {
    let dir = std::env::temp_dir().join(format!("od-devbk-{}", Uuid::new_v4()));
    let server = od_server::start(od_server::ServerConfig {
        data_dir: dir.join("server"),
        listen: "127.0.0.1:0".parse().unwrap(),
        tls: false,
        local_listen: None,
        public_host: Some("127.0.0.1".into()),
        web_ui: None,
        tls_cert: None,
        web_assets: None,
    })
    .await
    .unwrap();
    let target = ServerTarget { url: format!("http://127.0.0.1:{}", server.listen_addr.port()), fingerprint: None };
    let v: Value = Client::new(&target)
        .unwrap()
        .post("/setup", &json!({"organization":"T","domain":"corp.test","admin_username":"admin1","admin_display_name":"A","admin_password":"a-long-password-1","baseline":"custom"}))
        .await
        .unwrap();
    let admin = Client::new(&target).unwrap().with_session(v["token"].as_str().unwrap());
    World { dir, _server: server, target, admin }
}

impl World {
    async fn enroll(&self, host: &str, os: &str) -> (String, Client) {
        let tok: Value = self.admin.post("/enrollment-tokens", &json!({})).await.unwrap();
        let inv = json!({"hostname":host,"os_name":"x","os_version":"1","os_edition":"","kernel_version":"","arch":"x86_64","manufacturer":"","model":"","serial_number":"","cpu_model":"","cpu_cores":1,"memory_bytes":1,"uptime_secs":1,"disks":[],"interfaces":[],"logged_in_users":[],"disk_encrypted":null,"firewall_enabled":null});
        let e: Value = Client::new(&self.target)
            .unwrap()
            .post("/agent/enroll", &json!({"token":tok["token"],"os":os,"agent_version":"0.26.0","inventory":inv}))
            .await
            .unwrap();
        let id = e["endpoint_id"].as_str().unwrap().to_string();
        let c = Client::new(&self.target).unwrap().with_endpoint(&id, e["endpoint_secret"].as_str().unwrap());
        (id, c)
    }
    async fn jobs(&self, agent: &Client) -> Vec<Value> {
        let r: Value = agent.post("/agent/checkin", &json!({"agent_version":"0.26.0","inventory":null,"compliance":[]})).await.unwrap();
        r["backups"].as_array().unwrap().clone()
    }
}

async fn back_up(agent: &Client, job: &Value, src: &Path) -> Value {
    let repo = job["repos"][0].clone();
    let paths = [src.to_path_buf()];
    let b = with_repo(agent, &repo, move |r| r.backup("pc", &[], &Source::Paths { paths: &paths, exclude: &[] }).unwrap()).await;
    let run = Uuid::new_v4();
    let rep = json!({"run_id":run,"job_id":job["id"],"repo_id":repo["id"],"state":"done","started_at":b.taken_at,"message":"ok",
        "parts":[{"id":b.id,"content":"files","taken_at":b.taken_at,"total_bytes":b.total_bytes,"added_bytes":b.added_bytes,"files":b.files}]});
    agent.post::<Value, _>("/agent/backups/report", &rep).await.unwrap();
    rep
}

#[tokio::test(flavor = "multi_thread")]
async fn backups_go_through_the_server_and_only_the_server_deletes() {
    let w = world().await;
    let (pc_id, pc) = w.enroll("PC 1/x", "windows").await;
    let (_, other) = w.enroll("other", "linux").await;
    let (_, phone) = w.enroll("phone", "android").await;

    let dest_dir = w.dir.join("dest");
    let d: Value =
        w.admin.post("/device-backups/destinations", &json!({"name":"NAS","destination":{"type":"local","path":dest_dir}})).await.unwrap();
    let input = |keep: u32| {
        json!({"scope":{"type":"all"},"what":{"contents":["files"],"paths":["/x"]},"destinations":[d["id"]],
        "schedule":{"frequency":"daily","time":"02:00"},"keep":{"last":keep}})
    };
    let job: Value = w.admin.post("/device-backups/jobs", &input(3)).await.unwrap();
    assert_eq!(job["name"], "All endpoints");
    let second: Value = w.admin.post("/device-backups/jobs", &input(2)).await.unwrap();
    assert_eq!(second["name"], "All endpoints (2)");
    w.admin.delete(&format!("/device-backups/jobs/{}", second["id"].as_str().unwrap())).await.unwrap();

    // Nothing in the job fits a phone.
    assert!(w.jobs(&phone).await.is_empty());
    let j = w.jobs(&pc).await.remove(0);
    let repo = j["repos"][0].clone();
    let theirs = w.jobs(&other).await.remove(0)["repos"][0].clone();
    assert_ne!(repo["id"], theirs["id"]);
    assert_ne!(repo["password"], theirs["password"]);

    let src = w.dir.join("src");
    std::fs::create_dir_all(&src).unwrap();
    let mut reports = vec![];
    for i in 0..3 {
        std::fs::write(src.join("file.txt"), format!("version {i}")).unwrap();
        reports.push(back_up(&pc, &j, &src).await);
    }
    // Reporting again after a lost answer changes nothing.
    pc.post::<Value, _>("/agent/backups/report", &reports[2]).await.unwrap();
    let o: Value = w.admin.get(&format!("/endpoints/{pc_id}/backups")).await.unwrap();
    assert_eq!(o["runs"].as_array().unwrap().len(), 3, "{o}");
    // A backup that never arrived isn't recorded.
    let mut fake = reports[2].clone();
    fake["run_id"] = json!(Uuid::new_v4());
    fake["parts"][0]["id"] = json!("ab".repeat(32));
    assert!(pc.post::<Value, _>("/agent/backups/report", &fake).await.is_err());

    // Only the owner gets in, and not even the owner can delete or replace.
    let base = format!("/agent/backups/repos/{}", repo["id"].as_str().unwrap());
    assert_eq!(other.request_bytes(Method::GET, &format!("{base}/config/config"), None).await.unwrap_err().status.unwrap(), 404);
    assert_eq!(other.request_bytes(Method::GET, &format!("{base}/key"), None).await.unwrap_err().status.unwrap(), 404);
    let snap = reports[0]["parts"][0]["id"].as_str().unwrap();
    assert_eq!(pc.request_bytes(Method::DELETE, &format!("{base}/snapshots/{snap}"), None).await.unwrap_err().status.unwrap(), 405);
    for (path, why) in
        [("config/config", "replaced"), ("data/..%2f..%2fx", "escaped"), (&*format!("data/{}", "0".repeat(64)), "wrong hash")]
    {
        assert!(pc.request_bytes(Method::PUT, &format!("{base}/{path}"), Some("x".into())).await.is_err(), "{why}");
    }

    // The first backup is protected, so of the other two and it, all stay.
    let first = format!("/device-backups/repos/{}/runs/{}", repo["id"].as_str().unwrap(), reports[0]["run_id"].as_str().unwrap());
    let _: Value = w.admin.patch(&first, &json!({"protected":true,"notes":"before the upgrade"})).await.unwrap();
    assert!(w.admin.delete(&first).await.is_err());
    let _: Value = w.admin.put(&format!("/device-backups/jobs/{}", job["id"].as_str().unwrap()), &input(1)).await.unwrap();
    // The next backup makes room at once.
    pc.request_bytes(Method::DELETE, &format!("{base}/lease"), None).await.unwrap();
    std::fs::write(src.join("file.txt"), "version 3").unwrap();
    reports.push(back_up(&pc, &j, &src).await);
    let left = wait_for(&w, &pc_id, 2).await;
    let ids: Vec<&Value> = left["runs"].as_array().unwrap().iter().map(|r| &r["id"]).collect();
    assert_eq!(ids, [&reports[3]["run_id"], &reports[0]["run_id"]]);

    // Nobody is using it, so this waits for nothing but the cleanup.
    while w.admin.get::<Value>(&format!("/endpoints/{pc_id}/backups")).await.unwrap()["repos"][0]["in_use"] == true {
        tokio::time::sleep(std::time::Duration::from_millis(200)).await;
    }
    // What is left is intact, and the folder opens like any restic repository.
    let v: Value = w.admin.post(&format!("/device-backups/repos/{}/verify", repo["id"].as_str().unwrap()), &json!({})).await.unwrap();
    assert_eq!(v["ok"], true, "{v}");
    let folder = std::fs::read_dir(&dest_dir)
        .unwrap()
        .flatten()
        .find(|e| e.file_name().to_string_lossy().starts_with("PC-1-x-"))
        .expect("a folder named after the device")
        .path();
    let pw = repo["password"].as_str().unwrap().to_string();
    let out = w.dir.join("out");
    let (o2, id) = (out.clone(), reports[0]["parts"][0]["id"].as_str().unwrap().to_string());
    tokio::task::spawn_blocking(move || {
        let r = Repo::open(Arc::new(od_backup::DirStore::new(folder)), &pw, None).unwrap();
        r.restore(&id, "", &o2).unwrap();
    })
    .await
    .unwrap();
    assert_eq!(std::fs::read_to_string(out.join(src.strip_prefix("/").unwrap()).join("file.txt")).unwrap(), "version 0");

    // Restoring to another device lets that device read, and only read.
    let _: Value = w.admin.post(&format!("{first}/restore"), &json!({"endpoint": other_id(&w, "other").await})).await.unwrap();
    other.request_bytes(Method::GET, &format!("{base}/key"), None).await.unwrap();
    let body = Bytes::from("hello");
    let name = "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824";
    assert_eq!(other.request_bytes(Method::PUT, &format!("{base}/data/{name}"), Some(body)).await.unwrap_err().status.unwrap(), 404);

    // Backups outlive the device.
    w.admin.delete(&format!("/endpoints/{pc_id}")).await.unwrap();
    let all: Value = w.admin.get("/device-backups").await.unwrap();
    assert_eq!(all["runs"].as_array().unwrap().len(), 2);
    assert!(w.admin.delete(&format!("/device-backups/destinations/{}", d["id"].as_str().unwrap())).await.is_err());
    let _ = std::fs::remove_dir_all(&w.dir);
}

async fn other_id(w: &World, host: &str) -> Value {
    let v: Vec<Value> = w.admin.get("/endpoints").await.unwrap();
    v.into_iter().find(|e| e["hostname"] == host).unwrap()["id"].clone()
}

async fn wait_for(w: &World, endpoint: &str, runs: usize) -> Value {
    for _ in 0..30 {
        let o: Value = w.admin.get(&format!("/endpoints/{endpoint}/backups")).await.unwrap();
        if o["runs"].as_array().unwrap().len() == runs {
            return o;
        }
        tokio::time::sleep(std::time::Duration::from_secs(1)).await;
    }
    panic!("retention never ran");
}

#[tokio::test(flavor = "multi_thread")]
async fn failures_raise_alerts_and_a_missing_disk_is_an_error() {
    let w = world().await;
    let (id, pc) = w.enroll("pc", "linux").await;
    let dest_dir = w.dir.join("dest");
    let bad = json!({"name":"Bad","destination":{"type":"webdav","url":"http://127.0.0.1:1/x"}});
    assert!(w.admin.post::<Value, _>("/device-backups/destinations", &bad).await.is_err(), "checked before it is saved");
    let d: Value =
        w.admin.post("/device-backups/destinations", &json!({"name":"Disk","destination":{"type":"local","path":dest_dir}})).await.unwrap();
    let job: Value = w
        .admin
        .post("/device-backups/jobs", &json!({"scope":{"type":"endpoints","ids":[id]},"what":{"preset":"everything"},"destinations":[d["id"]],"schedule":{"frequency":"hourly"}}))
        .await
        .unwrap();
    assert_eq!(job["name"], "pc");
    let j = w.jobs(&pc).await.remove(0);
    assert_eq!(j["contents"], json!(["whole_computer", "databases", "containers"]));
    let repo = j["repos"][0].clone();
    let started: Value = w.admin.post(&format!("/device-backups/jobs/{}/run", job["id"].as_str().unwrap()), &json!({})).await.unwrap();
    assert_eq!(started["started"], 1);
    assert_eq!(w.jobs(&pc).await[0]["run_now"], 1);

    let src = w.dir.join("src");
    std::fs::create_dir_all(&src).unwrap();
    std::fs::write(src.join("a"), "a").unwrap();
    back_up(&pc, &j, &src).await;

    // The disk is unplugged: writes fail instead of landing somewhere else.
    std::fs::rename(&dest_dir, w.dir.join("unplugged")).unwrap();
    let base = format!("/agent/backups/repos/{}", repo["id"].as_str().unwrap());
    let hello = "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824";
    let path = format!("{base}/data/{hello}");
    let put = || pc.request_bytes(Method::PUT, &path, Some("hello".into()));
    let e = put().await.unwrap_err();
    assert!(e.message.contains("isn't available"), "{e}");
    std::fs::create_dir_all(&dest_dir).unwrap();
    let e = put().await.unwrap_err();
    assert!(e.message.contains("Is the disk or share connected?"), "an empty mount point: {e}");

    for i in 0..4 {
        let run = Uuid::new_v4();
        let rep = json!({"run_id":run,"job_id":j["id"],"repo_id":repo["id"],"state":"failed","started_at":"2026-12-29T02:00:00Z","message":format!("no disk {i}")});
        for _ in 0..2 {
            pc.post::<Value, _>("/agent/backups/report", &rep).await.unwrap();
        }
    }
    let o: Value = w.admin.get("/device-backups").await.unwrap();
    assert_eq!(o["statuses"][0]["failures"], 4);
    let log: Value = w.admin.get("/audit?limit=100").await.unwrap();
    let count = |a: &str| log.to_string().matches(&format!("\"{a}\"")).count();
    assert_eq!((count("endpoint_backup.failed"), count("endpoint_backup.failing")), (4, 1), "{log}");
    let _ = std::fs::remove_dir_all(&w.dir);
}
