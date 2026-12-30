//! Proxmox Backup Server as a backup destination, through its own backup and
//! reader protocols (<https://pbs.proxmox.com/docs/backup-protocol.html>).
//!
//! A Proxmox snapshot can't be changed, while a device's repository is many
//! small files that come and go. So each snapshot holds the whole repository:
//! one index over the chunks of every file, and a list that says which file
//! is where. The next snapshot refers to the chunks that are already stored
//! and only uploads the new ones. Any single snapshot is therefore complete,
//! and prune jobs on the Proxmox side can't harm the backups as long as they
//! keep the last one.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::sync::{Arc, Mutex as StdMutex};
use std::time::{Duration, Instant};

use anyhow::{anyhow, bail, Context, Result};
use bytes::Bytes;
use chrono::{TimeZone, Utc};
use futures_util::future::try_join_all;
use http_body_util::{BodyExt, Full};
use hyper::client::conn::{http1, http2};
use hyper::{header, Method, Request, StatusCode};
use hyper_util::rt::{TokioExecutor, TokioIo};
use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use rustls::pki_types::{CertificateDer, ServerName, UnixTime};
use rustls::{DigitallySignedStruct, SignatureScheme};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest as _, Sha256};
use tokio::net::TcpStream;
use uuid::Uuid;

use crate::destinations::{Destination, RemoteFile};

const CHUNK: usize = 4 * 1024 * 1024;
/// The largest blob the protocol takes.
const MAX_BLOB: usize = 16 * 1024 * 1024;
const BLOB_MAGIC: [u8; 8] = [66, 171, 56, 7, 190, 131, 112, 161];
const INDEX_MAGIC: [u8; 8] = [28, 145, 78, 165, 25, 186, 179, 205];
const INDEX_HEADER: usize = 4096;
/// A long backup is saved in between, so a dropped connection doesn't cost
/// all of it.
const SAVE_AFTER: Duration = Duration::from_secs(30 * 60);
const SAVE_BYTES: u64 = 64 << 30;
const REPO: &str = "repository.didx";
const FILES: &str = "files.json.blob";
/// Backups of the Management Server itself, one file in each snapshot.
const SERVER_GROUP: &str = "opendirectory-server";

type Digest = [u8; 32];
type Chunk = (Digest, u32);
/// Every file of a repository, with its chunks in order.
type Files = BTreeMap<String, Vec<Chunk>>;

// ------------------------------------------------------------------ connection

/// Proxmox makes its own certificate, so it's recognized by its fingerprint.
#[derive(Debug)]
struct Pin {
    expected: String,
    seen: Arc<StdMutex<String>>,
}

fn bare(fingerprint: &str) -> String {
    fingerprint.chars().filter(char::is_ascii_hexdigit).collect::<String>().to_lowercase()
}

/// `ab:cd:...`, the way Proxmox shows it.
fn pretty(hex: &str) -> String {
    hex.as_bytes().chunks(2).map(|c| String::from_utf8_lossy(c).into_owned()).collect::<Vec<_>>().join(":")
}

