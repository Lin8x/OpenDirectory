//! Security Alerts: raising, grouping, closing, muting and who sees what.

use super::*;
use crate::netsvc::dhcp::Lease;
use crate::security;

async fn fail(app: &Router, who: &str) {
    call(app, Method::POST, "/auth/login", None, Some(json!({"username": who, "password": "wrong"}))).await;
}

async fn ready() -> (AppState, Router, String) {
    let s = state();
    let app = app_with(s.clone());
    let tok = setup(&app).await;
    let (st, v) = call(&app, Method::PUT, "/settings/security-alerts", Some(&tok), Some(json!({"enabled": true}))).await;
    assert_eq!(st, StatusCode::OK, "{v}");
    (s, app, tok)
}

async fn open(app: &Router, tok: &str) -> Vec<Value> {
    let (st, v) = call(app, Method::GET, "/security-alerts", Some(tok), None).await;
    assert_eq!(st, StatusCode::OK, "{v}");
    v["alerts"].as_array().unwrap().clone()
}

fn lease(mac: &str, name: &str) -> Lease {
    Lease {
        mac: mac.into(),
        ip: "10.0.20.100".into(),
        hostname: name.into(),
        expires: chrono::Utc::now() + chrono::Duration::hours(8),
        scope: "Staff".into(),
        offered: false,
    }
}

#[tokio::test]
async fn nothing_is_raised_until_it_is_turned_on() {
    let app = app();
    let tok = setup(&app).await;
    for _ in 0..5 {
        fail(&app, "avery").await;
    }
    let (_, v) = call(&app, Method::GET, "/security-alerts", Some(&tok), None).await;
    assert_eq!((&v["enabled"], v["alerts"].as_array().unwrap().len()), (&json!(false), 0));
}

#[tokio::test]
async fn failed_sign_ins_raise_one_alert_that_can_be_closed_and_muted() {
    let (s, app, tok) = ready().await;
    for _ in 0..4 {
        fail(&app, "avery").await;
    }
    assert!(open(&app, &tok).await.is_empty(), "four mistakes are nothing special");
    fail(&app, "avery").await;
    security::sign_in_failed(&s, "avery", "RADIUS", None);
    let l = open(&app, &tok).await;
    assert_eq!(l.len(), 1, "{l:?}");
    assert_eq!((&l[0]["severity"], &l[0]["count"]), (&json!("medium"), &json!(2)));
    assert_eq!(l[0]["facts"][1], json!(["From", "10.0.0.5"]));

    // The password may have been guessed: the same alert gets worse.
    security::sign_in_worked(&s, "avery", "Admin Center", Some([10, 0, 0, 5].into()));
    let l = open(&app, &tok).await;
    assert_eq!((l.len(), &l[0]["severity"]), (1, &json!("high")));
    let (_, audit) = call(&app, Method::GET, "/audit?q=security.alert", Some(&tok), None).await;
    assert_eq!(audit.as_array().unwrap().iter().filter(|a| a["action"] == "security.alert").count(), 1, "only High and above is sent");

    let path = format!("/security-alerts/{}", l[0]["id"]);
    let close = |reason: &str| Some(json!({"reason": reason, "note": "Old phone"}));
    let (st, v) = call(&app, Method::POST, &format!("{path}/close"), Some(&tok), close("expected")).await;
    assert_eq!((st, &v["closed"]["muted"]), (StatusCode::OK, &json!(true)), "{v}");
    let (st, _) = call(&app, Method::POST, &format!("{path}/close"), Some(&tok), close("resolved")).await;
    assert_eq!(st, StatusCode::CONFLICT);
    let again = || (0..5).for_each(|_| security::sign_in_failed(&s, "avery", "RADIUS", None));
    again();
    assert!(open(&app, &tok).await.is_empty(), "expected things don't alert again");
    let (st, _) = call(&app, Method::POST, &format!("{path}/unmute"), Some(&tok), None).await;
    assert_eq!(st, StatusCode::OK);
    again();
    assert_eq!(open(&app, &tok).await.len(), 1);
    let (_, v) = call(&app, Method::GET, "/security-alerts?closed=true", Some(&tok), None).await;
    assert_eq!(v["alerts"].as_array().unwrap().len(), 1);
}

#[tokio::test]
async fn one_address_trying_many_accounts_is_one_alert() {
    let (_, app, tok) = ready().await;
    for i in 0..12 {
        fail(&app, &format!("user{i}")).await;
    }
    let l = open(&app, &tok).await;
    assert_eq!(l.len(), 1, "{l:?}");
    assert_eq!((&l[0]["detection"], &l[0]["title"]), (&json!("sign_in_spray"), &json!("One address tried 12 accounts")));
}

