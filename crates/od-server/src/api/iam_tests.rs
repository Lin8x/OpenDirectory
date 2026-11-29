//! IAM policies: migration from delegations, managed policies with scoped
//! attachments, explicit deny, conditions, roles, the simulator, Access
//! Analyzer, and synced Active Directory objects.

use super::*;
use uuid::Uuid;

async fn ok(app: &Router, m: Method, path: &str, auth: Option<&str>, body: Option<Value>) -> Value {
    let (st, v) = call(app, m, path, auth, body).await;
    assert!(st.is_success(), "{path}: {st} {v}");
    v
}

async fn sign_in(app: &Router, user: &str) -> String {
    let (st, v) = login_as(app, user, "password-123456").await;
    assert_eq!(st, StatusCode::OK, "{v}");
    format!("Bearer {}", v["token"].as_str().unwrap())
}

async fn hostnames(app: &Router, auth: Option<&str>) -> Vec<String> {
    let v = ok(app, Method::GET, "/endpoints", auth, None).await;
    let mut n: Vec<String> = v.as_array().unwrap().iter().map(|e| e["hostname"].as_str().unwrap().to_string()).collect();
    n.sort();
    n
}

#[tokio::test]
async fn legacy_delegations_migrate_to_policies() {
    let st = state();
    let app = app_with(st.clone());
    let tok = setup(&app).await;
    let auth = Some(tok.as_str());
    let ou = ok(&app, Method::POST, "/ous", auth, Some(json!({"name":"Gaming"}))).await;
    enroll(&app, auth, "windows", "RIG-01", ou["id"].as_str()).await;
    enroll(&app, auth, "linux", "OTHER-01", None).await;
    let alex = ok(&app, Method::POST, "/users", auth, Some(json!({"username":"alex","password":"password-123456"}))).await;
    let did = Uuid::new_v4();
    // What 0.14 and older stored.
    let legacy = json!([{
        "id": did, "name": "Gaming PCs", "description": "", "trustee_kind": "user", "trustee_id": alex["id"],
        "scope": [{"kind": "ou", "id": ou["id"], "include_children": true}],
        "permissions": ["view_endpoints", "remote_desktop"], "expires_at": null, "enabled": true,
        "created_by": "dan", "created_at": "2026-11-01T00:00:00Z"
    }]);
    st.db.meta_set("delegations", &legacy.to_string()).unwrap();

    let op = sign_in(&app, "alex").await;
    assert_eq!(hostnames(&app, Some(&op)).await, ["RIG-01"]);
    let pols = ok(&app, Method::GET, "/iam/policies", auth, None).await;
    let p = pols.as_array().unwrap().iter().find(|p| p["id"] == json!(did.to_string())).expect("migrated policy");
    assert_eq!(p["document"]["Statement"][0]["Action"], json!(["endpoint:View", "endpoint:RemoteDesktop"]));
    assert_eq!(p["document"]["Statement"][0]["Resource"], json!([format!("odrn:ou/{}/*", ou["id"].as_str().unwrap())]));
    assert_eq!(p["attachments"][0]["principal_id"], alex["id"]);
    assert_eq!(st.db.meta_get("delegations").unwrap().as_deref(), Some("[]"));
    assert!(st.db.meta_get("delegations_migrated").unwrap().is_some(), "original kept");
    // The wizard still shows and edits it.
    let ds = ok(&app, Method::GET, "/delegations", auth, None).await;
    assert_eq!(ds[0]["name"], "Gaming PCs");
    let (_, audit) = call(&app, Method::GET, "/audit", auth, None).await;
    assert!(audit.to_string().contains("iam.migrate"));
}