impl ServerCertVerifier for Pin {
    fn verify_server_cert(
        &self,
        cert: &CertificateDer<'_>,
        _: &[CertificateDer<'_>],
        _: &ServerName<'_>,
        _: &[u8],
        _: UnixTime,
    ) -> Result<ServerCertVerified, rustls::Error> {
        let got = hex::encode(Sha256::digest(cert));
        *self.seen.lock().unwrap_or_else(|e| e.into_inner()) = got.clone();
        if self.expected.is_empty() || self.expected == got {
            return Ok(ServerCertVerified::assertion());
        }
        Err(rustls::Error::General(format!(
            "the server's certificate changed (its fingerprint is now {}). If you replaced the certificate, clear the fingerprint",
            pretty(&got)
        )))
    }
    fn verify_tls12_signature(
        &self,
        m: &[u8],
        c: &CertificateDer<'_>,
        d: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, rustls::Error> {
        rustls::crypto::verify_tls12_signature(m, c, d, &rustls::crypto::ring::default_provider().signature_verification_algorithms)
    }
    fn verify_tls13_signature(
        &self,
        m: &[u8],
        c: &CertificateDer<'_>,
        d: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, rustls::Error> {
        rustls::crypto::verify_tls13_signature(m, c, d, &rustls::crypto::ring::default_provider().signature_verification_algorithms)
    }
    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
        rustls::crypto::ring::default_provider().signature_verification_algorithms.supported_schemes()
    }
}

#[derive(Clone)]
struct Server {
    /// `host:port`
    address: String,
    auth: String,
    store: String,
    ns: String,
    fingerprint: String,
}

fn address(server: &str) -> String {
    let s = server.trim().trim_start_matches("https://").trim_end_matches('/');
    let has_port = s.rsplit_once(':').is_some_and(|(h, p)| p.parse::<u16>().is_ok() && (!h.contains(':') || h.ends_with(']')));
    if has_port {
        s.to_string()
    } else {
        format!("{s}:8007")
    }
}

impl Server {
    fn of(d: &Destination) -> Result<Server> {
        let Destination::Pbs { server, datastore, namespace, token_id, token_secret, fingerprint } = d else {
            bail!("not a Proxmox Backup Server");
        };
        Ok(Server {
            address: address(server),
            auth: format!("PBSAPIToken={}:{}", token_id.trim(), token_secret.trim()),
            store: datastore.trim().into(),
            ns: namespace.trim().trim_matches('/').into(),
            fingerprint: bare(fingerprint),
        })
    }

    async fn connect(&self) -> Result<(http1::SendRequest<Full<Bytes>>, String)> {
        let seen = Arc::new(StdMutex::new(String::new()));
        let pin = Pin { expected: self.fingerprint.clone(), seen: seen.clone() };
        let tls = rustls::ClientConfig::builder_with_provider(Arc::new(rustls::crypto::ring::default_provider()))
            .with_safe_default_protocol_versions()?
            .dangerous()
            .with_custom_certificate_verifier(Arc::new(pin))
            .with_no_client_auth();
        let host = self.address.rsplit_once(':').map_or("", |x| x.0).trim_matches(['[', ']']).to_string();
        let open = async {
            let tcp = TcpStream::connect(&self.address).await?;
            tcp.set_nodelay(true)?;
            let tls = tokio_rustls::TlsConnector::from(Arc::new(tls)).connect(ServerName::try_from(host)?, tcp).await?;
            let (send, conn) = http1::handshake(TokioIo::new(tls)).await?;
            tokio::spawn(conn.with_upgrades());
            anyhow::Ok(send)
        };
        let send = tokio::time::timeout(Duration::from_secs(30), open)
            .await
            .map_err(|_| anyhow!("no answer"))
            .and_then(|r| r)
            .with_context(|| format!("connecting to {}", self.address))?;
        let seen = seen.lock().unwrap_or_else(|e| e.into_inner()).clone();
        Ok((send, seen))
    }

    fn request(&self, method: Method, path: &str, query: &[(&str, String)]) -> hyper::http::request::Builder {
        Request::builder()
            .method(method)
            .uri(format!("/api2/json/{path}{}", query_string(query)))
            .header(header::HOST, &self.address)
            .header(header::AUTHORIZATION, &self.auth)
    }

    /// The ordinary API: listing and deleting snapshots.
    async fn api(&self, method: Method, path: &str, mut query: Vec<(&str, String)>) -> Result<Value> {
        if !self.ns.is_empty() {
            query.push(("ns", self.ns.clone()));
        }
        let (mut send, _) = self.connect().await?;
        let rq = self.request(method, &format!("admin/datastore/{}/{path}", self.store), &query).body(Full::default())?;
        let r = tokio::time::timeout(Duration::from_secs(120), send.send_request(rq)).await.context("no answer")??;
        let status = r.status();
        let phrase = r.extensions().get::<hyper::ext::ReasonPhrase>().map(|p| String::from_utf8_lossy(p.as_bytes()).into_owned());
        let body = r.into_body().collect().await?.to_bytes();
        data_of(status, phrase, &body)
    }

    async fn snapshots(&self, group: &str) -> Result<Vec<Snapshot>> {
        let v = self.api(Method::GET, "snapshots", vec![("backup-type", "host".into()), ("backup-id", group.into())]).await?;
        let mut v: Vec<Snapshot> = serde_json::from_value(v).context("the list of snapshots")?;
        v.sort_by_key(|s| s.time);
        Ok(v)
    }

    async fn forget(&self, group: &str, time: i64) -> Result<()> {
        let q = vec![("backup-type", "host".into()), ("backup-id", group.into()), ("backup-time", time.to_string())];
        self.api(Method::DELETE, "snapshots", q).await.map(|_| ())
    }

    /// Switch to the backup or reader protocol.
    async fn session(&self, what: &str, protocol: &str, group: &str, time: i64) -> Result<Session> {
        let mut q = vec![
            ("store", self.store.clone()),
            ("backup-type", "host".into()),
            ("backup-id", group.to_string()),
            ("backup-time", time.to_string()),
        ];
        if !self.ns.is_empty() {
            q.push(("ns", self.ns.clone()));
        }
        let (mut send, _) = self.connect().await?;
        let rq = self.request(Method::GET, what, &q).header(header::UPGRADE, protocol).header(header::CONNECTION, "upgrade");
        let r =
            tokio::time::timeout(Duration::from_secs(60), send.send_request(rq.body(Full::default())?)).await.context("no answer")??;
        if r.status() != StatusCode::SWITCHING_PROTOCOLS {
            let status = r.status();
            let body = r.into_body().collect().await?.to_bytes();
            data_of(status, None, &body)?;
            bail!("the server didn't switch to its {what} protocol");
        }
        let up = hyper::upgrade::on(r).await.context("switching protocols")?;
        let (send, conn) = http2::Builder::new(TokioExecutor::new())
            .initial_stream_window_size(8 * 1024 * 1024)
            .initial_connection_window_size(16 * 1024 * 1024)
            .handshake(up)
            .await?;
        let task = tokio::spawn(async move {
            let _ = conn.await;
        });
        Ok(Session { send, _task: Abort(task) })
    }
}

fn query_string(q: &[(&str, String)]) -> String {
    let mut out = String::new();
    for (i, (k, v)) in q.iter().enumerate() {
        out += if i == 0 { "?" } else { "&" };
        out += k;
        out += "=";
        out += &crate::destinations::enc(v);
    }
    out
}

/// The answer's data, or the server's own words when it says no.
fn data_of(status: StatusCode, phrase: Option<String>, body: &[u8]) -> Result<Value> {
    if status.is_success() {
        let mut v: Value = if body.is_empty() { Value::Null } else { serde_json::from_slice(body).context("reading the answer")? };
        return Ok(v.get_mut("data").map(Value::take).unwrap_or(Value::Null));
    }
    let text = String::from_utf8_lossy(body);
    let why = phrase.filter(|_| text.trim().is_empty()).unwrap_or_else(|| text.trim().chars().take(400).collect());
    match status {
        StatusCode::UNAUTHORIZED => bail!("the API token was rejected"),
        StatusCode::FORBIDDEN => {
            bail!("the API token isn't allowed to do this. Give it the DatastorePowerUser role on the datastore ({why})")
        }
        _ if why.is_empty() => bail!("the server answered {status}"),
        _ => bail!("{why}"),
    }
}

#[derive(Debug, Deserialize)]
struct Snapshot {
    #[serde(rename = "backup-time")]
    time: i64,
    #[serde(default)]
    files: Vec<SnapshotFile>,
}

#[derive(Debug, Deserialize)]
struct SnapshotFile {
    filename: String,
    #[serde(default)]
    size: Option<u64>,
}

struct Abort(tokio::task::JoinHandle<()>);
impl Drop for Abort {
    fn drop(&mut self) {
        self.0.abort();
    }
}

/// An open backup or reader session.
struct Session {
    send: http2::SendRequest<Full<Bytes>>,
    _task: Abort,
}

impl Session {
    async fn call(&self, method: Method, path: &str, query: &[(&str, String)], kind: &str, body: Bytes) -> Result<Bytes> {
        let rq = Request::builder()
            .method(method)
            .uri(format!("https://localhost/{path}{}", query_string(query)))
            .header(header::CONTENT_TYPE, kind)
            .body(Full::new(body))?;
        let mut send = self.send.clone();
        let go = async {
            let r = send.send_request(rq).await?;
            let status = r.status();
            let body = r.into_body().collect().await?.to_bytes();
            if !status.is_success() {
                data_of(status, None, &body)?;
            }
            anyhow::Ok(body)
        };
        tokio::time::timeout(Duration::from_secs(600), go).await.context("no answer")?.with_context(|| path.to_string())
    }

    async fn get(&self, path: &str, query: &[(&str, String)]) -> Result<Bytes> {
        self.call(Method::GET, path, query, "application/json", Bytes::new()).await
    }

    async fn command(&self, method: Method, path: &str, args: Value) -> Result<Value> {
        let b = self.call(method, path, &[], "application/json", args.to_string().into()).await?;
        data_of(StatusCode::OK, None, &b)
    }

    async fn upload(&self, path: &str, query: &[(&str, String)], blob: Bytes) -> Result<()> {
        self.call(Method::POST, path, query, "application/octet-stream", blob).await.map(|_| ())
    }
}

// ------------------------------------------------------------------ file formats

/// Proxmox's container for a piece of data: magic, checksum, data.
fn blob(data: &[u8]) -> Bytes {
    let mut out = Vec::with_capacity(data.len() + 12);
    out.extend(BLOB_MAGIC);
    out.extend(crc32fast::hash(data).to_le_bytes());
    out.extend(data);
    out.into()
}

fn unblob(b: &Bytes) -> Result<Bytes> {
    if b.len() < 12 || b[..8] != BLOB_MAGIC {
        bail!("the stored data has an unknown format");
    }
    let data = b.slice(12..);
    if crc32fast::hash(&data).to_le_bytes() != b[8..12] {
        bail!("the stored data is damaged");
    }
    Ok(data)
}

fn chunks_of(data: &Bytes) -> Vec<(Chunk, Bytes)> {
    (0..data.len())
        .step_by(CHUNK)
        .map(|i| {
            let c = data.slice(i..data.len().min(i + CHUNK));
            ((Sha256::digest(&c).into(), c.len() as u32), c)
        })
        .collect()
}

/// The chunks a stored index lists.
fn parse_index(b: &[u8]) -> Result<Vec<Chunk>> {
    if b.len() < INDEX_HEADER || b[..8] != INDEX_MAGIC || !(b.len() - INDEX_HEADER).is_multiple_of(40) {
        bail!("the snapshot's index has an unknown format");
    }
    let mut at = 0u64;
    b[INDEX_HEADER..]
        .as_chunks::<40>()
        .0
        .iter()
        .map(|e| {
            let end = u64::from_le_bytes(e[..8].try_into()?);
            let size = end.checked_sub(at).and_then(|n| u32::try_from(n).ok()).context("the snapshot's index is damaged")?;
            at = end;
            Ok((e[8..].try_into()?, size))
        })
        .collect()
}

/// Which file is where: names and sizes, in the order of the index.
#[derive(Serialize, Deserialize)]
struct FileList {
    version: u32,
    files: Vec<(String, u64)>,
}

fn pack_list(files: &Files) -> Result<Vec<u8>> {
    use std::io::Write;
    let list = FileList { version: 1, files: files.iter().map(|(n, c)| (n.clone(), c.iter().map(|c| u64::from(c.1)).sum())).collect() };
    let mut gz = flate2::write::GzEncoder::new(vec![], flate2::Compression::default());
    gz.write_all(&serde_json::to_vec(&list)?)?;
    let out = gz.finish()?;
    if out.len() > MAX_BLOB {
        bail!("this device's backups have too many files for a Proxmox Backup Server");
    }
    Ok(out)
}

fn unpack_list(list: &[u8], index: Vec<Chunk>) -> Result<Files> {
    let list: FileList = serde_json::from_reader(flate2::read::GzDecoder::new(list)).context("the snapshot's list of files is damaged")?;
    if list.version != 1 {
        bail!("this backup was made by a newer version of OpenDirectory");
    }
    let mut chunks = index.into_iter();
    let mut files = Files::new();
    for (name, size) in list.files {
        let (mut left, mut mine) = (size, vec![]);
        while left > 0 {
            let c = chunks
                .next()
                .filter(|c| u64::from(c.1) <= left && c.1 > 0)
                .context("the snapshot's index and list of files don't match")?;
            left -= u64::from(c.1);
            mine.push(c);
        }
        files.insert(name, mine);
    }
    Ok(files)
}

// ------------------------------------------------------------------ writing

/// A snapshot being written. Nothing counts until [`Writer::finish`].
struct Writer {
    server: Server,
    session: Session,
    group: String,
    archive: String,
    time: i64,
    wid: u64,
    /// Chunks the server has already accepted for this snapshot.
    known: HashSet<Digest>,
    files: Files,
    since: Instant,
    bytes: u64,
}

impl Writer {
    /// `keep` carries on from the last snapshot; otherwise this one stands
    /// on its own.
    async fn open(server: &Server, group: &str, archive: &str, keep: bool) -> Result<Writer> {
        let last = server.snapshots(group).await?.last().map(|s| s.time);
        let time = Utc::now().timestamp().max(last.unwrap_or(0) + 1);
        let session = server.session("backup", "proxmox-backup-protocol-v1", group, time).await?;
        let (mut known, mut files) = (HashSet::new(), Files::new());
        if let (Some(last), true) = (last, keep) {
            let base = data_of(StatusCode::OK, None, &session.get("previous_backup_time", &[]).await?)?;
            if base.as_i64() != Some(last) {
                // Going on without it would drop everything stored so far.
                bail!("the Proxmox Backup Server marked the last snapshot of {group} as damaged. Verify it there, or delete that snapshot");
            }
            let previous = |name: &str| [("archive-name", name.to_string())];
            let index = parse_index(&session.get("previous", &previous(archive)).await?)?;
            known.extend(index.iter().map(|c| c.0));
            files = unpack_list(&unblob(&session.get("previous", &previous(FILES)).await?)?, index)?;
        }
        let wid = session.command(Method::POST, "dynamic_index", json!({ "archive-name": archive })).await?;
        let wid = wid.as_u64().context("the server didn't open an index")?;
        let (group, archive) = (group.to_string(), archive.to_string());
        Ok(Writer { server: server.clone(), session, group, archive, time, wid, known, files, since: Instant::now(), bytes: 0 })
    }

    async fn put(&mut self, name: &str, data: Bytes) -> Result<()> {
        let chunks = chunks_of(&data);
        let mut fresh: HashMap<Digest, Bytes> = HashMap::new();
        for ((d, _), c) in &chunks {
            if !self.known.contains(d) {
                fresh.insert(*d, c.clone());
            }
        }
        let up = fresh.iter().map(|(d, c)| {
            let b = blob(c);
            let q = [
                ("wid", self.wid.to_string()),
                ("digest", hex::encode(d)),
                ("size", c.len().to_string()),
                ("encoded-size", b.len().to_string()),
            ];
            let session = &self.session;
            async move { session.upload("dynamic_chunk", &q, b).await }
        });
        try_join_all(up).await?;
        self.known.extend(fresh.keys());
        self.bytes += data.len() as u64;
        self.files.insert(name.to_string(), chunks.into_iter().map(|c| c.0).collect());
        Ok(())
    }

    async fn blob(&self, name: &str, data: &[u8]) -> Result<Value> {
        let b = blob(data);
        let q = [("file-name", name.to_string()), ("encoded-size", b.len().to_string())];
        self.session.upload("blob", &q, b.clone()).await?;
        Ok(json!({ "filename": name, "crypt-mode": "none", "size": b.len(), "csum": hex::encode(Sha256::digest(&b)) }))
    }

    /// Write the index and list, and make the snapshot count.
    async fn finish(self) -> Result<Files> {
        let all: Vec<Chunk> = self.files.values().flatten().copied().collect();
        let (mut at, mut sum) = (0u64, Sha256::new());
        for part in all.chunks(256) {
            let mut offsets = vec![];
            for (d, size) in part {
                offsets.push(at);
                at += u64::from(*size);
                sum.update(at.to_le_bytes());
                sum.update(d);
            }
            let digests: Vec<String> = part.iter().map(|c| hex::encode(c.0)).collect();
            self.session
                .command(Method::PUT, "dynamic_index", json!({ "wid": self.wid, "digest-list": digests, "offset-list": offsets }))
                .await?;
        }
        let csum = hex::encode(sum.finalize());
        self.session
            .command(Method::POST, "dynamic_close", json!({ "wid": self.wid, "chunk-count": all.len(), "size": at, "csum": csum }))
            .await?;
        let mut stored = vec![json!({ "filename": self.archive, "crypt-mode": "none", "size": at, "csum": csum })];
        if self.archive == REPO {
            stored.push(self.blob(FILES, &pack_list(&self.files)?).await?);
        }
        let manifest = json!({
            "backup-type": "host", "backup-id": self.group, "backup-time": self.time, "files": stored,
            "unprotected": { "notes": "OpenDirectory backup" },
        });
        self.blob("index.json.blob", &serde_json::to_vec(&manifest)?).await?;
        self.session.command(Method::POST, "finish", json!({})).await?;
        Ok(self.files)
    }
}

// ------------------------------------------------------------------ reading

struct Reader {
    session: Session,
    files: Files,
}

impl Reader {
    async fn open(server: &Server, group: &str, archive: &str, time: i64) -> Result<Reader> {
        let session = server.session("reader", "proxmox-backup-reader-protocol-v1", group, time).await?;
        let file = |name: &str| [("file-name", name.to_string())];
        // This also allows the session to read the index's chunks.
        let index = parse_index(&session.get("download", &file(archive)).await?)?;
        let files = if archive == REPO {
            unpack_list(&unblob(&session.get("download", &file(FILES)).await?)?, index)?
        } else {
            [(archive.to_string(), index)].into()
        };
        Ok(Reader { session, files })
    }

    async fn read(&self, name: &str) -> Result<Bytes> {
        let chunks = self.files.get(name).with_context(|| format!("{name} isn't in the snapshot"))?;
        let mut out = Vec::with_capacity(chunks.iter().map(|c| c.1 as usize).sum());
        for some in chunks.chunks(8) {
            let parts = try_join_all(some.iter().map(|(d, size)| async move {
                let c = unblob(&self.session.get("chunk", &[("digest", hex::encode(d))]).await?)?;
                if c.len() != *size as usize || Digest::from(Sha256::digest(&c)) != *d {
                    bail!("a stored chunk is damaged");
                }
                Ok(c)
            }))
            .await?;
            parts.iter().for_each(|p| out.extend_from_slice(p));
        }
        Ok(out.into())
    }
}

// ------------------------------------------------------------------ device repositories

/// The open sessions of one repository.
#[derive(Default)]
struct Slot {
    reader: Option<Arc<Reader>>,
    writer: Option<Writer>,
    /// Why files that a device already sent are gone. Its run must fail.
    lost: Option<String>,
}

#[derive(Default)]
pub struct Sessions(StdMutex<HashMap<Uuid, Arc<tokio::sync::Mutex<Slot>>>>);

/// The files a repository holds after a change: names and sizes.
pub type Stored = Vec<(String, u64)>;

fn stored(f: &Files) -> Stored {
    f.iter().map(|(n, c)| (n.clone(), c.iter().map(|c| u64::from(c.1)).sum())).collect()
}

/// One device's repository on a Proxmox Backup Server. `adopt` is told what
/// the server really holds, and answers how many files it expected in vain.
pub struct Repository<'a> {
    pub sessions: &'a Sessions,
    pub id: Uuid,
    pub destination: &'a Destination,
    pub group: &'a str,
    pub adopt: &'a (dyn Fn(Stored) -> Result<usize> + Send + Sync),
}

impl Repository<'_> {
    fn slot(&self) -> Arc<tokio::sync::Mutex<Slot>> {
        self.sessions.0.lock().unwrap_or_else(|e| e.into_inner()).entry(self.id).or_default().clone()
    }

