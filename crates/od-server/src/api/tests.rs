//! End-to-end API tests against an in-memory directory.

use std::net::SocketAddr;
use std::sync::Arc;

use axum::body::Body;
use axum::extract::connect_info::MockConnectInfo;
use axum::http::{Method, Request, StatusCode};
use axum::Router;
use http_body_util::BodyExt;
use serde_json::{json, Value};
use tower::ServiceExt;

use crate::{crypto::Sealer, db::Db, AppState, ServerInfo};

fn app() -> Router {
    app_with(state())
}

fn state() -> AppState {
    AppState {
        db: Db::open_in_memory().unwrap(),
        sealer: Sealer::from_key([1u8; 32]),
        info: Arc::new(ServerInfo {
            version: "test",
            endpoint_url: "http://test".into(),
            tls_fingerprint: None,
            data_dir: "mem".into(),
            embedded: false,
        }),
        login_failures: Default::default(),
        hub: Default::default(),
        services: Default::default(),
        replication: Default::default(),
        gateway: Default::default(),
        vuln: Default::default(),
        backups: Default::default(),
        access: Default::default(),
    }
}

fn app_with(state: AppState) -> Router {
    super::router(state).layer(MockConnectInfo(SocketAddr::from(([10, 0, 0, 5], 5555))))
}

async fn call(app: &Router, method: Method, path: &str, auth: Option<&str>, body: Option<Value>) -> (StatusCode, Value) {
    let mut req = Request::builder().method(method).uri(format!("/api/v1{path}"));
    if let Some(a) = auth {
        req = req.header("authorization", a);
    }
    let req = match body {
        Some(b) => req.header("content-type", "application/json").body(Body::from(b.to_string())).unwrap(),
        None => req.body(Body::empty()).unwrap(),
    };
    let resp = app.clone().oneshot(req).await.unwrap();
    let status = resp.status();
    let bytes = resp.into_body().collect().await.unwrap().to_bytes();
    let v = if bytes.is_empty() { Value::Null } else { serde_json::from_slice(&bytes).unwrap_or(Value::Null) };
    (status, v)
}

