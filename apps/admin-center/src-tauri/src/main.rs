//! OpenDirectory Admin Center: the desktop app for administrators.
//!
//! It either hosts the Management Server inside the app ("host the
//! directory on this computer") or connects to one elsewhere on the
//! network. All API traffic goes through the Rust side, which handles TLS
//! certificate pinning, so the web view never talks to the network itself.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod icons;
mod recovery;
mod updates;

use std::path::PathBuf;
use std::sync::Arc;

use od_client::{Client, ServerTarget};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Manager, State, WindowEvent};
use tokio::sync::Mutex;

const TRAY_ID: &str = "main";

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct SavedConnection {
    mode: Option<String>,
    url: Option<String>,
    fingerprint: Option<String>,
    listen_port: Option<u16>,
}

#[derive(Debug, Clone, Serialize, Default)]
struct ConnectionState {
    mode: Option<String>,
    url: Option<String>,
    fingerprint: Option<String>,
    data_dir: Option<String>,
    endpoint_url: Option<String>,
    error: Option<String>,
}

#[derive(Default)]
struct Inner {
    state: ConnectionState,
    client: Option<Client>,
    server: Option<od_server::RunningServer>,
}

struct App {
    inner: Mutex<Inner>,
    config_path: PathBuf,
    data_dir: PathBuf,
    /// The demo directory's own data, kept apart from the real directory.
    demo_dir: PathBuf,
    /// This app's own UI, also served to browsers by a directory hosted here
    /// (the web console), so other computers can sign in with a browser.
    web_assets: od_server::AssetFn,
}

impl App {
    fn save(&self, c: &SavedConnection) {
        if let Some(dir) = self.config_path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let _ = std::fs::write(&self.config_path, serde_json::to_vec_pretty(c).unwrap_or_default());
    }
    fn load(&self) -> SavedConnection {
        std::fs::read(&self.config_path).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
    }
}

async fn start_local(app: &App, port: u16) -> Result<ConnectionState, String> {
    start_server(app, app.data_dir.clone(), format!("0.0.0.0:{port}"), "local").await
}

/// The demo directory: sample data in its own folder, reachable only from
/// this computer (its accounts share a published password).
async fn start_demo(app: &App) -> Result<ConnectionState, String> {
    if let Some(old) = app.inner.lock().await.server.take() {
        old.shutdown();
    }
    od_server::demo::seed_dir(&app.demo_dir).await.map_err(|e| format!("Couldn't create the demo directory: {e:#}"))?;
    start_server(app, app.demo_dir.clone(), "127.0.0.1:0".into(), "demo").await
}

async fn start_server(app: &App, data_dir: PathBuf, listen: String, mode: &str) -> Result<ConnectionState, String> {
    let port = listen.rsplit(':').next().unwrap_or_default().to_string();
    let demo = mode == "demo";
    let mut inner = app.inner.lock().await;
    if let Some(old) = inner.server.take() {
        old.shutdown();
    }
    let cfg = od_server::ServerConfig {
        data_dir,
        listen: listen.parse().map_err(|e| format!("{e}"))?,
        tls: true,
        local_listen: Some("127.0.0.1:0".parse().unwrap()),
        public_host: demo.then(|| "127.0.0.1".to_string()),
        web_ui: None,
        tls_cert: None,
        web_assets: Some(app.web_assets.clone()),
    };
    let server = od_server::start_isolated(cfg).await.map_err(|e| {
        let msg = format!("{e:#}");
        if msg.contains("in use") || msg.contains("AddrInUse") {
            format!("Port {port} is already in use. Is another Management Server running on this computer?")
        } else {
            msg
        }
    })?;
    let local = server.local_url().ok_or("local listener missing")?;
    let client = Client::new(&ServerTarget { url: local.clone(), fingerprint: None }).map_err(|e| e.to_string())?.with_machine_proof();
    inner.state = ConnectionState {
        mode: Some(mode.into()),
        url: Some(local),
        fingerprint: server.info.tls_fingerprint.clone(),
        data_dir: Some(server.info.data_dir.clone()),
        endpoint_url: Some(server.info.endpoint_url.clone()),
        error: None,
    };
    inner.client = Some(client);
    inner.server = Some(server);
    Ok(inner.state.clone())
}