#[tokio::test]
async fn new_devices_are_reported_once_and_known_ones_never() {
    let s = state();
    let app = app_with(s.clone());
    let tok = setup(&app).await;
    let known = lease("02:00:00:00:00:01", "printer");
    s.db.meta_set("dhcp_leases", &serde_json::to_string(&vec![&known]).unwrap()).unwrap();
    call(&app, Method::PUT, "/settings/security-alerts", Some(&tok), Some(json!({"enabled": true}))).await;
    security::device_leased(&s, &known);
    assert!(open(&app, &tok).await.is_empty());
    let new = lease("da:a1:19:42:7e:10", "android-7f3c");
    security::device_leased(&s, &new);
    security::device_leased(&s, &new);
    let l = open(&app, &tok).await;
    assert_eq!((l.len(), &l[0]["count"], &l[0]["severity"]), (1, &json!(1), &json!("low")));
    assert_eq!(l[0]["analysis"][0][1], "Private, made up by the device");
}

#[tokio::test]
async fn tampering_shows_on_the_endpoint_and_detections_can_be_off() {
    let (_, app, tok) = ready().await;
    let (id, ep) = enroll(&app, Some(&tok), "linux", "WEB-01", None).await;
    let (other, _) = enroll(&app, Some(&tok), "linux", "WEB-02", None).await;
    let report = |kind: &str| Some(json!([{"kind": kind, "detail": "", "at": chrono::Utc::now()}]));
    let (st, v) = call(&app, Method::POST, "/agent/tamper", Some(&ep), report(od_core::protection::kind::SERVICE_DISABLED)).await;
    assert_eq!(st, StatusCode::OK, "{v}");
    let l = open(&app, &tok).await;
    assert_eq!((l.len(), &l[0]["hostname"], &l[0]["severity"]), (1, &json!("WEB-01"), &json!("high")));
    for (id, n) in [(&id, 1), (&other, 0)] {
        let (_, v) = call(&app, Method::GET, &format!("/security-alerts?endpoint={id}"), Some(&tok), None).await;
        assert_eq!(v["alerts"].as_array().unwrap().len(), n);
    }
    let off = |x: &str| Some(json!({"enabled": true, "off": [x]}));
    let (st, _) = call(&app, Method::PUT, "/settings/security-alerts", Some(&tok), off("nonsense")).await;
    assert_eq!(st, StatusCode::BAD_REQUEST);
    call(&app, Method::PUT, "/settings/security-alerts", Some(&tok), off("agent_tamper")).await;
    call(&app, Method::POST, "/agent/tamper", Some(&ep), report(od_core::protection::kind::SERVICE_STOPPED)).await;
    assert_eq!(open(&app, &tok).await.len(), 1, "no new alert while it's off");
}

#[tokio::test]
async fn agents_are_told_what_to_watch_and_their_findings_become_alerts() {
    let s = state();
    let app = app_with(s.clone());
    let tok = setup(&app).await;
    let (_, a) = enroll(&app, Some(&tok), "windows", "PC-01", None).await;
    let (_, b) = enroll(&app, Some(&tok), "windows", "PC-02", None).await;
    let ask = |have: &'static str| {
        let (app, a) = (app.clone(), a.clone());
        async move { call(&app, Method::GET, &format!("/agent/network-watch?have={have}"), Some(&a), None).await.1 }
    };
    assert_eq!(ask("").await["enabled"], false);
    call(&app, Method::PUT, "/settings/security-alerts", Some(&tok), Some(json!({"enabled": true}))).await;
    let list = json!({"networks": ["203.0.113.0/24"], "published": "2026-12-28T00:00:00Z", "copyright": "(c) Someone", "fetched": "1970-01-01T00:00:07Z"});
    s.db.meta_set("threat_list", &list.to_string()).unwrap();
    let v = ask("").await;
    assert_eq!((&v["networks"][0], &v["off"][0], &v["list_version"]), (&json!("203.0.113.0/24"), &json!("regular_contact"), &json!("7")));
    assert!(ask("7").await.get("networks").is_none(), "the agent already has it");

    let found = |d: &str| {
        Some(json!([{"detection": d, "remote": "203.0.113.66", "port": 443, "count": 2, "at": chrono::Utc::now(),
            "program": {"pid": 9, "path": "C:\\Temp\\updater32.exe", "user": "avery", "sha256": "zz"}}]))
    };
    let post = |ep: String, d: &'static str| {
        let app = app.clone();
        async move { call(&app, Method::POST, "/agent/network-findings", Some(&ep), found(d)).await.0 }
    };
    assert_eq!(post(a.clone(), "threat_list").await, StatusCode::OK);
    post(a.clone(), "threat_list").await;
    post(b.clone(), "threat_list").await;
    post(a.clone(), "sign_in_account").await;
    post(a.clone(), "regular_contact").await;
    let l = open(&app, &tok).await;
    assert_eq!(l.len(), 2, "one for each endpoint, and only for what agents watch and is on: {l:?}");
    let first = l.iter().find(|x| x["hostname"] == "PC-01").unwrap();
    assert_eq!((&first["severity"], &first["count"]), (&json!("critical"), &json!(2)));
    assert_eq!(first["summary"], "updater32.exe reached 203.0.113.66, which is on a list of networks run by criminals.");
    assert!(!first["analysis"].to_string().contains("SHA-256"), "not a hash");
    let second = l.iter().find(|x| x["hostname"] == "PC-02").unwrap();
    assert!(second["analysis"].to_string().contains("1 had the same alert"));
    let (_, v) = call(&app, Method::GET, "/security-alerts", Some(&tok), None).await;
    assert_eq!((&v["agents_watching"], &v["agents"], &v["threat_list"]["networks"]), (&json!(1), &json!(2), &json!(1)));
}

