//! Conditional Access through the API: levels, risk, proof of the machine,
//! no climbing, report only, and turning it on without a lockout.

use od_core::access::{proof_statement, request_statement, Level, ProofRequest, MACHINE_HEADER, MACHINE_UNKNOWN_HEADER};
use ring::signature::KeyPair;

use super::*;
use crate::access::{self, Caller};

/// A machine with an Endpoint Agent, and a client on it that proved it.
struct Pc {
    id: String,
    key: ring::signature::Ed25519KeyPair,
    identity: od_client::Identity,
    agent: String,
}

impl Pc {
    async fn new(app: &Router, tok: &str, host: &str) -> Pc {
        let (id, agent) = enroll(app, Some(tok), "windows", host, None).await;
        let key = rcgen::KeyPair::generate().unwrap();
        let csr = rcgen::CertificateParams::new(Vec::<String>::new()).unwrap().serialize_request(&key).unwrap().pem().unwrap();
        let (st, v) = call(app, Method::POST, "/agent/device-certificate", Some(&agent), Some(json!({"csr_pem": csr}))).await;
        assert_eq!(st, StatusCode::OK, "{v}");
        let identity = od_client::Identity { cert_pem: v["cert_pem"].as_str().unwrap().into(), key_pem: key.serialize_pem() };
        let seed = ring::signature::Ed25519KeyPair::generate_pkcs8(&ring::rand::SystemRandom::new()).unwrap();
        let key = ring::signature::Ed25519KeyPair::from_pkcs8(seed.as_ref()).unwrap();
        let pc = Pc { id, key, identity, agent };
        assert_eq!(pc.prove(app).await, StatusCode::OK);
        pc
    }
    fn public(&self) -> String {
        hex::encode(self.key.public_key().as_ref())
    }
    async fn prove(&self, app: &Router) -> StatusCode {
        let (_, c) = call(app, Method::POST, "/auth/machine/challenge", None, None).await;
        let ask = ProofRequest { challenge: c["challenge"].as_str().unwrap().into(), key: self.public() };
        let p = od_client::machine::sign_proof(&self.identity, &ask).unwrap();
        let body = json!({"challenge": ask.challenge, "key": ask.key, "cert_pem": p.cert_pem, "signature": p.signature});
        call(app, Method::POST, "/auth/machine/prove", None, Some(body)).await.0
    }
    fn header(&self, method: &Method, path: &str, auth: &str) -> String {
        let t = chrono::Utc::now().timestamp();
        let sig = self.key.sign(request_statement(method.as_str(), path, t, auth).as_bytes());
        format!("{}.{t}.{}", self.public(), hex::encode(sig.as_ref()))
    }
    async fn call(&self, app: &Router, method: Method, path: &str, auth: &str, body: Option<Value>) -> (StatusCode, Value) {
        let h = self.header(&method, path, auth);
        send(app, method, path, auth, &h, body).await
    }
}

async fn send(app: &Router, method: Method, path: &str, auth: &str, machine: &str, body: Option<Value>) -> (StatusCode, Value) {
    let mut req = Request::builder().method(method).uri(format!("/api/v1{path}")).header(MACHINE_HEADER, machine);
    if !auth.is_empty() {
        req = req.header("authorization", auth);
    }
    let body = body.map(|b| Body::from(b.to_string())).unwrap_or_else(Body::empty);
    let resp = app.clone().oneshot(req.header("content-type", "application/json").body(body).unwrap()).await.unwrap();
    let st = resp.status();
    let b = resp.into_body().collect().await.unwrap().to_bytes();
    (st, serde_json::from_slice(&b).unwrap_or(Value::Null))
}

const LOW: &str = r#"{"level":"full","risk":"low"}"#;

async fn set(app: &Router, pc: &Pc, tok: &str, key: &str, rule: Value) -> (StatusCode, Value) {
    pc.call(app, Method::PUT, &format!("/conditional-access/machines/{key}"), tok, Some(rule)).await
}

/// An admin workstation with full access, an everyday laptop, and it's on.
async fn ready() -> (AppState, Router, String, Pc, Pc) {
    let (s, app, tok, paw, laptop, _) = ready_with(&[]).await;
    (s, app, tok, paw, laptop)
}

