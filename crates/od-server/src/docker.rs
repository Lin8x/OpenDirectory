//! Updating the Management Server's own Docker container, when the admin
//! opted in (`OD_DOCKER_SELF_UPDATE=1`) and mounted the Docker socket.
//!
//! A container can't replace itself while it runs, so the server:
//! 1. pulls the new image,
//! 2. starts a short-lived helper container from that image
//!    (`opendirectory-server docker-replace`), and
//! 3. the helper stops this container, renames it, creates a new one with
//!    the same name, settings, volumes and networks on the new image, and
//!    starts it. If the new container isn't healthy within two minutes, the
//!    helper removes it and starts the old one again.
//!
//! Mounting the Docker socket gives the container full control of Docker on
//! the host, which is why this is off by default.

use std::time::Duration;

use serde_json::{json, Value};

const SOCKET: &str = "/var/run/docker.sock";
const API: &str = "/v1.41";

pub fn self_update_enabled() -> bool {
    std::env::var("OD_DOCKER_SELF_UPDATE").is_ok_and(|v| matches!(v.trim(), "1" | "true" | "yes" | "on"))
        && std::path::Path::new(SOCKET).exists()
}

#[cfg(unix)]
async fn request(method: &str, path: &str, body: Option<&Value>) -> Result<(u16, Value), String> {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let mut sock = tokio::net::UnixStream::connect(SOCKET).await.map_err(|e| format!("Docker socket: {e}"))?;
    let payload = body.map(|b| b.to_string()).unwrap_or_default();
    let req = format!(
        "{method} {API}{path} HTTP/1.1\r\nHost: docker\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{payload}",
        payload.len()
    );
    sock.write_all(req.as_bytes()).await.map_err(|e| e.to_string())?;
    let mut raw = Vec::new();
    sock.read_to_end(&mut raw).await.map_err(|e| e.to_string())?;
    let split = raw.windows(4).position(|w| w == b"\r\n\r\n").ok_or("bad response from Docker")?;
    let head = String::from_utf8_lossy(&raw[..split]).to_string();
    let mut body = raw[split + 4..].to_vec();
    let status: u16 = head.split_whitespace().nth(1).and_then(|s| s.parse().ok()).unwrap_or(0);
    if head.to_ascii_lowercase().contains("transfer-encoding: chunked") {
        body = dechunk(&body);
    }
    let text = String::from_utf8_lossy(&body);
    // Streaming endpoints (image pulls) send one JSON object per line.
    let v = serde_json::from_str(&text).unwrap_or_else(|_| {
        let lines: Vec<Value> = text.lines().filter_map(|l| serde_json::from_str(l).ok()).collect();
        Value::Array(lines)
    });
    Ok((status, v))
}

#[cfg(not(unix))]
async fn request(_: &str, _: &str, _: Option<&Value>) -> Result<(u16, Value), String> {
    Err("Docker self-update needs a Unix socket.".into())
}

fn dechunk(mut b: &[u8]) -> Vec<u8> {
    let mut out = Vec::new();
    while let Some(nl) = b.windows(2).position(|w| w == b"\r\n") {
        let size = usize::from_str_radix(String::from_utf8_lossy(&b[..nl]).split(';').next().unwrap_or("0").trim(), 16).unwrap_or(0);
        if size == 0 || b.len() < nl + 2 + size {
            break;
        }
        out.extend_from_slice(&b[nl + 2..nl + 2 + size]);
        b = &b[(nl + 4 + size).min(b.len())..];
    }
    out
}

async fn ok(method: &str, path: &str, body: Option<&Value>) -> Result<Value, String> {
    let (st, v) = request(method, path, body).await?;
    if (200..300).contains(&st) {
        Ok(v)
    } else {
        Err(format!("Docker {method} {path}: {} {}", st, v["message"].as_str().unwrap_or("")))
    }
}

/// This container's ID, from the mounts Docker sets up for it.
fn own_container_id() -> Option<String> {
    let mi = std::fs::read_to_string("/proc/self/mountinfo").ok()?;
    for l in mi.lines() {
        if let Some(i) = l.find("/containers/") {
            let id: String = l[i + 12..].chars().take_while(|c| c.is_ascii_hexdigit()).collect();
            if id.len() == 64 {
                return Some(id);
            }
        }
    }
    std::env::var("HOSTNAME").ok()
}

/// `ghcr.io/lin8x/opendirectory:0.13.0` → the reference to pull for
/// `version`: floating tags (latest, beta, 0.14) stay, exact versions move.
fn image_for(current: &str, version: &str) -> (String, String) {
    let (repo, tag) = match current.rsplit_once(':') {
        Some((r, t)) if !t.contains('/') => (r.to_string(), t.to_string()),
        _ => (current.to_string(), "latest".to_string()),
    };
    let exact = tag.split('.').count() == 3 && tag.chars().next().is_some_and(|c| c.is_ascii_digit());
    (repo, if exact { version.trim_start_matches('v').to_string() } else { tag })
}

