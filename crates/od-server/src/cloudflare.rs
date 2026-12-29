//! Sets up a Cloudflare Tunnel in the admin's own account: the tunnel, where
//! it leads, and one DNS record. The API token is used for this one request
//! and never stored or logged. Nothing else in the account is changed.

use std::time::Duration;

use anyhow::{bail, Context, Result};
use axum::extract::State;
use axum::Json;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::error::{ApiError, ApiResult};
use crate::gateway::{Cloudflare, GatewayConfig};
use crate::AppState;

const API: &str = "https://api.cloudflare.com/client/v4";

#[derive(Deserialize)]
pub struct Input {
    api_token: String,
    /// e.g. `od-agents`
    name: String,
    /// The domain on Cloudflare, e.g. `example.com`
    domain: String,
    /// The connector runs next to the server in Docker Compose.
    #[serde(default)]
    docker: bool,
}

#[derive(Serialize)]
pub struct Created {
    hostname: String,
    /// The connector's secret, shown once. Not stored.
    connector_token: String,
}

struct Api<'a> {
    http: reqwest::Client,
    base: &'a str,
    token: &'a str,
}

impl Api<'_> {
    /// `doing` completes "Cloudflare refused to …".
    async fn call(&self, method: reqwest::Method, path: &str, body: Option<Value>, doing: &str) -> Result<Value> {
        let mut req = self.http.request(method, format!("{}{path}", self.base)).bearer_auth(self.token);
        if let Some(b) = body {
            req = req.json(&b);
        }
        let resp = req.send().await.map_err(|e| anyhow::anyhow!("Can't reach Cloudflare: {}", e.without_url()))?;
        let status = resp.status();
        let v: Value = resp.json().await.unwrap_or_default();
        if status.is_success() && v["success"] != json!(false) {
            return Ok(v["result"].clone());
        }
        let why = v["errors"][0]["message"].as_str().unwrap_or("no reason given");
        let hint = match status.as_u16() {
            401 | 403 => " Check that the API token is right and has both permissions for this domain.",
            _ => "",
        };
        bail!("Cloudflare refused to {doing}: {why} ({}).{hint}", status.as_u16())
    }
}

/// One DNS label: letters, digits and inner hyphens.
fn is_label(l: &str) -> bool {
    (1..=63).contains(&l.len())
        && !l.starts_with('-')
        && !l.ends_with('-')
        && l.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

/// Create (or reuse) the tunnel for `hostname` and return its ID and the
/// connector's token. Running it again for the same name is safe.
pub async fn provision(api: &str, token: &str, domain: &str, hostname: &str, service: &str) -> Result<(String, String)> {
    use reqwest::Method;
    let http = reqwest::Client::builder().timeout(Duration::from_secs(30)).build()?;
    let api = Api { http, base: api, token };

    let zones = api.call(Method::GET, &format!("/zones?name={domain}"), None, "list your domains").await?;
    let zone = &zones[0];
    let (Some(zone_id), Some(account)) = (zone["id"].as_str(), zone["account"]["id"].as_str()) else {
        bail!("This API token can't see {domain}. Check the spelling, and that the token's Zone permission includes it.");
    };

    // Look at the name first, so a conflict changes nothing.
    let records = api.call(Method::GET, &format!("/zones/{zone_id}/dns_records?name={hostname}"), None, "read DNS records").await?;
    let existing = records.as_array().cloned().unwrap_or_default();

    let name = format!("opendirectory-{hostname}");
    let found = api
        .call(Method::GET, &format!("/accounts/{account}/cfd_tunnel?name={name}&is_deleted=false"), None, "list tunnels")
        .await?
        .as_array()
        .and_then(|a| a.iter().find(|t| t["name"] == json!(name)).and_then(|t| t["id"].as_str().map(str::to_string)));
    let ours = found.as_ref().map(|id| format!("{id}.cfargotunnel.com"));
    if existing.iter().any(|r| r["type"] != json!("CNAME") || r["content"].as_str() != ours.as_deref()) {
        bail!("{hostname} already has a DNS record for something else. Choose another name, or remove that record in Cloudflare.");
    }

    let id = match found {
        Some(id) => id,
        None => {
            let body = json!({ "name": name, "config_src": "cloudflare" });
            let t = api.call(Method::POST, &format!("/accounts/{account}/cfd_tunnel"), Some(body), "create the tunnel").await?;
            t["id"].as_str().context("Cloudflare returned no tunnel ID")?.to_string()
        }
    };
    let ingress = json!({ "config": { "ingress": [
        // The server's certificate is self-signed; agents check it themselves, inside the tunnel.
        { "hostname": hostname, "service": service, "originRequest": { "noTLSVerify": true } },
        { "service": "http_status:404" },
    ] } });
    api.call(Method::PUT, &format!("/accounts/{account}/cfd_tunnel/{id}/configurations"), Some(ingress), "set up the tunnel").await?;
    if existing.is_empty() {
        let record = json!({
            "type": "CNAME", "proxied": true, "name": hostname, "content": format!("{id}.cfargotunnel.com"),
            "comment": "OpenDirectory: Internet access for agents",
        });
        api.call(Method::POST, &format!("/zones/{zone_id}/dns_records"), Some(record), "create the DNS record").await?;
    }
    let secret = api.call(Method::GET, &format!("/accounts/{account}/cfd_tunnel/{id}/token"), None, "return the connector's token").await?;
    Ok((id, secret.as_str().context("Cloudflare returned no connector token")?.to_string()))
}

pub async fn create(State(s): State<AppState>, admin: crate::auth::Admin, Json(inp): Json<Input>) -> ApiResult<Json<Created>> {
    let name = inp.name.trim().to_lowercase();
    let domain = inp.domain.trim().trim_end_matches('.').to_lowercase();
    if !is_label(&name) {
        return Err(ApiError::bad_request("The name can use letters, digits and hyphens, for example od-agents"));
    }
    if !domain.contains('.') || !domain.split('.').all(is_label) {
        return Err(ApiError::bad_request("Enter the domain as it's listed in Cloudflare, for example example.com"));
    }
    let token = inp.api_token.trim();
    if token.is_empty() || !token.chars().all(|c| c.is_ascii_graphic()) {
        return Err(ApiError::bad_request("Paste the API token from Cloudflare"));
    }
    if s.info.tls_fingerprint.is_none() {
        return Err(ApiError::bad_request("Tunnels need TLS, and this server is running with --insecure-http"));
    }
    let hostname = format!("{name}.{domain}");
    let service = format!("https://{}:{}", if inp.docker { "opendirectory" } else { "localhost" }, crate::relay::port());
    let (tunnel_id, connector_token) =
        provision(API, token, &domain, &hostname, &service).await.map_err(|e| ApiError::bad_request(format!("{e:#}")))?;
    let mut c = GatewayConfig::load(&s);
    c.cloudflare = Cloudflare { enabled: c.cloudflare.enabled && c.cloudflare.hostname == hostname, hostname: hostname.clone(), tunnel_id };
    c.save(&s)?;
    s.db.audit(admin.name(), "gateway.cloudflare", &hostname, "Created a Cloudflare Tunnel and its DNS record");
    // The connector needs something to connect to before the tunnel is turned on.
    crate::gateway::apply(&s).await;
    s.gateway.changed.notify_waiters();
    Ok(Json(Created { hostname, connector_token }))
}
