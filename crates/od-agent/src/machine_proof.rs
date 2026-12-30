//! Tells apps on this machine apart from apps on others, for Conditional
//! Access: the Admin Center asks here for a signature made with the device
//! key, and shows it to the Management Server.
//!
//! It listens on 127.0.0.1 only and answers any program on this machine,
//! because the proof is about the machine and not about who uses it. Requests
//! from websites are refused.

use od_core::access::{ProofRequest, PROOF_HEADER, PROOF_PORT};
use tokio::net::{TcpListener, TcpStream};

use crate::helpdesk::{read_req, respond, Req};

/// Answer proof requests until the agent stops.
pub fn spawn() -> tokio::task::JoinHandle<()> {
    tokio::spawn(async {
        loop {
            match TcpListener::bind(("127.0.0.1", PROOF_PORT)).await {
                Ok(l) => loop {
                    match l.accept().await {
                        Ok((mut sock, _)) => {
                            tokio::spawn(async move {
                                let _ = tokio::time::timeout(std::time::Duration::from_secs(5), handle(&mut sock)).await;
                            });
                        }
                        // For example out of file handles: don't spin.
                        Err(_) => tokio::time::sleep(std::time::Duration::from_secs(1)).await,
                    }
                },
                Err(e) => {
                    tracing::warn!("Conditional Access: can't listen on 127.0.0.1:{PROOF_PORT}: {e}");
                    tokio::time::sleep(std::time::Duration::from_secs(300)).await;
                }
            }
        }
    })
}

/// Only from a program on this machine: browsers always send an Origin or
/// can't set the header without asking first, and the Host check stops DNS
/// rebinding.
fn allowed(req: &Req) -> bool {
    req.method == "POST"
        && req.path == "/prove"
        && req.header("origin").is_none()
        && req.header(PROOF_HEADER) == Some("1")
        && req.header("host").is_some_and(|h| h == format!("127.0.0.1:{PROOF_PORT}"))
}

async fn handle(sock: &mut TcpStream) {
    let Some(req) = read_req(sock).await else { return };
    if !allowed(&req) {
        return respond(sock, "403 Forbidden", "text/plain", b"Forbidden").await;
    }
    let Ok(ask) = serde_json::from_slice::<ProofRequest>(&req.body) else {
        return respond(sock, "400 Bad Request", "text/plain", b"Bad request").await;
    };
    let Some((id, _)) = crate::identity::load() else {
        return respond(sock, "503 Service Unavailable", "text/plain", b"No device certificate yet").await;
    };
    match od_client::machine::sign_proof(&id, &ask) {
        Ok(p) => respond(sock, "200 OK", "application/json", serde_json::to_string(&p).unwrap_or_default().as_bytes()).await,
        Err(e) => {
            tracing::warn!("Conditional Access: {e:#}");
            respond(sock, "400 Bad Request", "text/plain", b"Bad request").await
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn req(headers: &[(&str, &str)]) -> Req {
        let headers = headers.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect();
        Req { method: "POST".into(), path: "/prove".into(), headers, body: vec![] }
    }

    #[test]
    fn websites_are_refused() {
        let host = format!("127.0.0.1:{PROOF_PORT}");
        assert!(allowed(&req(&[("Host", &host), (PROOF_HEADER, "1")])));
        assert!(!allowed(&req(&[("Host", &host)])));
        assert!(!allowed(&req(&[("Host", "evil.example"), (PROOF_HEADER, "1")])));
        assert!(!allowed(&req(&[("Host", &host), (PROOF_HEADER, "1"), ("Origin", "https://evil.example")])));
    }
}