async fn connect(app: &App, url: &str, fingerprint: Option<String>) -> Result<ConnectionState, String> {
    let target = ServerTarget { url: url.trim_end_matches('/').to_string(), fingerprint: fingerprint.filter(|f| !f.trim().is_empty()) };
    let client = Client::new(&target).map_err(|e| e.to_string())?.with_machine_proof();
    let mut inner = app.inner.lock().await;
    if let Some(old) = inner.server.take() {
        old.shutdown();
    }
    let error = client.request(od_client::Method::GET, "/health", None).await.err().map(|e| e.to_string());
    inner.state = ConnectionState {
        mode: Some("remote".into()),
        url: Some(target.url.clone()),
        fingerprint: target.fingerprint.clone(),
        data_dir: None,
        endpoint_url: Some(target.url.clone()),
        error,
    };
    inner.client = Some(client);
    Ok(inner.state.clone())
}

#[tauri::command]
async fn connection_status(app: State<'_, Arc<App>>) -> Result<ConnectionState, String> {
    Ok(app.inner.lock().await.state.clone())
}

#[tauri::command]
async fn host_locally(handle: AppHandle, app: State<'_, Arc<App>>, listen_port: u16) -> Result<ConnectionState, String> {
    let st = start_local(&app, listen_port).await?;
    sync_tray(&handle, st.mode.as_deref());
    app.save(&SavedConnection { mode: Some("local".into()), listen_port: Some(listen_port), ..Default::default() });
    Ok(st)
}

#[tauri::command]
async fn host_demo(handle: AppHandle, app: State<'_, Arc<App>>) -> Result<ConnectionState, String> {
    let st = start_demo(&app).await?;
    sync_tray(&handle, st.mode.as_deref());
    app.save(&SavedConnection { mode: Some("demo".into()), ..Default::default() });
    Ok(st)
}

/// Erase the demo directory and create it again with fresh sample data.
/// Only ever touches the demo folder.
#[tauri::command]
async fn reset_demo(app: State<'_, Arc<App>>) -> Result<ConnectionState, String> {
    if app.inner.lock().await.state.mode.as_deref() != Some("demo") {
        return Err("Reset demo only works while the demo directory is open.".into());
    }
    // Stop the server and everything it runs, and wait until it has closed
    // the database: Windows can't delete files that are still open.
    if let Some(server) = app.inner.lock().await.server.take() {
        let stopped = server.stop();
        let _ = tauri::async_runtime::spawn_blocking(move || stopped.join()).await;
    }
    if app.demo_dir.exists() {
        std::fs::remove_dir_all(&app.demo_dir).map_err(|e| format!("Couldn't erase the demo directory: {e}"))?;
    }
    start_demo(&app).await
}

#[tauri::command]
async fn connect_remote(handle: AppHandle, app: State<'_, Arc<App>>, url: String, fingerprint: String) -> Result<ConnectionState, String> {
    let st = connect(&app, &url, Some(fingerprint.clone())).await?;
    sync_tray(&handle, st.mode.as_deref());
    if let Some(e) = &st.error {
        return Err(e.clone());
    }
    app.save(&SavedConnection { mode: Some("remote".into()), url: Some(url), fingerprint: Some(fingerprint), listen_port: None });
    Ok(st)
}

#[tauri::command]
async fn disconnect(handle: AppHandle, app: State<'_, Arc<App>>) -> Result<ConnectionState, String> {
    sync_tray(&handle, None);
    let mut inner = app.inner.lock().await;
    if let Some(s) = inner.server.take() {
        s.shutdown();
    }
    *inner = Inner::default();
    app.save(&SavedConnection::default());
    Ok(inner.state.clone())
}

#[derive(Serialize)]
struct RawResponse {
    status: u16,
    body: Value,
}

/// The data directory of the server hosted in this app, if that's the mode.
async fn local_data_dir(app: &App) -> Result<PathBuf, String> {
    let inner = app.inner.lock().await;
    match (&inner.state.mode, &inner.server) {
        (Some(m), Some(_)) if m == "local" => Ok(app.data_dir.clone()),
        _ => Err("Forgot password only works when the directory is hosted on this computer. Ask another Domain Admin to reset it, or run `sudo opendirectory-server admin reset-password <user>` on the server.".into()),
    }
}

/// Domain Admins in the directory hosted on this computer, for "Forgot password?".
#[tauri::command]
async fn recovery_accounts(app: State<'_, Arc<App>>) -> Result<Vec<recovery::Account>, String> {
    recovery::accounts(&local_data_dir(&app).await?)
}