#[tokio::test]
async fn many_random_names_under_one_domain_raise_an_alert() {
    let (s, app, tok) = ready().await;
    let from = [10, 0, 7, 77].into();
    for i in 0..400u32 {
        security::looked_up(&s, &format!("host{i}.shop.example.com"), from);
        security::looked_up(&s, "d3adb33fcafe0123456789ab.cdn.example.net", from);
    }
    assert!(open(&app, &tok).await.is_empty(), "short names, and one long name again and again");
    for i in 0..400u32 {
        let name = crate::crypto::sha256_hex(&i.to_be_bytes());
        security::looked_up(&s, &format!("{}.t.example.co.uk", &name[..40]), from);
    }
    let l = open(&app, &tok).await;
    assert_eq!((l.len(), &l[0]["count"], &l[0]["facts"][0][1]), (1, &json!(1), &json!("example.co.uk")), "{l:?}");
}

#[tokio::test]
async fn sign_ins_to_an_endpoint_and_other_dhcp_servers() {
    let (s, app, tok) = ready().await;
    let (_, ep) = enroll(&app, Some(&tok), "linux", "WEB-01", None).await;
    for (from, worked) in [("198.51.100.24", false), ("198.51.100.25", false), ("198.51.100.24", true)] {
        let f = json!([{"detection": "endpoint_sign_in", "remote": from, "count": 12, "account": "deploy", "service": "SSH", "worked": worked, "at": chrono::Utc::now()}]);
        call(&app, Method::POST, "/agent/network-findings", Some(&ep), Some(f)).await;
    }
    security::other_dhcp(&s, [10, 0, 20, 200].into(), "10.0.20.77", "10.0.20.200", "10.0.20.200");
    let l = open(&app, &tok).await;
    let got: Vec<_> = l.iter().map(|a| (a["severity"].as_str().unwrap(), a["count"].as_i64().unwrap())).collect();
    assert_eq!(got, [("critical", 1), ("high", 1), ("medium", 2)], "{l:?}");
    assert_eq!(l[0]["summary"], "198.51.100.24 failed 12 times, then signed in as deploy.");
}

/// IPv4 and TCP headers without contents.
fn header(from: [u8; 4], to: [u8; 4], ports: (u16, u16), flags: u8) -> Vec<u8> {
    let mut b = vec![0u8; 40];
    (b[0], b[9], b[32], b[33]) = (0x45, 6, 5 << 4, flags);
    b[12..16].copy_from_slice(&from);
    b[16..20].copy_from_slice(&to);
    b[20..22].copy_from_slice(&ports.0.to_be_bytes());
    b[22..24].copy_from_slice(&ports.1.to_be_bytes());
    b
}

