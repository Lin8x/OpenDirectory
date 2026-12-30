//! Optional single sign-on for the web console with OpenID Connect (Entra
//! ID, Google Workspace, Okta, Keycloak, Authentik and others).
//!
//! It's off until a Domain Admin turns it on under Settings. The flow is the
//! authorization code flow with PKCE:
//! 1. `GET /auth/oidc/start` sends the browser to the identity provider.
//! 2. The provider sends it back to `GET /auth/oidc/callback` with a code.
//! 3. The server exchanges the code, checks the ID token's signature (RS256
//!    or ES256 against the provider's published keys), issuer, audience,
//!    expiry and nonce, and finds the OpenDirectory account by the chosen
//!    claim (username or email). Accounts are never created from SSO.
//! 4. It signs the account in exactly like a password sign-in and returns
//!    the browser to the console with the session in the URL fragment,
//!    which never reaches a server log.
//!
//! Account rules still apply: disabled accounts, Admin Center access and
//! the two-factor enrollment policy.

use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use axum::extract::{Query, State};
use axum::http::{header, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};

use crate::auth::Admin;
use crate::error::{ApiError, ApiResult};
use crate::AppState;

const B64URL: base64::engine::GeneralPurpose = base64::engine::general_purpose::URL_SAFE_NO_PAD;

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct Settings {
    pub enabled: bool,
    /// For example https://login.microsoftonline.com/<tenant>/v2.0
    pub issuer: String,
    pub client_id: String,
    /// Stored sealed; never returned to clients.
    #[serde(default)]
    pub client_secret: String,
    /// Text on the sign-in button, e.g. "Sign in with Microsoft".
    #[serde(default)]
    pub button_label: String,
    /// "preferred_username", "email" or "upn": matched against the
    /// account's logon name, then its email address.
    #[serde(default = "default_claim")]
    pub username_claim: String,
}
fn default_claim() -> String {
    "preferred_username".into()
}

fn load(s: &AppState) -> Settings {
    let mut set: Settings = s.db.meta_get("oidc").ok().flatten().and_then(|j| serde_json::from_str(&j).ok()).unwrap_or_default();
    if !set.client_secret.is_empty() {
        set.client_secret = base64::engine::general_purpose::STANDARD
            .decode(&set.client_secret)
            .ok()
            .and_then(|b| s.sealer.open(&b).ok())
            .and_then(|b| String::from_utf8(b).ok())
            .unwrap_or_default();
    }
    set
}

fn save(s: &AppState, mut set: Settings) -> anyhow::Result<()> {
    if !set.client_secret.is_empty() {
        set.client_secret = base64::engine::general_purpose::STANDARD.encode(s.sealer.seal(set.client_secret.as_bytes())?);
    }
    s.db.meta_set("oidc", &serde_json::to_string(&set)?)
}

// ------------------------------------------------------------ settings API

#[derive(Serialize)]
pub struct PublicInfo {
    enabled: bool,
    button_label: String,
}

/// Shown on the sign-in screen: whether to offer the SSO button.
pub async fn info(State(s): State<AppState>) -> Json<PublicInfo> {
    let set = load(&s);
    let label = if set.button_label.trim().is_empty() { "Sign in with single sign-on".into() } else { set.button_label.clone() };
    Json(PublicInfo { enabled: set.enabled && !set.issuer.is_empty() && !set.client_id.is_empty(), button_label: label })
}

#[derive(Serialize)]
pub struct SettingsView {
    enabled: bool,
    issuer: String,
    client_id: String,
    has_client_secret: bool,
    button_label: String,
    username_claim: String,
    redirect_uri: String,
}

pub async fn get_settings(State(s): State<AppState>, _a: Admin) -> Json<SettingsView> {
    let set = load(&s);
    Json(SettingsView {
        enabled: set.enabled,
        issuer: set.issuer,
        client_id: set.client_id,
        has_client_secret: !set.client_secret.is_empty(),
        button_label: set.button_label,
        username_claim: set.username_claim,
        redirect_uri: redirect_uri(&s),
    })
}

#[derive(Deserialize)]
pub struct SettingsInput {
    enabled: bool,
    issuer: String,
    client_id: String,
    /// Omit or leave empty to keep the stored secret.
    #[serde(default)]
    client_secret: Option<String>,
    #[serde(default)]
    button_label: String,
    #[serde(default = "default_claim")]
    username_claim: String,
}