/// Break-glass reset after the operating system's administrator prompt.
#[tauri::command]
async fn recovery_reset(app: State<'_, Arc<App>>, username: String, password: String) -> Result<(), String> {
    let data_dir = local_data_dir(&app).await?;
    let work_dir = data_dir.parent().map(PathBuf::from).unwrap_or_else(std::env::temp_dir);
    tauri::async_runtime::spawn_blocking(move || recovery::reset(&work_dir, &data_dir, &username, &password))
        .await
        .map_err(|e| e.to_string())?
}

/// Factory reset of the directory hosted on this computer. Needs a ticket
/// from `POST /maintenance/factory-reset` (admin re-authentication and the
/// typed domain name), then the OS administrator prompt. Stops the server,
/// erases its data and starts it again empty, which opens the setup wizard.
#[tauri::command]
async fn factory_reset(app: State<'_, Arc<App>>, ticket: String) -> Result<ConnectionState, String> {
    let data_dir = local_data_dir(&app).await?;
    let valid = od_server::db::Db::open(&data_dir.join("directory.db"))
        .map(|db| od_server::api::maintenance::take_factory_reset_ticket(&db, &ticket))
        .unwrap_or(false);
    if !valid {
        return Err("The confirmation expired. Start the factory reset again.".into());
    }
    let port = app.load().listen_port.unwrap_or(8443);
    if let Some(server) = app.inner.lock().await.server.take() {
        server.shutdown();
    }
    // Let the server's tasks finish and close the database (Windows can't
    // delete open files).
    tokio::time::sleep(std::time::Duration::from_millis(800)).await;
    let work_dir = data_dir.parent().map(PathBuf::from).unwrap_or_else(std::env::temp_dir);
    let dd = data_dir.clone();
    let erased = tauri::async_runtime::spawn_blocking(move || recovery::factory_reset(&work_dir, &dd)).await.map_err(|e| e.to_string())?;
    // Start again either way: empty after a reset, unchanged if it was cancelled.
    let state = start_local(&app, port).await?;
    erased.map(|_| state)
}

/// Saves an export (e.g. the audit log as CSV) to the user's Downloads folder
/// and returns the full path. A numbered suffix avoids overwriting.
#[tauri::command]
fn save_export(handle: tauri::AppHandle, file_name: String, contents: String, base64: Option<bool>) -> Result<String, String> {
    let dir = handle.path().download_dir().or_else(|_| handle.path().document_dir()).map_err(|e| e.to_string())?;
    let safe: String = file_name.chars().map(|c| if c.is_alphanumeric() || "-_. ".contains(c) { c } else { '_' }).collect();
    let (stem, ext) = safe.rsplit_once('.').map(|(a, b)| (a.to_string(), format!(".{b}"))).unwrap_or((safe.clone(), String::new()));
    let mut path = dir.join(&safe);
    let mut n = 1;
    while path.exists() {
        path = dir.join(format!("{stem} ({n}){ext}"));
        n += 1;
    }
    let bytes = if base64.unwrap_or(false) {
        use base64::Engine;
        base64::engine::general_purpose::STANDARD.decode(contents.trim()).map_err(|e| e.to_string())?
    } else {
        contents.into_bytes()
    };
    std::fs::write(&path, bytes).map_err(|e| e.to_string())?;
    Ok(path.display().to_string())
}

/// Remote shell bridge: the webview can't open a WebSocket to a server with a
/// pinned self-signed certificate, so the Rust side holds it and relays data
/// through events (`shell://data`, `shell://closed`) and commands.
#[derive(Default)]
struct Shells(Mutex<std::collections::HashMap<String, tokio::sync::mpsc::UnboundedSender<od_client::WsMessage>>>);

#[derive(Clone, Serialize)]
struct ShellData {
    id: String,
    /// base64
    data: String,
}