/// The same with more machines, made before the limits apply.
async fn ready_with(more: &[&str]) -> (AppState, Router, String, Pc, Pc, Vec<Pc>) {
    let s = state();
    let app = app_with(s.clone());
    let tok = setup(&app).await;
    let paw = Pc::new(&app, &tok, "ADMIN-PAW-01").await;
    let laptop = Pc::new(&app, &tok, "LT-01").await;
    let mut others = vec![];
    for m in more {
        others.push(Pc::new(&app, &tok, m).await);
    }
    let (st, v) = set(&app, &paw, &tok, &format!("endpoint:{}", paw.id), serde_json::from_str(LOW).unwrap()).await;
    assert_eq!(st, StatusCode::OK, "{v}");
    let rule = json!({"level": "endpoint_admin", "risk": "low"});
    set(&app, &paw, &tok, &format!("endpoint:{}", laptop.id), rule).await;
    let (st, v) = paw.call(&app, Method::PUT, "/conditional-access/mode", &tok, Some(json!({"mode": "on"}))).await;
    assert_eq!((st, &v["mode"]), (StatusCode::OK, &json!("on")), "{v}");
    (s, app, tok, paw, laptop, others)
}

fn user(name: &str) -> Option<Value> {
    Some(json!({"username": name, "display_name": name, "password": "s3cure-pass!"}))
}

#[tokio::test]
async fn the_same_session_can_do_less_from_another_machine() {
    let (_, app, tok, paw, laptop) = ready().await;
    let (st, v) = paw.call(&app, Method::POST, "/users", &tok, user("ann")).await;
    assert_eq!(st, StatusCode::CREATED, "{v}");
    let (st, v) = laptop.call(&app, Method::POST, "/users", &tok, user("bob")).await;
    assert_eq!((st, &v["code"]), (StatusCode::FORBIDDEN, &json!("machine_limited")), "{v}");
    // A copied token, without the machine's key, is an unidentified device.
    let (st, _) = call(&app, Method::POST, "/users", Some(&tok), user("bob")).await;
    assert_eq!(st, StatusCode::FORBIDDEN);
    let (st, _) = call(&app, Method::GET, "/users", Some(&tok), None).await;
    assert_eq!(st, StatusCode::OK, "looking is still allowed");
    let (_, me) = laptop.call(&app, Method::GET, "/auth/me", &tok, None).await;
    assert_eq!((&me["limit"]["level"], &me["limit"]["machine"]["name"]), (&json!("endpoint_admin"), &json!("LT-01")));
    let (_, me) = paw.call(&app, Method::GET, "/auth/me", &tok, None).await;
    assert_eq!(me["limit"], Value::Null);
    let (_, audit) = paw.call(&app, Method::GET, "/audit?q=access.limited", &tok, None).await;
    assert!(audit.to_string().contains("Change a user: refused"), "{audit}");
}

#[tokio::test]
async fn signatures_only_work_for_the_request_they_were_made_for() {
    let (_, app, tok, paw, _) = ready().await;
    let good = paw.header(&Method::POST, "/users", &tok);
    let (st, _) = send(&app, Method::POST, "/groups", &tok, &good, Some(json!({"name": "x"}))).await;
    assert_eq!(st, StatusCode::FORBIDDEN, "another path");
    let (_, v) = call(&app, Method::POST, "/auth/login", None, Some(json!({"username": "dan", "password": "s3cure-pass!"}))).await;
    let other = format!("Bearer {}", v["token"].as_str().unwrap());
    let (st, _) = send(&app, Method::POST, "/users", &other, &good, user("x")).await;
    assert_eq!(st, StatusCode::FORBIDDEN, "another session");
    let t = chrono::Utc::now().timestamp() - 3600;
    let sig = paw.key.sign(request_statement("POST", "/users", t, &tok).as_bytes());
    let old = format!("{}.{t}.{}", paw.public(), hex::encode(sig.as_ref()));
    let (st, _) = send(&app, Method::POST, "/users", &tok, &old, user("x")).await;
    assert_eq!(st, StatusCode::FORBIDDEN, "an old one");
    let (st, _) = send(&app, Method::POST, "/users", &tok, &good, user("x")).await;
    assert_eq!(st, StatusCode::CREATED);
}