pub async fn self_update(version: &str) -> Result<(), String> {
    let id = own_container_id().ok_or("Couldn't tell which container this is.")?;
    let me = ok("GET", &format!("/containers/{id}/json"), None).await?;
    let current = me["Config"]["Image"].as_str().unwrap_or("ghcr.io/lin8x/opendirectory:latest");
    let (repo, tag) = image_for(current, version);
    tracing::info!("Pulling {repo}:{tag}");
    let pull = ok("POST", &format!("/images/create?fromImage={repo}&tag={tag}"), None).await?;
    if let Some(err) = pull.as_array().and_then(|a| a.iter().find_map(|l| l["error"].as_str())) {
        return Err(format!("Couldn't pull {repo}:{tag}: {err}"));
    }
    let image = format!("{repo}:{tag}");
    let helper = json!({
        "Image": image,
        "Cmd": ["docker-replace", "--target", id, "--image", image],
        "User": me["Config"]["User"],
        "Env": ["OD_DOCKER_SELF_UPDATE=1"],
        "Labels": { "io.github.lin8x.opendirectory.role": "updater" },
        "HostConfig": {
            "AutoRemove": true,
            "Binds": [format!("{SOCKET}:{SOCKET}")],
            "GroupAdd": me["HostConfig"]["GroupAdd"],
        }
    });
    let created = ok("POST", "/containers/create", Some(&helper)).await?;
    let hid = created["Id"].as_str().ok_or("Docker didn't create the updater")?.to_string();
    ok("POST", &format!("/containers/{hid}/start"), None).await?;
    tracing::info!("Started the updater container; this container will be replaced by {image}");
    Ok(())
}

/// Run inside the helper container: replace `target` with a container on
/// `image`, or put it back.
pub async fn replace(target: &str, image: &str) -> Result<(), String> {
    let old = ok("GET", &format!("/containers/{target}/json"), None).await?;
    let name = old["Name"].as_str().unwrap_or_default().trim_start_matches('/').to_string();
    let old_id = old["Id"].as_str().unwrap_or(target).to_string();
    let mut config = old["Config"].clone();
    config["Image"] = json!(image);
    config["HostConfig"] = old["HostConfig"].clone();
    let networks = old["NetworkSettings"]["Networks"].as_object().cloned().unwrap_or_default();
    let mut nets = networks.iter();
    if let Some((net, ep)) = nets.next() {
        config["NetworkingConfig"] = json!({ "EndpointsConfig": { net: { "Aliases": ep["Aliases"], "IPAMConfig": ep["IPAMConfig"] } } });
    }

    println!("Stopping {name}");
    ok("POST", &format!("/containers/{old_id}/stop?t=30"), None).await.ok();
    let backup = format!("{name}-previous");
    ok("POST", &format!("/containers/{old_id}/rename?name={backup}"), None).await?;

    let rollback = |why: String| {
        let old_id = old_id.clone();
        let name = name.clone();
        async move {
            eprintln!("Update failed ({why}); starting the previous container again");
            let _ = ok("POST", &format!("/containers/{old_id}/rename?name={name}"), None).await;
            let _ = ok("POST", &format!("/containers/{old_id}/start"), None).await;
            Err::<(), String>(why)
        }
    };

    let created = match ok("POST", &format!("/containers/create?name={name}"), Some(&config)).await {
        Ok(v) => v,
        Err(e) => return rollback(e).await,
    };
    let new_id = created["Id"].as_str().unwrap_or_default().to_string();
    for (net, ep) in nets {
        let _ = ok(
            "POST",
            &format!("/networks/{net}/connect"),
            Some(&json!({ "Container": new_id, "EndpointConfig": { "Aliases": ep["Aliases"] } })),
        )
        .await;
    }
    if let Err(e) = ok("POST", &format!("/containers/{new_id}/start"), None).await {
        let _ = ok("DELETE", &format!("/containers/{new_id}?force=true"), None).await;
        return rollback(e).await;
    }
    println!("Started {name} on {image}; waiting for it to report healthy");
    for _ in 0..60 {
        tokio::time::sleep(Duration::from_secs(2)).await;
        let st = ok("GET", &format!("/containers/{new_id}/json"), None).await.unwrap_or_default();
        let running = st["State"]["Running"].as_bool().unwrap_or(false);
        let health = st["State"]["Health"]["Status"].as_str();
        if running && matches!(health, Some("healthy") | None) {
            if health.is_none() {
                // No health check configured: give it a few seconds of running.
                tokio::time::sleep(Duration::from_secs(10)).await;
            }
            let _ = ok("DELETE", &format!("/containers/{old_id}"), None).await;
            println!("Updated {name} to {image}");
            return Ok(());
        }
        if !running && st["State"]["Status"].as_str() == Some("exited") {
            break;
        }
    }
    let _ = ok("DELETE", &format!("/containers/{new_id}?force=true"), None).await;
    rollback(format!("{image} didn't become healthy")).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn image_tags() {
        assert_eq!(image_for("ghcr.io/lin8x/opendirectory:latest", "0.14.0"), ("ghcr.io/lin8x/opendirectory".into(), "latest".into()));
        assert_eq!(image_for("ghcr.io/lin8x/opendirectory:0.13.0", "0.14.0"), ("ghcr.io/lin8x/opendirectory".into(), "0.14.0".into()));
        assert_eq!(image_for("ghcr.io/lin8x/opendirectory:0.13", "0.14.0"), ("ghcr.io/lin8x/opendirectory".into(), "0.13".into()));
        assert_eq!(image_for("localhost:5000/od", "0.14.0"), ("localhost:5000/od".into(), "latest".into()));
    }

    #[test]
    fn chunked() {
        assert_eq!(dechunk(b"5\r\nhello\r\n6\r\n world\r\n0\r\n\r\n"), b"hello world");
    }
}