#[tauri::command]
async fn shell_connect(
    app: State<'_, Arc<App>>,
    shells: State<'_, Arc<Shells>>,
    handle: AppHandle,
    session_id: String,
    ticket: String,
) -> Result<(), String> {
    use base64::Engine;
    use futures_util::{SinkExt, StreamExt};
    use tauri::Emitter;
    if session_id.len() > 64
        || !session_id.chars().all(|c| c.is_ascii_hexdigit() || c == '-')
        || !ticket.chars().all(|c| c.is_ascii_hexdigit())
    {
        return Err("invalid session".into());
    }
    let client = app.inner.lock().await.client.clone().ok_or("Not connected to a Management Server")?;
    let ws = client.websocket(&format!("/shell/{session_id}/ws?ticket={ticket}")).await.map_err(|e| format!("{e:#}"))?;
    let (mut sink, mut stream) = ws.split();
    let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel::<od_client::WsMessage>();
    shells.0.lock().await.insert(session_id.clone(), tx);
    let shells = shells.inner().clone();
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::select! {
                out = rx.recv() => match out {
                    Some(m) => { let close = matches!(m, od_client::WsMessage::Close(_)); if sink.send(m).await.is_err() || close { break; } }
                    None => break,
                },
                msg = stream.next() => match msg {
                    Some(Ok(od_client::WsMessage::Binary(b))) => { let _ = handle.emit("shell://data", ShellData { id: session_id.clone(), data: base64::engine::general_purpose::STANDARD.encode(&b) }); }
                    Some(Ok(od_client::WsMessage::Text(t))) => { let _ = handle.emit("shell://data", ShellData { id: session_id.clone(), data: base64::engine::general_purpose::STANDARD.encode(t.as_bytes()) }); }
                    Some(Ok(od_client::WsMessage::Close(_))) | None | Some(Err(_)) => break,
                    _ => {}
                },
            }
        }
        shells.0.lock().await.remove(&session_id);
        let _ = handle.emit("shell://closed", session_id.clone());
    });
    Ok(())
}

#[tauri::command]
async fn shell_send(
    shells: State<'_, Arc<Shells>>,
    session_id: String,
    data: Option<String>,
    resize: Option<(u16, u16)>,
    close: Option<bool>,
) -> Result<(), String> {
    use base64::Engine;
    let map = shells.0.lock().await;
    let tx = map.get(&session_id).ok_or("The shell session has ended")?;
    if let Some(d) = data {
        let bytes = base64::engine::general_purpose::STANDARD.decode(d).map_err(|e| e.to_string())?;
        let _ = tx.send(od_client::WsMessage::Binary(bytes.into()));
    }
    if let Some((c, r)) = resize {
        let _ = tx.send(od_client::WsMessage::Text(serde_json::json!({ "resize": [c, r] }).to_string().into()));
    }
    if close == Some(true) {
        let _ = tx.send(od_client::WsMessage::Close(None));
    }
    Ok(())
}

/// Remote desktop through a tunnel: listen on a local port and carry each
/// connection to a service on the endpoint (RDP 3389, VNC 5900, SSH 22)
/// through the Management Server. Your usual client connects to 127.0.0.1.
#[derive(Default)]
struct Tunnels(Mutex<std::collections::HashMap<u16, tauri::async_runtime::JoinHandle<()>>>);

#[tauri::command]
async fn tunnel_start(
    app: State<'_, Arc<App>>,
    tunnels: State<'_, Arc<Tunnels>>,
    endpoint_id: String,
    port: u16,
    token: String,
) -> Result<u16, String> {
    use futures_util::{SinkExt, StreamExt};
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    if !endpoint_id.chars().all(|c| c.is_ascii_hexdigit() || c == '-') {
        return Err("invalid endpoint".into());
    }
    let client = app.inner.lock().await.client.clone().ok_or("Not connected to a Management Server")?;
    let admin = client.clone().with_session(&token);
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.map_err(|e| e.to_string())?;
    let local = listener.local_addr().map_err(|e| e.to_string())?.port();
    let task = tauri::async_runtime::spawn(async move {
        while let Ok((tcp, _)) = listener.accept().await {
            let (admin, client, endpoint_id) = (admin.clone(), client.clone(), endpoint_id.clone());
            tokio::spawn(async move {
                let opened = admin
                    .request(
                        od_client::Method::POST,
                        &format!("/endpoints/{endpoint_id}/shell"),
                        Some(&serde_json::json!({ "tunnel_port": port })),
                    )
                    .await;
                let Ok(v) = opened else { return };
                let (Some(sid), Some(ticket)) = (v["session_id"].as_str(), v["ticket"].as_str()) else { return };
                let Ok(ws) = client.websocket(&format!("/shell/{sid}/ws?ticket={ticket}")).await else { return };
                let (mut sink, mut stream) = ws.split();
                let (mut rd, mut wr) = tcp.into_split();
                let mut buf = vec![0u8; 32 * 1024];
                loop {
                    tokio::select! {
                        n = rd.read(&mut buf) => match n {
                            Ok(0) | Err(_) => break,
                            Ok(n) => { if sink.send(od_client::WsMessage::Binary(buf[..n].to_vec().into())).await.is_err() { break; } }
                        },
                        m = stream.next() => match m {
                            Some(Ok(od_client::WsMessage::Binary(b))) => { if wr.write_all(&b).await.is_err() { break; } }
                            Some(Ok(od_client::WsMessage::Close(_))) | None | Some(Err(_)) => break,
                            _ => {}
                        },
                    }
                }
                let _ = sink.send(od_client::WsMessage::Close(None)).await;
            });
        }
    });
    tunnels.0.lock().await.insert(local, task);
    Ok(local)
}