#[tokio::test]
async fn a_machine_cant_pass_for_another() {
    let (s, app, _, paw, laptop) = ready().await;
    // The laptop's key with the workstation's certificate.
    let forged = Pc {
        id: String::new(),
        key: ring::signature::Ed25519KeyPair::from_seed_unchecked(&[7; 32]).unwrap(),
        identity: od_client::Identity { cert_pem: paw.identity.cert_pem.clone(), key_pem: laptop.identity.key_pem.clone() },
        agent: String::new(),
    };
    assert_eq!(forged.prove(&app).await, StatusCode::FORBIDDEN);
    // A certificate the server never issued.
    let key = rcgen::KeyPair::generate().unwrap();
    let cert = rcgen::CertificateParams::new(vec!["x".to_string()]).unwrap().self_signed(&key).unwrap();
    let own = Pc { identity: od_client::Identity { cert_pem: cert.pem(), key_pem: key.serialize_pem() }, ..forged };
    assert_eq!(own.prove(&app).await, StatusCode::FORBIDDEN);
    // A challenge the server didn't make.
    let ask = ProofRequest { challenge: format!("{}.00", chrono::Utc::now().timestamp()), key: paw.public() };
    let p = od_client::machine::sign_proof(&paw.identity, &ask).unwrap();
    assert!(proof_statement(&ask.challenge, &ask.key).is_some());
    let body = json!({"challenge": ask.challenge, "key": ask.key, "cert_pem": p.cert_pem, "signature": p.signature});
    assert_eq!(call(&app, Method::POST, "/auth/machine/prove", None, Some(body)).await.0, StatusCode::FORBIDDEN);
    // Once it has left management, its certificate proves nothing.
    call(&app, Method::POST, "/agent/unenroll", Some(&laptop.agent), Some(json!({"reason": "test"}))).await;
    if s.db.get_endpoint(laptop.id.parse().unwrap()).unwrap().is_none_or(|e| e.unenrolled_at.is_some()) {
        assert_eq!(laptop.prove(&app).await, StatusCode::FORBIDDEN);
    }
}

#[tokio::test]
async fn clients_are_told_to_prove_themselves_again_after_a_restart() {
    let (s, _, tok, paw, _) = ready().await;
    let restarted = app_with(AppState { access: Default::default(), ..s });
    let h = paw.header(&Method::GET, "/users", &tok);
    let req = Request::builder().uri("/api/v1/users").header("authorization", &tok).header(MACHINE_HEADER, h);
    let resp = restarted.clone().oneshot(req.body(Body::empty()).unwrap()).await.unwrap();
    assert!(resp.headers().contains_key(MACHINE_UNKNOWN_HEADER));
    assert_eq!(paw.prove(&restarted).await, StatusCode::OK);
    let (st, _) = paw.call(&restarted, Method::POST, "/users", &tok, user("ann")).await;
    assert_eq!(st, StatusCode::CREATED);
}

