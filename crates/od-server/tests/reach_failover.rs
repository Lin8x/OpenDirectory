//! Ways in from the internet: live status, enrolling with several addresses,
//! and agents outside the local network surviving the loss of the primary.

use std::time::Duration;

use od_client::{Client, Identity, ServerTarget};
use serde_json::{json, Value};

fn free_port() -> u16 {
    std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port()
}

async fn start(name: &str) -> (od_server::RunningServer, ServerTarget) {
    let dir = std::env::temp_dir().join(format!("od-reach-{name}-{}", uuid::Uuid::new_v4()));
    let server = od_server::start_isolated(od_server::ServerConfig {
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
    let t =
        ServerTarget { url: format!("https://127.0.0.1:{}", server.listen_addr.port()), fingerprint: server.info.tls_fingerprint.clone() };
    (server, t)
}

/// A forwarded port that can be pulled out: relays TCP until dropped.
struct Forward(tokio::task::JoinHandle<()>, u16);
impl Forward {
    async fn new(port: u16, to: u16) -> Forward {
        let l = tokio::net::TcpListener::bind(("127.0.0.1", port)).await.unwrap();
        let port = l.local_addr().unwrap().port();
        Forward(
            tokio::spawn(async move {
                let mut conns = tokio::task::JoinSet::new();
                while let Ok((mut a, _)) = l.accept().await {
                    conns.spawn(async move {
                        if let Ok(mut b) = tokio::net::TcpStream::connect(("127.0.0.1", to)).await {
                            let _ = tokio::io::copy_bidirectional(&mut a, &mut b).await;
                        }
                    });
                }
            }),
            port,
        )
    }
    async fn cut(self) {
        self.0.abort();
        let _ = self.0.await;
    }
}

async fn way(admin: &Client, i: usize) -> Value {
    admin.get::<Value>("/internet-gateway").await.unwrap()["ways"][i].clone()
}

/// Wait for the server to notice by itself.
async fn until(admin: &Client, i: usize, state: &str, secs: u64) -> Value {
    for _ in 0..secs * 2 {
        let w = way(admin, i).await;
        if w["state"] == state {
            return w;
        }
        tokio::time::sleep(Duration::from_millis(500)).await;
    }
    panic!("never {state}: {}", way(admin, i).await);
}

#[tokio::test]
async fn status_is_live_and_agents_outside_survive_the_primary() {
    let (primary, pt) = start("p").await;
    let v: Value = Client::new(&pt)
        .unwrap()
        .post("/setup", &json!({"organization":"T","domain":"corp.test","admin_username":"admin1","admin_display_name":"A","admin_password":"a-long-password-1","baseline":"custom"}))
        .await
        .unwrap();
    let admin = Client::new(&pt).unwrap().with_session(v["token"].as_str().unwrap());

    // Port forwarding through something that can fail.
    let gw = free_port();
    let fwd = Forward::new(0, gw).await;
    let (fport, public) = (fwd.1, format!("https://127.0.0.1:{}", fwd.1));
    assert_eq!(way(&admin, 0).await["state"], "off");
    let _: Value = admin.put("/internet-gateway", &json!({"enabled":true,"port":gw,"public_url":public})).await.unwrap();
    let w = until(&admin, 0, "working", 5).await;
    assert_eq!(w["live"]["ok"], true, "{w}");

    // Enroll with several addresses at once: the first one is dead.
    let tok: Value = admin.post("/enrollment-tokens", &json!({})).await.unwrap();
    let inv = json!({"hostname":"laptop-1","os_name":"x","os_version":"1","os_edition":"","kernel_version":"","arch":"x86_64","manufacturer":"","model":"","serial_number":"","cpu_model":"","cpu_cores":1,"memory_bytes":1,"uptime_secs":1,"disks":[],"interfaces":[],"logged_in_users":[],"disk_encrypted":null,"firewall_enabled":null});
    let dead = ServerTarget { url: format!("https://127.0.0.1:{}", free_port()), fingerprint: pt.fingerprint.clone() };
    let outside = ServerTarget { url: public.clone(), fingerprint: pt.fingerprint.clone() };
    let e = Client::for_servers(std::slice::from_ref(&dead)).unwrap().get::<Value>("/agent/wait").await.unwrap_err();
    assert!(e.to_string().contains("Can't reach"), "{e}");
    let c = Client::for_servers(&[dead.clone(), outside.clone()]).unwrap();
    let enr: Value =
        c.post("/agent/enroll", &json!({"token":tok["token"],"os":"linux","agent_version":"0.26.0","inventory":inv})).await.unwrap();
    assert_eq!(c.base_url(), public);
    let agent = c.with_endpoint(enr["endpoint_id"].as_str().unwrap(), enr["endpoint_secret"].as_str().unwrap());
    let key = rcgen::KeyPair::generate().unwrap();
    let csr = rcgen::CertificateParams::new(Vec::<String>::new()).unwrap().serialize_request(&key).unwrap().pem().unwrap();
    let cert: Value = agent.post("/agent/device-certificate", &json!({"csr_pem": csr})).await.unwrap();
    agent.set_identity(Some(Identity { cert_pem: cert["cert_pem"].as_str().unwrap().into(), key_pem: key.serialize_pem() })).unwrap();
    let ci = json!({"agent_version":"0.26.0","inventory":null,"compliance":[]});
    let _: Value = agent.post("/agent/checkin", &ci).await.unwrap();
    let eps: Value = admin.get("/endpoints").await.unwrap();
    assert_eq!(eps[0]["connected_via"], "port");
    assert!(eps[0]["connections"]["port"].is_string(), "{eps}");
    assert_eq!(way(&admin, 0).await["endpoints"], 1);

    // A replica with its own way in. It keeps it when it copies the primary.
    let (replica, rt) = start("r").await;
    let add: Value = admin.post("/replication/replicas", &json!({"name":"DC02"})).await.unwrap();
    let _: Value = Client::new(&rt).unwrap().post("/replication/join", &json!({"join_code": add["join_code"]})).await.unwrap();
    let login: Value =
        Client::new(&rt).unwrap().post("/auth/login", &json!({"username":"admin1","password":"a-long-password-1"})).await.unwrap();
    let radmin = Client::new(&rt).unwrap().with_session(login["token"].as_str().unwrap());
    assert_eq!(way(&radmin, 0).await["state"], "off", "the primary's addresses aren't the replica's");
    let rgw = free_port();
    let rpublic = format!("https://127.0.0.1:{rgw}");
    let _: Value = radmin.put("/internet-gateway", &json!({"enabled":true,"port":rgw,"public_url":rpublic})).await.unwrap();
    let _: Value = radmin.post("/replication/sync", &json!({})).await.unwrap();
    assert_eq!(way(&radmin, 0).await["url"], rpublic);
    let g: Value = admin.get("/internet-gateway").await.unwrap();
    assert!(g["replicas"][0]["addresses"].to_string().contains(&rpublic), "{g}");

    // Agents get every address, each with its own server's fingerprint, from either server.
    let _: Value = radmin.post("/replication/sync", &json!({})).await.unwrap();
    let r: Value = agent.post("/agent/checkin", &ci).await.unwrap();
    let list: Vec<ServerTarget> = serde_json::from_value(r["servers"].clone()).unwrap();
    let want = [pt.clone(), rt.clone(), outside.clone(), ServerTarget { url: rpublic.clone(), fingerprint: rt.fingerprint.clone() }];
    assert_eq!(list, want);
    // Off the local network: only the two public addresses can be reached.
    agent.set_servers(&[dead, outside, want[3].clone()]);
    let _: Value = agent.post("/agent/checkin", &ci).await.unwrap();
    assert_eq!(agent.base_url(), public);

    // The forwarding rule goes away: the agent moves on, and the server sees it.
    fwd.cut().await;
    let r: Value = agent.post("/agent/checkin", &ci).await.unwrap();
    assert_eq!(agent.base_url(), rpublic);
    assert_eq!(serde_json::from_value::<Vec<ServerTarget>>(r["servers"].clone()).unwrap(), want, "the replica hands out the same list");
    let t: Value = admin.post("/internet-gateway/ways/port/test", &json!({})).await.unwrap();
    assert_eq!(t[0]["ok"], false, "{t}");
    assert_eq!(way(&admin, 0).await["live"]["ok"], false);

    // And when it's back, so is the way in.
    let _fwd = Forward::new(fport, gw).await;
    let t: Value = admin.post("/internet-gateway/ways/port/test", &json!({})).await.unwrap();
    assert_eq!(t[0]["ok"], true, "{t}");
    assert_eq!(way(&admin, 0).await["state"], "working");

    // The primary is lost. The replica serves the agent, then takes over and
    // keeps its own address.
    agent.set_servers(&[want[2].clone(), want[3].clone()]);
    agent.fail_over();
    let _: Value = agent.post("/agent/checkin", &ci).await.unwrap();
    assert_eq!(agent.base_url(), public);
    let stopped = primary.stop();
    tokio::task::spawn_blocking(move || stopped.join()).await.unwrap().unwrap();
    let _: Value = agent.post("/agent/checkin", &ci).await.unwrap();
    assert_eq!(agent.base_url(), rpublic);
    let _: Value = radmin.post("/replication/promote", &json!({})).await.unwrap();
    let r: Value = agent.post("/agent/checkin", &ci).await.unwrap();
    let list: Vec<ServerTarget> = serde_json::from_value(r["servers"].clone()).unwrap();
    assert_eq!(list, [rt, want[3].clone()]);
    let stopped = replica.stop();
    tokio::task::spawn_blocking(move || stopped.join()).await.unwrap().unwrap();
}
