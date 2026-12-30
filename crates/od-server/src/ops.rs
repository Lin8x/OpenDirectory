//! Operational endpoints and protections for running the server in
//! production: liveness and readiness probes, optional Prometheus metrics,
//! and per-client rate limiting of the unauthenticated routes.
//!
//! | Route      | Purpose                                                       |
//! | ---------- | ------------------------------------------------------------- |
//! | `/healthz` | Liveness: the process is up and serving HTTP. Always `200`.   |
//! | `/readyz`  | Readiness: the directory database answers. `503` if it can't. |
//! | `/metrics` | Prometheus text format. Off unless `OD_METRICS=1`.            |
//!
//! Environment variables:
//! - `OD_METRICS=1` turns on `/metrics`. With `OD_METRICS_TOKEN` set, scrapers
//!   must send `Authorization: Bearer <token>`.
//! - `OD_RATE_LIMIT` is the number of sign-in, setup, password-reset and
//!   enrollment requests one client address may make per minute (default 30,
//!   `0` turns the limit off). Lockout per account still applies on top.
//! - `OD_TRUST_PROXY=1` takes the client address from `X-Forwarded-For` /
//!   `X-Real-IP`. Only set it when a reverse proxy is the only way in.

use std::collections::HashMap;
use std::net::{IpAddr, SocketAddr};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Instant;

use axum::extract::{ConnectInfo, Request, State};
use axum::http::{header, HeaderMap, StatusCode};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use axum::Router;

use crate::AppState;

fn env_flag(name: &str) -> bool {
    matches!(std::env::var(name).ok().as_deref().map(str::trim), Some("1" | "true" | "yes" | "on"))
}

/// `/healthz`, `/readyz` and (when enabled) `/metrics`, at the root so load
/// balancers, Docker and Kubernetes find them without the API prefix.
pub fn routes() -> Router<AppState> {
    let r = Router::new().route("/healthz", get(healthz)).route("/readyz", get(readyz));
    if env_flag("OD_METRICS") {
        r.route("/metrics", get(metrics))
    } else {
        r
    }
}

async fn healthz() -> &'static str {
    "ok\n"
}

async fn readyz(State(s): State<AppState>) -> Response {
    let db = s.db.clone();
    let ok =
        tokio::task::spawn_blocking(move || db.lock().query_row("SELECT 1", [], |r| r.get::<_, i64>(0)).is_ok()).await.unwrap_or(false);
    if ok {
        (StatusCode::OK, "ready\n").into_response()
    } else {
        (StatusCode::SERVICE_UNAVAILABLE, "database unavailable\n").into_response()
    }
}

static STARTED: OnceLock<Instant> = OnceLock::new();
static RATE_LIMITED: AtomicU64 = AtomicU64::new(0);

/// Records the process start time for `od_uptime_seconds`.
pub fn mark_started() {
    STARTED.get_or_init(Instant::now);
}

async fn metrics(State(s): State<AppState>, headers: HeaderMap) -> Response {
    if let Ok(token) = std::env::var("OD_METRICS_TOKEN") {
        let want = format!("Bearer {}", token.trim());
        let got = headers.get(header::AUTHORIZATION).and_then(|v| v.to_str().ok()).unwrap_or("");
        if token.trim().is_empty() || !crate::crypto::ct_eq(got, &want) {
            return StatusCode::UNAUTHORIZED.into_response();
        }
    }
    let db = s.db.clone();
    let version = s.info.version;
    let body = tokio::task::spawn_blocking(move || render_metrics(&db, version)).await.unwrap_or_default();
    ([(header::CONTENT_TYPE, "text/plain; version=0.0.4; charset=utf-8")], body).into_response()
}

fn render_metrics(db: &crate::db::Db, version: &str) -> String {
    let c = db.lock();
    let count = |sql: &str| c.query_row(sql, [], |r| r.get::<_, i64>(0)).unwrap_or(0);
    let cutoff = (chrono::Utc::now() - chrono::Duration::seconds(crate::db::ONLINE_WINDOW_SECS)).to_rfc3339();
    let online: i64 = c.query_row("SELECT COUNT(*) FROM endpoints WHERE last_seen_at >= ?1", [&cutoff], |r| r.get(0)).unwrap_or(0);
    let mut out = String::new();
    let mut gauge = |name: &str, help: &str, value: f64| {
        out.push_str(&format!("# HELP {name} {help}\n# TYPE {name} gauge\n{name} {value}\n"));
    };
    gauge("od_users", "User accounts in the directory.", count("SELECT COUNT(*) FROM users") as f64);
    gauge("od_groups", "Security groups in the directory.", count("SELECT COUNT(*) FROM groups") as f64);
    gauge("od_endpoints", "Enrolled endpoints.", count("SELECT COUNT(*) FROM endpoints") as f64);
    gauge("od_endpoints_online", "Endpoints that checked in recently.", online as f64);
    gauge("od_uptime_seconds", "Seconds since the server started.", STARTED.get().map(|t| t.elapsed().as_secs_f64()).unwrap_or(0.0));
    out.push_str(&format!(
        "# HELP od_rate_limited_total Requests refused by the rate limiter.\n# TYPE od_rate_limited_total counter\nod_rate_limited_total {}\n",
        RATE_LIMITED.load(Ordering::Relaxed)
    ));
    out.push_str(&format!("# HELP od_build_info Server version.\n# TYPE od_build_info gauge\nod_build_info{{version=\"{version}\"}} 1\n"));
    out
}