#[tokio::test]
async fn no_climbing_to_a_machine_that_allows_more() {
    let (s, app, tok, paw, laptop, more) = ready_with(&["LT-02", "test"]).await;
    let (other, srv) = (&more[0], &more[1].id);
    let script = Some(json!({"type": "script", "shell": "powershell", "script": "whoami"}));
    let jobs = |id: &str| format!("/endpoints/{id}/jobs");
    let (st, v) = laptop.call(&app, Method::POST, &jobs(&other.id), &tok, script.clone()).await;
    assert_eq!(st, StatusCode::CREATED, "{v}");
    let (st, v) = laptop.call(&app, Method::POST, &jobs(&paw.id), &tok, script.clone()).await;
    assert_eq!(st, StatusCode::FORBIDDEN);
    assert!(v["error"].as_str().unwrap().contains("allows more"), "{v}");
    let (st, _) = laptop.call(&app, Method::POST, &format!("/endpoints/{}/shell", paw.id), &tok, Some(json!({}))).await;
    assert_eq!(st, StatusCode::FORBIDDEN);
    // An account with its own, higher limit there counts too.
    let (_, me) = paw.call(&app, Method::GET, "/auth/me", &tok, None).await;
    let dan = me["user"]["id"].as_str().unwrap();
    set(&app, &paw, &tok, &format!("endpoint:{}", other.id), json!({"level": "view", "accounts": {dan: "full"}})).await;
    let (st, _) = laptop.call(&app, Method::POST, &jobs(&other.id), &tok, script.clone()).await;
    assert_eq!(st, StatusCode::FORBIDDEN);
    // The computer that runs the server, whatever its own level is.
    assert!(access::hosts_server(&s, &s.db.get_endpoint(srv.parse().unwrap()).unwrap().unwrap()));
    let (st, _) = laptop.call(&app, Method::POST, &jobs(srv), &tok, script).await;
    assert_eq!(st, StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn one_endpoint_at_a_time_and_only_standard_users() {
    let (_, app, tok, paw, laptop, more) = ready_with(&["LT-02", "LT-03"]).await;
    let (a, b) = (&more[0], &more[1]);
    let (_, sc) = paw
        .call(
            &app,
            Method::POST,
            "/scripts",
            &tok,
            Some(json!({"name": "s", "shell": "powershell", "body": "whoami", "platforms": ["windows"]})),
        )
        .await;
    let run = format!("/scripts/{}/run", sc["id"].as_str().unwrap());
    let to = |ids: Vec<&String>| Some(json!({"targets": {"endpoint_ids": ids}}));
    let (st, v) = laptop.call(&app, Method::POST, &run, &tok, to(vec![&a.id])).await;
    assert_eq!(st, StatusCode::CREATED, "{v}");
    let (st, _) = laptop.call(&app, Method::POST, &run, &tok, to(vec![&a.id, &b.id])).await;
    assert_eq!(st, StatusCode::FORBIDDEN);
    let (st, _) = laptop.call(&app, Method::POST, &run, &tok, to(vec![&paw.id])).await;
    assert_eq!(st, StatusCode::FORBIDDEN);
    let (st, _) =
        laptop.call(&app, Method::POST, "/patches/run", &tok, Some(json!({"targets": {"all_endpoints": true}, "install": true}))).await;
    assert_eq!(st, StatusCode::FORBIDDEN);

    let (_, u) = paw.call(&app, Method::POST, "/users", &tok, user("ann")).await;
    let pw = Some(json!({"password": "An0ther-pass!", "must_change_password": false}));
    let (st, v) = laptop.call(&app, Method::POST, &format!("/users/{}/password", u["id"].as_str().unwrap()), &tok, pw.clone()).await;
    assert_eq!(st, StatusCode::NO_CONTENT, "{v}");
    let (_, me) = paw.call(&app, Method::GET, "/auth/me", &tok, None).await;
    let (st, _) = laptop.call(&app, Method::POST, &format!("/users/{}/password", me["user"]["id"].as_str().unwrap()), &tok, pw).await;
    assert_eq!(st, StatusCode::FORBIDDEN, "an admin's password gives the admin's access");
}

#[tokio::test]
async fn risk_lowers_access_until_its_fixed() {
    let (s, app, tok, paw, laptop) = ready().await;
    let key = format!("endpoint:{}", laptop.id);
    set(&app, &paw, &tok, &key, json!({"level": "endpoint_admin"})).await;
    let level = |d: &Value| d["limit"]["level"].clone();
    let checkin = json!({"agent_version": "0.3.0", "inventory": null, "compliance": []});
    call(&app, Method::POST, "/agent/checkin", Some(&laptop.agent), Some(checkin)).await;
    let (_, me) = laptop.call(&app, Method::GET, "/auth/me", &tok, None).await;
    assert_eq!(level(&me), "endpoint_admin");
    let tamper = json!([{"kind": od_core::protection::kind::SERVICE_DISABLED, "detail": "", "at": chrono::Utc::now()}]);
    call(&app, Method::POST, "/agent/tamper", Some(&laptop.agent), Some(tamper)).await;
    let (_, me) = laptop.call(&app, Method::GET, "/auth/me", &tok, None).await;
    assert_eq!(level(&me), "view", "{me}");
    assert!(me["limit"]["parts"].to_string().contains("High risk on LT-01"));
    let (_, page) = paw.call(&app, Method::GET, "/conditional-access", &tok, None).await;
    let row = page["machines"].as_array().unwrap().iter().find(|m| m["key"] == key.as_str()).unwrap().clone();
    assert_eq!((&row["level"], &row["effective"], &row["risk"]), (&json!("endpoint_admin"), &json!("view"), &json!("high")));
    // Open remote sessions end too.
    let op_user = s.db.get_user_by_username("dan").unwrap().unwrap();
    let cfg = access::load(&s);
    assert_eq!(access::decide_for(&s, &cfg, op_user.id, Caller::Endpoint(laptop.id.parse().unwrap())).level, Level::View);
    let (st, _) = paw.call(&app, Method::POST, &format!("/endpoints/{}/shell", laptop.id), &tok, Some(json!({}))).await;
    assert_eq!(st, StatusCode::OK);
    access::recheck(&s);
    assert_eq!(s.hub.holds().len(), 1, "still allowed from the workstation");
    let mut cfg = access::load(&s);
    cfg.machines.get_mut(&format!("endpoint:{}", paw.id)).unwrap().risk = Some(access::Risk::High);
    access::save(&s, &cfg).unwrap();
    access::recheck(&s);
    assert!(s.hub.holds().is_empty());
}

#[tokio::test]
async fn help_desk_level_needs_the_users_consent() {
    let (_, app, tok, paw, laptop, more) = ready_with(&["LT-02"]).await;
    let other = &more[0];
    set(&app, &paw, &tok, &format!("endpoint:{}", laptop.id), json!({"level": "help_desk", "risk": "low"})).await;
    let help = |port: u16| Some(json!({"tunnel_port": port}));
    let shell = format!("/endpoints/{}/shell", other.id);
    let (st, v) = laptop.call(&app, Method::POST, &shell, &tok, help(5900)).await;
    assert_eq!(st, StatusCode::FORBIDDEN);
    assert!(v["error"].as_str().unwrap().contains("doesn't ask its user"), "{v}");
    let gpo = |unattended: bool| {
        json!({"name": format!("Consent {unattended}"), "enabled": true, "priority": 1, "targets": {"all_endpoints": true},
        "settings": [{"kind": "remote_session_consent", "mode": "ask", "unattended_access": unattended}]})
    };
    let (st, p) = paw.call(&app, Method::POST, "/policies", &tok, Some(gpo(true))).await;
    assert_eq!(st, StatusCode::CREATED, "{p}");
    let (st, _) = laptop.call(&app, Method::POST, &shell, &tok, help(5900)).await;
    assert_eq!(st, StatusCode::FORBIDDEN, "nobody agrees when nobody is signed in");
    let (st, v) = paw.call(&app, Method::PUT, &format!("/policies/{}", p["id"].as_str().unwrap()), &tok, Some(gpo(false))).await;
    assert_eq!(st, StatusCode::OK, "{v}");
    let (st, v) = laptop.call(&app, Method::POST, &shell, &tok, help(5900)).await;
    assert_eq!(st, StatusCode::OK, "{v}");
    for no in [help(3389), help(22), Some(json!({}))] {
        assert_eq!(laptop.call(&app, Method::POST, &shell, &tok, no).await.0, StatusCode::FORBIDDEN);
    }
}

#[tokio::test]
async fn report_only_refuses_nothing_but_shows_what_it_would() {
    let s = state();
    let app = app_with(s.clone());
    let tok = setup(&app).await;
    let (st, _) = call(&app, Method::PUT, "/conditional-access/mode", Some(&tok), Some(json!({"mode": "report"}))).await;
    assert_eq!(st, StatusCode::OK);
    let (_, v) = call(&app, Method::POST, "/auth/login", None, Some(json!({"username": "dan", "password": "s3cure-pass!"}))).await;
    let tok = format!("Bearer {}", v["token"].as_str().unwrap());
    let (st, _) = call(&app, Method::POST, "/users", Some(&tok), user("ann")).await;
    assert_eq!(st, StatusCode::CREATED);
    let (_, l) = call(&app, Method::GET, "/conditional-access/sign-ins", Some(&tok), None).await;
    assert_eq!(
        (&l[0]["blocked"], &l[0]["level"], &l[0]["machine"]),
        (&json!("Change a user"), &json!("view"), &json!("unidentified")),
        "{l}"
    );
    let (_, me) = call(&app, Method::GET, "/auth/me", Some(&tok), None).await;
    assert_eq!(me["limit"], Value::Null);
}

#[tokio::test]
async fn turning_it_on_cant_lock_you_out() {
    let s = state();
    let app = app_with(s.clone());
    let tok = setup(&app).await;
    let on = || Some(json!({"mode": "on"}));
    // From a browser, which would be limited to looking.
    let (st, _) = call(&app, Method::PUT, "/conditional-access/mode", Some(&tok), on()).await;
    assert_eq!(st, StatusCode::CONFLICT);
    let (s, app, tok, paw, _) = ready().await;
    // Not the machine I'm on.
    let (st, _) = set(&app, &paw, &tok, &format!("endpoint:{}", paw.id), json!({"level": "view"})).await;
    assert_eq!(st, StatusCode::CONFLICT);
    // Unconfirmed, it goes back to report only by itself.
    let mut cfg = access::load(&s);
    assert!(cfg.confirm_by.is_some());
    cfg.confirm_by = Some(chrono::Utc::now() - chrono::Duration::seconds(1));
    access::save(&s, &cfg).unwrap();
    let (st, _) = call(&app, Method::POST, "/users", Some(&tok), user("ann")).await;
    assert_eq!(st, StatusCode::CREATED);
    access::expire_unconfirmed(&s);
    let (_, a) = call(&app, Method::GET, "/audit?q=conditional_access.reverted", Some(&tok), None).await;
    assert_eq!(a.as_array().unwrap().len(), 1, "{a}");
    let (st, _) = paw.call(&app, Method::POST, "/conditional-access/confirm", &tok, None).await;
    assert_eq!(st, StatusCode::CONFLICT, "too late to confirm");
    // Confirmed in time, it stays.
    paw.call(&app, Method::PUT, "/conditional-access/mode", &tok, on()).await;
    let (_, v) = paw.call(&app, Method::POST, "/conditional-access/confirm", &tok, None).await;
    assert_eq!((&v["mode"], &v["confirm_by"]), (&json!("on"), &Value::Null));
    // The off switch: not from a limited machine, always at the primary itself.
    let (st, _) = call(&app, Method::POST, "/conditional-access/off", Some(&tok), None).await;
    assert_eq!(st, StatusCode::FORBIDDEN);
    let mut cfg = access::load(&s);
    cfg.machines.insert("primary".into(), access::Rule { level: Some(Level::View), ..Default::default() });
    access::save(&s, &cfg).unwrap();
    let console = app.clone().layer(axum::Extension(access::LocalConsole));
    let (st, _) = call(&console, Method::POST, "/users", Some(&tok), user("bob")).await;
    assert_eq!(st, StatusCode::FORBIDDEN);
    let (st, _) = call(&console, Method::POST, "/conditional-access/off", Some(&tok), None).await;
    assert_eq!(st, StatusCode::OK);
    let (st, _) = call(&app, Method::POST, "/users", Some(&tok), user("bob")).await;
    assert_eq!(st, StatusCode::CREATED);
}

#[tokio::test]
async fn blocked_machines_cant_sign_in() {
    let (_, app, tok, paw, laptop) = ready().await;
    let key = format!("endpoint:{}", laptop.id);
    set(&app, &paw, &tok, &key, json!({"level": "blocked"})).await;
    let creds = |pw: &str| Some(json!({"username": "dan", "password": pw}));
    let (st, v) = laptop.call(&app, Method::POST, "/auth/login", "", creds("s3cure-pass!")).await;
    assert_eq!((st, &v["code"]), (StatusCode::FORBIDDEN, &json!("machine_blocked")), "{v}");
    let (st, v) = laptop.call(&app, Method::POST, "/auth/login", "", creds("wrong")).await;
    assert_eq!((st, &v["code"]), (StatusCode::UNAUTHORIZED, &Value::Null), "only the right password learns why");
    assert_eq!(laptop.call(&app, Method::GET, "/users", &tok, None).await.0, StatusCode::FORBIDDEN);
    assert_eq!(laptop.call(&app, Method::GET, "/auth/me", &tok, None).await.0, StatusCode::OK);
    // The sign-in page still loads with the old session.
    assert_eq!(laptop.call(&app, Method::GET, "/setup", &tok, None).await.0, StatusCode::OK);
    assert_eq!(laptop.call(&app, Method::GET, "/branding", &tok, None).await.0, StatusCode::OK);
    // One account keeps its own limit there.
    let (_, me) = paw.call(&app, Method::GET, "/auth/me", &tok, None).await;
    let dan = me["user"]["id"].as_str().unwrap();
    set(&app, &paw, &tok, &key, json!({"level": "blocked", "accounts": {dan: "help_desk"}, "risk": "low"})).await;
    let (st, _) = laptop.call(&app, Method::POST, "/auth/login", "", creds("s3cure-pass!")).await;
    assert_eq!(st, StatusCode::OK);
    let (_, d) = paw.call(&app, Method::GET, &format!("/conditional-access/check?user={dan}&from={key}&through=primary"), &tok, None).await;
    assert_eq!(d["level"], "help_desk", "{d}");
}

#[tokio::test]
async fn mfa_time_to_set_it_up_and_after_single_sign_on() {
    let s = state();
    let app = app_with(s.clone());
    let tok = setup(&app).await;
    let put = |v: Value| call(&app, Method::PUT, "/mfa-policy", Some(&tok), Some(v));
    let (st, v) = put(json!({"require": "all", "setup_days": 7, "after_sso": true})).await;
    assert_eq!((st, &v["accounts"], &v["without"][0]["domain_admin"]), (StatusCode::OK, &json!(1), &json!(true)), "{v}");
    let (st, _) = call(&app, Method::GET, "/users", Some(&tok), None).await;
    assert_eq!(st, StatusCode::OK, "there's still time");
    let (_, me) = call(&app, Method::GET, "/auth/me", Some(&tok), None).await;
    assert!(me["mfa_setup_by"].is_string() && me["mfa_enrollment_required"] == false, "{me}");
    put(json!({"require": "all", "setup_days": 0})).await;
    let (st, v) = call(&app, Method::GET, "/users", Some(&tok), None).await;
    assert_eq!((st, &v["code"]), (StatusCode::FORBIDDEN, &json!("mfa_enrollment_required")));

    // A sign-in through the provider waits for the code, and wrong ones run out.
    let dan = s.db.get_user_by_username("dan").unwrap().unwrap().id;
    let ticket = crate::api::oidc::wait_for_code(dan);
    let code = |t: &str| Some(json!({"ticket": t, "otp": "000000"}));
    for _ in 0..5 {
        let (st, v) = call(&app, Method::POST, "/auth/oidc/mfa", None, code(&ticket)).await;
        assert!(st == StatusCode::UNAUTHORIZED || st == StatusCode::TOO_MANY_REQUESTS, "{v}");
        assert!(v.get("token").is_none());
    }
    let (_, v) = call(&app, Method::POST, "/auth/oidc/mfa", None, code(&ticket)).await;
    assert!(v["error"].as_str().unwrap().contains("expired"), "{v}");
}

/// A new route that changes something has to be thought about: it needs full
/// access unless it's listed here and in `access::needed`.
#[test]
fn every_route_that_needs_less_than_full_access_is_known() {
    let src = include_str!("mod.rs");
    let mut low = vec![];
    for part in src.split(".route(").skip(1) {
        let path = part.split('"').nth(1).unwrap();
        // Agents and other servers sign in their own way.
        if path.starts_with("/agent/") || path.starts_with("/auth/") {
            continue;
        }
        for (name, m) in [("post(", Method::POST), ("put(", Method::PUT), ("patch(", Method::PATCH), ("delete(", Method::DELETE)] {
            let concrete = path.replace("{*id}", "x").replace(['{', '}'], "");
            if part.contains(name) && access::needed(&m, &concrete, Caller::Unidentified).level < Level::Full {
                low.push(format!("{m} {path}"));
            }
        }
    }
    low.sort();
    let mut want = vec![
        "POST /baselines/preview",
        "POST /endpoints/{id}/chat",
        "POST /endpoints/{id}/jobs",
        "POST /endpoints/{id}/manage/actions",
        "POST /endpoints/{id}/manage/containers/{cid}/exec",
        "POST /endpoints/{id}/remote-desktop",
        "POST /endpoints/{id}/shell",
        "PATCH /helpdesk/tickets/{id}",
        "POST /helpdesk/tickets/{id}/messages",
        "POST /iam/policies/validate",
        "POST /iam/roles/release",
        "POST /iam/roles/{id}/assume",
        "POST /iam/simulate",
        "POST /jobs/{id}/cancel",
        "POST /patches/run",
        "POST /replication/sync",
        "POST /scripts/{id}/run",
        "POST /users/{id}/password",
        "POST /vulnerabilities/fix",
        "POST /vulnerabilities/scan",
    ];
    want.sort();
    assert_eq!(low, want);
}

#[tokio::test]
async fn agent_updates_roll_out_in_stages_and_stop_when_they_fail() {
    use crate::api::agent_updates::advance;
    let s = state();
    let app = app_with(s.clone());
    let tok = setup(&app).await;
    let auth = Some(tok.as_str());
    let (_, ous) = call(&app, Method::GET, "/ous", auth, None).await;
    let pilot = ous.as_array().unwrap().iter().find(|o| o["name"] == "Workstations").unwrap()["id"].as_str().unwrap().to_string();
    let (_, first) = enroll(&app, auth, "linux", "PILOT-01", Some(&pilot)).await;
    let mut rest = vec![];
    for i in 0..12 {
        rest.push(enroll(&app, auth, "linux", &format!("PC-{i}"), None).await.1);
    }
    let checkin = |ep: String, v: &str| {
        let body = json!({"agent_version": v, "platform": "android", "inventory": null, "compliance": []});
        let app = app.clone();
        async move { call(&app, Method::POST, "/agent/checkin", Some(&ep), Some(body)).await.1["update"].is_object() }
    };
    // The Android build is part of the server, so it needs no download here.
    let all = |v: &'static str| {
        let rest = rest.clone();
        async move {
            let mut n = 0;
            for r in rest {
                n += checkin(r, v).await as usize;
            }
            n
        }
    };
    let staged = json!({"mode": "staged", "pilot_ou_ids": [pilot], "wait_hours": 24, "stop_on_failure": true});
    let (st, v) = call(&app, Method::PUT, "/agent-updates", auth, Some(staged)).await;
    assert_eq!(st, StatusCode::OK, "{v}");
    assert!(checkin(first.clone(), "0.12.0").await, "pilot OUs are first");
    assert_eq!(all("0.12.0").await, 0);
    let now = chrono::Utc::now();
    let later = now + chrono::Duration::hours(25);
    let stage = || async { call(&app, Method::GET, "/agent-updates", auth, None).await.1["rollout"].clone() };
    advance(&s, later).unwrap();
    assert_eq!(stage().await["stage"], 0, "nobody has shown that it works");
    checkin(first.clone(), crate::VERSION).await;
    advance(&s, now).unwrap();
    assert_eq!(stage().await["stage"], 0, "too early");
    advance(&s, later).unwrap();
    let r = stage().await;
    assert_eq!((&r["stage"], &r["stages"][0]["updated"]), (&json!(1), &json!(1)), "{r}");
    let some = all("0.12.0").await;
    assert_eq!(some, r["stages"][1]["total"].as_u64().unwrap() as usize);
    assert!(some < 12);
    // Everyone, and then one of them doesn't come back.
    let act = |a: &str| call(&app, Method::POST, "/agent-updates/rollout", auth, Some(json!({"action": a})));
    act("everyone").await;
    assert_eq!(all("0.12.0").await, 12);
    let bad = rest[0].split(['.', ' ']).nth(1).unwrap().to_string();
    s.db.lock()
        .execute(
            "INSERT INTO agent_update_attempts(endpoint_id, version, at) VALUES (?, ?, ?)",
            rusqlite::params![bad, crate::VERSION, (now - chrono::Duration::hours(1)).timestamp()],
        )
        .unwrap();
    advance(&s, now).unwrap();
    let r = stage().await;
    assert_eq!(r["paused"]["reason"], "1 of 13 endpoints failed to update", "{r}");
    assert_eq!((r["failures"].as_array().unwrap().len(), all("0.12.0").await), (1, 0));
    act("resume").await;
    advance(&s, now).unwrap();
    assert_eq!((&stage().await["paused"], all("0.12.0").await), (&Value::Null, 12));
}
