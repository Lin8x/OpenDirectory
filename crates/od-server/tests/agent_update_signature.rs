//! Downloaded agent builds must match a signed release list: a mirror that
//! serves its own build with its own checksums is refused.

use od_client::{Client, ServerTarget};
use serde_json::{json, Value};
use sha2::Digest;

#[tokio::test]
async fn unsigned_mirror_builds_are_refused() {
    let build = vec![7u8; 300_000];
    let sums = format!("{}  opendirectory-agent-linux-x64\n", hex::encode(sha2::Sha256::digest(&build)));
    // A real signature, but of another release's list.
    let sig = include_str!("../../od-core/tests-data/SHA256SUMS.sig");
    let v = od_server::VERSION;
    let mirror = axum::Router::new()
        .route(&format!("/v{v}/SHA256SUMS"), axum::routing::get(move || async move { sums }))
        .route(&format!("/v{v}/SHA256SUMS.sig"), axum::routing::get(move || async move { sig }))
        .route(&format!("/v{v}/opendirectory-agent-linux-x64"), axum::routing::get(move || async move { build }));
    let l = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    // The only test in this binary, so nothing else reads the variable meanwhile.
    std::env::set_var("OD_AGENT_UPDATE_URL", format!("http://{}", l.local_addr().unwrap()));
    tokio::spawn(async move { axum::serve(l, mirror).await });

    let dir = std::env::temp_dir().join(format!("od-upd-sig-{}", uuid::Uuid::new_v4()));
    let server = od_server::start(od_server::ServerConfig {
        data_dir: dir.clone(),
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
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = |p: &std::path::Path| std::fs::metadata(p).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode(&dir), 0o700);
        for f in ["directory.db", "master.key"] {
            assert_eq!(mode(&dir.join(f)), 0o600, "{f}");
        }
    }
    let target = ServerTarget { url: format!("http://127.0.0.1:{}", server.listen_addr.port()), fingerprint: None };
    let v: Value = Client::new(&target)
        .unwrap()
        .post("/setup", &json!({"organization":"T","domain":"corp.test","admin_username":"admin1","admin_display_name":"A","admin_password":"a-long-password-1","baseline":"custom"}))
        .await
        .unwrap();
    let admin = Client::new(&target).unwrap().with_session(v["token"].as_str().unwrap());
    let r: Vec<Value> = admin.post("/agent-updates/fetch", &json!({})).await.unwrap();
    let linux = r.iter().find(|x| x["platform"] == "linux-x64").unwrap();
    assert_eq!(linux["ok"], false, "{linux}");
    assert!(linux["error"].as_str().unwrap().contains("Not signed by the official"), "{linux}");
    let st: Value = admin.get("/agent-updates").await.unwrap();
    assert!(!st["builds"].to_string().contains("\"cached\":true"), "{st}");
    server.shutdown();
    let _ = std::fs::remove_dir_all(dir);
}
