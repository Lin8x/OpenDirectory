//! A server hosted inside another app (the Admin Center) must close its
//! database when stopped, or a factory reset can't erase it on Windows
//! ("The process cannot access the file because it is being used by another
//! process"). Checked here through Linux's open file table.

#[cfg(target_os = "linux")]
fn open_files_in(dir: &std::path::Path) -> Vec<String> {
    std::fs::read_dir("/proc/self/fd")
        .unwrap()
        .filter_map(|e| std::fs::read_link(e.ok()?.path()).ok())
        .filter(|p| p.starts_with(dir))
        .map(|p| p.display().to_string())
        .collect()
}

#[cfg(target_os = "linux")]
#[tokio::test]
async fn stopping_an_isolated_server_closes_its_files() {
    let dir = std::env::temp_dir().join(format!("od-embed-{}", uuid::Uuid::new_v4()));
    let server = od_server::start_isolated(od_server::ServerConfig {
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
    // The background tasks run and hold the database.
    tokio::time::sleep(std::time::Duration::from_millis(300)).await;
    assert!(open_files_in(&dir).iter().any(|p| p.ends_with("directory.db")), "{:?}", open_files_in(&dir));
    let stopped = server.stop();
    tokio::task::spawn_blocking(move || stopped.join()).await.unwrap().unwrap();
    assert!(open_files_in(&dir).is_empty(), "still open after stop: {:?}", open_files_in(&dir));
    let _ = std::fs::remove_dir_all(&dir);
}