pub async fn put_settings(State(s): State<AppState>, a: Admin, Json(inp): Json<SettingsInput>) -> ApiResult<Json<SettingsView>> {
    let issuer = inp.issuer.trim().trim_end_matches('/').to_string();
    if inp.enabled {
        if !issuer.starts_with("https://") {
            return Err(ApiError::bad_request("The issuer must be an https:// address."));
        }
        if inp.client_id.trim().is_empty() {
            return Err(ApiError::bad_request("Enter the client ID from your identity provider."));
        }
        discover(&issuer).await.map_err(|e| ApiError::bad_request(format!("Couldn't read the provider's configuration: {e}")))?;
    }
    if !matches!(inp.username_claim.as_str(), "preferred_username" | "email" | "upn" | "sub") {
        return Err(ApiError::bad_request("username_claim must be preferred_username, email, upn or sub"));
    }
    let old = load(&s);
    let secret = match inp.client_secret {
        Some(v) if !v.trim().is_empty() => v.trim().to_string(),
        _ => old.client_secret,
    };
    save(
        &s,
        Settings {
            enabled: inp.enabled,
            issuer,
            client_id: inp.client_id.trim().into(),
            client_secret: secret,
            button_label: inp.button_label.trim().into(),
            username_claim: inp.username_claim,
        },
    )?;
    s.db.audit(a.name(), "sso.settings", "OpenID Connect", if inp.enabled { "enabled" } else { "disabled" });
    Ok(get_settings(State(s), a).await)
}

// ------------------------------------------------------------ the flow

fn redirect_uri(s: &AppState) -> String {
    let base = std::env::var("OD_PUBLIC_URL").unwrap_or_else(|_| s.info.endpoint_url.clone());
    format!("{}/api/v1/auth/oidc/callback", base.trim_end_matches('/'))
}

struct Pending {
    nonce: String,
    verifier: String,
    at: Instant,
}

fn pending() -> &'static Mutex<HashMap<String, Pending>> {
    static P: OnceLock<Mutex<HashMap<String, Pending>>> = OnceLock::new();
    P.get_or_init(Default::default)
}

fn random() -> String {
    B64URL.encode(rand::random::<[u8; 32]>())
}

fn http() -> reqwest::Client {
    reqwest::Client::builder().https_only(true).timeout(Duration::from_secs(15)).build().unwrap_or_default()
}

async fn discover(issuer: &str) -> Result<Value, String> {
    let url = format!("{issuer}/.well-known/openid-configuration");
    let v: Value = http()
        .get(&url)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;
    if v["issuer"].as_str().map(|i| i.trim_end_matches('/')) != Some(issuer) {
        return Err(format!("the provider says its issuer is {}, not {issuer}", v["issuer"]));
    }
    Ok(v)
}

fn back_to_console(fragment: &str) -> Response {
    (StatusCode::FOUND, [(header::LOCATION, format!("/#/sso?{fragment}")), (header::CACHE_CONTROL, "no-store".to_string())]).into_response()
}

fn fail(msg: &str) -> Response {
    back_to_console(&format!("error={}", urlencode(msg)))
}

fn urlencode(s: &str) -> String {
    s.bytes()
        .map(|b| if b.is_ascii_alphanumeric() || b"-._~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") })
        .collect()
}

pub async fn start(State(s): State<AppState>) -> Response {
    let set = load(&s);
    if !set.enabled {
        return fail("Single sign-on isn't turned on.");
    }
    let conf = match discover(&set.issuer).await {
        Ok(c) => c,
        Err(e) => return fail(&format!("Couldn't reach the identity provider: {e}")),
    };
    let Some(auth) = conf["authorization_endpoint"].as_str() else { return fail("The provider has no authorization endpoint.") };
    let (state, nonce, verifier) = (random(), random(), random());
    let challenge = B64URL.encode(Sha256::digest(verifier.as_bytes()));
    {
        let mut p = pending().lock().unwrap_or_else(|e| e.into_inner());
        p.retain(|_, v| v.at.elapsed() < Duration::from_secs(600));
        p.insert(state.clone(), Pending { nonce: nonce.clone(), verifier, at: Instant::now() });
    }
    let url = format!(
        "{auth}?response_type=code&client_id={}&redirect_uri={}&scope={}&state={state}&nonce={nonce}&code_challenge={challenge}&code_challenge_method=S256",
        urlencode(&set.client_id),
        urlencode(&redirect_uri(&s)),
        urlencode("openid profile email"),
    );
    (StatusCode::FOUND, [(header::LOCATION, url)]).into_response()
}