    async fn reader(&self, slot: &mut Slot) -> Result<Arc<Reader>> {
        if let Some(r) = &slot.reader {
            if !r.session.send.is_closed() {
                return Ok(r.clone());
            }
        }
        let server = Server::of(self.destination)?;
        let last = server.snapshots(self.group).await?.last().map(|s| s.time);
        let last = last.with_context(|| format!("the Proxmox Backup Server has no snapshots of {}", self.group))?;
        let r = Arc::new(Reader::open(&server, self.group, REPO, last).await?);
        slot.reader = Some(r.clone());
        Ok(r)
    }

    async fn writer<'s>(&self, slot: &'s mut Slot) -> Result<&'s mut Writer> {
        if let Some(why) = &slot.lost {
            bail!("{why}");
        }
        if slot.writer.is_none() {
            let w = Writer::open(&Server::of(self.destination)?, self.group, REPO, true).await?;
            let missing = (self.adopt)(stored(&w.files))?;
            if missing > 0 {
                let why = format!("{missing} file(s) sent earlier aren't on the Proxmox Backup Server any more");
                slot.lost = Some(why.clone());
                bail!("{why}");
            }
            slot.writer = Some(w);
        }
        slot.writer.as_mut().context("no session")
    }

    pub async fn put(&self, name: &str, data: Bytes) -> Result<()> {
        let slot = self.slot();
        let mut slot = slot.lock().await;
        let w = self.writer(&mut slot).await?;
        if let Err(e) = w.put(name, data).await {
            let dirty = w.bytes > 0;
            slot.writer = None;
            if dirty {
                slot.lost = Some(format!("the connection to the Proxmox Backup Server was lost: {e:#}"));
            }
            return Err(e);
        }
        if w.bytes > SAVE_BYTES || w.since.elapsed() > SAVE_AFTER {
            self.save(&mut slot).await?;
        }
        Ok(())
    }

    pub async fn get(&self, name: &str) -> Result<Bytes> {
        let slot = self.slot();
        let reader = {
            let mut slot = slot.lock().await;
            let r = self.reader(&mut slot).await;
            let there = r.as_ref().is_ok_and(|r| r.files.contains_key(name));
            if !there && slot.writer.as_ref().is_some_and(|w| w.files.contains_key(name)) {
                self.save(&mut slot).await?;
                self.reader(&mut slot).await?
            } else {
                r?
            }
        };
        reader.read(name).await
    }

    pub async fn delete(&self, name: &str) -> Result<()> {
        let slot = self.slot();
        let mut slot = slot.lock().await;
        let w = self.writer(&mut slot).await?;
        w.files.remove(name);
        Ok(())
    }

    /// Make everything written so far count.
    pub async fn commit(&self) -> Result<()> {
        let slot = self.slot();
        let mut slot = slot.lock().await;
        self.save(&mut slot).await?;
        match &slot.lost {
            Some(why) => bail!("{why}"),
            None => Ok(()),
        }
    }

    /// A new run starts from what the server holds. Files of a run that was
    /// cut off aren't there, and are taken off the list.
    pub async fn begin(&self) -> Result<()> {
        let slot = self.slot();
        let mut slot = slot.lock().await;
        if slot.writer.is_some() && slot.lost.is_none() {
            return Ok(());
        }
        slot.writer = None;
        let server = Server::of(self.destination)?;
        slot.reader = None;
        let held = match server.snapshots(self.group).await?.last() {
            Some(s) => {
                let r = Arc::new(Reader::open(&server, self.group, REPO, s.time).await?);
                slot.reader = Some(r.clone());
                stored(&r.files)
            }
            None => vec![],
        };
        (self.adopt)(held)?;
        slot.lost = None;
        Ok(())
    }

    async fn save(&self, slot: &mut Slot) -> Result<()> {
        let Some(w) = slot.writer.take() else { return Ok(()) };
        let server = w.server.clone();
        // The old reader holds on to the old snapshot.
        slot.reader = None;
        match w.finish().await {
            Ok(_) => {
                // One older snapshot stays, in case the newest is damaged.
                let all = server.snapshots(self.group).await.unwrap_or_default();
                for s in all.iter().rev().skip(2) {
                    if let Err(e) = server.forget(self.group, s.time).await {
                        tracing::warn!("removing an old snapshot of {} from the Proxmox Backup Server: {e:#}", self.group);
                    }
                }
                Ok(())
            }
            Err(e) => {
                let why = format!("the Proxmox Backup Server didn't save the backup: {e:#}");
                slot.lost = Some(why.clone());
                // What the last snapshot has is what counts.
                if let Ok(r) = self.reader(slot).await {
                    (self.adopt)(stored(&r.files))?;
                }
                bail!("{why}")
            }
        }
    }
}