// ------------------------------------------------------------ rate limiting

/// Paths under `/api/v1` that anyone can call without a session, so they're
/// the ones worth limiting per client.
fn limited(path: &str) -> bool {
    let p = path.strip_prefix("/api/v1").unwrap_or(path);
    p.starts_with("/auth/login")
        || p == "/setup"
        || p.starts_with("/setup/")
        || p.starts_with("/auth/change-password")
        || p.starts_with("/auth/reset")
        || p.starts_with("/auth/oidc")
        || p.starts_with("/auth/machine/")
        || p.starts_with("/agent/enroll")
}

#[derive(Default)]
pub struct Limiter {
    /// Token bucket per client: tokens left and when it was last refilled.
    buckets: Mutex<HashMap<IpAddr, (f64, Instant)>>,
}

impl Limiter {
    /// Takes one token for `ip`; false when the client is over `per_minute`.
    pub fn allow(&self, ip: IpAddr, per_minute: u32, now: Instant) -> bool {
        let cap = per_minute.max(1) as f64;
        let mut b = self.buckets.lock().unwrap_or_else(|e| e.into_inner());
        if b.len() > 10_000 {
            b.retain(|_, (_, at)| now.duration_since(*at).as_secs() < 120);
        }
        let (tokens, at) = b.entry(ip).or_insert((cap, now));
        *tokens = (*tokens + now.duration_since(*at).as_secs_f64() * cap / 60.0).min(cap);
        *at = now;
        if *tokens >= 1.0 {
            *tokens -= 1.0;
            true
        } else {
            false
        }
    }
}

fn per_minute() -> u32 {
    std::env::var("OD_RATE_LIMIT").ok().and_then(|v| v.trim().parse().ok()).unwrap_or(30)
}

/// The client's address: the socket peer, or the proxy-reported address when
/// `OD_TRUST_PROXY=1`.
pub fn client_ip(headers: &HeaderMap, peer: Option<IpAddr>) -> Option<IpAddr> {
    if env_flag("OD_TRUST_PROXY") {
        let fwd = headers
            .get("x-forwarded-for")
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.split(',').next_back())
            .or_else(|| headers.get("x-real-ip").and_then(|v| v.to_str().ok()))
            .and_then(|v| v.trim().parse().ok());
        if fwd.is_some() {
            return fwd;
        }
    }
    peer
}

pub async fn rate_limit(req: Request, next: Next) -> Response {
    static LIMITER: OnceLock<Arc<Limiter>> = OnceLock::new();
    let limit = per_minute();
    if limit == 0 || !limited(req.uri().path()) {
        return next.run(req).await;
    }
    let peer = req.extensions().get::<ConnectInfo<SocketAddr>>().map(|c| c.0.ip());
    let Some(ip) = client_ip(req.headers(), peer) else {
        return next.run(req).await;
    };
    if LIMITER.get_or_init(Default::default).allow(ip, limit, Instant::now()) {
        return next.run(req).await;
    }
    RATE_LIMITED.fetch_add(1, Ordering::Relaxed);
    tracing::warn!(%ip, path = req.uri().path(), "rate limit reached");
    (
        StatusCode::TOO_MANY_REQUESTS,
        [(header::RETRY_AFTER, "60")],
        axum::Json(serde_json::json!({ "error": "Too many requests from this address. Wait a minute and try again." })),
    )
        .into_response()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn bucket_refills_over_time() {
        let l = Limiter::default();
        let ip: IpAddr = "192.0.2.1".parse().unwrap();
        let t0 = Instant::now();
        for _ in 0..5 {
            assert!(l.allow(ip, 5, t0));
        }
        assert!(!l.allow(ip, 5, t0));
        // Another client isn't affected.
        assert!(l.allow("192.0.2.2".parse().unwrap(), 5, t0));
        // One token comes back every 12 seconds at 5 per minute.
        assert!(l.allow(ip, 5, t0 + Duration::from_secs(13)));
        assert!(!l.allow(ip, 5, t0 + Duration::from_secs(13)));
    }

    #[test]
    fn only_public_routes_are_limited() {
        assert!(limited("/api/v1/auth/login"));
        assert!(limited("/api/v1/agent/enroll"));
        assert!(limited("/api/v1/setup"));
        assert!(!limited("/api/v1/users"));
        assert!(!limited("/api/v1/agent/wait"));
        assert!(!limited("/api/v1/auth/me"));
    }
}