#[tokio::test]
async fn policies_attachments_deny_roles_and_simulator() {
    let app = app();
    let tok = setup(&app).await;
    let auth = Some(tok.as_str());
    let sales = ok(&app, Method::POST, "/ous", auth, Some(json!({"name":"Sales"}))).await;
    let hr = ok(&app, Method::POST, "/ous", auth, Some(json!({"name":"HR"}))).await;
    let sid = sales["id"].as_str().unwrap();
    let hid = hr["id"].as_str().unwrap();
    let (s1, _) = enroll(&app, auth, "windows", "SALES-01", Some(sid)).await;
    let (s2, _) = enroll(&app, auth, "windows", "SALES-02", Some(sid)).await;
    let (h1, _) = enroll(&app, auth, "linux", "HR-01", Some(hid)).await;
    let bob = ok(&app, Method::POST, "/users", auth, Some(json!({"username":"bob","password":"password-123456"}))).await;
    let bid = bob["id"].as_str().unwrap().to_string();
    let desk = ok(&app, Method::POST, "/groups", auth, Some(json!({"name":"Helpdesk"}))).await;
    ok(&app, Method::PUT, &format!("/groups/{}/members", desk["id"].as_str().unwrap()), auth, Some(json!({"ids":[bid]}))).await;

    // Managed policies are read-only.
    let (st, _) =
        call(&app, Method::PUT, "/iam/policies/od-managed/HelpdeskAccess", auth, Some(json!({"name":"x","document":{"Statement":[]}})))
            .await;
    assert_eq!(st, StatusCode::BAD_REQUEST);
    let m = ok(&app, Method::GET, "/iam/policies/od-managed/HelpdeskAccess", auth, None).await;
    assert_eq!(m["managed"], true);

    // HelpdeskAccess for the Helpdesk group, limited to the Sales OU.
    ok(
        &app,
        Method::POST,
        "/iam/attachments",
        auth,
        Some(json!({
            "policy_id": "od-managed/HelpdeskAccess", "principal_kind": "group", "principal_id": desk["id"],
            "scope": [format!("odrn:ou/{sid}/*")]
        })),
    )
    .await;
    let op = sign_in(&app, "bob").await;
    let opa = Some(op.as_str());
    assert_eq!(hostnames(&app, opa).await, ["SALES-01", "SALES-02"]);
    let (st, _) = call(&app, Method::POST, &format!("/endpoints/{s2}/shell"), opa, Some(json!({"tunnel_port": 3389}))).await;
    assert_eq!(st, StatusCode::OK);

    // Tag SALES-02 as production and deny remote desktop to tagged endpoints.
    ok(&app, Method::PUT, &format!("/iam/tags/endpoint/{s2}"), auth, Some(json!({"env":"prod"}))).await;
    let bad = call(
        &app,
        Method::POST,
        "/iam/policies",
        auth,
        Some(json!({"name":"Bad","document":{"Statement":[{"Effect":"Allow","Action":"endpoint:Fly","Resource":"*"}]}})),
    )
    .await;
    assert_eq!(bad.0, StatusCode::BAD_REQUEST, "{}", bad.1);
    let v = ok(
        &app,
        Method::POST,
        "/iam/policies/validate",
        auth,
        Some(json!({"document":{"Statement":[{"Effect":"Allow","Action":"*","Resource":"*"}]}})),
    )
    .await;
    assert_eq!(v["valid"], true);
    assert!(v["findings"].to_string().contains("every delegable action"));
    let deny = ok(&app, Method::POST, "/iam/policies", auth, Some(json!({
        "name": "NoRemoteDesktopOnProd",
        "document": {"Version": "2026-11-28", "Statement": [{"Sid": "DenyProd", "Effect": "Deny", "Action": "endpoint:RemoteDesktop", "Resource": "odrn:tag/env=prod"}]}
    }))).await;
    ok(&app, Method::POST, "/iam/attachments", auth, Some(json!({"policy_id": deny["id"], "principal_kind": "user", "principal_id": bid})))
        .await;
    let (st, _) = call(&app, Method::POST, &format!("/endpoints/{s2}/shell"), opa, Some(json!({"tunnel_port": 3389}))).await;
    assert_eq!(st, StatusCode::FORBIDDEN, "explicit deny wins");
    let (st, _) = call(&app, Method::POST, &format!("/endpoints/{s1}/shell"), opa, Some(json!({"tunnel_port": 3389}))).await;
    assert_eq!(st, StatusCode::OK);

    // The simulator explains why.
    let sim = ok(
        &app,
        Method::POST,
        "/iam/simulate",
        auth,
        Some(json!({
            "principal_kind": "user", "principal_id": bid, "actions": ["endpoint:RemoteDesktop"],
            "resources": [{"kind":"endpoint","id": s1}, {"kind":"endpoint","id": s2}, {"kind":"endpoint","id": h1}]
        })),
    )
    .await;
    let r = sim["results"].as_array().unwrap();
    assert_eq!(r[0]["decision"], "allowed");
    assert_eq!(r[0]["matched"][0]["policy_name"], "HelpdeskAccess");
    assert_eq!(r[1]["decision"], "explicit_deny");
    assert_eq!(r[1]["matched"][0]["sid"], "DenyProd");
    assert_eq!(r[2]["decision"], "implicit_deny");
    // A draft that would allow HR is evaluated before saving.
    let sim = ok(
        &app,
        Method::POST,
        "/iam/simulate",
        auth,
        Some(json!({
            "principal_kind": "user", "principal_id": bid, "actions": ["endpoint:View"], "resources": [{"kind":"endpoint","id": h1}],
            "policy": {"Statement": [{"Effect":"Allow","Action":"endpoint:View","Resource": format!("odrn:ou/{hid}")}]}
        })),
    )
    .await;
    assert_eq!(sim["results"][0]["decision"], "allowed");

    // Source IP condition: the test client is 10.0.0.5.
    let lan = ok(
        &app,
        Method::POST,
        "/iam/policies",
        auth,
        Some(json!({
            "name": "HrFromOfficeOnly",
            "document": {"Statement": [{"Effect":"Allow","Action":"endpoint:View","Resource": format!("odrn:ou/{hid}/*"),
                "Condition": {"IpAddress": {"od:SourceIp": "192.168.0.0/16"}}}]}
        })),
    )
    .await;
    let att = ok(
        &app,
        Method::POST,
        "/iam/attachments",
        auth,
        Some(json!({"policy_id": lan["id"], "principal_kind": "user", "principal_id": bid})),
    )
    .await;
    assert_eq!(hostnames(&app, opa).await, ["SALES-01", "SALES-02"]);
    ok(&app, Method::DELETE, &format!("/iam/attachments/{}", att["id"].as_str().unwrap()), auth, None).await;

    // A role: bob switches to Tier2, which only covers HR.
    let role = ok(
        &app,
        Method::POST,
        "/iam/roles",
        auth,
        Some(json!({
            "name": "Tier2", "trusted": [{"kind":"user","id": bid}], "max_session_minutes": 30
        })),
    )
    .await;
    ok(&app, Method::POST, "/iam/attachments", auth, Some(json!({
        "policy_id": "od-managed/EndpointOperatorAccess", "principal_kind": "role", "principal_id": role["id"], "scope": [format!("odrn:ou/{hid}/*")]
    }))).await;
    let me = ok(&app, Method::GET, "/auth/me", opa, None).await;
    assert_eq!(me["assumable_roles"][0]["name"], "Tier2");
    assert!(me["assumed_role"].is_null());
    ok(&app, Method::POST, &format!("/iam/roles/{}/assume", role["id"].as_str().unwrap()), opa, None).await;
    assert_eq!(hostnames(&app, opa).await, ["HR-01"], "only the role's policies apply");
    let me = ok(&app, Method::GET, "/auth/me", opa, None).await;
    assert_eq!(me["assumed_role"]["name"], "Tier2");
    ok(&app, Method::POST, "/iam/roles/release", opa, None).await;
    assert_eq!(hostnames(&app, opa).await, ["SALES-01", "SALES-02"]);

    // Access Analyzer and "who has access".
    let a = ok(&app, Method::GET, "/iam/analyzer", auth, None).await;
    assert!(a["findings"].to_string().contains("Not attached"), "{a}");
    let who = ok(&app, Method::GET, &format!("/iam/who-has-access?kind=endpoint&id={s1}"), auth, None).await;
    assert!(who["principals"].to_string().contains("user bob"));

    // Operators can't touch IAM.
    for path in ["/iam/policies", "/iam/roles", "/iam/analyzer"] {
        let (st, _) = call(&app, Method::GET, path, opa, None).await;
        assert_eq!(st, StatusCode::FORBIDDEN, "{path}");
    }
}

