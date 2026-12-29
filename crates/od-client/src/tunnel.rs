//! Reaching the Management Server through a tunnel or reverse proxy that
//! replaces its certificate, such as Cloudflare Tunnel.
//!
//! Such a proxy ends TLS, so the pinned certificate and the device
//! certificate wouldn't get through. Instead, each connection is carried in a
//! WebSocket, and the usual pinned, mutual TLS runs inside it. The proxy sees
//! only that TLS session's encrypted bytes. No new cryptography is involved.
//!
//! These servers are written `tunnel+https://host`. Agents from before this
//! existed can't use such an address and skip it.

use std::sync::{Arc, Mutex};
use std::time::Duration;

use anyhow::{Context, Result};
use futures_util::{SinkExt, StreamExt};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio_tungstenite::tungstenite::Message;

/// Marks a server address that is reached through a tunnel.
pub const PREFIX: &str = "tunnel+";
/// Where the server accepts tunneled connections.
pub const PATH: &str = "/agent-tunnel";
/// Proxies close quiet WebSockets (Cloudflare after 100 seconds).
const PING_EVERY: Duration = Duration::from_secs(30);

/// Listens on a loopback port and carries each connection through the tunnel.
pub(crate) struct Forwarder {
    pub port: u16,
    task: tokio::task::JoinHandle<()>,
    last_error: Arc<Mutex<String>>,
}

impl Drop for Forwarder {
    fn drop(&mut self) {
        self.task.abort();
    }
}

impl Forwarder {
    /// `outer` is the public address, `https://host[:port]`.
    pub fn start(outer: &str) -> Result<Forwarder> {
        tokio::runtime::Handle::try_current().context("A tunnel address needs an async runtime")?;
        let url = format!("{}{PATH}", outer.replacen("https://", "wss://", 1).replacen("http://", "ws://", 1));
        let listener = std::net::TcpListener::bind("127.0.0.1:0").context("local tunnel port")?;
        listener.set_nonblocking(true)?;
        let port = listener.local_addr()?.port();
        let listener = tokio::net::TcpListener::from_std(listener)?;
        let last_error = Arc::new(Mutex::new(String::new()));
        let errors = last_error.clone();
        let task = tokio::spawn(async move {
            loop {
                let Ok((tcp, _)) = listener.accept().await else {
                    tokio::time::sleep(Duration::from_millis(200)).await;
                    continue;
                };
                let (url, errors) = (url.clone(), errors.clone());
                tokio::spawn(async move {
                    let ws = open(&url).await;
                    // Noted before the connection closes, so the caller finds it.
                    *errors.lock().unwrap_or_else(|e| e.into_inner()) = ws.as_ref().err().map(|e| format!("{e:#}")).unwrap_or_default();
                    if let Ok(ws) = ws {
                        carry(tcp, ws).await;
                    }
                });
            }
        });
        Ok(Forwarder { port, task, last_error })
    }

    /// Why the tunnel couldn't be opened, when that was the problem.
    pub fn last_error(&self) -> Option<String> {
        Some(self.last_error.lock().unwrap_or_else(|e| e.into_inner()).clone()).filter(|e| !e.is_empty())
    }
}

/// The tunnel's own certificate is checked against the public CAs, like any website.
fn outer_tls() -> Result<tokio_tungstenite::Connector> {
    let roots = rustls::RootCertStore::from_iter(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
    let cfg = rustls::ClientConfig::builder_with_provider(Arc::new(rustls::crypto::ring::default_provider()))
        .with_safe_default_protocol_versions()?
        .with_root_certificates(roots)
        .with_no_client_auth();
    Ok(tokio_tungstenite::Connector::Rustls(Arc::new(cfg)))
}

async fn open(url: &str) -> Result<crate::WebSocket> {
    let connect = tokio_tungstenite::connect_async_tls_with_config(url, None, true, Some(outer_tls()?));
    let (ws, _) =
        tokio::time::timeout(Duration::from_secs(15), connect).await.context("the tunnel didn't answer in time")?.context("the tunnel")?;
    Ok(ws)
}

async fn carry(tcp: tokio::net::TcpStream, ws: crate::WebSocket) {
    let _ = tcp.set_nodelay(true);
    let (mut from_app, mut to_app) = tcp.into_split();
    let (mut tx, mut rx) = ws.split();
    let up = async {
        let mut buf = vec![0u8; 16 * 1024];
        let mut ping = tokio::time::interval(PING_EVERY);
        loop {
            tokio::select! {
                n = from_app.read(&mut buf) => match n {
                    Ok(n) if n > 0 => if tx.send(Message::Binary(buf[..n].to_vec().into())).await.is_err() { break },
                    _ => break,
                },
                _ = ping.tick() => if tx.send(Message::Ping(Default::default())).await.is_err() { break },
            }
        }
        let _ = tx.close().await;
    };
    let down = async {
        while let Some(Ok(m)) = rx.next().await {
            match m {
                Message::Binary(b) => {
                    if to_app.write_all(&b).await.is_err() {
                        break;
                    }
                }
                Message::Close(_) => break,
                _ => {}
            }
        }
        let _ = to_app.shutdown().await;
    };
    tokio::select! { _ = up => {}, _ = down => {} }
}