#[derive(Deserialize)]
pub struct Callback {
    code: Option<String>,
    state: Option<String>,
    error: Option<String>,
    error_description: Option<String>,
}

/// Sign-ins that still need an authenticator code: ticket hash to account.
struct Waiting {
    user: uuid::Uuid,
    at: Instant,
    tries: u8,
}

fn waiting() -> &'static Mutex<HashMap<String, Waiting>> {
    static W: OnceLock<Mutex<HashMap<String, Waiting>>> = OnceLock::new();
    W.get_or_init(Default::default)
}

const CODE_TIME: Duration = Duration::from_secs(300);

/// Hold a sign-in until its authenticator code arrives. Returns the ticket.
pub(crate) fn wait_for_code(user: uuid::Uuid) -> String {
    let ticket = crate::crypto::random_token(32);
    let w = Waiting { user, at: Instant::now(), tries: 0 };
    waiting().lock().unwrap_or_else(|e| e.into_inner()).insert(crate::crypto::sha256_hex(ticket.as_bytes()), w);
    ticket
}

#[derive(Deserialize)]
pub struct CodeInput {
    ticket: String,
    otp: String,
}

/// The authenticator code after single sign-on, when the domain asks for it.
pub async fn mfa(
    State(s): State<AppState>,
    caller: Option<axum::Extension<crate::access::Caller>>,
    Json(inp): Json<CodeInput>,
) -> ApiResult<Json<super::directory::SessionResponse>> {
    let expired = || ApiError::new(StatusCode::UNAUTHORIZED, "This sign-in expired. Sign in again.");
    let key = crate::crypto::sha256_hex(inp.ticket.as_bytes());
    let id = {
        let mut w = waiting().lock().unwrap_or_else(|e| e.into_inner());
        w.retain(|_, x| x.at.elapsed() < CODE_TIME && x.tries < 5);
        let x = w.get_mut(&key).ok_or_else(expired)?;
        x.tries += 1;
        x.user
    };
    let user = s.db.get_user(id)?.ok_or_else(expired)?;
    let name = user.username.to_lowercase();
    if super::directory::locked_out(&s, &name).is_some() {
        return Err(ApiError::new(StatusCode::TOO_MANY_REQUESTS, "Too many failed attempts. Try again later."));
    }
    if !super::mfa::verify(&s, id, &inp.otp)? {
        super::directory::record_failed_login(&s, &name, "Admin Center", None, "Wrong MFA code after single sign-on");
        return Err(ApiError::new(StatusCode::UNAUTHORIZED, "That code isn't right, or was already used. Try the next one.")
            .with_code("mfa_required"));
    }
    waiting().lock().unwrap_or_else(|e| e.into_inner()).remove(&key);
    s.login_failures.lock().unwrap_or_else(|e| e.into_inner()).remove(&name);
    let caller = caller.map(|c| c.0).unwrap_or_default();
    Ok(Json(super::directory::session_for(&s, &user, "With single sign-on and MFA", caller, true)?))
}

pub async fn callback(State(s): State<AppState>, Query(q): Query<Callback>) -> Response {
    if let Some(e) = q.error {
        return fail(&q.error_description.unwrap_or(e));
    }
    let (Some(code), Some(state)) = (q.code, q.state) else { return fail("The provider didn't send a sign-in code.") };
    let Some(p) = pending().lock().unwrap_or_else(|e| e.into_inner()).remove(&state) else {
        return fail("This sign-in link expired. Try again.");
    };
    match finish(&s, &code, &p).await {
        Ok(username) => {
            let Ok(Some(user)) = s.db.get_user_by_username(&username) else { return fail("No account") };
            if super::mfa::policy(&s).after_sso && super::mfa::enabled(&s, user.id) {
                return back_to_console(&format!("mfa={}", urlencode(&wait_for_code(user.id))));
            }
            // Browsers can't prove which machine they're on.
            match super::directory::session_for(&s, &user, "With single sign-on", crate::access::Caller::Unidentified, false) {
                Ok(session) => back_to_console(&format!("token={}", urlencode(&session.token))),
                Err(e) => fail(&e.message),
            }
        }
        Err(e) => {
            s.db.audit("single sign-on", "auth.failed", "", &e);
            fail(&e)
        }
    }
}