/// WebSocket bridge for the in-app remote desktop viewer (stream, VNC, RDP).
/// The webview can't open a WebSocket to a server with a pinned self-signed
/// certificate, and video is too much for the event bridge, so this listens
/// once on loopback at an unguessable path and relays that one connection to
/// the Management Server. Returns the `ws://127.0.0.1:…` URL to use.
#[tauri::command]
async fn ws_bridge(app: State<'_, Arc<App>>, path: String) -> Result<String, String> {
    let client = app.inner.lock().await.client.clone().ok_or("Not connected to a Management Server")?;
    start_ws_bridge(client, &path).await
}

#[allow(clippy::result_large_err)] // the handshake callback type is tungstenite's
async fn start_ws_bridge(client: od_client::Client, path: &str) -> Result<String, String> {
    use futures_util::{SinkExt, StreamExt};
    use tokio_tungstenite::tungstenite::handshake::server::{Request, Response};
    use tokio_tungstenite::tungstenite::http::HeaderValue;
    let rel = path.strip_prefix("/api/v1").unwrap_or(path).to_string();
    let ok_chars = rel.chars().all(|c| c.is_ascii_alphanumeric() || "/-_?=&.%".contains(c));
    if !ok_chars || !(rel.starts_with("/shell/") || rel.starts_with("/remote/")) || rel.contains("..") {
        return Err("invalid remote session path".into());
    }
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let secret: String = rand::random::<[u8; 16]>().iter().map(|b| format!("{b:02x}")).collect();
    let want = format!("/{secret}");
    tauri::async_runtime::spawn(async move {
        // Wait up to 30 s for the viewer; connections to any other path
        // (another local process guessing) are refused and don't use it up.
        let deadline = tokio::time::Instant::now() + std::time::Duration::from_secs(30);
        let (local, query) = loop {
            let Ok(Ok((tcp, _))) = tokio::time::timeout_at(deadline, listener.accept()).await else { return };
            let mut query = String::new();
            let accepted = tokio_tungstenite::accept_hdr_async(tcp, |req: &Request, mut resp: Response| {
                if req.uri().path() != want {
                    let mut r = tokio_tungstenite::tungstenite::handshake::server::ErrorResponse::new(Some("not found".into()));
                    *r.status_mut() = tokio_tungstenite::tungstenite::http::StatusCode::NOT_FOUND;
                    return Err(r);
                }
                query = req.uri().query().unwrap_or_default().to_string();
                // Echo the Guacamole subprotocol the RDP client asks for.
                let offered = req.headers().get("sec-websocket-protocol").and_then(|v| v.to_str().ok()).unwrap_or_default();
                if offered.split(',').any(|p| p.trim() == "guacamole") {
                    resp.headers_mut().insert("sec-websocket-protocol", HeaderValue::from_static("guacamole"));
                }
                Ok(resp)
            })
            .await;
            if let Ok(ws) = accepted {
                break (ws, query);
            }
        };
        drop(listener);
        let upstream_path = if query.is_empty() {
            rel
        } else if rel.contains('?') {
            format!("{rel}&{query}")
        } else {
            format!("{rel}?{query}")
        };
        let (mut lsink, mut lstream) = local.split();
        let up = match client.websocket(&upstream_path).await {
            Ok(u) => u,
            Err(e) => {
                tracing::warn!("remote desktop bridge: {e:#}");
                let _ = lsink.send(od_client::WsMessage::Close(None)).await;
                return;
            }
        };
        let (mut usink, mut ustream) = up.split();
        loop {
            tokio::select! {
                m = lstream.next() => match m {
                    Some(Ok(m @ (od_client::WsMessage::Binary(_) | od_client::WsMessage::Text(_)))) => { if usink.send(m).await.is_err() { break; } }
                    Some(Ok(od_client::WsMessage::Close(_))) | None | Some(Err(_)) => break,
                    _ => {}
                },
                m = ustream.next() => match m {
                    Some(Ok(m @ (od_client::WsMessage::Binary(_) | od_client::WsMessage::Text(_)))) => { if lsink.send(m).await.is_err() { break; } }
                    Some(Ok(od_client::WsMessage::Close(_))) | None | Some(Err(_)) => break,
                    _ => {}
                },
            }
        }
        let _ = usink.send(od_client::WsMessage::Close(None)).await;
        let _ = lsink.send(od_client::WsMessage::Close(None)).await;
    });
    Ok(format!("ws://127.0.0.1:{port}/{secret}"))
}