/// Synced Active Directory objects are ordinary users and groups here, with a
/// link row. Policies attach to them, AD-group delegations become policies,
/// accounts mapped to Domain Admins aren't bound by policies, and nothing
/// IAM does touches the synced objects or their links.
#[tokio::test]
async fn policies_work_with_synced_active_directory_objects() {
    let st = state();
    let app = app_with(st.clone());
    let tok = setup(&app).await;
    let auth = Some(tok.as_str());
    let ou = ok(&app, Method::POST, "/ous", auth, Some(json!({"name":"Branch"}))).await;
    enroll(&app, auth, "windows", "BRANCH-01", ou["id"].as_str()).await;
    enroll(&app, auth, "windows", "HQ-01", None).await;
    let carol = ok(&app, Method::POST, "/users", auth, Some(json!({"username":"carol","password":"password-123456"}))).await;
    let erin = ok(&app, Method::POST, "/users", auth, Some(json!({"username":"erin","password":"password-123456","role":"admin"}))).await;
    let grp = ok(&app, Method::POST, "/groups", auth, Some(json!({"name":"AD-Helpdesk"}))).await;
    let gid = grp["id"].as_str().unwrap().to_string();
    ok(&app, Method::PUT, &format!("/groups/{gid}/members"), auth, Some(json!({"ids":[carol["id"]]}))).await;
    // Mark them as synced from AD, like ad_sync does.
    for (kind, id, guid) in [("group", gid.clone(), "g-1"), ("user", carol["id"].as_str().unwrap().to_string(), "u-1")] {
        st.db
            .upsert_link(&crate::db::DirLink {
                source: Uuid::nil().to_string(),
                guid: guid.into(),
                kind: kind.into(),
                local_id: Uuid::parse_str(&id).unwrap(),
                dn: format!("CN={guid},DC=corp,DC=example"),
                data: "{}".into(),
                synced_at: chrono::Utc::now(),
            })
            .unwrap();
    }
    let links_before = st.db.list_links(None).unwrap().len();
    let group_before = ok(&app, Method::GET, &format!("/groups/{gid}"), auth, None).await;

    // An AD-group delegation (the wizard) is a policy attached to the synced group.
    let d = ok(
        &app,
        Method::POST,
        "/delegations",
        auth,
        Some(json!({
            "name": "Branch help desk", "trustee_kind": "group", "trustee_id": gid,
            "scope": [{"kind":"ou","id": ou["id"]}], "permissions": ["view_endpoints","remote_desktop"]
        })),
    )
    .await;
    let p = ok(&app, Method::GET, &format!("/iam/policies/{}", d["id"].as_str().unwrap()), auth, None).await;
    assert_eq!(p["attachments"][0]["principal_kind"], "group");
    assert_eq!(p["attachments"][0]["principal_id"], json!(gid));
    let op = sign_in(&app, "carol").await;
    assert_eq!(hostnames(&app, Some(&op)).await, ["BRANCH-01"]);

    // A managed policy and tags on the synced group work too.
    ok(
        &app,
        Method::POST,
        "/iam/attachments",
        auth,
        Some(json!({"policy_id": "od-managed/ReadOnlyAccess", "principal_kind": "group", "principal_id": gid})),
    )
    .await;
    ok(&app, Method::PUT, &format!("/iam/tags/group/{gid}"), auth, Some(json!({"source":"ad"}))).await;
    assert_eq!(hostnames(&app, Some(&op)).await, ["BRANCH-01", "HQ-01"]);

    // Accounts in the AD admin group sync as Domain Admins: policies don't bind them, and can't be attached.
    let erin_id = erin["id"].as_str().unwrap().to_string();
    let (stc, _) = call(
        &app,
        Method::POST,
        "/iam/attachments",
        auth,
        Some(json!({"policy_id": "od-managed/ReadOnlyAccess", "principal_kind": "user", "principal_id": erin_id})),
    )
    .await;
    assert_eq!(stc, StatusCode::BAD_REQUEST);
    let sim = ok(&app, Method::POST, "/iam/simulate", auth, Some(json!({
        "principal_kind": "user", "principal_id": erin_id, "actions": ["endpoint:RemoteShell"], "resources": [{"kind":"user","id": carol["id"]}]
    }))).await;
    assert_eq!(sim["domain_admin"], true);

    // Nothing was written back to the synced objects or their links.
    assert_eq!(st.db.list_links(None).unwrap().len(), links_before);
    let group_after = ok(&app, Method::GET, &format!("/groups/{gid}"), auth, None).await;
    assert_eq!(group_before, group_after);
}