/// Exchanges the code and validates the ID token; returns the matching
/// OpenDirectory logon name.
async fn finish(s: &AppState, code: &str, p: &Pending) -> Result<String, String> {
    let set = load(s);
    let conf = discover(&set.issuer).await?;
    let token_url = conf["token_endpoint"].as_str().ok_or("The provider has no token endpoint.")?;
    let mut form = vec![
        ("grant_type", "authorization_code".to_string()),
        ("code", code.to_string()),
        ("redirect_uri", redirect_uri(s)),
        ("client_id", set.client_id.clone()),
        ("code_verifier", p.verifier.clone()),
    ];
    if !set.client_secret.is_empty() {
        form.push(("client_secret", set.client_secret.clone()));
    }
    let tok: Value = http().post(token_url).form(&form).send().await.map_err(|e| e.to_string())?.json().await.map_err(|e| e.to_string())?;
    let id_token = tok["id_token"].as_str().ok_or_else(|| format!("The provider didn't return an ID token ({})", tok["error"]))?;
    let jwks: Value = http()
        .get(conf["jwks_uri"].as_str().ok_or("The provider publishes no signing keys.")?)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;
    let claims = verify_id_token(id_token, &jwks)?;
    check_claims(&claims, &set.issuer, &set.client_id, &p.nonce, chrono::Utc::now().timestamp())?;
    let wanted =
        claims[set.username_claim.as_str()].as_str().or(claims["email"].as_str()).ok_or("The ID token has no username or email.")?;
    find_account(s, wanted).ok_or_else(|| {
        format!("{wanted} signed in at the identity provider, but there's no OpenDirectory account with that name or email.")
    })
}

fn find_account(s: &AppState, wanted: &str) -> Option<String> {
    let w = wanted.to_lowercase();
    let local = w.split('@').next().unwrap_or(&w).to_string();
    let users = s.db.list_users().ok()?;
    users
        .iter()
        .find(|u| u.username.eq_ignore_ascii_case(&w))
        .or_else(|| users.iter().find(|u| !u.email.is_empty() && u.email.eq_ignore_ascii_case(&w)))
        .or_else(|| {
            // user@corp.example.com where the domain is this directory's.
            let domain = s.db.meta_get("domain").ok().flatten().unwrap_or_default().to_lowercase();
            (!domain.is_empty() && w.ends_with(&format!("@{domain}")))
                .then(|| users.iter().find(|u| u.username.eq_ignore_ascii_case(&local)))
                .flatten()
        })
        .map(|u| u.username.clone())
}

pub(crate) fn check_claims(c: &Value, issuer: &str, client_id: &str, nonce: &str, now: i64) -> Result<(), String> {
    if c["iss"].as_str().map(|i| i.trim_end_matches('/')) != Some(issuer) {
        return Err("The ID token is from a different issuer.".into());
    }
    let aud_ok = match &c["aud"] {
        Value::String(a) => a == client_id,
        Value::Array(a) => a.iter().any(|x| x.as_str() == Some(client_id)),
        _ => false,
    };
    if !aud_ok {
        return Err("The ID token is for a different application.".into());
    }
    if c["exp"].as_i64().unwrap_or(0) + 60 < now {
        return Err("The ID token has expired.".into());
    }
    if c["nonce"].as_str() != Some(nonce) {
        return Err("The ID token doesn't belong to this sign-in.".into());
    }
    Ok(())
}