#[tauri::command]
async fn tunnel_stop(tunnels: State<'_, Arc<Tunnels>>, local_port: u16) -> Result<(), String> {
    if let Some(t) = tunnels.0.lock().await.remove(&local_port) {
        t.abort();
    }
    Ok(())
}

#[tauri::command]
async fn api_request(
    app: State<'_, Arc<App>>,
    method: String,
    path: String,
    body: Option<Value>,
    token: Option<String>,
) -> Result<RawResponse, String> {
    if !path.starts_with('/') || path.contains("..") {
        return Err("invalid path".into());
    }
    let client = app.inner.lock().await.client.clone().ok_or("Not connected to a Management Server")?;
    let client = match token {
        Some(t) => client.with_session(&t),
        None => client,
    };
    let m = od_client::Method::from_bytes(method.as_bytes()).map_err(|e| e.to_string())?;
    match client.request(m, &path, body.as_ref()).await {
        Ok(v) => Ok(RawResponse { status: 200, body: v }),
        Err(e) => match e.status {
            Some(s) => Ok(RawResponse { status: s.as_u16(), body: serde_json::json!({ "error": e.message, "code": e.code }) }),
            None => Err(e.message),
        },
    }
}

/// Shows the tray icon while this computer hosts the directory ("local"),
/// and removes it otherwise.
fn sync_tray(app: &AppHandle, mode: Option<&str>) {
    const ID: &str = TRAY_ID;
    if mode != Some("local") {
        let _ = app.remove_tray_by_id(ID);
        return;
    }
    if app.tray_by_id(ID).is_some() {
        return;
    }
    let build = || -> tauri::Result<()> {
        let open = MenuItem::with_id(app, "open", "Open Admin Center", true, None::<&str>)?;
        let quit = MenuItem::with_id(app, "quit", "Quit (stops the Management Server on this computer)", true, None::<&str>)?;
        let menu = Menu::with_items(app, &[&open, &quit])?;
        let mut tray =
            TrayIconBuilder::with_id(ID).tooltip("OpenDirectory Management Server").menu(&menu).on_menu_event(|app, ev| {
                match ev.id().as_ref() {
                    "open" => show_main(app),
                    "quit" => app.exit(0),
                    _ => {}
                }
            });
        if let Some(icon) = app.default_window_icon() {
            tray = tray.icon(icon.clone());
        }
        tray.build(app)?;
        Ok(())
    };
    if let Err(e) = build() {
        tracing::warn!("couldn't create the tray icon: {e}");
    }
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn main() {
    recovery::run_helper_if_requested();
    tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info,tower_http=warn".into()))
        .init();

    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_opener::init())
        // "Launch at startup": the OS login item starts us hidden in the tray.
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, Some(vec!["--minimized"])))
        .setup(|app| {
            if std::env::args().any(|a| a == "--minimized") {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.hide();
                }
            }
            let config_dir = app.path().app_config_dir()?;
            let data_dir = app.path().app_data_dir()?.join("server");
            let demo_dir = app.path().app_data_dir()?.join("demo");
            let resolver = app.asset_resolver();
            let web_assets: od_server::AssetFn = Arc::new(move |path: &str| resolver.get(path.to_string()).map(|a| (a.bytes, a.mime_type)));
            let state = Arc::new(App {
                inner: Mutex::new(Inner::default()),
                config_path: config_dir.join("connection.json"),
                data_dir,
                demo_dir,
                web_assets,
            });
            app.manage(state.clone());
            app.manage(Arc::new(Shells::default()));
            app.manage(Arc::new(Tunnels::default()));
            app.manage(Arc::new(updates::Updates::default()));
            updates::cleanup_old_binary();

            // Reconnect to whatever was used last time.
            let saved = state.load();
            tauri::async_runtime::block_on(async {
                match saved.mode.as_deref() {
                    Some("local") => {
                        if let Err(e) = start_local(&state, saved.listen_port.unwrap_or(8443)).await {
                            let mut inner = state.inner.lock().await;
                            inner.state = ConnectionState { mode: Some("local".into()), error: Some(e), ..Default::default() };
                        }
                    }
                    Some("demo") => {
                        if let Err(e) = start_demo(&state).await {
                            let mut inner = state.inner.lock().await;
                            inner.state = ConnectionState { mode: Some("demo".into()), error: Some(e), ..Default::default() };
                        }
                    }
                    Some("remote") => {
                        if let Some(url) = &saved.url {
                            let _ = connect(&state, url, saved.fingerprint.clone()).await;
                        }
                    }
                    _ => {}
                }
            });

            // The tray icon exists only while this computer hosts the
            // directory, so the Management Server can keep running with the
            // window closed. As a remote console the app quits on close.
            let mode = tauri::async_runtime::block_on(async { state.inner.lock().await.state.mode.clone() });
            sync_tray(app.handle(), mode.as_deref());
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let app = window.app_handle();
                let hosting = app
                    .try_state::<Arc<App>>()
                    .map(|s| {
                        tauri::async_runtime::block_on(async {
                            let inner = s.inner.lock().await;
                            // A demo isn't worth keeping in the tray.
                            inner.server.is_some() && inner.state.mode.as_deref() != Some("demo")
                        })
                    })
                    .unwrap_or(false);
                if hosting {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            connection_status,
            host_locally,
            host_demo,
            reset_demo,
            connect_remote,
            disconnect,
            api_request,
            save_export,
            shell_connect,
            shell_send,
            ws_bridge,
            tunnel_start,
            tunnel_stop,
            recovery_accounts,
            recovery_reset,
            factory_reset,
            icons::set_app_icon,
            updates::update_install_info,
            updates::update_check,
            updates::update_download,
            updates::update_install,
            updates::update_restart
        ])
        .run(tauri::generate_context!())
        .expect("error while running OpenDirectory Admin Center");
}