async fn setup(app: &Router) -> String {
    let (st, v) = call(
        app,
        Method::POST,
        "/setup",
        None,
        Some(json!({
            "organization": "Contoso", "domain": "corp.contoso.com",
            "admin_username": "dan", "admin_display_name": "Dan", "admin_password": "s3cure-pass!"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED, "{v}");
    format!("Bearer {}", v["token"].as_str().unwrap())
}

#[tokio::test]
async fn setup_only_runs_once_and_login_works() {
    let app = app();
    let (_, v) = call(&app, Method::GET, "/setup", None, None).await;
    assert_eq!(v["needs_setup"], true);
    setup(&app).await;
    let (st, _) = call(
        &app,
        Method::POST,
        "/setup",
        None,
        Some(json!({"organization":"x","domain":"a.b","admin_username":"eve","admin_display_name":"Eve","admin_password":"aaaaaaaa"})),
    )
    .await;
    assert_eq!(st, StatusCode::CONFLICT);

    let (st, _) = call(&app, Method::POST, "/auth/login", None, Some(json!({"username":"dan","password":"nope"}))).await;
    assert_eq!(st, StatusCode::UNAUTHORIZED);
    let (st, v) = call(&app, Method::POST, "/auth/login", None, Some(json!({"username":"CORP\\Dan","password":"s3cure-pass!"}))).await;
    assert_eq!(st, StatusCode::OK, "{v}");
    assert_eq!(v["user"]["username"], "dan");
}

#[tokio::test]
async fn api_requires_admin_session() {
    let app = app();
    setup(&app).await;
    let (st, _) = call(&app, Method::GET, "/users", None, None).await;
    assert_eq!(st, StatusCode::UNAUTHORIZED);
    let (st, _) = call(&app, Method::GET, "/users", Some("Bearer bogus"), None).await;
    assert_eq!(st, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn remote_session_time_limit_defaults_to_two_hours() {
    let app = app();
    let auth = setup(&app).await;
    let auth = Some(auth.as_str());
    let (st, v) = call(&app, Method::GET, "/remote/settings", auth, None).await;
    assert_eq!((st, v["session_max_minutes"].as_i64()), (StatusCode::OK, Some(120)));
    let (st, _) = call(&app, Method::PUT, "/remote/settings", auth, Some(json!({"session_max_minutes": 2}))).await;
    assert_eq!(st, StatusCode::BAD_REQUEST);
    let (st, _) = call(&app, Method::PUT, "/remote/settings", auth, Some(json!({"session_max_minutes": 60 * 25}))).await;
    assert_eq!(st, StatusCode::BAD_REQUEST);
    for m in [240, 0] {
        let (st, v) = call(&app, Method::PUT, "/remote/settings", auth, Some(json!({"session_max_minutes": m}))).await;
        assert_eq!((st, v["session_max_minutes"].as_i64()), (StatusCode::OK, Some(m)));
        let (_, v) = call(&app, Method::GET, "/remote/settings", auth, None).await;
        assert_eq!(v["session_max_minutes"].as_i64(), Some(m));
    }
}

#[tokio::test]
async fn endpoint_notification_templates_validate_and_audit() {
    let app = app();
    let auth = setup(&app).await;
    let auth = Some(auth.as_str());
    let (st, v) = call(&app, Method::GET, "/settings/endpoint-notifications", auth, None).await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(v["types"].as_array().map(|a| a.len()), Some(5));
    assert_eq!(v["templates"], json!([]));
    let body = json!({"templates": [{"kind": "session_started", "title": "IT is on {{device.name}}", "delivery": "both"}]});
    let (st, v) = call(&app, Method::PUT, "/settings/endpoint-notifications", auth, Some(body)).await;
    assert_eq!(st, StatusCode::OK, "{v}");
    let t = v["types"].as_array().unwrap().iter().find(|t| t["kind"] == "session_started").unwrap().clone();
    assert_eq!((t["title"].as_str(), t["delivery"].as_str()), (Some("IT is on {{device.name}}"), Some("both")));
    // Unknown variables and a prompt that isn't a prompt are refused.
    let bad = json!({"templates": [{"kind": "it_message", "body": "{{password}}"}]});
    let (st, _) = call(&app, Method::PUT, "/settings/endpoint-notifications", auth, Some(bad)).await;
    assert_eq!(st, StatusCode::BAD_REQUEST);
    let bad = json!({"templates": [{"kind": "session_request", "delivery": "native"}]});
    let (st, _) = call(&app, Method::PUT, "/settings/endpoint-notifications", auth, Some(bad)).await;
    assert_eq!(st, StatusCode::BAD_REQUEST);
    let (_, v) = call(&app, Method::GET, "/audit?q=endpoint_notifications", auth, None).await;
    assert!(v.to_string().contains("Remote session started"), "{v}");
}

#[tokio::test]
async fn server_mode_hides_help_desk_and_is_audited() {
    let app = app();
    let auth = setup(&app).await;
    let auth = Some(auth.as_str());
    let (st, v) = call(&app, Method::GET, "/settings/features", auth, None).await;
    assert_eq!((st, v["helpdesk"].as_bool()), (StatusCode::OK, Some(true)));
    let (st, v) = call(&app, Method::PUT, "/settings/features", auth, Some(json!({"helpdesk": false}))).await;
    assert_eq!((st, v["helpdesk"].as_bool()), (StatusCode::OK, Some(false)));
    let (_, v) = call(&app, Method::GET, "/settings/features", auth, None).await;
    assert_eq!(v["helpdesk"].as_bool(), Some(false));
    // Missing fields mean "on", so older clients can't switch features off by accident.
    let (_, v) = call(&app, Method::PUT, "/settings/features", auth, Some(json!({}))).await;
    assert_eq!(v["helpdesk"].as_bool(), Some(true));
    let (_, v) = call(&app, Method::GET, "/audit?q=features", auth, None).await;
    assert!(v.to_string().contains("Server mode on"), "{v}");
}

#[tokio::test]
async fn users_groups_and_guards() {
    let app = app();
    let tok = setup(&app).await;
    let auth = Some(tok.as_str());

    let (st, v) = call(&app, Method::POST, "/users", auth, Some(json!({"username":"root"}))).await;
    assert_eq!(st, StatusCode::BAD_REQUEST, "{v}");

    let (st, alice) = call(
        &app,
        Method::POST,
        "/users",
        auth,
        Some(json!({"username":"Alice","display_name":"Alice Smith","password":"password-123456"})),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED, "{alice}");
    assert_eq!(alice["username"], "alice");
    assert_eq!(alice["group_ids"].as_array().unwrap().len(), 1, "auto-added to Domain Users");

    let (st, _) = call(&app, Method::POST, "/users", auth, Some(json!({"username":"alice"}))).await;
    assert_eq!(st, StatusCode::CONFLICT);

    let (st, g) = call(&app, Method::POST, "/groups", auth, Some(json!({"name":"Engineering","member_ids":[alice["id"]]}))).await;
    assert_eq!(st, StatusCode::CREATED);
    assert_eq!(g["member_ids"].as_array().unwrap().len(), 1);

    // The last admin can't be disabled.
    let (_, me) = call(&app, Method::GET, "/auth/me", auth, None).await;
    let my_id = me["user"]["id"].as_str().unwrap().to_string();
    let (st, _) = call(&app, Method::PATCH, &format!("/users/{my_id}"), auth, Some(json!({"enabled": false}))).await;
    assert_eq!(st, StatusCode::CONFLICT);

    // Non-admins can't sign in to the Admin Center.
    let (st, _) = call(&app, Method::POST, "/auth/login", None, Some(json!({"username":"alice","password":"password-123456"}))).await;
    assert_eq!(st, StatusCode::FORBIDDEN);

    let (st, res) = call(&app, Method::GET, "/search?q=smith", auth, None).await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(res.as_array().unwrap().len(), 1);
}

#[tokio::test]
async fn domain_users_holds_every_user_and_cant_be_edited() {
    let app = app();
    let tok = setup(&app).await;
    let auth = Some(tok.as_str());
    let (_, alice) = call(&app, Method::POST, "/users", auth, Some(json!({"username":"alice","password":"password-123456"}))).await;
    let alice_id = alice["id"].as_str().unwrap().to_string();
    let (_, groups) = call(&app, Method::GET, "/groups", auth, None).await;
    let du = groups.as_array().unwrap().iter().find(|g| g["name"] == "Domain Users").unwrap().clone();
    let du_id = du["id"].as_str().unwrap().to_string();
    let (_, users) = call(&app, Method::GET, "/users", auth, None).await;
    assert_eq!(du["member_ids"].as_array().unwrap().len(), users.as_array().unwrap().len(), "every user account: {du}");

    // Taking Domain Users out of a user's groups doesn't remove them: membership is implicit.
    let (st, u) = call(&app, Method::PUT, &format!("/users/{alice_id}/groups"), auth, Some(json!({"ids": []}))).await;
    assert_eq!(st, StatusCode::OK, "{u}");
    assert!(u["group_ids"].as_array().unwrap().iter().any(|g| g == du_id.as_str()), "{u}");
    let (_, g) = call(&app, Method::GET, &format!("/groups/{du_id}"), auth, None).await;
    assert!(g["member_ids"].as_array().unwrap().iter().any(|m| m == alice_id.as_str()), "{g}");

    // The member list can't be edited either way.
    let (st, _) = call(&app, Method::PUT, &format!("/groups/{du_id}/members"), auth, Some(json!({"ids": []}))).await;
    assert_eq!(st, StatusCode::CONFLICT);
    let (st, _) = call(&app, Method::PATCH, &format!("/groups/{du_id}"), auth, Some(json!({"member_ids": []}))).await;
    assert_eq!(st, StatusCode::CONFLICT);
    // Its description still can.
    let (st, _) = call(&app, Method::PATCH, &format!("/groups/{du_id}"), auth, Some(json!({"description": "Everyone"}))).await;
    assert_eq!(st, StatusCode::OK);
}

#[tokio::test]
async fn ou_cycles_and_nonempty_deletes_are_rejected() {
    let app = app();
    let tok = setup(&app).await;
    let auth = Some(tok.as_str());
    let (_, a) = call(&app, Method::POST, "/ous", auth, Some(json!({"name":"A"}))).await;
    let (_, b) = call(&app, Method::POST, "/ous", auth, Some(json!({"name":"B","parent_id":a["id"]}))).await;
    let (st, _) =
        call(&app, Method::PATCH, &format!("/ous/{}", a["id"].as_str().unwrap()), auth, Some(json!({"parent_id": b["id"]}))).await;
    assert_eq!(st, StatusCode::BAD_REQUEST);
    let (st, _) = call(&app, Method::DELETE, &format!("/ous/{}", a["id"].as_str().unwrap()), auth, None).await;
    assert_eq!(st, StatusCode::CONFLICT);
    let (st, _) = call(&app, Method::DELETE, &format!("/ous/{}", b["id"].as_str().unwrap()), auth, None).await;
    assert_eq!(st, StatusCode::NO_CONTENT);
}

#[tokio::test]
async fn endpoint_enrollment_checkin_accounts_and_jobs() {
    let app = app();
    let tok = setup(&app).await;
    let auth = Some(tok.as_str());

    // A group whose members get sign-in accounts on every endpoint.
    let (_, bob) = call(&app, Method::POST, "/users", auth, Some(json!({"username":"bob","password":"bob-password-123"}))).await;
    let (_, g) = call(&app, Method::POST, "/groups", auth, Some(json!({"name":"Laptop Users","member_ids":[bob["id"]]}))).await;
    let (st, v) = call(
        &app,
        Method::POST,
        "/policies",
        auth,
        Some(json!({"name":"Sign-in","targets":{"all_endpoints":true},"settings":[{"kind":"local_accounts","group_id":g["id"],"admin":false},{"kind":"screen_lock","minutes":5}],"priority":10})),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED, "{v}");

    let (_, t) = call(&app, Method::POST, "/enrollment-tokens", auth, Some(json!({"description":"Office","max_uses":1}))).await;
    let code = t["token"].as_str().unwrap();

    let inv = json!({"hostname":"LAPTOP-01","os_name":"Windows 11 Home","os_version":"23H2","os_edition":"Core","kernel_version":"","arch":"x86_64","manufacturer":"","model":"","serial_number":"SN123","cpu_model":"","cpu_cores":8,"memory_bytes":0,"uptime_secs":0,"disks":[],"interfaces":[],"logged_in_users":[],"disk_encrypted":null,"firewall_enabled":true});
    let (st, enr) =
        call(&app, Method::POST, "/agent/enroll", None, Some(json!({"token":code,"os":"windows","agent_version":"0.1.0","inventory":inv})))
            .await;
    assert_eq!(st, StatusCode::OK, "{enr}");
    // Single-use token is now spent.
    let (st, _) =
        call(&app, Method::POST, "/agent/enroll", None, Some(json!({"token":code,"os":"windows","agent_version":"0.1.0","inventory":inv})))
            .await;
    assert_eq!(st, StatusCode::FORBIDDEN);

    let ep_auth = format!("Endpoint {}.{}", enr["endpoint_id"].as_str().unwrap(), enr["endpoint_secret"].as_str().unwrap());
    let (st, _) = call(
        &app,
        Method::POST,
        "/agent/checkin",
        Some(&format!("Endpoint {}.wrong", enr["endpoint_id"].as_str().unwrap())),
        Some(json!({"agent_version":"0.1.0","inventory":null,"compliance":[]})),
    )
    .await;
    assert_eq!(st, StatusCode::UNAUTHORIZED);

    let (st, ci) =
        call(&app, Method::POST, "/agent/checkin", Some(&ep_auth), Some(json!({"agent_version":"0.1.0","inventory":null,"compliance":[]})))
            .await;
    assert_eq!(st, StatusCode::OK, "{ci}");
    let accounts = ci["accounts"].as_array().unwrap();
    assert_eq!(accounts.len(), 1);
    assert_eq!(accounts[0]["username"], "bob");
    assert_eq!(accounts[0]["password"], "bob-password-123");
    // Default policy (priority 1000) loses screen lock to ours (priority 10).
    assert!(ci["settings"].as_array().unwrap().iter().any(|s| s["kind"] == "screen_lock" && s["minutes"] == 5));

    // Once applied, the password isn't sent again.
    let ver = accounts[0]["password_version"].as_i64().unwrap();
    let (_, ci) = call(
        &app,
        Method::POST,
        "/agent/checkin",
        Some(&ep_auth),
        Some(json!({"agent_version":"0.1.0","inventory":null,"compliance":[],"account_versions":{"bob":ver}})),
    )
    .await;
    assert!(ci["accounts"][0]["password"].is_null());

    // Queue a script, the agent picks it up and reports back.
    let eid = enr["endpoint_id"].as_str().unwrap();
    let (st, job) = call(
        &app,
        Method::POST,
        &format!("/endpoints/{eid}/jobs"),
        auth,
        Some(json!({"type":"script","shell":"powershell","script":"Get-Date"})),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED, "{job}");
    let (_, ci) = call(
        &app,
        Method::POST,
        "/agent/checkin",
        Some(&ep_auth),
        Some(json!({"agent_version":"0.1.0","inventory":null,"compliance":[],"account_versions":{"bob":ver}})),
    )
    .await;
    assert_eq!(ci["jobs"].as_array().unwrap().len(), 1);
    let jid = job["id"].as_str().unwrap();
    let (st, _) = call(
        &app,
        Method::POST,
        &format!("/agent/jobs/{jid}/result"),
        Some(&ep_auth),
        Some(json!({"exit_code":0,"output":"Tuesday","success":true})),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    let (_, j) = call(&app, Method::GET, &format!("/jobs/{jid}"), auth, None).await;
    assert_eq!(j["status"], "succeeded");
    assert_eq!(j["output"], "Tuesday");

    let (st, rsop) = call(&app, Method::GET, &format!("/endpoints/{eid}/rsop"), auth, None).await;
    assert_eq!(st, StatusCode::OK);
    let lock = rsop.as_array().unwrap().iter().find(|e| e["setting"]["kind"] == "screen_lock").unwrap();
    assert_eq!(lock["policy_name"], "Sign-in");
    assert_eq!(lock["overridden"][0], "Default Endpoint Policy");

    let (_, ep) = call(&app, Method::GET, &format!("/endpoints/{eid}"), auth, None).await;
    assert_eq!(ep["public_ip"], "10.0.0.5");
    assert_eq!(ep["online"], true);
}

#[tokio::test]
async fn domain_admin_role_and_group_stay_in_sync() {
    let app = app();
    let auth = setup(&app).await;
    let (_, groups) = call(&app, Method::GET, "/groups", Some(&auth), None).await;
    let da = groups.as_array().unwrap().iter().find(|g| g["name"] == "Domain Admins").unwrap()["id"].as_str().unwrap().to_string();

    // Creating a user with the Admin role puts them in Domain Admins.
    let (st, u) =
        call(&app, Method::POST, "/users", Some(&auth), Some(json!({"username":"eve","display_name":"Eve","role":"admin"}))).await;
    assert_eq!(st, StatusCode::CREATED, "{u}");
    let eve = u["id"].as_str().unwrap().to_string();
    let (_, g) = call(&app, Method::GET, &format!("/groups/{da}"), Some(&auth), None).await;
    assert!(g["member_ids"].as_array().unwrap().iter().any(|m| m == &json!(eve)));

    // Removing her from the group takes the role away.
    let (_, g) = call(&app, Method::GET, &format!("/groups/{da}"), Some(&auth), None).await;
    let others: Vec<Value> = g["member_ids"].as_array().unwrap().iter().filter(|m| *m != &json!(eve)).cloned().collect();
    let (st, _) = call(&app, Method::PUT, &format!("/groups/{da}/members"), Some(&auth), Some(json!({ "ids": others }))).await;
    assert_eq!(st, StatusCode::OK);
    let (_, u) = call(&app, Method::GET, &format!("/users/{eve}"), Some(&auth), None).await;
    assert_eq!(u["role"], "user");

    // Emptying Domain Admins is refused.
    let (st, _) = call(&app, Method::PUT, &format!("/groups/{da}/members"), Some(&auth), Some(json!({ "ids": [] }))).await;
    assert_eq!(st, StatusCode::CONFLICT);

    // Built-in groups can't be renamed or duplicated.
    let (st, _) = call(&app, Method::PATCH, &format!("/groups/{da}"), Some(&auth), Some(json!({"name":"Admins"}))).await;
    assert_eq!(st, StatusCode::CONFLICT);
    let (st, _) = call(&app, Method::POST, "/groups", Some(&auth), Some(json!({"name":"domain admins"}))).await;
    assert_eq!(st, StatusCode::CONFLICT);
}

#[tokio::test]
async fn overview_names_each_account_with_repeated_failed_sign_ins() {
    let app = app();
    let auth = setup(&app).await;
    for (who, n) in [("avery", 5), ("casey", 4)] {
        for _ in 0..n {
            let (st, _) = call(&app, Method::POST, "/auth/login", None, Some(json!({"username": who, "password": "wrong"}))).await;
            assert_eq!(st, StatusCode::UNAUTHORIZED);
        }
    }
    let (st, v) = call(&app, Method::GET, "/overview", Some(&auth), None).await;
    assert_eq!(st, StatusCode::OK, "{v}");
    let titles: Vec<&str> = v["health"]["alerts"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|a| a["title"].as_str())
        .filter(|t| t.contains("failed sign-ins"))
        .collect();
    assert_eq!(titles, ["5 failed sign-ins for avery"]);
}

#[tokio::test]
async fn repeated_wrong_passwords_lock_the_account_temporarily() {
    let app = app();
    setup(&app).await;
    for _ in 0..5 {
        let (st, _) = call(&app, Method::POST, "/auth/login", None, Some(json!({"username":"dan","password":"wrong"}))).await;
        assert_eq!(st, StatusCode::UNAUTHORIZED);
    }
    let (st, v) = call(&app, Method::POST, "/auth/login", None, Some(json!({"username":"dan","password":"s3cure-pass!"}))).await;
    assert_eq!(st, StatusCode::TOO_MANY_REQUESTS, "{v}");
}

async fn enroll(app: &Router, auth: Option<&str>, os: &str, host: &str, ou: Option<&str>) -> (String, String) {
    let (_, t) = call(app, Method::POST, "/enrollment-tokens", auth, Some(json!({"ou_id": ou}))).await;
    let inv = json!({"hostname": host, "os_name":"x","os_version":"1","os_edition":"","kernel_version":"","arch":"x86_64","manufacturer":"","model":"","serial_number":"","cpu_model":"","cpu_cores":1,"memory_bytes":1,"uptime_secs":1,"disks":[],"interfaces":[],"logged_in_users":[],"disk_encrypted":null,"firewall_enabled":null});
    let (st, enr) =
        call(app, Method::POST, "/agent/enroll", None, Some(json!({"token":t["token"],"os":os,"agent_version":"0.3.0","inventory":inv})))
            .await;
    assert_eq!(st, StatusCode::OK, "{enr}");
    let id = enr["endpoint_id"].as_str().unwrap().to_string();
    (id.clone(), format!("Endpoint {}.{}", id, enr["endpoint_secret"].as_str().unwrap()))
}

#[tokio::test]
async fn script_library_targets_and_gpo_scripts() {
    let app = app();
    let tok = setup(&app).await;
    let auth = Some(tok.as_str());

    let (_, ous) = call(&app, Method::GET, "/ous", auth, None).await;
    let ws = ous.as_array().unwrap().iter().find(|o| o["name"] == "Workstations").unwrap()["id"].as_str().unwrap().to_string();
    let (win, win_auth) = enroll(&app, auth, "windows", "PC-01", Some(&ws)).await;
    let (_lin, _) = enroll(&app, auth, "linux", "web-01", None).await;
    let (mac, _) = enroll(&app, auth, "macos", "MAC-01", None).await;

    let (st, tpls) = call(&app, Method::GET, "/scripts/templates", auth, None).await;
    assert_eq!(st, StatusCode::OK);
    assert!(tpls.as_array().unwrap().len() >= 15);

    // From a template: Windows-only with a required parameter.
    let (st, sc) = call(&app, Method::POST, "/scripts", auth, Some(json!({"template":"win-restart-service"}))).await;
    assert_eq!(st, StatusCode::CREATED, "{sc}");
    let sid = sc["id"].as_str().unwrap().to_string();

    // Custom script for every OS.
    let (st, any) = call(
        &app,
        Method::POST,
        "/scripts",
        auth,
        Some(
            json!({"name":"Hello","shell":"default","body":"echo $OD_PARAM_WHO","params":[{"name":"WHO","label":"Who","default":"world"}]}),
        ),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED, "{any}");
    let (st, _) =
        call(&app, Method::POST, "/scripts", auth, Some(json!({"name":"bad","body":"x","params":[{"name":"lower","label":"x"}]}))).await;
    assert_eq!(st, StatusCode::BAD_REQUEST);

    // A group of computers.
    let (_, g) = call(&app, Method::POST, "/groups", auth, Some(json!({"name":"Kiosks"}))).await;
    let gid = g["id"].as_str().unwrap().to_string();
    let (st, g) = call(&app, Method::PUT, &format!("/groups/{gid}/endpoints"), auth, Some(json!({"ids":[mac]}))).await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(g["endpoint_ids"].as_array().unwrap().len(), 1);

    // Dry run: OU + group reach PC-01 and MAC-01; the Windows script skips the Mac.
    let (st, pv) = call(
        &app,
        Method::POST,
        &format!("/scripts/{sid}/run"),
        auth,
        Some(json!({"targets":{"ou_ids":[ws],"group_ids":[gid]},"dry_run":true})),
    )
    .await;
    assert_eq!(st, StatusCode::OK, "{pv}");
    assert_eq!(pv["targets"].as_array().unwrap().len(), 1);
    assert_eq!(pv["skipped"].as_array().unwrap().len(), 1);

    // Run for real against all endpoints with a parameter.
    let aid = any["id"].as_str().unwrap().to_string();
    let (st, run) = call(
        &app,
        Method::POST,
        &format!("/scripts/{aid}/run"),
        auth,
        Some(json!({"targets":{"all_endpoints":true},"params":{"WHO":"admins"}})),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED, "{run}");
    assert_eq!(run["jobs"].as_array().unwrap().len(), 3);
    assert_eq!(run["jobs"][0]["kind"]["env"]["OD_PARAM_WHO"], "admins");
    let batch = run["batch_id"].as_str().unwrap();
    let (_, bj) = call(&app, Method::GET, &format!("/batches/{batch}/jobs"), auth, None).await;
    assert_eq!(bj.as_array().unwrap().len(), 3);

    // Required parameter left empty is refused when the template default is cleared.
    let (st, _) = call(
        &app,
        Method::POST,
        &format!("/scripts/{sid}/run"),
        auth,
        Some(json!({"targets":{"endpoint_ids":[win]},"params":{"SERVICE":""}})),
    )
    .await;
    assert_eq!(st, StatusCode::BAD_REQUEST);

    // Attach to a GPO linked to Workstations as a startup script.
    let (st, p) = call(
        &app,
        Method::POST,
        "/policies",
        auth,
        Some(json!({"name":"Workstation scripts","targets":{"ou_ids":[ws]},
        "settings":[{"kind":"run_script","script_id":sid,"trigger":{"type":"startup"},"params":{"SERVICE":"Spooler"}}]})),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED, "{p}");
    let (st, _) = call(&app, Method::DELETE, &format!("/scripts/{sid}"), auth, None).await;
    assert_eq!(st, StatusCode::CONFLICT, "in use by a GPO");

    let (st, ci) = call(
        &app,
        Method::POST,
        "/agent/checkin",
        Some(&win_auth),
        Some(json!({"agent_version":"0.3.0","inventory":null,"compliance":[]})),
    )
    .await;
    assert_eq!(st, StatusCode::OK, "{ci}");
    let scripts = ci["scripts"].as_array().unwrap();
    assert_eq!(scripts.len(), 1);
    assert_eq!(scripts[0]["env"]["OD_PARAM_SERVICE"], "Spooler");
    assert_eq!(scripts[0]["trigger"]["type"], "startup");
    assert!(scripts[0]["source"].as_str().unwrap().contains("Workstation scripts"));

    // The agent reports the run; it shows up in the script's history.
    let (st, _) = call(&app, Method::POST, "/agent/script-runs", Some(&win_auth), Some(json!({"script_id":sid,"trigger":{"type":"startup"},"source":"GPO \"Workstation scripts\" (at startup)","shell":"powershell","body":"x","exit_code":0,"output":"ok","success":true,"started_at":"2026-11-25T10:00:00Z"}))).await;
    assert_eq!(st, StatusCode::OK);
    let (_, hist) = call(&app, Method::GET, &format!("/scripts/{sid}/jobs"), auth, None).await;
    assert_eq!(hist.as_array().unwrap().len(), 1);
    assert_eq!(hist[0]["status"], "succeeded");
}

#[tokio::test]
async fn onboarding_with_a_baseline_and_modifiers() {
    let app = app();
    let (st, cat) = call(&app, Method::GET, "/baselines", None, None).await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(cat["baselines"].as_array().unwrap().len(), 7);

    let body = json!({"baseline":"enterprise","modifiers":{"compliance":["soc2"],"usb":"block","time_server":"time.corp.contoso.com"}});
    let (st, plan) = call(&app, Method::POST, "/baselines/preview", None, Some(body.clone())).await;
    assert_eq!(st, StatusCode::OK, "{plan}");
    assert!(plan["ous"].as_array().unwrap().iter().any(|o| o["name"] == "Finance" && o["parent"] == "Departments"));

    let (st, v) = call(
        &app,
        Method::POST,
        "/setup",
        None,
        Some(json!({
            "organization": "Contoso", "domain": "corp.contoso.com", "admin_username": "dan",
            "admin_display_name": "Dan", "admin_password": "s3cure-enterprise-pass",
            "baseline": "enterprise", "modifiers": body["modifiers"]
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED, "{v}");
    let tok = format!("Bearer {}", v["token"].as_str().unwrap());
    let auth = Some(tok.as_str());

    let (_, ous) = call(&app, Method::GET, "/ous", auth, None).await;
    let names: Vec<&str> = ous.as_array().unwrap().iter().map(|o| o["name"].as_str().unwrap()).collect();
    for n in ["Departments", "Finance", "Workstations", "Laptops", "Admin", "Tier 0", "Pilot"] {
        assert!(names.contains(&n), "missing OU {n}: {names:?}");
    }
    let (_, gpos) = call(&app, Method::GET, "/policies", auth, None).await;
    let gpos = gpos.as_array().unwrap();
    let def = gpos.iter().find(|p| p["name"] == "Default Endpoint Policy").unwrap();
    let kinds: Vec<&str> = def["settings"].as_array().unwrap().iter().map(|s| s["kind"].as_str().unwrap()).collect();
    assert!(kinds.contains(&"usb_storage") && kinds.contains(&"time_server") && kinds.contains(&"security_auditing"), "{kinds:?}");
    assert!(gpos.iter().any(|p| p["name"] == "Patch Ring: Pilot"));
    assert!(gpos.iter().any(|p| p["name"] == "Sign-in Accounts"));

    // The admin is a Domain Admin and in Tier 0.
    let (_, me) = call(&app, Method::GET, "/auth/me", auth, None).await;
    let (_, groups) = call(&app, Method::GET, "/groups", auth, None).await;
    let t0 = groups.as_array().unwrap().iter().find(|g| g["name"] == "Tier 0 Admins").unwrap();
    assert!(t0["member_ids"].as_array().unwrap().contains(&me["user"]["id"]));
}

#[tokio::test]
async fn backup_plan_to_a_folder_with_retention_and_restore() {
    let app = app();
    let tok = setup(&app).await;
    let auth = Some(tok.as_str());
    let dir = std::env::temp_dir().join(format!("od-backups-{}", uuid::Uuid::new_v4()));

    // Encryption needs a passphrase.
    let (st, _) = call(
        &app,
        Method::POST,
        "/backups/plans",
        auth,
        Some(json!({"name":"Nightly","destination":{"type":"local","path":dir},"schedule":{"frequency":"daily","time":"02:00"}})),
    )
    .await;
    assert_eq!(st, StatusCode::BAD_REQUEST);

    let (st, plan) = call(
        &app,
        Method::POST,
        "/backups/plans",
        auth,
        Some(json!({"name":"Nightly","destination":{"type":"local","path":dir},"schedule":{"frequency":"daily","time":"02:00"},
                    "retention":{"keep_last":2},"passphrase":"a long backup passphrase"})),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED, "{plan}");
    assert!(plan["next_run_at"].is_string());
    assert_eq!(plan["has_passphrase"], true);
    let id = plan["id"].as_str().unwrap();

    let (st, t) = call(&app, Method::POST, &format!("/backups/plans/{id}/test"), auth, Some(json!({}))).await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(t["ok"], true, "{t}");

    for _ in 0..3 {
        let (_, r) = call(&app, Method::POST, &format!("/backups/plans/{id}/run"), auth, None).await;
        assert_eq!(r["ok"], true, "{r}");
        tokio::time::sleep(std::time::Duration::from_millis(1100)).await;
    }
    let (_, files) = call(&app, Method::GET, &format!("/backups/plans/{id}/files"), auth, None).await;
    assert_eq!(files.as_array().unwrap().len(), 2, "retention keeps 2: {files}");

    // Verify the newest backup with the plan's stored passphrase.
    let name = files[0]["name"].as_str().unwrap();
    let (st, v) =
        call(&app, Method::POST, &format!("/backups/plans/{id}/restore"), auth, Some(json!({"name":name,"verify_only":true}))).await;
    assert_eq!(st, StatusCode::OK, "{v}");
    assert_eq!(v["verified"]["users"], 1);

    // Every run is in the history, and a backup that retention removed can't be restored.
    let (st, runs) = call(&app, Method::GET, &format!("/backups/plans/{id}/runs"), auth, None).await;
    assert_eq!(st, StatusCode::OK);
    let kinds: Vec<_> = runs.as_array().unwrap().iter().map(|r| r["kind"].as_str().unwrap()).collect();
    assert_eq!(kinds, ["check", "backup", "backup", "backup"], "newest first");
    assert_eq!(runs[1]["contents"]["users"], 1);
    assert_eq!(runs[1]["removed"].as_array().unwrap().len(), 1);
    assert_eq!([&runs[1], &runs[2], &runs[3]].map(|r| r["available"].as_bool().unwrap()), [true, true, false]);
    assert!(runs[1]["log"].to_string().contains("right size"), "{}", runs[1]["log"]);
    assert_eq!(runs[1]["by"], "dan");

    // A failure says why. The folder's place is taken by a file.
    std::fs::rename(&dir, dir.with_extension("away")).unwrap();
    std::fs::write(&dir, "x").unwrap();
    let (_, r) = call(&app, Method::POST, &format!("/backups/plans/{id}/run"), auth, None).await;
    assert_eq!(r["ok"], false, "{r}");
    let (_, runs) = call(&app, Method::GET, &format!("/backups/plans/{id}/runs"), auth, None).await;
    assert_eq!(runs[0]["ok"], false);
    assert!(!runs[0]["error"].as_str().unwrap().is_empty());
    std::fs::remove_file(&dir).unwrap();
    std::fs::rename(dir.with_extension("away"), &dir).unwrap();

    // The same storage can be shared with endpoint backups. It then can't be removed.
    let shared = json!({"name":"NAS","destination":{"type":"local","path":dir}});
    let (st, d) = call(&app, Method::POST, "/device-backups/destinations", auth, Some(shared)).await;
    assert_eq!(st, StatusCode::CREATED, "{d}");
    let repository = d["id"].as_str().unwrap();
    let body = json!({"name":"Shared","repository":repository,"schedule":{"frequency":"manual"},"passphrase":"a long backup passphrase"});
    let (st, p2) = call(&app, Method::POST, "/backups/plans", auth, Some(body)).await;
    assert_eq!((st, p2["repository"].as_str()), (StatusCode::CREATED, Some(repository)), "{p2}");
    let (_, r) = call(&app, Method::POST, &format!("/backups/plans/{}/run", p2["id"].as_str().unwrap()), auth, None).await;
    assert!(r["message"].as_str().unwrap().contains("to NAS"), "{r}");
    let (st, _) = call(&app, Method::DELETE, &format!("/device-backups/destinations/{repository}"), auth, None).await;
    assert_eq!(st, StatusCode::CONFLICT);

    // Download now: a wrong passphrase on upload-restore is refused.
    let (_, dl) = call(&app, Method::POST, "/backups/download", auth, Some(json!({"passphrase":"another long passphrase"}))).await;
    let (st, _) = call(
        &app,
        Method::POST,
        "/backups/restore",
        auth,
        Some(json!({"file":dl["data"],"passphrase":"wrong wrong wrong","verify_only":true})),
    )
    .await;
    assert_eq!(st, StatusCode::BAD_REQUEST);
    let (st, _) = call(
        &app,
        Method::POST,
        "/backups/restore",
        auth,
        Some(json!({"file":dl["data"],"passphrase":"another long passphrase","verify_only":true})),
    )
    .await;
    assert_eq!(st, StatusCode::OK);

    // Secrets never come back in the listing.
    let (_, list) = call(&app, Method::GET, "/backups/plans", auth, None).await;
    assert!(!list.to_string().contains("a long backup passphrase"));
    let _ = std::fs::remove_dir_all(dir);
}

#[tokio::test]
async fn webhook_integration_receives_signed_events() {
    use std::sync::{Arc as A, Mutex};
    let got: A<Mutex<Vec<(String, String)>>> = Default::default();
    let g2 = got.clone();
    let recv = axum::Router::new().route(
        "/hook",
        axum::routing::post(move |headers: axum::http::HeaderMap, body: String| {
            let g = g2.clone();
            async move {
                let sig = headers.get("x-opendirectory-signature").map(|v| v.to_str().unwrap().to_string()).unwrap_or_default();
                g.lock().unwrap().push((sig, body));
                "ok"
            }
        }),
    );
    let l = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = l.local_addr().unwrap().port();
    tokio::spawn(async move { axum::serve(l, recv).await.unwrap() });

    let state = AppState {
        db: Db::open_in_memory().unwrap(),
        sealer: Sealer::from_key([1u8; 32]),
        info: Arc::new(ServerInfo {
            version: "test",
            endpoint_url: "http://test".into(),
            tls_fingerprint: None,
            data_dir: "mem".into(),
            embedded: false,
        }),
        login_failures: Default::default(),
        hub: Default::default(),
        services: Default::default(),
        replication: Default::default(),
        gateway: Default::default(),
        vuln: Default::default(),
        backups: Default::default(),
        access: Default::default(),
    };
    super::integrations::spawn_dispatcher(state.clone());
    let app = super::router(state).layer(MockConnectInfo(SocketAddr::from(([10, 0, 0, 5], 5555))));
    let tok = setup(&app).await;
    let auth = Some(tok.as_str());
    let (st, x) = call(&app, Method::POST, "/integrations", auth, Some(json!({"name":"SIEM","connector":{"type":"webhook","url":format!("http://127.0.0.1:{port}/hook"),"secret":"s3cret","events":["user."]}}))).await;
    assert_eq!(st, StatusCode::CREATED, "{x}");
    assert!(!x.to_string().contains("s3cret"));
    let id = x["id"].as_str().unwrap();
    let (_, t) = call(&app, Method::POST, &format!("/integrations/{id}/test"), auth, None).await;
    assert_eq!(t["ok"], true, "{t}");

    // A matching event is delivered; a non-matching one isn't.
    call(&app, Method::POST, "/users", auth, Some(json!({"username":"zoe","display_name":"Zoe","password":"password-123456"}))).await;
    call(&app, Method::POST, "/groups", auth, Some(json!({"name":"Ignored"}))).await;
    for _ in 0..50 {
        if got.lock().unwrap().len() >= 2 {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
    }
    tokio::time::sleep(std::time::Duration::from_millis(200)).await;
    let got = got.lock().unwrap();
    assert_eq!(got.len(), 2, "{got:?}");
    assert!(got[1].1.contains("user.create") && got[1].0.starts_with("sha256="));
}

#[tokio::test]
async fn recycle_bin_restores_users_with_password_and_groups() {
    let app = app();
    let tok = setup(&app).await;
    let auth = Some(tok.as_str());
    let (_, u) =
        call(&app, Method::POST, "/users", auth, Some(json!({"username":"carol","display_name":"Carol","password":"password-123456"})))
            .await;
    let uid = u["id"].as_str().unwrap().to_string();
    let (_, g) = call(&app, Method::POST, "/groups", auth, Some(json!({"name":"Finance","member_ids":[uid]}))).await;
    let gid = g["id"].as_str().unwrap().to_string();

    assert_eq!(call(&app, Method::DELETE, &format!("/users/{uid}"), auth, None).await.0, StatusCode::NO_CONTENT);
    assert_eq!(call(&app, Method::DELETE, &format!("/groups/{gid}"), auth, None).await.0, StatusCode::NO_CONTENT);
    let (_, bin) = call(&app, Method::GET, "/recycle-bin", auth, None).await;
    assert_eq!(bin.as_array().unwrap().len(), 2);

    // Restore the group first, then the user: membership comes back.
    let gid_entry = bin.as_array().unwrap().iter().find(|e| e["kind"] == "group").unwrap()["id"].as_str().unwrap().to_string();
    let uid_entry = bin.as_array().unwrap().iter().find(|e| e["kind"] == "user").unwrap()["id"].as_str().unwrap().to_string();
    let (st, r) = call(&app, Method::POST, &format!("/recycle-bin/{gid_entry}/restore"), auth, None).await;
    assert_eq!(st, StatusCode::OK, "{r}");
    let (st, r) = call(&app, Method::POST, &format!("/recycle-bin/{uid_entry}/restore"), auth, None).await;
    assert_eq!(st, StatusCode::OK, "{r}");
    let (_, back) = call(&app, Method::GET, &format!("/users/{uid}"), auth, None).await;
    assert!(back["group_ids"].as_array().unwrap().iter().any(|x| x == &json!(gid)));
    assert!(back["password_set_at"].is_string(), "password kept: {back}");
    let (_, bin) = call(&app, Method::GET, "/recycle-bin", auth, None).await;
    assert!(bin.as_array().unwrap().is_empty());
}

#[tokio::test]
async fn password_policies_psos_history_and_self_service() {
    let app = app();
    let tok = setup(&app).await;
    let auth = Some(tok.as_str());
    let (st, _) = call(
        &app,
        Method::PUT,
        "/password-policy",
        auth,
        Some(json!({"min_length":10,"history":2,"lockout_threshold":3,"lockout_minutes":5})),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    let (st, _) =
        call(&app, Method::POST, "/users", auth, Some(json!({"username":"dave","display_name":"Dave","password":"short123"}))).await;
    assert_eq!(st, StatusCode::BAD_REQUEST, "domain min length 10");
    let (_, u) =
        call(&app, Method::POST, "/users", auth, Some(json!({"username":"dave","display_name":"Dave","password":"long-enough-1"}))).await;
    let uid = u["id"].as_str().unwrap().to_string();

    // A stricter PSO for a group wins for its members.
    let (_, g) = call(&app, Method::POST, "/groups", auth, Some(json!({"name":"Privileged","member_ids":[uid]}))).await;
    let (st, pso) = call(
        &app,
        Method::POST,
        "/password-policies",
        auth,
        Some(json!({"name":"Admins PSO","precedence":1,"group_ids":[g["id"]],"rules":{"min_length":16,"complexity":true,"history":3}})),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED, "{pso}");
    let (_, r) = call(&app, Method::GET, &format!("/users/{uid}/resultant-password-policy"), auth, None).await;
    assert_eq!(r["source"], "Admins PSO");
    let (st, _) = call(&app, Method::POST, &format!("/users/{uid}/password"), auth, Some(json!({"password":"onlylowercaseletters"}))).await;
    assert_eq!(st, StatusCode::BAD_REQUEST, "complexity");

    // Self-service change with the current password; history blocks reuse.
    let (st, v) = call(
        &app,
        Method::POST,
        "/auth/change-password",
        None,
        Some(json!({"username":"dave","current_password":"long-enough-1","new_password":"Brand-New-Passw0rd"})),
    )
    .await;
    assert_eq!(st, StatusCode::OK, "{v}");
    let (st, _) = call(
        &app,
        Method::POST,
        "/auth/change-password",
        None,
        Some(json!({"username":"dave","current_password":"Brand-New-Passw0rd","new_password":"long-enough-1"})),
    )
    .await;
    assert_eq!(st, StatusCode::BAD_REQUEST, "reuse refused");

    // Help-desk reset code works once.
    let (_, code) = call(&app, Method::POST, &format!("/users/{uid}/reset-code"), auth, None).await;
    let c = code["code"].as_str().unwrap();
    let (st, _) = call(
        &app,
        Method::POST,
        "/auth/change-password",
        None,
        Some(json!({"username":"dave","reset_code":c,"new_password":"Another-Passw0rd-2"})),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    let (st, _) = call(
        &app,
        Method::POST,
        "/auth/change-password",
        None,
        Some(json!({"username":"dave","reset_code":c,"new_password":"Third-Passw0rd-333"})),
    )
    .await;
    assert_eq!(st, StatusCode::UNAUTHORIZED, "code used up");

    // Wrong current passwords lock the account (threshold 3 from the domain policy; dave's PSO has default lockout 5).
    for _ in 0..5 {
        call(
            &app,
            Method::POST,
            "/auth/change-password",
            None,
            Some(json!({"username":"dave","current_password":"nope","new_password":"Whatever-Passw0rd-1"})),
        )
        .await;
    }
    let (st, _) = call(
        &app,
        Method::POST,
        "/auth/change-password",
        None,
        Some(json!({"username":"dave","current_password":"Another-Passw0rd-2","new_password":"Whatever-Passw0rd-1"})),
    )
    .await;
    assert_eq!(st, StatusCode::TOO_MANY_REQUESTS);
}

#[tokio::test]
async fn laps_escrow_read_and_rotate() {
    let app = app();
    let tok = setup(&app).await;
    let auth = Some(tok.as_str());
    let (eid, ep_auth) = enroll(&app, auth, "linux", "srv-01", None).await;
    let (st, _) = call(&app, Method::POST, "/policies", auth, Some(json!({"name":"LAPS","targets":{"all_endpoints":true},"settings":[{"kind":"local_admin_password","account":"root","length":20,"rotate_days":30}]}))).await;
    assert_eq!(st, StatusCode::BAD_REQUEST, "built-in names refused");
    let (st, _) = call(&app, Method::POST, "/policies", auth, Some(json!({"name":"LAPS","targets":{"all_endpoints":true},"settings":[{"kind":"local_admin_password","account":"odadmin","length":20,"rotate_days":30}]}))).await;
    assert_eq!(st, StatusCode::CREATED);
    let (_, ci) =
        call(&app, Method::POST, "/agent/checkin", Some(&ep_auth), Some(json!({"agent_version":"0.5.0","inventory":null,"compliance":[]})))
            .await;
    assert!(ci["settings"].as_array().unwrap().iter().any(|s| s["kind"] == "local_admin_password"));
    assert_eq!(ci["laps_rotate"], false);

    let (st, _) = call(&app, Method::GET, &format!("/endpoints/{eid}/laps"), auth, None).await;
    assert_eq!(st, StatusCode::NOT_FOUND, "nothing escrowed yet");
    call(&app, Method::POST, "/agent/laps", Some(&ep_auth), Some(json!({"account":"odadmin","password":"First-Random-Pw-123"}))).await;
    call(&app, Method::POST, "/agent/laps", Some(&ep_auth), Some(json!({"account":"odadmin","password":"Second-Random-Pw-456"}))).await;
    let (st, v) = call(&app, Method::GET, &format!("/endpoints/{eid}/laps"), auth, None).await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(v["password"], "Second-Random-Pw-456");
    assert_eq!(v["previous_password"], "First-Random-Pw-123");

    call(&app, Method::POST, &format!("/endpoints/{eid}/laps/rotate"), auth, None).await;
    let (_, ci) =
        call(&app, Method::POST, "/agent/checkin", Some(&ep_auth), Some(json!({"agent_version":"0.5.0","inventory":null,"compliance":[]})))
            .await;
    assert_eq!(ci["laps_rotate"], true);
    let (_, audit) = call(&app, Method::GET, "/audit?limit=50", auth, None).await;
    assert!(audit.to_string().contains("laps.read"));
}

#[tokio::test]
async fn certificate_authority_issues_verifiable_certs() {
    let app = app();
    let tok = setup(&app).await;
    let auth = Some(tok.as_str());
    let (st, _) = call(&app, Method::POST, "/ca/issue", auth, Some(json!({"common_name":"x.corp.contoso.com"}))).await;
    assert_eq!(st, StatusCode::BAD_REQUEST, "no CA yet");
    let (st, ca) = call(&app, Method::POST, "/ca", auth, Some(json!({}))).await;
    assert_eq!(st, StatusCode::CREATED, "{ca}");
    assert!(ca["root_pem"].as_str().unwrap().contains("BEGIN CERTIFICATE"));
    let (st, r) =
        call(&app, Method::POST, "/ca/issue", auth, Some(json!({"common_name":"intranet.corp.contoso.com","sans":["10.0.0.9"]}))).await;
    assert_eq!(st, StatusCode::CREATED, "{r}");
    assert!(r["private_key_pem"].as_str().unwrap().contains("PRIVATE KEY"));

    // Verify the chain with OpenSSL when it's installed.
    if std::process::Command::new("openssl").arg("version").output().is_ok() {
        let dir = std::env::temp_dir().join(format!("od-ca-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("root.pem"), ca["root_pem"].as_str().unwrap()).unwrap();
        std::fs::write(dir.join("leaf.pem"), r["certificate"]["cert_pem"].as_str().unwrap()).unwrap();
        let out = std::process::Command::new("openssl")
            .args(["verify", "-CAfile"])
            .arg(dir.join("root.pem"))
            .arg(dir.join("leaf.pem"))
            .output()
            .unwrap();
        assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
        let _ = std::fs::remove_dir_all(dir);
    }
    let id = r["certificate"]["id"].as_str().unwrap();
    let (st, _) = call(&app, Method::POST, &format!("/ca/certificates/{id}/revoke"), auth, None).await;
    assert_eq!(st, StatusCode::NO_CONTENT);
    let resp = app.clone().oneshot(Request::builder().uri("/api/v1/ca/crl.pem").body(Body::empty()).unwrap()).await.unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let body = resp.into_body().collect().await.unwrap().to_bytes();
    assert!(String::from_utf8_lossy(&body).contains("BEGIN X509 CRL"));
}

#[tokio::test]
async fn machine_certificate_auto_enrollment() {
    let app = app();
    let tok = setup(&app).await;
    let auth = Some(tok.as_str());
    let (_, ep_auth) = enroll(&app, auth, "linux", "web-01", None).await;
    let key = rcgen::KeyPair::generate().unwrap();
    let mut p = rcgen::CertificateParams::new(vec!["evil.example.com".to_string()]).unwrap();
    p.distinguished_name.push(rcgen::DnType::CommonName, "evil.example.com");
    let csr = p.serialize_request(&key).unwrap().pem().unwrap();
    call(&app, Method::POST, "/ca", auth, Some(json!({}))).await;
    let (st, _) = call(&app, Method::POST, "/agent/certificate", Some(&ep_auth), Some(json!({ "csr_pem": csr }))).await;
    assert_eq!(st, StatusCode::FORBIDDEN, "needs the GPO setting");
    let (st, _) = call(
        &app,
        Method::POST,
        "/policies",
        auth,
        Some(json!({"name":"Certs","targets":{"all_endpoints":true},"settings":[{"kind":"certificate_auto_enrollment","renew_days":30}]})),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);
    let (st, r) = call(&app, Method::POST, "/agent/certificate", Some(&ep_auth), Some(json!({ "csr_pem": csr }))).await;
    assert_eq!(st, StatusCode::OK, "{r}");
    let pem = r["cert_pem"].as_str().unwrap();
    let parsed = rcgen::CertificateParams::from_ca_cert_pem(pem).unwrap();
    let subject = format!("{:?} {:?}", parsed.distinguished_name, parsed.subject_alt_names);
    assert!(subject.contains("web-01"), "{subject}");
    assert!(!subject.contains("evil"), "names come from the directory, not the CSR");
    let (_, ca) = call(&app, Method::GET, "/ca", auth, None).await;
    assert_eq!(ca["issued"][0]["kind"], "machine");
}

#[tokio::test]
async fn mobile_inventory_and_apple_profiles() {
    let app = app();
    let tok = setup(&app).await;
    let auth = Some(tok.as_str());
    let (st, _) = call(&app, Method::POST, "/mobile-devices", auth, Some(json!([{"name":"Bad","platform":"ios","imei":"123"}]))).await;
    assert_eq!(st, StatusCode::BAD_REQUEST, "IMEI has 15 digits");
    let (st, d) = call(
        &app,
        Method::POST,
        "/mobile-devices",
        auth,
        Some(json!([{"name":"Dan's iPhone","platform":"ios","serial":"F2LXK0ABCD","imei":"35 391805 123456 7","ip":"10.0.20.77"}])),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED, "{d}");
    let id = d[0]["id"].as_str().unwrap();
    let mut dev = d[0].clone();
    dev["status"] = json!("lost");
    let (st, _) = call(&app, Method::PUT, &format!("/mobile-devices/{id}"), auth, Some(dev)).await;
    assert_eq!(st, StatusCode::OK);
    let (_, all) = call(&app, Method::GET, "/mobile-devices", auth, None).await;
    assert_eq!(all[0]["status"], "lost");
    assert_eq!(all[0]["imei"], "353918051234567");

    call(&app, Method::POST, "/ca", auth, Some(json!({}))).await;
    let (st, p) = call(&app, Method::POST, "/mobile-profiles/apple", auth, Some(json!({"name":"Staff phones","passcode":{"min_length":6},"wifi":[{"ssid":"Corp <Wi-Fi>","password":"pw&1"}],"trust_ca":true,"restrictions":{"allow_camera":false}}))).await;
    assert_eq!(st, StatusCode::OK, "{p}");
    let xml = p["content"].as_str().unwrap();
    assert!(xml.contains("com.apple.wifi.managed") && xml.contains("Corp &lt;Wi-Fi&gt;") && xml.contains("pw&amp;1"));
    assert!(xml.contains("com.apple.security.root") && xml.contains("<key>allowCamera</key><false/>"));
    assert_eq!(p["file_name"], "Staff-phones.mobileconfig");
    // Well-formed XML (when xmllint is installed).
    if let Ok(mut c) = std::process::Command::new("xmllint")
        .args(["--noout", "-"])
        .stdin(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .spawn()
    {
        use std::io::Write;
        c.stdin.take().unwrap().write_all(xml.as_bytes()).unwrap();
        let out = c.wait_with_output().unwrap();
        assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
    }
}

/// Reads users and groups from a Samba sam.ldb, with each user's NT hash.
const SAMBA_DUMP: &str = r#"
import json, sys, base64
from samba.samdb import SamDB
from samba.auth import system_session
from samba.param import LoadParm
import ldb
lp = LoadParm(); lp.load(sys.argv[2])
db = SamDB(url=sys.argv[1], session_info=system_session(), lp=lp)
def v(e, a):
    x = e.get(a)
    if x is None or len(x) == 0: return ""
    x = x[0]
    return x.decode() if isinstance(x, bytes) else str(x)
out = {"users": {}, "groups": {}}
for e in db.search(db.domain_dn(), scope=ldb.SCOPE_SUBTREE, expression="(objectClass=user)", attrs=["sAMAccountName", "userAccountControl", "info", "unicodePwd", "memberOf"]):
    pw = e.get("unicodePwd")
    out["users"][v(e, "sAMAccountName").lower()] = {
        "disabled": bool(int(v(e, "userAccountControl") or 0) & 2),
        "info": v(e, "info"),
        "nt": pw[0].hex() if pw is not None and len(pw) else "",
    }
for e in db.search(db.domain_dn(), scope=ldb.SCOPE_SUBTREE, expression="(objectClass=group)", attrs=["sAMAccountName", "member"]):
    members = []
    for m in (e.get("member") or []):
        r = db.search(ldb.Dn(db, m.decode() if isinstance(m, bytes) else str(m)), scope=ldb.SCOPE_BASE, attrs=["sAMAccountName"])
        members.append(v(r[0], "sAMAccountName").lower())
    out["groups"][v(e, "sAMAccountName")] = sorted(members)
print(json.dumps(out))
"#;

/// User lifecycle against a throwaway Samba domain in a temp folder: no root,
/// no samba service, no ports. Skipped when Samba's AD packages are missing
/// (samba-ad-provision and samba-dsdb-modules).
#[tokio::test]
async fn samba_dc_sync_user_lifecycle() {
    if !std::path::Path::new("/usr/share/samba/setup/ad-schema").exists()
        || !std::process::Command::new("samba-tool").arg("--version").output().map(|o| o.status.success()).unwrap_or(false)
    {
        eprintln!("skipping: Samba AD packages aren't installed");
        return;
    }
    let dir = std::env::temp_dir().join(format!("od-samba-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&dir).unwrap();
    let out = std::process::Command::new("samba-tool")
        .args([
            "domain",
            "provision",
            "--server-role=dc",
            "--use-rfc2307",
            "--dns-backend=NONE",
            "--realm=CORP.CONTOSO.COM",
            "--domain=CORP",
        ])
        .arg("--adminpass=Adm1n-pass-123456")
        .arg(format!("--targetdir={}", dir.display()))
        .output()
        .unwrap();
    // Without root, provisioning stops at the last step (setting ACLs on
    // SYSVOL), after the directory database is complete. That's all this
    // test needs.
    let err = String::from_utf8_lossy(&out.stderr);
    let sysvol_only = err.contains("Unable to chown") || err.contains("posix ACLs");
    if !out.status.success() && !(sysvol_only && dir.join("private/sam.ldb").exists()) {
        if err.contains("samba-ad-provision") || err.contains("LDB_MODULES_PATH") {
            eprintln!("skipping: Samba AD packages are incomplete: {}", err.lines().last().unwrap_or(""));
            return;
        }
        panic!("provision failed: {err}");
    }
    let sam = dir.join("private/sam.ldb").display().to_string();
    let conf = dir.join("etc/smb.conf").display().to_string();
    let dump = || {
        let o = std::process::Command::new("python3").args(["-c", SAMBA_DUMP, &sam, &conf]).output().unwrap();
        assert!(o.status.success(), "{}", String::from_utf8_lossy(&o.stderr));
        serde_json::from_slice::<Value>(&o.stdout).unwrap()
    };
    let nt = |pw: &str| hex::encode(crate::netsvc::radius::nt_hash(pw));

    let st = state();
    let app = app_with(st.clone());
    let tok = setup(&app).await;
    let auth = Some(tok.as_str());

    // Create a user and a group, then sync.
    let (_, alice) = call(
        &app,
        Method::POST,
        "/users",
        auth,
        Some(json!({"username":"alice","display_name":"Alice Smith","password":"Alice-first-pass-1"})),
    )
    .await;
    let alice_id = alice["id"].as_str().unwrap().to_string();
    let (_, bob) =
        call(&app, Method::POST, "/users", auth, Some(json!({"username":"bob","display_name":"Bob Jones","password":"Bob-first-pass-12"})))
            .await;
    let (_, g) = call(&app, Method::POST, "/groups", auth, Some(json!({"name":"Finance","member_ids":[alice["id"], bob["id"]]}))).await;
    let gid = g["id"].as_str().unwrap().to_string();
    let msg = super::samba::sync_with(&st, &sam, Some(&conf)).await;
    assert!(!msg.contains("error") && !msg.contains("failed"), "{msg}");
    let d = dump();
    assert_eq!(d["users"]["alice"]["info"], "OpenDirectory", "{d}");
    assert_eq!(d["users"]["alice"]["disabled"], false);
    assert_eq!(d["users"]["alice"]["nt"], nt("Alice-first-pass-1"), "password synced");
    assert_eq!(d["users"]["bob"]["nt"], nt("Bob-first-pass-12"));
    assert_eq!(d["groups"]["Finance"], json!(["alice", "bob"]));

    // Change a password.
    let (s, _) =
        call(&app, Method::POST, &format!("/users/{alice_id}/password"), auth, Some(json!({"password":"Alice-second-pass-2"}))).await;
    assert_eq!(s, StatusCode::NO_CONTENT);
    let msg = super::samba::sync_with(&st, &sam, Some(&conf)).await;
    assert!(msg.contains("1 password(s) synced"), "only the changed password is pushed: {msg}");
    assert_eq!(dump()["users"]["alice"]["nt"], nt("Alice-second-pass-2"));

    // Group membership: remove bob.
    call(&app, Method::PUT, &format!("/groups/{gid}/members"), auth, Some(json!({"ids":[alice_id]}))).await;
    // Disable bob.
    call(&app, Method::PATCH, &format!("/users/{}", bob["id"].as_str().unwrap()), auth, Some(json!({"enabled": false}))).await;
    super::samba::sync_with(&st, &sam, Some(&conf)).await;
    let d = dump();
    assert_eq!(d["groups"]["Finance"], json!(["alice"]));
    assert_eq!(d["users"]["bob"]["disabled"], true);

    // Delete alice: disabled in Samba (she stays restorable from the Recycle Bin).
    let (s, _) = call(&app, Method::DELETE, &format!("/users/{alice_id}"), auth, None).await;
    assert_eq!(s, StatusCode::NO_CONTENT);
    super::samba::sync_with(&st, &sam, Some(&conf)).await;
    let d = dump();
    assert_eq!(d["users"]["alice"]["disabled"], true, "{d}");
    // Accounts created in Samba itself are left alone.
    assert_eq!(d["users"]["administrator"]["disabled"], false);
    assert_eq!(d["users"]["administrator"]["info"], "");
    let _ = std::fs::remove_dir_all(dir);
}

#[tokio::test]
async fn older_agents_only_get_settings_and_jobs_they_understand() {
    let app = app();
    let tok = setup(&app).await;
    let auth = Some(tok.as_str());
    let (eid, ep_auth) = enroll(&app, auth, "linux", "old-01", None).await;
    let (st, _) = call(
        &app,
        Method::POST,
        "/policies",
        auth,
        Some(json!({"name":"Mixed","targets":{"all_endpoints":true},"settings":[
            {"kind":"firewall","enabled":true},
            {"kind":"local_admin_password","account":"odadmin","length":20,"rotate_days":30},
            {"kind":"certificate_auto_enrollment","renew_days":30}
        ]})),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);
    let (st, _) = call(&app, Method::POST, &format!("/endpoints/{eid}/jobs"), auth, Some(json!({"type":"scan_updates"}))).await;
    assert_eq!(st, StatusCode::CREATED);
    let ci = |v: &'static str| json!({"agent_version": v, "inventory": null, "compliance": []});
    let (_, r) = call(&app, Method::POST, "/agent/checkin", Some(&ep_auth), Some(ci("0.4.0"))).await;
    let kinds: Vec<&str> = r["settings"].as_array().unwrap().iter().map(|s| s["kind"].as_str().unwrap()).collect();
    assert!(kinds.contains(&"firewall"), "{kinds:?}");
    assert!(!kinds.contains(&"local_admin_password") && !kinds.contains(&"certificate_auto_enrollment"), "{kinds:?}");
    assert_eq!(r["jobs"].as_array().unwrap().len(), 0, "scan_updates needs 0.5.0");
    let (_, jobs) = call(&app, Method::GET, &format!("/endpoints/{eid}/jobs"), auth, None).await;
    assert!(jobs.to_string().contains("too old"), "{jobs}");
    let (_, r) = call(&app, Method::POST, "/agent/checkin", Some(&ep_auth), Some(ci("0.7.0"))).await;
    assert!(r["settings"].to_string().contains("certificate_auto_enrollment"));
    let (st, _) = call(&app, Method::POST, &format!("/endpoints/{eid}/jobs"), auth, Some(json!({"type":"nonsense"}))).await;
    assert_eq!(st, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn end_user_settings_targeting_and_help_desk() {
    let app = app();
    let tok = setup(&app).await;
    let auth = Some(tok.as_str());
    let (lin, lin_auth) = enroll(&app, auth, "linux", "desk-01", None).await;
    let (phone, phone_auth) = enroll(&app, auth, "android", "pixel-01", None).await;
    let (_, other_auth) = enroll(&app, auth, "linux", "desk-02", None).await;
    // Help desk for Android only; remote shell off for one endpoint only.
    let (st, _) = call(
        &app,
        Method::POST,
        "/policies",
        auth,
        Some(json!({"name":"Phones","targets":{"all_endpoints":true,"os_families":["android"]},"settings":[
            {"kind":"help_desk","enabled":true,"contact":"x100"},
            {"kind":"consent_notice","title":"Managed","text":"IT manages this phone.","require_acknowledgement":true}
        ]})),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);
    let (st, _) = call(
        &app,
        Method::POST,
        "/policies",
        auth,
        Some(json!({"name":"No shell","targets":{"all_endpoints":false,"ou_ids":[],"endpoint_ids":[lin]},"settings":[
            {"kind":"remote_tools","remote_shell":false,"remote_desktop":true},
            {"kind":"remote_session_consent","mode":"ask","unattended_access":false}
        ]})),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);
    let ci = |v: &str, since: i64| json!({"agent_version": v, "inventory": null, "compliance": [], "chat_since": since});
    // Only the new settings (setup also adds a baseline GPO for everyone).
    let kinds = |r: &Value| -> Vec<String> {
        let new = ["help_desk", "consent_notice", "remote_tools", "remote_session_consent"];
        r["settings"]
            .as_array()
            .unwrap()
            .iter()
            .map(|s| s["kind"].as_str().unwrap().to_string())
            .filter(|k| new.contains(&k.as_str()))
            .collect()
    };

    let (_, r) = call(&app, Method::POST, "/agent/checkin", Some(&phone_auth), Some(ci("0.13.0", 0))).await;
    assert_eq!(kinds(&r), vec!["help_desk", "consent_notice"], "{r}");
    let (_, r) = call(&app, Method::POST, "/agent/checkin", Some(&lin_auth), Some(ci("0.13.0", 0))).await;
    assert_eq!(kinds(&r), vec!["remote_tools", "remote_session_consent"], "{r}");
    // A 0.12 agent doesn't get the new settings.
    let (_, r) = call(&app, Method::POST, "/agent/checkin", Some(&lin_auth), Some(ci("0.12.0", 0))).await;
    assert!(kinds(&r).is_empty(), "{r}");
    let (_, r) = call(&app, Method::POST, "/agent/checkin", Some(&other_auth), Some(ci("0.13.0", 0))).await;
    assert!(kinds(&r).is_empty(), "{r}");

    // The Android app is served by the server, no sign-in needed.
    let resp = app
        .clone()
        .oneshot(axum::http::Request::get("/api/v1/agent/downloads/android-agent.apk").body(axum::body::Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let apk = http_body_util::BodyExt::collect(resp.into_body()).await.unwrap().to_bytes();
    assert!(apk.starts_with(b"PK"), "an APK is a zip file");

    // Remote shell is refused for the endpoint where it's off; desktop isn't.
    let (st, v) = call(&app, Method::POST, &format!("/endpoints/{lin}/shell"), auth, Some(json!({"cols":80,"rows":24}))).await;
    assert_eq!(st, StatusCode::FORBIDDEN, "{v}");
    let (st, _) =
        call(&app, Method::POST, &format!("/endpoints/{lin}/shell"), auth, Some(json!({"cols":80,"rows":24,"tunnel_port":3389}))).await;
    assert_eq!(st, StatusCode::OK);

    // Help desk: only where it's on.
    let (st, _) = call(&app, Method::POST, "/agent/chat", Some(&lin_auth), Some(json!({"text":"help"}))).await;
    assert_eq!(st, StatusCode::FORBIDDEN);
    let (st, m) =
        call(&app, Method::POST, "/agent/chat", Some(&phone_auth), Some(json!({"text":"My email is broken","author":"sam"}))).await;
    assert_eq!(st, StatusCode::OK, "{m}");
    let (_, threads) = call(&app, Method::GET, "/helpdesk", auth, None).await;
    assert_eq!(threads[0]["unread"], 1);
    assert_eq!(threads[0]["hostname"], "pixel-01");
    let (st, _) = call(&app, Method::POST, &format!("/endpoints/{phone}/chat"), auth, Some(json!({"text":"Restart Outlook"}))).await;
    assert_eq!(st, StatusCode::OK);
    let (_, msgs) = call(&app, Method::GET, &format!("/endpoints/{phone}/chat"), auth, None).await;
    assert_eq!(msgs.as_array().unwrap().len(), 2);
    let (_, threads) = call(&app, Method::GET, "/helpdesk", auth, None).await;
    assert_eq!(threads[0]["unread"], 0);
    let first = m["id"].as_i64().unwrap();
    let (_, r) = call(&app, Method::POST, "/agent/checkin", Some(&phone_auth), Some(ci("0.13.0", first))).await;
    assert_eq!(r["chat"].as_array().unwrap().len(), 1, "{r}");
    assert_eq!(r["chat"][0]["from_it"], true);

    // Each conversation is a ticket per person, with a status.
    let (_, t) = call(&app, Method::GET, "/helpdesk", auth, None).await;
    assert_eq!(t[0]["status"], "pending", "{t}");
    assert_eq!(t[0]["requester"], "sam");
    let sam_ticket = t[0]["id"].as_i64().unwrap();
    call(&app, Method::POST, "/agent/chat", Some(&phone_auth), Some(json!({"text":"Still broken","author":"sam"}))).await;
    call(&app, Method::POST, "/agent/chat", Some(&phone_auth), Some(json!({"text":"Printer is jammed","author":"alex"}))).await;
    let (_, t) = call(&app, Method::GET, "/helpdesk", auth, None).await;
    assert_eq!(t.as_array().unwrap().len(), 2, "{t}");
    let by = |who: &str| t.as_array().unwrap().iter().find(|x| x["requester"] == who).cloned().unwrap();
    assert_eq!(by("sam")["status"], "open");
    assert_eq!(by("alex")["status"], "new");
    let (_, msgs) = call(&app, Method::GET, &format!("/helpdesk/tickets/{sam_ticket}/messages"), auth, None).await;
    assert_eq!(msgs.as_array().unwrap().len(), 3, "{msgs}");
    // A technician resolves it; the user's next message opens a new ticket.
    let (st, _) = call(&app, Method::PATCH, &format!("/helpdesk/tickets/{sam_ticket}"), auth, Some(json!({"status":"resolved"}))).await;
    assert_eq!(st, StatusCode::OK);
    let (st, _) = call(&app, Method::PATCH, &format!("/helpdesk/tickets/{sam_ticket}"), auth, Some(json!({"status":"done"}))).await;
    assert_eq!(st, StatusCode::BAD_REQUEST);
    call(&app, Method::POST, "/agent/chat", Some(&phone_auth), Some(json!({"text":"New problem","author":"sam"}))).await;
    // The device's user can end their own chat.
    let (st, r) = call(&app, Method::POST, "/agent/chat/close", Some(&phone_auth), Some(json!({"author":"alex"}))).await;
    assert_eq!((st, r["resolved"].as_i64()), (StatusCode::OK, Some(1)), "{r}");
    let (_, t) = call(&app, Method::GET, "/helpdesk", auth, None).await;
    let statuses: Vec<(String, String)> =
        t.as_array().unwrap().iter().map(|x| (x["requester"].as_str().unwrap().into(), x["status"].as_str().unwrap().into())).collect();
    assert_eq!(statuses.len(), 3, "{t}");
    assert!(statuses.contains(&("alex".into(), "resolved".into())), "{statuses:?}");
    assert_eq!(statuses.iter().filter(|(w, s)| w == "sam" && s == "new").count(), 1, "{statuses:?}");
    // The idle timeout is configurable.
    let (st, _) = call(&app, Method::PUT, "/helpdesk/settings", auth, Some(json!({"idle_minutes": 1}))).await;
    assert_eq!(st, StatusCode::BAD_REQUEST);
    let (st, v) = call(&app, Method::PUT, "/helpdesk/settings", auth, Some(json!({"idle_minutes": 30}))).await;
    assert_eq!((st, v["idle_minutes"].as_i64()), (StatusCode::OK, Some(30)));

    // Message-the-user jobs need a 0.13 agent and are validated.
    let (st, _) =
        call(&app, Method::POST, &format!("/endpoints/{lin}/jobs"), auth, Some(json!({"type":"notify_user","title":"","message":"x"})))
            .await;
    assert_eq!(st, StatusCode::BAD_REQUEST);
    let (st, _) = call(
        &app,
        Method::POST,
        &format!("/endpoints/{lin}/jobs"),
        auth,
        Some(json!({"type":"notify_user","title":"Reboot","message":"At 6 PM"})),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);
    let (_, r) = call(&app, Method::POST, "/agent/checkin", Some(&lin_auth), Some(ci("0.13.0", 0))).await;
    assert_eq!(r["jobs"][0]["kind"]["type"], "notify_user", "{r}");
}

#[tokio::test]
async fn enrollment_downloads_the_agent_from_this_server() {
    let dir = std::env::temp_dir().join(format!("od-enroll-dl-{}", uuid::Uuid::new_v4()));
    let mut st = state();
    st.info = Arc::new(ServerInfo { data_dir: dir.to_string_lossy().into(), ..(*st.info).clone() });
    let app = app_with(st);
    let bearer = setup(&app).await;
    let auth = Some(bearer.as_str());

    // An admin uploads the build (as on a network without internet access).
    let build: Vec<u8> = (0..200 * 1024).map(|i| (i % 251) as u8).collect();
    let req = Request::builder()
        .method(Method::POST)
        .uri("/api/v1/agent-updates/upload/linux-x64")
        .header("authorization", bearer.as_str())
        .body(Body::from(build.clone()))
        .unwrap();
    let resp = app.clone().oneshot(req).await.unwrap();
    assert_eq!(resp.status(), StatusCode::CREATED);

    let (_, t) = call(&app, Method::POST, "/enrollment-tokens", auth, Some(json!({"description":"Lab","max_uses":1}))).await;
    let code = t["token"].as_str().unwrap();

    let get = |path: String| {
        let app = app.clone();
        async move {
            let resp = app.oneshot(Request::builder().uri(path).body(Body::empty()).unwrap()).await.unwrap();
            let status = resp.status();
            (status, resp.into_body().collect().await.unwrap().to_bytes())
        }
    };
    let (st, _) = get("/api/v1/agent/downloads/linux-x64?token=WRONG-TOKEN".into()).await;
    assert_eq!(st, StatusCode::FORBIDDEN);
    let (st, _) = get(format!("/api/v1/agent/downloads/beos-x64?token={code}")).await;
    assert_eq!(st, StatusCode::NOT_FOUND);
    let (st, body) = get(format!("/api/v1/agent/downloads/linux-x64?token={code}")).await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(body.as_ref(), build.as_slice());

    // Downloading doesn't use up the single-use token; enrolling does.
    let (_, toks) = call(&app, Method::GET, "/enrollment-tokens", auth, None).await;
    assert_eq!(toks[0]["uses"], 0);
    let _ = std::fs::remove_dir_all(dir);
}

#[tokio::test]
async fn enrollment_files_carry_the_server_token_and_agent() {
    let dir = std::env::temp_dir().join(format!("od-enroll-files-{}", uuid::Uuid::new_v4()));
    let mut st = state();
    st.info =
        Arc::new(ServerInfo { data_dir: dir.to_string_lossy().into(), tls_fingerprint: Some("sha256:abc".into()), ..(*st.info).clone() });
    let app = app_with(st);
    let bearer = setup(&app).await;
    let auth = Some(bearer.as_str());
    let build: Vec<u8> = (0..150 * 1024).map(|i| (i % 7) as u8).collect();
    for p in ["linux-x64", "windows-x64"] {
        let req = Request::builder()
            .method(Method::POST)
            .uri(format!("/api/v1/agent-updates/upload/{p}"))
            .header("authorization", bearer.as_str())
            .body(Body::from(build.clone()))
            .unwrap();
        assert_eq!(app.clone().oneshot(req).await.unwrap().status(), StatusCode::CREATED);
    }
    let (_, t) = call(&app, Method::POST, "/enrollment-tokens", auth, Some(json!({"description":"Front desk"}))).await;
    let code = t["token"].as_str().unwrap();
    let path = format!("/enrollment-tokens/{code}/file");
    use base64::Engine;
    let b64 = base64::engine::general_purpose::STANDARD;

    let (st, r) = call(&app, Method::POST, &path, auth, Some(json!({"platform": "linux"}))).await;
    assert_eq!(st, StatusCode::OK, "{r}");
    assert_eq!(r["file_name"], "opendirectory-enroll-front-desk-linux.sh");
    let sh = String::from_utf8(b64.decode(r["data"].as_str().unwrap()).unwrap()).unwrap();
    assert!(sh.contains("--server 'http://test' --token '") && sh.contains(code) && sh.contains("--fingerprint 'sha256:abc'"));
    let payload: String = sh.split("__OD_PAYLOAD_x64__\n").nth(1).unwrap().split("__OD_PAYLOAD_END__").next().unwrap().lines().collect();
    assert_eq!(b64.decode(payload).unwrap(), build);

    let (st, r) = call(&app, Method::POST, &path, auth, Some(json!({"platform": "windows"}))).await;
    assert_eq!(st, StatusCode::OK, "{r}");
    let zip = b64.decode(r["data"].as_str().unwrap()).unwrap();
    assert_eq!(&zip[..4], b"PK\x03\x04");
    assert!(zip.windows(b"Install OpenDirectory Agent.cmd".len()).any(|w| w == b"Install OpenDirectory Agent.cmd"));

    let (st, r) = call(&app, Method::POST, &path, auth, Some(json!({"platform": "conf"}))).await;
    assert_eq!(st, StatusCode::OK);
    let conf = String::from_utf8(b64.decode(r["data"].as_str().unwrap()).unwrap()).unwrap();
    assert!(conf.contains("SERVER=http://test\n") && conf.contains(&format!("TOKEN={code}\n")) && conf.contains("FINGERPRINT=sha256:abc"));

    let (st, _) = call(&app, Method::POST, "/enrollment-tokens/NOPE-NOPE/file", auth, Some(json!({"platform":"linux"}))).await;
    assert_eq!(st, StatusCode::BAD_REQUEST);
    let (st, _) = call(&app, Method::POST, &format!("/enrollment-tokens/{code}/file"), None, Some(json!({"platform":"linux"}))).await;
    assert_eq!(st, StatusCode::UNAUTHORIZED);
    let _ = std::fs::remove_dir_all(dir);
}

async fn login_as(app: &Router, user: &str, pw: &str) -> (StatusCode, Value) {
    call(app, Method::POST, "/auth/login", None, Some(json!({"username": user, "password": pw}))).await
}

#[tokio::test]
async fn delegated_operator_sees_only_their_scope() {
    let app = app();
    let tok = setup(&app).await;
    let auth = Some(tok.as_str());
    let (_, gaming) = call(&app, Method::POST, "/ous", auth, Some(json!({"name":"Gaming"}))).await;
    let (_, lan) = call(&app, Method::POST, "/ous", auth, Some(json!({"name":"LAN party"}))).await;
    let (_, child) = call(&app, Method::POST, "/ous", auth, Some(json!({"name":"Rigs","parent_id": gaming["id"]}))).await;
    let (_, office) = call(&app, Method::POST, "/ous", auth, Some(json!({"name":"Office"}))).await;
    let (rig, _) = enroll(&app, auth, "windows", "RIG-01", child["id"].as_str()).await;
    let (lanpc, _) = enroll(&app, auth, "linux", "LAN-01", lan["id"].as_str()).await;
    let (desk, _) = enroll(&app, auth, "windows", "DESK-01", office["id"].as_str()).await;
    let (_, alex) = call(&app, Method::POST, "/users", auth, Some(json!({"username":"alex","password":"password-123456"}))).await;
    let (_, kid) =
        call(&app, Method::POST, "/users", auth, Some(json!({"username":"kid","password":"password-123456","ou_id": gaming["id"]}))).await;
    let (_, boss) = call(&app, Method::POST, "/users", auth, Some(json!({"username":"boss","password":"password-123456"}))).await;

    // No delegation yet: alex can't use the console at all.
    let (st, _) = login_as(&app, "alex", "password-123456").await;
    assert_eq!(st, StatusCode::FORBIDDEN);

    // Expiry in the past is rejected; Domain Admins can't be trustees.
    let (st, _) = call(
        &app,
        Method::POST,
        "/delegations",
        auth,
        Some(json!({
        "name":"x","trustee_kind":"user","trustee_id": alex["id"],
        "scope":[{"kind":"ou","id": gaming["id"]}],"permissions":["view_endpoints"],
        "expires_at":"2001-01-01T00:00:00Z"})),
    )
    .await;
    assert_eq!(st, StatusCode::BAD_REQUEST);

    let (st, d) = call(
        &app,
        Method::POST,
        "/delegations",
        auth,
        Some(json!({
        "name":"Gaming PCs","trustee_kind":"user","trustee_id": alex["id"],
        "scope":[{"kind":"ou","id": gaming["id"], "include_children": true}, {"kind":"endpoint","id": lanpc}],
        "permissions":["view_endpoints","remote_desktop","view_users","reset_passwords"]})),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED, "{d}");

    let (st, v) = login_as(&app, "alex", "password-123456").await;
    assert_eq!(st, StatusCode::OK, "{v}");
    let at = format!("Bearer {}", v["token"].as_str().unwrap());
    let op = Some(at.as_str());

    let (_, me) = call(&app, Method::GET, "/auth/me", op, None).await;
    assert_eq!(me["domain_admin"], false);
    assert!(me["permissions"].as_array().unwrap().contains(&json!("remote_desktop")));

    // Endpoints: the child OU (inherited) and the single endpoint, nothing else.
    let (st, eps) = call(&app, Method::GET, "/endpoints", op, None).await;
    assert_eq!(st, StatusCode::OK);
    let mut names: Vec<&str> = eps.as_array().unwrap().iter().map(|e| e["hostname"].as_str().unwrap()).collect();
    names.sort();
    assert_eq!(names, ["LAN-01", "RIG-01"]);
    let (st, _) = call(&app, Method::GET, &format!("/endpoints/{desk}"), op, None).await;
    assert_eq!(st, StatusCode::NOT_FOUND, "out of scope looks missing");
    let (st, _) = call(&app, Method::GET, &format!("/endpoints/{rig}"), op, None).await;
    assert_eq!(st, StatusCode::OK);

    // Permissions within scope.
    let (st, _) = call(&app, Method::POST, &format!("/endpoints/{rig}/jobs"), op, Some(json!({"type":"restart_agent"}))).await;
    assert_eq!(st, StatusCode::FORBIDDEN, "no endpoint_actions");
    let (st, _) = call(&app, Method::POST, &format!("/endpoints/{rig}/shell"), op, Some(json!({}))).await;
    assert_eq!(st, StatusCode::FORBIDDEN, "no remote_shell");
    let (st, v) = call(&app, Method::POST, &format!("/endpoints/{rig}/shell"), op, Some(json!({"tunnel_port": 3389}))).await;
    assert_eq!(st, StatusCode::OK, "{v}");
    let (st, _) = call(&app, Method::POST, &format!("/endpoints/{rig}/shell"), op, Some(json!({"tunnel_port": 22}))).await;
    assert_eq!(st, StatusCode::FORBIDDEN, "only desktop ports");
    let (st, _) = call(&app, Method::POST, &format!("/endpoints/{desk}/shell"), op, Some(json!({"tunnel_port": 3389}))).await;
    assert_eq!(st, StatusCode::NOT_FOUND);
    let (st, _) = call(&app, Method::GET, &format!("/endpoints/{rig}/laps"), op, None).await;
    assert_eq!(st, StatusCode::FORBIDDEN);

    // Directory: only scoped OUs and users; never Domain Admins.
    let (_, ous) = call(&app, Method::GET, "/ous", op, None).await;
    let mut ou_names: Vec<&str> = ous.as_array().unwrap().iter().map(|o| o["name"].as_str().unwrap()).collect();
    ou_names.sort();
    assert_eq!(ou_names, ["Gaming", "Rigs"]);
    let (_, users) = call(&app, Method::GET, "/users", op, None).await;
    let unames: Vec<&str> = users.as_array().unwrap().iter().map(|u| u["username"].as_str().unwrap()).collect();
    assert_eq!(unames, ["kid"]);
    let (st, _) = call(
        &app,
        Method::POST,
        &format!("/users/{}/password", kid["id"].as_str().unwrap()),
        op,
        Some(json!({"password":"another-pass-1"})),
    )
    .await;
    assert_eq!(st, StatusCode::NO_CONTENT);
    let (st, _) = call(
        &app,
        Method::POST,
        &format!("/users/{}/password", boss["id"].as_str().unwrap()),
        op,
        Some(json!({"password":"another-pass-1"})),
    )
    .await;
    assert_eq!(st, StatusCode::NOT_FOUND);
    // An account in scope that has Admin Center access of its own is off
    // limits, or alex could sign in as it. A Domain Admin still can.
    let kid_pw = format!("/users/{}/password", kid["id"].as_str().unwrap());
    let (st, kd) = call(
        &app,
        Method::POST,
        "/delegations",
        auth,
        Some(json!({"name":"Office","trustee_kind":"user","trustee_id": kid["id"],
        "scope":[{"kind":"ou","id": office["id"]}],"permissions":["run_scripts"]})),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED, "{kd}");
    let (st, _) = call(&app, Method::POST, &kid_pw, op, Some(json!({"password":"taken-over-pass-1"}))).await;
    assert_eq!(st, StatusCode::FORBIDDEN);
    let (st, _) = login_as(&app, "kid", "taken-over-pass-1").await;
    assert_eq!(st, StatusCode::UNAUTHORIZED);
    let (st, _) = call(&app, Method::POST, &kid_pw, auth, Some(json!({"password":"another-pass-2"}))).await;
    assert_eq!(st, StatusCode::NO_CONTENT);
    let (_, groups) = call(&app, Method::GET, "/groups", op, None).await;
    assert_eq!(groups.as_array().unwrap().len(), 0);

    // Everything else stays Domain Admins only.
    for path in ["/policies", "/audit", "/delegations", "/overview", "/enrollment-tokens", "/backups/plans"] {
        let (st, _) = call(&app, Method::GET, path, op, None).await;
        assert_eq!(st, StatusCode::FORBIDDEN, "{path}");
    }
    let (st, _) = call(&app, Method::POST, "/users", op, Some(json!({"username":"evil","password":"password-123456"}))).await;
    assert_eq!(st, StatusCode::FORBIDDEN);

    // Turning the delegation off ends access on the next request.
    let id = d["id"].as_str().unwrap();
    let mut body = d.clone();
    body["enabled"] = json!(false);
    let (st, _) = call(&app, Method::PUT, &format!("/delegations/{id}"), auth, Some(body)).await;
    assert_eq!(st, StatusCode::OK);
    let (st, _) = call(&app, Method::GET, "/endpoints", op, None).await;
    assert_eq!(st, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn totp_two_factor_sign_in_and_policy() {
    let app = app();
    let tok = setup(&app).await;
    let auth = Some(tok.as_str());

    let (st, setup) = call(&app, Method::POST, "/auth/mfa/setup", auth, None).await;
    assert_eq!(st, StatusCode::OK);
    assert!(setup["otpauth_uri"].as_str().unwrap().starts_with("otpauth://totp/"));
    let secret = decode_b32(setup["secret"].as_str().unwrap());
    let code = |off: i64| {
        use hmac::Mac;
        let step = ((chrono::Utc::now().timestamp() / 30) + off) as u64;
        let mut m = hmac::Hmac::<sha1::Sha1>::new_from_slice(&secret).unwrap();
        m.update(&step.to_be_bytes());
        let h = m.finalize().into_bytes();
        let o = (h[19] & 15) as usize;
        format!("{:06}", u32::from_be_bytes([h[o] & 0x7f, h[o + 1], h[o + 2], h[o + 3]]) % 1_000_000)
    };
    let (st, _) = call(&app, Method::POST, "/auth/mfa/enable", auth, Some(json!({"code":"000000"}))).await;
    assert_eq!(st, StatusCode::BAD_REQUEST);
    // Kept, because `code` moves on with the clock.
    let enrolled = code(-1);
    let (st, v) = call(&app, Method::POST, "/auth/mfa/enable", auth, Some(json!({"code": enrolled}))).await;
    assert_eq!(st, StatusCode::OK, "{v}");

    // Password alone isn't enough now.
    let (st, v) = login_as(&app, "dan", "s3cure-pass!").await;
    assert_eq!(st, StatusCode::UNAUTHORIZED);
    assert_eq!(v["code"], "mfa_required");
    // The code used for enrollment can't be replayed.
    let (st, _) =
        call(&app, Method::POST, "/auth/login", None, Some(json!({"username":"dan","password":"s3cure-pass!","otp": enrolled}))).await;
    assert_eq!(st, StatusCode::UNAUTHORIZED);
    let (st, v) =
        call(&app, Method::POST, "/auth/login", None, Some(json!({"username":"dan","password":"s3cure-pass!","otp": code(0)}))).await;
    assert_eq!(st, StatusCode::OK, "{v}");

    // A signed-in session alone can't replace the authenticator.
    for body in [None, Some(json!({"password":"s3cure-pass!","code":"000000"})), Some(json!({"password":"nope","code": code(1)}))] {
        let (st, _) = call(&app, Method::POST, "/auth/mfa/setup", auth, body).await;
        assert_eq!(st, StatusCode::BAD_REQUEST);
    }
    let (st, _) = call(&app, Method::POST, "/auth/mfa/enable", auth, Some(json!({"code": code(1)}))).await;
    assert_eq!(st, StatusCode::BAD_REQUEST, "nothing pending");
    // With the password and a current code it can.
    let (st, v) = call(&app, Method::POST, "/auth/mfa/setup", auth, Some(json!({"password":"s3cure-pass!","code": code(1)}))).await;
    assert_eq!(st, StatusCode::OK, "{v}");

    // Require MFA for delegated operators: they're held at enrollment.
    let (st, _) = call(&app, Method::PUT, "/mfa-policy", auth, Some(json!({"require":"delegated"}))).await;
    assert_eq!(st, StatusCode::OK);
    let (_, ou) = call(&app, Method::POST, "/ous", auth, Some(json!({"name":"Lab"}))).await;
    let (_, sam) = call(&app, Method::POST, "/users", auth, Some(json!({"username":"sam","password":"password-123456"}))).await;
    call(
        &app,
        Method::POST,
        "/delegations",
        auth,
        Some(json!({"name":"Lab","trustee_kind":"user","trustee_id": sam["id"],
        "scope":[{"kind":"ou","id": ou["id"]}],"permissions":["view_endpoints"]})),
    )
    .await;
    let (_, v) = login_as(&app, "sam", "password-123456").await;
    let st_tok = format!("Bearer {}", v["token"].as_str().unwrap());
    let (st, v) = call(&app, Method::GET, "/endpoints", Some(&st_tok), None).await;
    assert_eq!(st, StatusCode::FORBIDDEN);
    assert_eq!(v["code"], "mfa_enrollment_required");
    let (_, me) = call(&app, Method::GET, "/auth/me", Some(&st_tok), None).await;
    assert_eq!(me["mfa_enrollment_required"], true);
}

#[tokio::test]
async fn must_change_password_is_enforced_at_sign_in() {
    let app = app();
    let tok = setup(&app).await;
    let auth = Some(tok.as_str());
    let (_, me) = call(&app, Method::GET, "/auth/me", auth, None).await;
    let path = format!("/users/{}/password", me["user"]["id"].as_str().unwrap());
    let (st, _) = call(&app, Method::POST, &path, auth, Some(json!({"password":"temporary-pass-1","must_change_password":true}))).await;
    assert_eq!(st, StatusCode::NO_CONTENT);

    let (st, v) = login_as(&app, "dan", "temporary-pass-1").await;
    assert_eq!(st, StatusCode::FORBIDDEN, "{v}");
    // Even the only Domain Admin can get back in on their own.
    let change = json!({"username":"dan","current_password":"temporary-pass-1","new_password":"my-own-password-1"});
    let (st, v) = call(&app, Method::POST, "/auth/change-password", None, Some(change)).await;
    assert_eq!(st, StatusCode::OK, "{v}");
    let (st, v) = login_as(&app, "dan", "my-own-password-1").await;
    assert_eq!(st, StatusCode::OK, "{v}");
}

fn decode_b32(s: &str) -> Vec<u8> {
    let (mut out, mut buf, mut bits) = (vec![], 0u32, 0u32);
    for c in s.bytes() {
        let v = b"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".iter().position(|x| *x == c).unwrap() as u32;
        buf = (buf << 5) | v;
        bits += 5;
        if bits >= 8 {
            bits -= 8;
            out.push((buf >> bits) as u8);
        }
    }
    out
}

#[path = "manage_tests.rs"]
mod manage_tests;

#[path = "iam_tests.rs"]
mod iam_tests;

#[tokio::test]
async fn unenroll_tamper_and_offline_alerts() {
    let state = state();
    let app = app_with(state.clone());
    let admin = setup(&app).await;
    let checkin = json!({"agent_version":"0.20.0","inventory":null,"compliance":[]});

    // Tamper events reach the audit log, at once or with a check-in.
    let (id, ep) = enroll(&app, Some(&admin), "linux", "ws-tamper", None).await;
    let (st, _) = call(
        &app,
        Method::POST,
        "/agent/tamper",
        Some(&ep),
        Some(json!([{"kind":"service_stopped","detail":"systemctl stop","at":chrono::Utc::now()}])),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    let mut c = checkin.clone();
    c["tamper"] = json!([{"kind":"service_modified","detail":"unit edited","at":chrono::Utc::now()}]);
    c["protection"] = json!({"mode":"service","uninstall_blocked":false});
    let (st, r) = call(&app, Method::POST, "/agent/checkin", Some(&ep), Some(c)).await;
    assert_eq!(st, StatusCode::OK, "{r}");
    assert_eq!(r["protection"]["require_unenroll_code"], false);
    let (_, audit) = call(&app, Method::GET, "/audit?q=endpoint.tamper", Some(&admin), None).await;
    let text = audit.to_string();
    assert!(text.contains("Agent service stopped") && text.contains("Agent service definition changed"), "{text}");
    let (_, e) = call(&app, Method::GET, &format!("/endpoints/{id}"), Some(&admin), None).await;
    assert!(e["last_tamper_at"].is_string(), "{e}");
    assert_eq!(e["protection"]["mode"], "service");

    // Without the code policy, leaving management is reported and the credential revoked.
    let (st, _) =
        call(&app, Method::POST, "/agent/unenroll", Some(&ep), Some(json!({"reason":"Leave management in the app","initiator":"alex"})))
            .await;
    assert_eq!(st, StatusCode::OK);
    let (st, _) = call(&app, Method::POST, "/agent/checkin", Some(&ep), Some(checkin.clone())).await;
    assert_eq!(st, StatusCode::UNAUTHORIZED);
    let (_, e) = call(&app, Method::GET, &format!("/endpoints/{id}"), Some(&admin), None).await;
    assert!(e["unenrolled_at"].is_string());
    assert!(e["unenroll_reason"].as_str().unwrap().contains("by alex"), "{e}");
    let (_, audit) = call(&app, Method::GET, "/audit?q=endpoint.unenroll", Some(&admin), None).await;
    assert!(audit.to_string().contains("ws-tamper"));

    // With the policy on, a code is required; the agent gets its hash.
    let mut p =
        json!({"alerts_enabled":true,"offline_hours_desktop":24,"offline_hours_mobile":4,"stale_days":14,"require_unenroll_code":true});
    let (st, v) = call(&app, Method::PUT, "/settings/endpoint-protection", Some(&admin), Some(p.clone())).await;
    assert_eq!(st, StatusCode::OK, "{v}");
    let (id2, ep2) = enroll(&app, Some(&admin), "android", "phone-1", None).await;
    let (st, v) = call(&app, Method::POST, "/agent/unenroll", Some(&ep2), Some(json!({"reason":"x"}))).await;
    assert_eq!(st, StatusCode::FORBIDDEN, "{v}");
    let (st, code) = call(&app, Method::POST, &format!("/endpoints/{id2}/unenroll-code"), Some(&admin), None).await;
    assert_eq!(st, StatusCode::OK, "{code}");
    let code = code["code"].as_str().unwrap().to_string();
    let (_, r) = call(&app, Method::POST, "/agent/checkin", Some(&ep2), Some(checkin.clone())).await;
    let hash = r["protection"]["unenroll_code_hash"].as_str().unwrap();
    assert!(od_core::protection::code_matches(&id2, &code, hash));
    let (st, _) = call(&app, Method::POST, "/agent/unenroll", Some(&ep2), Some(json!({"code":"WRONG-CODE-0000"}))).await;
    assert_eq!(st, StatusCode::FORBIDDEN);
    let (st, _) = call(&app, Method::POST, "/agent/unenroll", Some(&ep2), Some(json!({"code": code.to_lowercase()}))).await;
    assert_eq!(st, StatusCode::OK);
    let (_, audit) = call(&app, Method::GET, "/audit?q=unenroll", Some(&admin), None).await;
    let text = audit.to_string();
    assert!(text.contains("endpoint.unenroll_code") && text.contains("Unenroll without a valid code blocked"), "{text}");

    // Offline alerting: once per transition, phones sooner than computers.
    p["require_unenroll_code"] = json!(false);
    call(&app, Method::PUT, "/settings/endpoint-protection", Some(&admin), Some(p)).await;
    let (_, ep3) = enroll(&app, Some(&admin), "android", "phone-2", None).await;
    enroll(&app, Some(&admin), "windows", "pc-2", None).await;
    crate::api::protection::check_presence(&state).unwrap();
    let five_h_ago = (chrono::Utc::now() - chrono::Duration::hours(5)).to_rfc3339();
    state.db.execute_for_tests("UPDATE endpoints SET last_seen_at = ?", &five_h_ago);
    crate::api::protection::check_presence(&state).unwrap();
    crate::api::protection::check_presence(&state).unwrap();
    let (_, audit) = call(&app, Method::GET, "/audit?q=endpoint.offline", Some(&admin), None).await;
    assert_eq!(audit.as_array().map(|a| a.len()), Some(1), "{audit}");
    assert!(audit.to_string().contains("phone-2"), "{audit}");
    // Back online: one endpoint.online.
    call(&app, Method::POST, "/agent/checkin", Some(&ep3), Some(checkin.clone())).await;
    crate::api::protection::check_presence(&state).unwrap();
    crate::api::protection::check_presence(&state).unwrap();
    let (_, audit) = call(&app, Method::GET, "/audit?q=endpoint.online", Some(&admin), None).await;
    assert_eq!(audit.as_array().map(|a| a.len()), Some(1), "{audit}");
}

#[path = "vulnerability_tests.rs"]
mod vulnerability_tests;

#[path = "security_tests.rs"]
mod security_tests;

#[path = "access_tests.rs"]
mod access_tests;
