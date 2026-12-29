//! The way in for tunnels and reverse proxies that end TLS themselves, such
//! as Cloudflare Tunnel (port 8445 by default).
//!
//! It only carries bytes. An agent opens a WebSocket here and runs its usual
//! pinned, mutual TLS session with the Internet Gateway inside it, so the
//! proxy in between can't read or change anything, and the gateway's own
//! checks apply unchanged. Besides that it serves the agent downloads, which
//! hold no secrets.

use std::collections::HashMap;
use std::net::{IpAddr, SocketAddr};
use std::sync::Arc;
use std::time::Duration;

use anyhow::{Context, Result};
use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::{ConnectInfo, Request, State};
use axum::http::{header, HeaderMap, StatusCode};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use axum::Router;
use futures_util::{SinkExt, StreamExt};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;
use tokio::sync::Semaphore;

use crate::gateway::{GatewayConfig, Kind};
use crate::AppState;

/// More than enough for a few thousand agents, and a ceiling for strangers.
const MAX_CONNECTIONS: usize = 8192;
/// Agents ping every 30 seconds, so a connection this quiet is gone.
const IDLE: Duration = Duration::from_secs(120);

/// The port, 8445 unless `OD_TUNNEL_PORT` says otherwise.
pub fn port() -> u16 {
    std::env::var("OD_TUNNEL_PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(8445)
}

#[derive(Clone)]
struct Relay {
    s: AppState,
    gateway: SocketAddr,
    slots: Arc<Semaphore>,
}

pub async fn start(s: &AppState, cert_pem: &str, key_pem: &str, gateway_port: u16) -> Result<tokio::task::JoinHandle<()>> {
    let tls = axum_server::tls_rustls::RustlsConfig::from_pem(cert_pem.into(), key_pem.into()).await.context("server TLS key")?;
    let port = port();
    let listener = std::net::TcpListener::bind(("0.0.0.0", port)).with_context(|| format!("Can't listen on port {port}"))?;
    listener.set_nonblocking(true)?;
    let relay = Relay { s: s.clone(), gateway: ([127, 0, 0, 1], gateway_port).into(), slots: Arc::new(Semaphore::new(MAX_CONNECTIONS)) };
    let app = Router::new()
        .route(od_client::tunnel::PATH, get(connect))
        .with_state(relay)
        .fallback_service(crate::api::router(s.clone()).layer(axum::middleware::from_fn(downloads_only)))
        .into_make_service_with_connect_info::<SocketAddr>();
    let server = axum_server::from_tcp_rustls(listener, tls);
    tracing::info!("Tunnel relay listening on port {port}");
    Ok(tokio::spawn(async move {
        if let Err(e) = server.serve(app).await {
            tracing::error!("Tunnel relay stopped: {e}");
        }
    }))
}

async fn downloads_only(req: Request, next: Next) -> Response {
    if req.method() == axum::http::Method::GET && req.uri().path().starts_with("/api/v1/agent/downloads/") {
        return next.run(req).await;
    }
    StatusCode::NOT_FOUND.into_response()
}

/// Who is behind the proxy. Only used to limit failed enrollments per address
/// and to show where an endpoint connects from, never to allow anything.
fn client_ip(headers: &HeaderMap, peer: IpAddr, kind: Kind) -> IpAddr {
    let get = |name: &str| headers.get(name).and_then(|v| v.to_str().ok());
    let claimed = match kind {
        Kind::Cloudflare => get("cf-connecting-ip"),
        // The proxy itself adds the last entry.
        _ => get("x-forwarded-for").and_then(|v| v.rsplit(',').next()),
    };
    claimed.and_then(|v| v.trim().parse().ok()).unwrap_or(peer)
}

async fn connect(State(r): State<Relay>, ConnectInfo(peer): ConnectInfo<SocketAddr>, headers: HeaderMap, ws: WebSocketUpgrade) -> Response {
    let cfg = GatewayConfig::load(&r.s);
    let host = headers.get(header::HOST).and_then(|h| h.to_str().ok()).unwrap_or_default();
    let kind = if !cfg.cloudflare.hostname.is_empty() && host.eq_ignore_ascii_case(&cfg.cloudflare.hostname) {
        Kind::Cloudflare
    } else {
        Kind::Tunnel
    };
    let ip = client_ip(&headers, peer.ip(), kind);
    let Ok(slot) = r.slots.clone().try_acquire_owned() else {
        return StatusCode::SERVICE_UNAVAILABLE.into_response();
    };
    ws.max_message_size(256 * 1024).on_upgrade(move |socket| async move {
        let _slot = slot;
        carry(&r, socket, ip, kind).await;
    })
}

/// Forgets a relayed connection when it ends, however it ends.
struct Registered<'a>(&'a std::sync::Mutex<HashMap<SocketAddr, (IpAddr, Kind)>>, SocketAddr);
impl Drop for Registered<'_> {
    fn drop(&mut self) {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).remove(&self.1);
    }
}

async fn carry(r: &Relay, socket: WebSocket, ip: IpAddr, kind: Kind) {
    // Register the local address before connecting, so the gateway already
    // knows who this is when it accepts.
    let Ok(sock) = tokio::net::TcpSocket::new_v4() else { return };
    if sock.bind(([127, 0, 0, 1], 0).into()).is_err() {
        return;
    }
    let Ok(local) = sock.local_addr() else { return };
    r.s.gateway.relayed.lock().unwrap_or_else(|e| e.into_inner()).insert(local, (ip, kind));
    let _registered = Registered(&r.s.gateway.relayed, local);
    let Ok(tcp): std::io::Result<TcpStream> = sock.connect(r.gateway).await else { return };
    let _ = tcp.set_nodelay(true);
    let (mut from_gw, mut to_gw) = tcp.into_split();
    let (mut tx, mut rx) = socket.split();
    let down = async {
        let mut buf = vec![0u8; 16 * 1024];
        while let Ok(n) = from_gw.read(&mut buf).await {
            if n == 0 || tx.send(Message::Binary(buf[..n].to_vec().into())).await.is_err() {
                break;
            }
        }
        let _ = tx.close().await;
    };
    let up = async {
        while let Ok(Some(Ok(m))) = tokio::time::timeout(IDLE, rx.next()).await {
            match m {
                Message::Binary(b) => {
                    if to_gw.write_all(&b).await.is_err() {
                        break;
                    }
                }
                Message::Close(_) => break,
                _ => {}
            }
        }
    };
    tokio::select! { _ = up => {}, _ = down => {} }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn client_address_comes_from_the_proxy() {
        let peer: IpAddr = "10.0.0.9".parse().unwrap();
        let mut h = HeaderMap::new();
        assert_eq!(client_ip(&h, peer, Kind::Tunnel), peer);
        h.insert("x-forwarded-for", "1.1.1.1, 203.0.113.7".parse().unwrap());
        h.insert("cf-connecting-ip", "198.51.100.4".parse().unwrap());
        assert_eq!(client_ip(&h, peer, Kind::Tunnel).to_string(), "203.0.113.7");
        assert_eq!(client_ip(&h, peer, Kind::Cloudflare).to_string(), "198.51.100.4");
        h.insert("cf-connecting-ip", "nonsense".parse().unwrap());
        assert_eq!(client_ip(&h, peer, Kind::Cloudflare), peer);
    }
}
