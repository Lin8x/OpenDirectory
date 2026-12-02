//! Use an existing directory: a second server is set up against the first
//! one's LDAP service (which speaks Active Directory's schema), syncs its
//! OUs, users and groups, checks sign-ins against it, and locks synced
//! objects in live mode.

use std::time::Duration;

use od_client::{Client, Method, ServerTarget};
use serde_json::{json, Value};

async fn server(name: &str) -> (od_server::RunningServer, ServerTarget) {
    let dir = std::env::temp_dir().join(format!("od-{name}-{}", uuid::Uuid::new_v4()));
    let server = od_server::start(od_server::ServerConfig {
        data_dir: dir,
        listen: "127.0.0.1:0".parse().unwrap(),
        tls: false,
        local_listen: None,
        public_host: Some("127.0.0.1".into()),
        web_ui: None,
        tls_cert: None,
        web_assets: None,
    })
    .await
    .unwrap();
    let target = ServerTarget { url: format!("http://127.0.0.1:{}", server.listen_addr.port()), fingerprint: None };
    (server, target)
}

async fn login(t: &ServerTarget, user: &str, pw: &str) -> Result<Value, String> {
    Client::new(t).unwrap().post::<Value, Value>("/auth/login", &json!({"username": user, "password": pw})).await.map_err(|e| e.to_string())
}