/// Checks a JWT's signature against a JWKS (RS256 or ES256) and returns its claims.
pub(crate) fn verify_id_token(jwt: &str, jwks: &Value) -> Result<Value, String> {
    let parts: Vec<&str> = jwt.split('.').collect();
    if parts.len() != 3 {
        return Err("The ID token is malformed.".into());
    }
    let dec = |s: &str| B64URL.decode(s.trim_end_matches('=')).map_err(|_| "The ID token is malformed.".to_string());
    let head: Value = serde_json::from_slice(&dec(parts[0])?).map_err(|e| e.to_string())?;
    let sig = dec(parts[2])?;
    let signed = format!("{}.{}", parts[0], parts[1]);
    let alg = head["alg"].as_str().unwrap_or("");
    let kid = head["kid"].as_str();
    let keys = jwks["keys"].as_array().ok_or("The provider's key set is empty.")?;
    let candidates: Vec<&Value> = keys.iter().filter(|k| kid.is_none() || k["kid"].as_str() == kid).collect();
    for k in candidates {
        let ok = match (alg, k["kty"].as_str()) {
            ("RS256", Some("RSA")) => {
                let (Some(n), Some(e)) = (k["n"].as_str(), k["e"].as_str()) else { continue };
                let key = ring::signature::RsaPublicKeyComponents { n: dec(n)?, e: dec(e)? };
                key.verify(&ring::signature::RSA_PKCS1_2048_8192_SHA256, signed.as_bytes(), &sig).is_ok()
            }
            ("ES256", Some("EC")) => {
                let (Some(x), Some(y)) = (k["x"].as_str(), k["y"].as_str()) else { continue };
                let mut point = vec![4u8];
                point.extend(dec(x)?);
                point.extend(dec(y)?);
                ring::signature::UnparsedPublicKey::new(&ring::signature::ECDSA_P256_SHA256_FIXED, point)
                    .verify(signed.as_bytes(), &sig)
                    .is_ok()
            }
            _ => false,
        };
        if ok {
            return serde_json::from_slice(&dec(parts[1])?).map_err(|e| e.to_string());
        }
    }
    Err(format!("The ID token's signature doesn't match the provider's keys (alg {alg})."))
}

#[cfg(test)]
mod tests {
    use super::*;
    use ring::rand::SystemRandom;
    use ring::signature::{EcdsaKeyPair, KeyPair, ECDSA_P256_SHA256_FIXED_SIGNING};
    use serde_json::json;

    fn sign_es256(claims: &Value) -> (String, Value) {
        let rng = SystemRandom::new();
        let pkcs8 = EcdsaKeyPair::generate_pkcs8(&ECDSA_P256_SHA256_FIXED_SIGNING, &rng).unwrap();
        let kp = EcdsaKeyPair::from_pkcs8(&ECDSA_P256_SHA256_FIXED_SIGNING, pkcs8.as_ref(), &rng).unwrap();
        let head = B64URL.encode(json!({"alg": "ES256", "kid": "k1"}).to_string());
        let body = B64URL.encode(claims.to_string());
        let msg = format!("{head}.{body}");
        let sig = kp.sign(&rng, msg.as_bytes()).unwrap();
        let pk = kp.public_key().as_ref();
        let jwks =
            json!({"keys": [{"kty": "EC", "kid": "k1", "crv": "P-256", "x": B64URL.encode(&pk[1..33]), "y": B64URL.encode(&pk[33..65])}]});
        (format!("{msg}.{}", B64URL.encode(sig.as_ref())), jwks)
    }

    #[test]
    fn verifies_signature_and_claims() {
        let now = chrono::Utc::now().timestamp();
        let claims = json!({"iss": "https://idp.example", "aud": "od", "exp": now + 300, "nonce": "n1", "preferred_username": "avery"});
        let (jwt, jwks) = sign_es256(&claims);
        let c = verify_id_token(&jwt, &jwks).unwrap();
        assert!(check_claims(&c, "https://idp.example", "od", "n1", now).is_ok());
        assert!(check_claims(&c, "https://evil.example", "od", "n1", now).is_err());
        assert!(check_claims(&c, "https://idp.example", "other", "n1", now).is_err());
        assert!(check_claims(&c, "https://idp.example", "od", "n2", now).is_err());
        assert!(check_claims(&c, "https://idp.example", "od", "n1", now + 1000).is_err());
        // A token signed by someone else fails.
        let (other, _) = sign_es256(&claims);
        assert!(verify_id_token(&other, &jwks).is_err());
        // Tampered claims fail.
        let mut p: Vec<&str> = jwt.split('.').collect();
        let forged = B64URL.encode(
            json!({"iss": "https://idp.example", "aud": "od", "exp": now + 300, "nonce": "n1", "preferred_username": "admin"}).to_string(),
        );
        p[1] = &forged;
        assert!(verify_id_token(&p.join("."), &jwks).is_err());
    }
}