#[tokio::test]
async fn packets_are_kept_with_their_alert_for_those_who_may_see_them() {
    use base64::Engine;
    let (s, app, tok) = ready().await;
    let (_, ep) = enroll(&app, Some(&tok), "linux", "WEB-01", None).await;
    let (_, other) = enroll(&app, Some(&tok), "linux", "WEB-02", None).await;
    let (_, cfg) = call(&app, Method::GET, "/agent/network-watch", Some(&ep), None).await;
    assert_eq!((&cfg["packets"], &cfg["full_packets"]), (&json!("before"), &json!(false)));
    let found = json!([{"detection": "threat_list", "remote": "203.0.113.66", "port": 443, "count": 1, "at": chrono::Utc::now()}, {"detection": "nonsense"}]);
    let (_, v) = call(&app, Method::POST, "/agent/network-findings", Some(&ep), Some(found)).await;
    let id = v["alerts"][0].as_i64().unwrap();
    assert!(v["alerts"][1].is_null());

    let (me, bad) = ([10, 0, 0, 4], [203, 0, 113, 66]);
    let p = |at: i64, data: Vec<u8>| json!({"at": at, "len": 60, "data": base64::engine::general_purpose::STANDARD.encode(data)});
    let two = json!([
        p(1_000_000, header(me, bad, (50412, 443), 2)),
        p(1_040_000, header(bad, me, (443, 50412), 18)),
        p(1_050_000, vec![1, 2, 3])
    ]);
    let path = format!("/agent/packets/{id}");
    let (st, _) = call(&app, Method::POST, &path, Some(&other), Some(two.clone())).await;
    assert_eq!(st, StatusCode::NOT_FOUND, "another endpoint's alert");
    for _ in 0..2 {
        let (st, v) = call(&app, Method::POST, &path, Some(&ep), Some(two.clone())).await;
        assert_eq!(st, StatusCode::OK, "{v}");
    }
    assert_eq!(open(&app, &tok).await[0]["packets"]["count"], 2, "sent twice, kept once, and only packets");
    let stored: Vec<u8> = s.db.lock().query_row("SELECT sealed FROM alert_packets", [], |r| r.get(0)).unwrap();
    assert!(!String::from_utf8_lossy(&stored).contains("\"at\""), "encrypted");

    let (_, v) = call(&app, Method::GET, &format!("/security-alerts/{id}/packets"), Some(&tok), None).await;
    assert_eq!(
        (&v["rows"][0]["info"], &v["rows"][0]["why"]),
        (&json!("50412 → 443 [SYN]"), &json!("First attempt to reach an address on a threat list"))
    );
    assert_eq!(v["rows"][1]["why"], "It answered, so the connection worked");
    let (_, v) = call(&app, Method::GET, &format!("/security-alerts/{id}/packets/file"), Some(&tok), None).await;
    assert!(v["data"].as_str().unwrap().starts_with("Cg0NC"), "a pcapng file");
    let (_, audit) = call(&app, Method::GET, "/audit?q=security.packets", Some(&tok), None).await;
    assert_eq!(audit.as_array().unwrap().iter().filter(|a| a["action"] == "security.packets").count(), 2);

    // Kept for seven days.
    s.db.lock().execute("UPDATE alert_packets SET at = at - 8 * 86400", []).unwrap();
    security::prune(&s.db).unwrap();
    assert!(open(&app, &tok).await[0]["packets"].is_null());
    call(&app, Method::PUT, "/settings/security-alerts", Some(&tok), Some(json!({"enabled": true, "packets": "off"}))).await;
    call(&app, Method::POST, &path, Some(&ep), Some(two)).await;
    assert!(open(&app, &tok).await[0]["packets"].is_null(), "turned off");
}

#[tokio::test]
async fn delegated_operators_need_the_packet_capture_permission() {
    let (_, app, tok) = ready().await;
    let auth = Some(tok.as_str());
    let (id, ep) = enroll(&app, auth, "linux", "WEB-01", None).await;
    let (_, u) =
        call(&app, Method::POST, "/users", auth, Some(json!({"username": "erin", "display_name": "Erin", "password": "s3cure-pass!"})))
            .await;
    let (_, v) = call(
        &app,
        Method::POST,
        "/agent/network-findings",
        Some(&ep),
        Some(json!([{"detection": "threat_list", "remote": "203.0.113.66", "port": 443, "count": 1, "at": chrono::Utc::now()}])),
    )
    .await;
    let alert = v["alerts"][0].as_i64().unwrap();
    security::sign_in_failed(&state(), "x", "LDAP", None);
    let mut d = json!({"name": "Web", "trustee_kind": "user", "trustee_id": u["id"], "scope": [{"kind": "endpoint", "id": id}], "permissions": ["view_endpoints"]});
    let (st, made) = call(&app, Method::POST, "/delegations", auth, Some(d.clone())).await;
    assert!(st.is_success(), "{made}");
    let (_, l) = call(&app, Method::POST, "/auth/login", None, Some(json!({"username": "erin", "password": "s3cure-pass!"}))).await;
    let erin = format!("Bearer {}", l["token"].as_str().unwrap_or_else(|| panic!("{l}")));
    assert_eq!(open(&app, &erin).await.len(), 1);
    let path = format!("/security-alerts/{alert}/packets");
    assert_eq!(call(&app, Method::GET, &path, Some(&erin), None).await.0, StatusCode::FORBIDDEN);
    let (st, _) =
        call(&app, Method::POST, &format!("/security-alerts/{alert}/close"), Some(&erin), Some(json!({"reason": "resolved"}))).await;
    assert_eq!(st, StatusCode::FORBIDDEN);
    d["permissions"] = json!(["view_endpoints", "capture_packets"]);
    let (st, v) = call(&app, Method::PUT, &format!("/delegations/{}", made["id"].as_str().unwrap()), auth, Some(d)).await;
    assert!(st.is_success(), "{v}");
    assert_eq!(call(&app, Method::GET, &path, Some(&erin), None).await.0, StatusCode::NOT_FOUND, "allowed, but nothing was saved");
}