// ------------------------------------------------------------------ single files

fn archive(name: &str) -> String {
    format!("{name}.didx")
}

/// Remember the certificate on first use, like an SSH host key.
pub async fn learn(d: &mut Destination) -> Result<()> {
    let server = Server::of(d)?;
    if !server.fingerprint.is_empty() {
        return Ok(());
    }
    let (_, seen) = server.connect().await?;
    if let Destination::Pbs { fingerprint, .. } = d {
        *fingerprint = pretty(&seen);
    }
    Ok(())
}

pub async fn upload(d: &Destination, name: &str, data: &[u8]) -> Result<()> {
    let mut w = Writer::open(&Server::of(d)?, SERVER_GROUP, &archive(name), false).await?;
    w.put(name, Bytes::copy_from_slice(data)).await?;
    w.finish().await.map(|_| ())
}

async fn find(server: &Server, name: &str) -> Result<i64> {
    let all = server.snapshots(SERVER_GROUP).await?;
    let hit = all.iter().rev().find(|s| s.files.iter().any(|f| f.filename == archive(name)));
    Ok(hit.with_context(|| format!("{name} isn't on the Proxmox Backup Server"))?.time)
}

pub async fn download(d: &Destination, name: &str) -> Result<Vec<u8>> {
    let server = Server::of(d)?;
    let time = find(&server, name).await?;
    let r = Reader::open(&server, SERVER_GROUP, &archive(name), time).await?;
    Ok(r.read(&archive(name)).await?.to_vec())
}