#[cfg(test)]
mod tests {
    /// Against a running server with an online endpoint (OD_TEST_SERVER,
    /// OD_TEST_TOKEN, OD_TEST_ENDPOINT): open a stream session, bridge it and
    /// read the stream host's first message through the loopback URL.
    #[tokio::test]
    #[ignore]
    async fn ws_bridge_relays_a_stream_session() {
        use futures_util::StreamExt;
        let (url, token, ep) =
            (std::env::var("OD_TEST_SERVER").unwrap(), std::env::var("OD_TEST_TOKEN").unwrap(), std::env::var("OD_TEST_ENDPOINT").unwrap());
        let client = od_client::Client::new(&od_client::ServerTarget { url, fingerprint: None }).unwrap().with_session(&token);
        let body = serde_json::json!({ "protocol": "stream", "stream": { "max_height": 360, "fps": 15 }, "background": { "desktop": "xterm", "width": 1280, "height": 720 } });
        let v = client.request(od_client::Method::POST, &format!("/endpoints/{ep}/remote-desktop"), Some(&body)).await.unwrap();
        let path = v["ws_path"].as_str().unwrap().to_string();
        assert!(super::start_ws_bridge(client.clone(), "/api/v1/endpoints/x/../../users").await.is_err());
        let local = super::start_ws_bridge(client, &path).await.unwrap();
        // A wrong path is refused and doesn't use up the bridge.
        assert!(tokio_tungstenite::connect_async(format!("{}x", local)).await.is_err());
        let (mut ws, _) = tokio_tungstenite::connect_async(&local).await.unwrap();
        let mut kinds = vec![];
        while kinds.len() < 3 {
            let m = tokio::time::timeout(std::time::Duration::from_secs(40), ws.next()).await.unwrap().unwrap().unwrap();
            if let od_client::WsMessage::Binary(b) = m {
                kinds.push(b[0]);
                if b[0] == 3 {
                    println!("status: {}", String::from_utf8_lossy(&b[5..]));
                }
            }
        }
        println!("message types: {kinds:?}");
        assert!(kinds.contains(&1) || kinds.contains(&2), "no hello or video frame came through");
    }
}
