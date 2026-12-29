//! Agents reach the server through a proxy that ends TLS itself, like
//! Cloudflare Tunnel: enrollment, the device certificate, check-ins and
//! failover all work, and the proxy never sees a secret.

use std::sync::{Arc, Mutex};

use od_client::{Client, Identity, ServerTarget};
use serde_json::{json, Value};
use tokio::io::{AsyncReadExt, AsyncWriteExt};

fn free_port() -> u16 {
    std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port()
}

#[derive(Debug)]
struct AnyCert(Arc<rustls::crypto::CryptoProvider>);
impl rustls::client::danger::ServerCertVerifier for AnyCert {
    fn verify_server_cert(
        &self,
        _: &rustls::pki_types::CertificateDer<'_>,
        _: &[rustls::pki_types::CertificateDer<'_>],
        _: &rustls::pki_types::ServerName<'_>,
        _: &[u8],
        _: rustls::pki_types::UnixTime,
    ) -> Result<rustls::client::danger::ServerCertVerified, rustls::Error> {
        Ok(rustls::client::danger::ServerCertVerified::assertion())
    }
    fn verify_tls12_signature(
        &self,
        m: &[u8],
        c: &rustls::pki_types::CertificateDer<'_>,
        d: &rustls::DigitallySignedStruct,
    ) -> Result<rustls::client::danger::HandshakeSignatureValid, rustls::Error> {
        rustls::crypto::verify_tls12_signature(m, c, d, &self.0.signature_verification_algorithms)
    }
    fn verify_tls13_signature(
        &self,
        m: &[u8],
        c: &rustls::pki_types::CertificateDer<'_>,
        d: &rustls::DigitallySignedStruct,
    ) -> Result<rustls::client::danger::HandshakeSignatureValid, rustls::Error> {
        rustls::crypto::verify_tls13_signature(m, c, d, &self.0.signature_verification_algorithms)
    }
    fn supported_verify_schemes(&self) -> Vec<rustls::SignatureScheme> {
        self.0.signature_verification_algorithms.supported_schemes()
    }
}

/// A proxy that has the traffic in the clear, and keeps a copy of all of it.
async fn tls_ending_proxy(to: u16) -> (u16, Arc<Mutex<Vec<u8>>>) {
    let provider = Arc::new(rustls::crypto::ring::default_provider());
    let cfg = rustls::ClientConfig::builder_with_provider(provider.clone())
        .with_safe_default_protocol_versions()
        .unwrap()
        .dangerous()
        .with_custom_certificate_verifier(Arc::new(AnyCert(provider)))
        .with_no_client_auth();
    let tls = tokio_rustls::TlsConnector::from(Arc::new(cfg));
    let l = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = l.local_addr().unwrap().port();
    let seen = Arc::new(Mutex::new(vec![]));
    let log = seen.clone();
    tokio::spawn(async move {
        while let Ok((down, _)) = l.accept().await {
            let (tls, log) = (tls.clone(), log.clone());
            tokio::spawn(async move {
                let Ok(up) = tokio::net::TcpStream::connect(("127.0.0.1", to)).await else { return };
                let Ok(up) = tls.connect("proxy.test".try_into().unwrap(), up).await else { return };
                let (mut ur, mut uw) = tokio::io::split(up);
                let (mut dr, mut dw) = down.into_split();
                let log2 = log.clone();
                let a = async {
                    let mut b = [0u8; 8192];
                    while let Ok(n @ 1..) = dr.read(&mut b).await {
                        log.lock().unwrap().extend_from_slice(&b[..n]);
                        if uw.write_all(&b[..n]).await.is_err() || uw.flush().await.is_err() {
                            break;
                        }
                    }
                };
                let c = async {
                    let mut b = [0u8; 8192];
                    while let Ok(n @ 1..) = ur.read(&mut b).await {
                        log2.lock().unwrap().extend_from_slice(&b[..n]);
                        if dw.write_all(&b[..n]).await.is_err() {
                            break;
                        }
                    }
                };
                tokio::select! { _ = a => {}, _ = c => {} }
            });
        }
    });
    (port, seen)
}

fn has(hay: &[u8], needle: &str) -> bool {
    hay.windows(needle.len()).any(|w| w == needle.as_bytes())
}

#[tokio::test]
async fn agents_work_through_a_proxy_that_ends_tls() {
    let relay = free_port();
    std::env::set_var("OD_TUNNEL_PORT", relay.to_string());
    let dir = std::env::temp_dir().join(format!("od-tun-{}", uuid::Uuid::new_v4()));
    let server = od_server::start(od_server::ServerConfig {
        data_dir: dir,
        listen: "127.0.0.1:0".parse().unwrap(),
        tls: true,
        local_listen: None,
        public_host: Some("127.0.0.1".into()),
        web_ui: None,
        tls_cert: None,
        web_assets: None,
    })
    .await
    .unwrap();
    let fp = server.info.tls_fingerprint.clone();
    let main_port = server.listen_addr.port();
    let lan = ServerTarget { url: format!("https://127.0.0.1:{main_port}"), fingerprint: fp.clone() };
    let v: Value = Client::new(&lan)
        .unwrap()
        .post("/setup", &json!({"organization":"T","domain":"corp.test","admin_username":"admin1","admin_display_name":"A","admin_password":"a-long-password-1","baseline":"custom"}))
        .await
        .unwrap();
    let admin = Client::new(&lan).unwrap().with_session(v["token"].as_str().unwrap());

    // The tunnel is the only way in; the forwarded port stays closed to others.
    let gw_port = free_port();
    let _: Value = admin.put("/internet-gateway", &json!({"enabled":false,"port":gw_port,"public_url":""})).await.unwrap();
    for bad in ["http://x.test", "https://x.test/path", "https://x.test;reboot", "https://"] {
        assert!(admin.put::<Value, _>("/internet-gateway/ways/tunnel", &json!({"enabled":true,"url":bad})).await.is_err(), "{bad}");
    }
    let g: Value =
        admin.put("/internet-gateway/ways/tunnel", &json!({"enabled":true,"url":"https://od-agents.example.test"})).await.unwrap();
    assert_eq!(g["status"], "Off", "{g}");
    assert!(g["relay_status"].as_str().unwrap().starts_with("Listening"), "{g}");
    assert_eq!(g["ways"][2]["agent_url"], "tunnel+https://od-agents.example.test");

    let (proxy, seen) = tls_ending_proxy(relay).await;
    let tun = ServerTarget { url: format!("tunnel+http://127.0.0.1:{proxy}"), fingerprint: fp.clone() };

    // Through the same proxy, a plain pinned connection can't work.
    assert!(Client::new(&ServerTarget { url: format!("https://127.0.0.1:{proxy}"), fingerprint: fp.clone() })
        .unwrap()
        .get::<Value>("/agent/wait")
        .await
        .is_err());

    // Enroll, get a device certificate, and check in.
    let tok: Value = admin.post("/enrollment-tokens", &json!({})).await.unwrap();
    let token = tok["token"].as_str().unwrap();
    let inv = json!({"hostname":"laptop-1","os_name":"x","os_version":"1","os_edition":"","kernel_version":"","arch":"x86_64","manufacturer":"","model":"","serial_number":"","cpu_model":"","cpu_cores":1,"memory_bytes":1,"uptime_secs":1,"disks":[],"interfaces":[],"logged_in_users":[],"disk_encrypted":null,"firewall_enabled":null});
    let enr: Value = Client::new(&tun)
        .unwrap()
        .post("/agent/enroll", &json!({"token":token,"os":"linux","agent_version":"0.26.0","inventory":inv}))
        .await
        .unwrap();
    let (id, secret) = (enr["endpoint_id"].as_str().unwrap().to_string(), enr["endpoint_secret"].as_str().unwrap().to_string());
    let agent = Client::new(&tun).unwrap().with_endpoint(&id, &secret);
    let ci = json!({"agent_version":"0.26.0","inventory":null,"compliance":[]});
    let e = agent.post::<Value, _>("/agent/checkin", &ci).await.unwrap_err().to_string();
    assert!(e.contains("device certificate is required"), "{e}");
    let key = rcgen::KeyPair::generate().unwrap();
    let csr = rcgen::CertificateParams::new(Vec::<String>::new()).unwrap().serialize_request(&key).unwrap().pem().unwrap();
    let cert: Value = agent.post("/agent/device-certificate", &json!({"csr_pem": csr})).await.unwrap();
    agent.set_identity(Some(Identity { cert_pem: cert["cert_pem"].as_str().unwrap().into(), key_pem: key.serialize_pem() })).unwrap();

    // Several ways in at once: all of them are listed, in order.
    let vpn = format!("https://localhost:{main_port}");
    let _: Value = admin.put("/internet-gateway/ways/vpn", &json!({"enabled":true,"url":vpn})).await.unwrap();
    let r: Value = agent.post("/agent/checkin", &ci).await.unwrap();
    let urls: Vec<&str> = r["servers"].as_array().unwrap().iter().map(|s| s["url"].as_str().unwrap()).collect();
    assert_eq!(urls, [lan.url.as_str(), "tunnel+https://od-agents.example.test", vpn.as_str()]);
    let via = |v: &Value| v[0]["connected_via"].as_str().unwrap().to_string();
    assert_eq!(via(&admin.get("/endpoints").await.unwrap()), "tunnel");

    // Failing over from an address that doesn't answer to the tunnel, and big replies.
    agent.set_servers(&[ServerTarget { url: format!("https://127.0.0.1:{}", free_port()), fingerprint: fp.clone() }, tun.clone()]);
    let _: Value = agent.post("/agent/checkin", &ci).await.unwrap();
    // Over the VPN address and the local one.
    agent.set_servers(&[ServerTarget { url: vpn, fingerprint: fp.clone() }]);
    let _: Value = agent.post("/agent/checkin", &ci).await.unwrap();
    assert_eq!(via(&admin.get("/endpoints").await.unwrap()), "vpn");
    agent.set_servers(std::slice::from_ref(&lan));
    let _: Value = agent.post("/agent/checkin", &ci).await.unwrap();
    assert_eq!(via(&admin.get("/endpoints").await.unwrap()), "lan");

    // The proxy carried it all and could read none of it.
    let log = seen.lock().unwrap().clone();
    assert!(has(&log, "GET /agent-tunnel"));
    for secret in [token, secret.as_str(), "laptop-1", "/api/v1/agent/checkin"] {
        assert!(!has(&log, secret), "the proxy saw {secret}");
    }

    // A wrong fingerprint is refused inside the tunnel too, and the admin API isn't there.
    let wrong = ServerTarget { url: tun.url.clone(), fingerprint: Some("0".repeat(64)) };
    assert!(Client::new(&wrong).unwrap().get::<Value>("/agent/wait").await.is_err());
    let e = Client::new(&tun).unwrap().with_session(v["token"].as_str().unwrap()).get::<Value>("/users").await.unwrap_err();
    assert!(e.to_string().contains("only serves Endpoint Agents"), "{e}");

    // Outside the tunnel the relay serves agent downloads and nothing else.
    let web = reqwest::Client::new();
    let get = |p: String| {
        let r = web.get(format!("http://127.0.0.1:{proxy}{p}"));
        async move { r.send().await.unwrap().status().as_u16() }
    };
    assert_eq!(get("/api/v1/setup".into()).await, 404);
    assert_eq!(get("/api/v1/agent/wait".into()).await, 404);
    assert_eq!(get("/api/v1/agent/downloads/beos?token=nope".into()).await, 403);
    let toks: Value = admin.get("/enrollment-tokens").await.unwrap();
    let ticket = toks[0]["download_ticket"].as_str().unwrap();
    assert!(!ticket.contains(token));
    assert_eq!(get(format!("/api/v1/agent/downloads/beos?token={ticket}")).await, 404);
    let body = json!({"token":ticket,"os":"linux","agent_version":"1","inventory":inv});
    let anon = Client::new(&tun).unwrap();
    assert!(anon.post::<Value, _>("/agent/enroll", &body).await.is_err(), "a download ticket must not enroll");

    // The connection test reports what an agent would find.
    let t: Value = admin.post("/internet-gateway/ways/vpn/test", &json!({})).await.unwrap();
    assert!(t.as_array().unwrap().iter().all(|c| c["ok"] == true), "{t}");
    let t: Value = admin.post("/internet-gateway/ways/tunnel/test", &json!({})).await.unwrap();
    assert_eq!(t[0]["ok"], false, "{t}");
    assert_eq!(t[1]["ok"], Value::Null);

    // Turning port forwarding on keeps the others.
    let public = format!("https://127.0.0.1:{gw_port}");
    let g: Value = admin.put("/internet-gateway", &json!({"enabled":true,"port":gw_port,"public_url":public})).await.unwrap();
    assert!(g["ways"].as_array().unwrap().iter().filter(|w| w["enabled"] == true).count() == 3, "{g}");
    let t: Value = admin.post("/internet-gateway/ways/port/test", &json!({})).await.unwrap();
    assert!(t.as_array().unwrap().iter().all(|c| c["ok"] == true), "{t}");

    // Turning the tunnel off closes its port.
    let _: Value = admin.put("/internet-gateway/ways/tunnel", &json!({"enabled":false,"url":""})).await.unwrap();
    tokio::time::sleep(std::time::Duration::from_millis(300)).await;
    assert!(std::net::TcpStream::connect(("127.0.0.1", relay)).is_err());
}

/// Cloudflare's API, as far as setup uses it.
async fn fake_cloudflare(record: Option<Value>) -> (String, Arc<Mutex<Vec<String>>>) {
    use axum::extract::{Request, State};
    type S = (Arc<Mutex<Vec<String>>>, Option<Value>);
    async fn h(State((log, record)): State<S>, req: Request) -> (axum::http::StatusCode, axum::Json<Value>) {
        let line = format!("{} {}", req.method(), req.uri().path());
        let ok = req.headers()["authorization"] == "Bearer good";
        let body = axum::body::to_bytes(req.into_body(), 1 << 20).await.unwrap();
        log.lock().unwrap().push(format!("{line} {}", String::from_utf8_lossy(&body)).trim().to_string());
        if !ok {
            return (axum::http::StatusCode::FORBIDDEN, axum::Json(json!({"success":false,"errors":[{"message":"Authentication error"}]})));
        }
        let r = match line.as_str() {
            "GET /zones" => json!([{"id":"z1","account":{"id":"a1"}}]),
            "GET /zones/z1/dns_records" => record.map(|r| json!([r])).unwrap_or(json!([])),
            "GET /accounts/a1/cfd_tunnel" => json!([]),
            "POST /accounts/a1/cfd_tunnel" => json!({"id":"t1"}),
            "GET /accounts/a1/cfd_tunnel/t1/token" => json!("connector-secret"),
            _ => json!({}),
        };
        (axum::http::StatusCode::OK, axum::Json(json!({"success":true,"errors":[],"result":r})))
    }
    let log = Arc::new(Mutex::new(vec![]));
    let app = axum::Router::new().fallback(h).with_state((log.clone(), record));
    let l = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", l.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(l, app).await });
    (url, log)
}

#[tokio::test]
async fn cloudflare_setup_changes_only_its_own_things() {
    use od_server::cloudflare::provision;
    let go = |api: String, token: &'static str| async move {
        provision(&api, token, "example.com", "od-agents.example.com", "https://localhost:8445").await
    };
    let (api, log) = fake_cloudflare(None).await;
    assert_eq!(go(api, "good").await.unwrap(), ("t1".into(), "connector-secret".into()));
    let log = log.lock().unwrap().clone();
    let writes: Vec<&String> = log.iter().filter(|l| !l.starts_with("GET")).collect();
    assert_eq!(writes.len(), 3, "{writes:?}");
    assert!(writes[1].contains("https://localhost:8445") && writes[1].contains("http_status:404"));
    assert!(writes[2].contains("t1.cfargotunnel.com"));

    // A name already in use is left alone.
    let (api, log) = fake_cloudflare(Some(json!({"type":"A","content":"203.0.113.5"}))).await;
    let e = go(api, "good").await.unwrap_err().to_string();
    assert!(e.contains("already has a DNS record"), "{e}");
    assert!(log.lock().unwrap().iter().all(|l| l.starts_with("GET")));

    let (api, _) = fake_cloudflare(None).await;
    let e = go(api, "bad").await.unwrap_err().to_string();
    assert!(e.contains("Authentication error") && !e.contains("Bearer"), "{e}");
}