pub async fn delete(d: &Destination, name: &str) -> Result<()> {
    let server = Server::of(d)?;
    let time = find(&server, name).await?;
    server.forget(SERVER_GROUP, time).await
}

pub async fn list(d: &Destination) -> Result<Vec<RemoteFile>> {
    let all = Server::of(d)?.snapshots(SERVER_GROUP).await?;
    let mut out = vec![];
    for s in all {
        for f in s.files {
            if let Some(name) = f.filename.strip_suffix(".didx") {
                out.push(RemoteFile { name: name.into(), size: f.size.unwrap_or(0), modified: Utc.timestamp_opt(s.time, 0).single() });
            }
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_round_trip() {
        let b = blob(b"hello");
        assert_eq!(unblob(&b).unwrap(), &b"hello"[..]);
        let mut bad = b.to_vec();
        bad[13] ^= 1;
        assert!(unblob(&bad.into()).is_err());

        let big: Bytes = vec![7u8; CHUNK + 5].into();
        let mut files = Files::new();
        files.insert("data/aa".into(), chunks_of(&big).into_iter().map(|c| c.0).collect());
        files.insert("empty".into(), vec![]);
        files.insert("index/bb".into(), chunks_of(&Bytes::from_static(b"x")).into_iter().map(|c| c.0).collect());
        let (mut at, mut index) = (0u64, vec![0u8; INDEX_HEADER]);
        index[..8].copy_from_slice(&INDEX_MAGIC);
        for (d, size) in files.values().flatten() {
            at += u64::from(*size);
            index.extend(at.to_le_bytes());
            index.extend(d);
        }
        let list = pack_list(&files).unwrap();
        assert_eq!(unpack_list(&list, parse_index(&index).unwrap()).unwrap(), files);
        // An index that lost its end must not pass for a smaller backup.
        assert!(unpack_list(&list, parse_index(&index[..index.len() - 40]).unwrap()).is_err());
    }

    #[test]
    fn addresses_and_fingerprints() {
        assert_eq!(address("pbs-01"), "pbs-01:8007");
        assert_eq!(address("https://pbs-01:443/"), "pbs-01:443");
        assert_eq!(address("[fd00::1]"), "[fd00::1]:8007");
        assert_eq!(address("[fd00::1]:8008"), "[fd00::1]:8008");
        assert_eq!(bare("AB:cd:01"), "abcd01");
        assert_eq!(pretty("abcd01"), "ab:cd:01");
    }
}
