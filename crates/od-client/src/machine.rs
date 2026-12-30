//! Proves to the Management Server which machine this client runs on.
//!
//! The Endpoint Agent on this machine holds a device key that only it can
//! read. The client makes a short-lived key of its own, the agent signs it,
//! and the client signs each request with it. A session token copied to
//! another machine therefore gets that machine's access level, not this one's.
//! Without an agent, the server treats the client as an unidentified device.

use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use anyhow::{anyhow, Context, Result};
use od_core::access::{proof_statement, request_statement, Proof, ProofRequest, ProveInput, PROOF_HEADER, PROOF_PORT};
use ring::rand::SystemRandom;
use ring::signature::{EcdsaKeyPair, Ed25519KeyPair, KeyPair, ECDSA_P256_SHA256_ASN1_SIGNING};

use crate::Identity;

/// How long to wait before asking again after it didn't work.
const RETRY: Duration = Duration::from_secs(60);

struct Proven {
    key: Ed25519KeyPair,
    id: String,
    /// The server's clock minus this one's, in seconds.
    offset: i64,
    renew_at: Instant,
    expires_at: Instant,
}

#[derive(Default)]
struct State {
    proven: Option<Proven>,
    tried_at: Option<Instant>,
}

/// One server connection's proof.
#[derive(Default)]
pub struct Prover {
    state: Mutex<State>,
    busy: tokio::sync::Mutex<()>,
}

fn now() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)
}

#[derive(serde::Deserialize)]
struct Challenge {
    challenge: String,
}

#[derive(serde::Deserialize)]
struct Accepted {
    server_time: i64,
    valid_secs: u64,
}

impl Prover {
    fn lock(&self) -> std::sync::MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Forget the proof, for example after the server restarted.
    pub(crate) fn forget(&self) {
        *self.lock() = State::default();
    }

    /// The header value for one request, when this machine can prove itself.
    pub(crate) async fn header(&self, http: &reqwest::Client, api: &str, method: &str, path: &str, auth: &str) -> Option<String> {
        self.renew(http, api).await;
        let g = self.lock();
        let p = g.proven.as_ref().filter(|p| p.expires_at > Instant::now())?;
        let t = now() + p.offset;
        let sig = p.key.sign(request_statement(method, path, t, auth).as_bytes());
        Some(format!("{}.{t}.{}", p.id, hex::encode(sig.as_ref())))
    }

    fn due(&self) -> bool {
        let g = self.lock();
        let fresh = g.proven.as_ref().is_some_and(|p| p.renew_at > Instant::now());
        !fresh && !g.tried_at.is_some_and(|t| t.elapsed() < RETRY)
    }

    async fn renew(&self, http: &reqwest::Client, api: &str) {
        if !self.due() {
            return;
        }
        let _one = self.busy.lock().await;
        if !self.due() {
            return;
        }
        let res = prove(http, api).await;
        let mut g = self.lock();
        g.tried_at = Some(Instant::now());
        // A failed renewal keeps the current proof until it expires.
        if let Ok(p) = res {
            g.proven = Some(p);
        }
    }
}

async fn prove(http: &reqwest::Client, api: &str) -> Result<Proven> {
    // Ask the agent's port first: without an agent, nothing goes to the server.
    let port = tokio::net::TcpStream::connect(("127.0.0.1", PROOF_PORT));
    tokio::time::timeout(Duration::from_secs(1), port).await.context("no Endpoint Agent")??;
    let limit = Duration::from_secs(10);
    let c: Challenge = http.post(format!("{api}/auth/machine/challenge")).timeout(limit).send().await?.error_for_status()?.json().await?;
    let seed = Ed25519KeyPair::generate_pkcs8(&SystemRandom::new()).map_err(|_| anyhow!("no randomness"))?;
    let key = Ed25519KeyPair::from_pkcs8(seed.as_ref()).map_err(|e| anyhow!("{e}"))?;
    let id = hex::encode(key.public_key().as_ref());
    let local = reqwest::Client::builder().no_proxy().timeout(Duration::from_secs(5)).build()?;
    let proof: Proof = local
        .post(format!("http://127.0.0.1:{PROOF_PORT}/prove"))
        .header(PROOF_HEADER, "1")
        .json(&ProofRequest { challenge: c.challenge.clone(), key: id.clone() })
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    let a: Accepted = http
        .post(format!("{api}/auth/machine/prove"))
        .timeout(limit)
        .json(&ProveInput { challenge: c.challenge, key: id.clone(), proof })
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    let valid = Duration::from_secs(a.valid_secs);
    Ok(Proven { key, id, offset: a.server_time - now(), renew_at: Instant::now() + valid / 2, expires_at: Instant::now() + valid })
}

/// The agent's side: sign a client's key with the device key.
pub fn sign_proof(id: &Identity, req: &ProofRequest) -> Result<Proof> {
    use rustls::pki_types::{pem::PemObject, PrivateKeyDer};
    let text = proof_statement(&req.challenge, &req.key).context("Malformed proof request")?;
    let der = PrivateKeyDer::from_pem_slice(id.key_pem.as_bytes()).context("device key")?;
    let rng = SystemRandom::new();
    let key = EcdsaKeyPair::from_pkcs8(&ECDSA_P256_SHA256_ASN1_SIGNING, der.secret_der(), &rng).map_err(|e| anyhow!("device key: {e}"))?;
    let sig = key.sign(&rng, text.as_bytes()).map_err(|_| anyhow!("couldn't sign"))?;
    Ok(Proof { cert_pem: id.cert_pem.clone(), signature: hex::encode(sig.as_ref()) })
}