#[tokio::test]
async fn use_an_existing_directory() {
    // ---- the existing domain
    let (_a, ta) = server("source").await;
    let v: Value = Client::new(&ta)
        .unwrap()
        .post("/setup", &json!({"organization":"Src","domain":"corp.test","admin_username":"srcadmin","admin_display_name":"Source Admin","admin_password":"source-admin-pass-1","baseline":"custom"}))
        .await
        .unwrap();
    let a = Client::new(&ta).unwrap().with_session(v["token"].as_str().unwrap());
    let sales: Value = a.post("/ous", &json!({"name":"Sales","description":"Sales team"})).await.unwrap();
    let east: Value = a.post("/ous", &json!({"name":"East","parent_id":sales["id"]})).await.unwrap();
    let jane: Value = a
        .post("/users", &json!({"username":"jsmith","display_name":"Jane Smith","email":"jane@corp.test","password":"jane-password-123","ou_id":east["id"]}))
        .await
        .unwrap();
    let wiki_a: Value = a.post("/groups", &json!({"name":"Wiki Users","member_ids":[jane["id"]]})).await.unwrap();
    // A computer account in Sales and in Wiki Users.
    let inv = |h: &str| json!({"hostname":h,"os_name":"Windows 11 Pro","os_version":"","os_edition":"","kernel_version":"","arch":"","manufacturer":"","model":"","serial_number":"","cpu_model":"","cpu_cores":1,"memory_bytes":1,"uptime_secs":1,"disks":[],"interfaces":[],"logged_in_users":[],"disk_encrypted":null,"firewall_enabled":null});
    let tok: Value = a.post("/enrollment-tokens", &json!({"ou_id": sales["id"]})).await.unwrap();
    let pc: Value = Client::new(&ta)
        .unwrap()
        .post("/agent/enroll", &json!({"token":tok["token"],"os":"windows","agent_version":"0.13.0","inventory":inv("PC-07")}))
        .await
        .unwrap();
    a.request(Method::PUT, &format!("/groups/{}/endpoints", wiki_a["id"].as_str().unwrap()), Some(&json!({"ids":[pc["endpoint_id"]]})))
        .await
        .unwrap();
    let port = std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
    let st = a
        .request(Method::PUT, "/ldap", Some(&json!({"enabled":true,"listen":format!("127.0.0.1:{port}"),"ldaps_listen":""})))
        .await
        .unwrap();
    assert_eq!(st["running"], true, "{st}");

    // ---- a new server set up against it
    let (_b, tb) = server("target").await;
    let conn = json!({
        "type": "active_directory", "url": format!("ldap://127.0.0.1:{port}"),
        "bind_dn": "srcadmin@corp.test", "password": "source-admin-pass-1", "base_dn": "",
        "mode": "sync", "sync_interval_minutes": 0
    });
    // Find: by address and port, and by name for this computer.
    for input in [format!("127.0.0.1:{port}"), format!("localhost:{port}")] {
        let d: Value = Client::new(&tb).unwrap().post("/setup/directory-discover", &json!({ "domain": input })).await.unwrap();
        assert_eq!(d["ok"], true, "{input}: {d}");
        assert_eq!(d["url"], format!("ldap://127.0.0.1:{port}"), "{d}");
        assert_eq!(d["base_dn"], "DC=corp,DC=test", "{d}");
    }
    let d: Value =
        Client::new(&tb).unwrap().post("/setup/directory-discover", &json!({ "domain": "corp.nothing-here.invalid" })).await.unwrap();
    assert_eq!(d["ok"], false, "{d}");
    let probe: Value = Client::new(&tb).unwrap().post("/setup/directory-test", &conn).await.unwrap();
    // OpenDirectory's LDAP service may not publish a rootDSE naming context; then the base DN is required.
    let conn = if probe["ok"] == true {
        conn
    } else {
        let mut c = conn.clone();
        c["base_dn"] = json!("DC=corp,DC=test");
        let p: Value = Client::new(&tb).unwrap().post("/setup/directory-test", &c).await.unwrap();
        assert_eq!(p["ok"], true, "{p}");
        c
    };
    let v: Value = Client::new(&tb)
        .unwrap()
        .post("/setup", &json!({"organization":"Tgt","domain":"corp.test","admin_username":"localadmin","admin_display_name":"Local Admin","admin_password":"local-admin-pass-1","baseline":"custom","directory":conn}))
        .await
        .unwrap();
    let b = Client::new(&tb).unwrap().with_session(v["token"].as_str().unwrap());

    // The first sync runs in the background.
    let mut integ = Value::Null;
    for _ in 0..50 {
        let list: Value = b.get("/integrations").await.unwrap();
        integ = list[0].clone();
        if !integ["last_ok"].is_null() {
            break;
        }
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
    assert_eq!(integ["last_ok"], true, "{integ}");

    let ous: Value = b.get("/ous").await.unwrap();
    let find =
        |name: &str| ous.as_array().unwrap().iter().find(|o| o["name"] == name).cloned().unwrap_or_else(|| panic!("no OU {name}: {ous}"));
    let root = find("corp.test");
    let b_sales = find("Sales");
    let b_east = find("East");
    assert_eq!(b_sales["parent_id"], root["id"]);
    assert_eq!(b_east["parent_id"], b_sales["id"]);

    let users: Value = b.get("/users").await.unwrap();
    let bj = users.as_array().unwrap().iter().find(|u| u["username"] == "jsmith").cloned().expect("jsmith synced");
    assert_eq!(bj["ou_id"], b_east["id"]);
    assert_eq!(bj["email"], "jane@corp.test");
    let groups: Value = b.get("/groups").await.unwrap();
    let wiki = groups.as_array().unwrap().iter().find(|g| g["name"] == "Wiki Users").cloned().expect("group synced");
    assert!(wiki["member_ids"].as_array().unwrap().contains(&bj["id"]));

    // The computer account is pre-staged; an agent with that name lands in its OU and groups.
    let links: Value = b.get("/directory/links").await.unwrap();
    assert!(
        links.as_array().unwrap().iter().any(|l| l["kind"] == "computer" && l["local_id"].is_null() && l["data"]["name"] == "PC-07"),
        "{links}"
    );
    let tok: Value = b.post("/enrollment-tokens", &json!({})).await.unwrap();
    let pc_b: Value = Client::new(&tb)
        .unwrap()
        .post("/agent/enroll", &json!({"token":tok["token"],"os":"windows","agent_version":"0.13.0","inventory":inv("pc-07")}))
        .await
        .unwrap();
    let ep: Value = b.get(&format!("/endpoints/{}", pc_b["endpoint_id"].as_str().unwrap())).await.unwrap();
    assert_eq!(ep["ou_id"], b_sales["id"], "{ep}");
    let wiki_b: Value = b.get(&format!("/groups/{}", wiki["id"].as_str().unwrap())).await.unwrap();
    assert!(wiki_b["endpoint_ids"].as_array().unwrap().contains(&pc_b["endpoint_id"]), "{wiki_b}");

    // The source's Domain Admin is a Domain Admin here and signs in with its own password.
    let sa = login(&tb, "srcadmin", "source-admin-pass-1").await;
    assert!(sa.is_ok(), "{sa:?}");
    assert!(login(&tb, "srcadmin", "wrong-password-1").await.is_err());
    // Jane's password is checked against the source: right password, but no Admin Center access.
    let jl = login(&tb, "CORP\\jsmith", "jane-password-123").await.unwrap_err();
    assert!(jl.contains("no Admin Center access"), "{jl}");
    // Her password belongs to the source directory.
    let ch = Client::new(&tb)
        .unwrap()
        .post::<Value, Value>(
            "/auth/change-password",
            &json!({"username":"jsmith","current_password":"jane-password-123","new_password":"another-pass-456"}),
        )
        .await
        .unwrap_err()
        .to_string();
    assert!(ch.contains("belongs to"), "{ch}");

    // Live mode: synced objects are read-only, local ones aren't.
    let mut c = integ["connector"].clone();
    c["mode"] = json!("live");
    let id = integ["id"].as_str().unwrap();
    let _: Value = b
        .request(Method::PUT, &format!("/integrations/{id}"), Some(&json!({"name": integ["name"], "connector": c, "enabled": true})))
        .await
        .unwrap();
    let e = b
        .request(Method::PATCH, &format!("/users/{}", bj["id"].as_str().unwrap()), Some(&json!({"title":"Boss"})))
        .await
        .unwrap_err()
        .to_string();
    assert!(e.contains("read-only"), "{e}");
    let local: Value = b.post("/groups", &json!({"name":"Local Group","member_ids":[bj["id"]]})).await.unwrap();
    assert_eq!(local["member_ids"].as_array().unwrap().len(), 1);

    // Live browse reads the source directly.
    let br: Value = b.get(&format!("/integrations/{id}/browse")).await.unwrap();
    assert!(br["items"].as_array().unwrap().iter().any(|n| n["name"] == "Sales" && n["kind"] == "ou"), "{br}");
    let links: Value = b.get("/directory/links").await.unwrap();
    assert!(links.as_array().unwrap().iter().any(|l| l["local_id"] == bj["id"] && l["mode"] == "live"));

    // Deleted at the source: disabled here, and the local group keeps its own members.
    a.request(Method::DELETE, &format!("/users/{}", jane["id"].as_str().unwrap()), None).await.unwrap_or(Value::Null);
    let r: Value = b.post(&format!("/integrations/{id}/import"), &json!({})).await.unwrap();
    assert!(r.is_object(), "{r}");
    let u: Value = b.get(&format!("/users/{}", bj["id"].as_str().unwrap())).await.unwrap();
    assert_eq!(u["enabled"], false, "{u}");
    let lg: Value = b.get(&format!("/groups/{}", local["id"].as_str().unwrap())).await.unwrap();
    assert_eq!(lg["member_ids"].as_array().unwrap().len(), 1);
}

#[tokio::test]
async fn migrate_from_active_directory() {
    let (_a, ta) = server("msrc").await;
    let v: Value = Client::new(&ta)
        .unwrap()
        .post("/setup", &json!({"organization":"Src","domain":"corp.test","admin_username":"srcadmin","admin_display_name":"Source Admin","admin_password":"source-admin-pass-1","baseline":"custom"}))
        .await
        .unwrap();
    let a = Client::new(&ta).unwrap().with_session(v["token"].as_str().unwrap());
    for (u, n) in [("jsmith", "Jane Smith"), ("bjones", "Bob Jones")] {
        let _: Value = a.post("/users", &json!({"username":u,"display_name":n,"password":format!("{u}-password-123")})).await.unwrap();
    }
    let port = std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
    a.request(Method::PUT, "/ldap", Some(&json!({"enabled":true,"listen":format!("127.0.0.1:{port}"),"ldaps_listen":""}))).await.unwrap();

    let (_b, tb) = server("mtgt").await;
    let conn = json!({
        "type": "active_directory", "url": format!("ldap://127.0.0.1:{port}"),
        "bind_dn": "srcadmin@corp.test", "password": "source-admin-pass-1", "base_dn": "DC=corp,DC=test", "mode": "migrate"
    });
    let v: Value = Client::new(&tb)
        .unwrap()
        .post("/setup", &json!({"organization":"Tgt","domain":"corp.test","admin_username":"localadmin","admin_display_name":"Local Admin","admin_password":"local-admin-pass-1","baseline":"custom","directory":conn,"directory_name":"Migration"}))
        .await
        .unwrap();
    let b = Client::new(&tb).unwrap().with_session(v["token"].as_str().unwrap());
    let mut id = String::new();
    for _ in 0..50 {
        let list: Value = b.get("/integrations").await.unwrap();
        if !list[0]["last_ok"].is_null() {
            assert_eq!(list[0]["last_ok"], true, "{list}");
            id = list[0]["id"].as_str().unwrap().to_string();
            break;
        }
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
    let m: Value = b.get(&format!("/integrations/{id}/migration")).await.unwrap();
    assert_eq!(m["passwords_captured"], 0, "{m}");
    // Jane signs in once: her password is captured.
    let _ = login(&tb, "jsmith", "jsmith-password-123").await;
    let m: Value = b.get(&format!("/integrations/{id}/migration")).await.unwrap();
    assert_eq!(m["passwords_captured"], 1, "{m}");
    assert!(m["waiting"].as_array().unwrap().contains(&json!("bjones")), "{m}");

    // Cutover, then turn the source off: Jane still signs in, Bob is disabled.
    let c: Value = b.post(&format!("/integrations/{id}/cutover"), &json!({"disable_waiting": true})).await.unwrap();
    assert_eq!(c["disabled"], 2, "bjones and srcadmin never signed in here: {c}");
    a.request(Method::PUT, "/ldap", Some(&json!({"enabled":false,"listen":format!("127.0.0.1:{port}"),"ldaps_listen":""}))).await.unwrap();
    let e = login(&tb, "jsmith", "jsmith-password-123").await.unwrap_err();
    assert!(e.contains("no Admin Center access"), "{e}");
    let list: Value = b.get("/integrations").await.unwrap();
    assert_eq!(list.as_array().unwrap().len(), 0);
    let links: Value = b.get("/directory/links").await.unwrap();
    assert_eq!(links.as_array().unwrap().len(), 0);
}
