//! OpenDirectory Endpoint Agent.

mod accounts;
mod agent;
mod backup;
mod certs;
mod desktop;
mod enduser;
mod helpdesk;
mod identity;
mod inventory;
mod jobs;
mod laps;
mod machine_proof;
mod manage;
mod netwatch;
mod notify;
mod patches;
mod policy;
mod policy_ext;
mod policy_more;
mod policy_scripts;
mod protection;
mod service;
mod shell;
mod state;
mod stream;
mod updater;
mod util;
mod vuln;

use anyhow::Result;
use clap::{Parser, Subcommand};
use std::time::Duration;

use tokio::sync::watch;

#[derive(Parser)]
#[command(
    name = "opendirectory-agent",
    version,
    about = "OpenDirectory Endpoint Agent: keeps this computer managed by your Management Server"
)]
struct Cli {
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    /// Enroll this computer with a Management Server.
    Enroll {
        /// Management Server URL, e.g. https://10.0.0.4:8443. Several can be
        /// given, separated by commas; the first that answers is used
        #[arg(long)]
        server: String,
        /// Enrollment token from the Admin Center (Endpoints > Enroll).
        #[arg(long)]
        token: String,
        /// TLS certificate fingerprint shown next to the token (required for https).
        #[arg(long)]
        fingerprint: Option<String>,
        /// Also install and start the background service.
        #[arg(long)]
        install: bool,
        /// Service priority when installing.
        #[arg(long, value_enum, default_value_t = service::Priority::Low)]
        priority: service::Priority,
    },
    /// Run in the foreground (what the service runs).
    Run,
    /// Install and start the background service (headless: no tray or window).
    Install {
        /// Low (default) yields CPU and disk to the user's apps; normal uses the OS default.
        #[arg(long, value_enum, default_value_t = service::Priority::Low)]
        priority: service::Priority,
    },
    /// Stop and remove the background service.
    Uninstall {
        /// Also leave management: report it to the server and delete enrollment and local state.
        #[arg(long)]
        purge: bool,
        /// Unenroll code from the Admin Center, when your organization requires one.
        #[arg(long)]
        code: Option<String>,
    },
    /// Leave management: report it to the Management Server, then remove the
    /// service, enrollment and local state.
    Unenroll {
        /// Unenroll code from the Admin Center (Endpoints > this endpoint > Generate unenroll code), when required.
        #[arg(long)]
        code: Option<String>,
        /// Why, for the audit log.
        #[arg(long)]
        reason: Option<String>,
    },
    /// Show enrollment and service status.
    Status,
    /// Collect and print this computer's inventory as JSON.
    Inventory,
    /// Entry point for the Windows Service Control Manager.
    #[command(hide = true)]
    Service,
    /// Desktop stream host, started by the agent in the user's session.
    #[command(hide = true)]
    StreamHost {
        #[arg(long)]
        connect: String,
        #[arg(long)]
        token: String,
        #[arg(long)]
        options: String,
        /// Capture and control this X display (background mode).
        #[arg(long)]
        display: Option<String>,
        #[arg(long)]
        xauthority: Option<String>,
        #[arg(long)]
        session_label: Option<String>,
    },
}

fn init_logging(to_file: bool) {
    let filter = tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info,rustic_core=warn".into());
    if to_file {
        let dir = state::data_dir();
        let _ = std::fs::create_dir_all(&dir);
        // Keep one previous log, so the file can't grow without limit.
        let log = dir.join("agent.log");
        if std::fs::metadata(&log).map(|m| m.len() > 10 * 1024 * 1024).unwrap_or(false) {
            let _ = std::fs::rename(&log, dir.join("agent.log.1"));
        }
        if let Ok(file) = std::fs::OpenOptions::new().create(true).append(true).open(dir.join("agent.log")) {
            tracing_subscriber::fmt().with_env_filter(filter).with_ansi(false).with_writer(std::sync::Mutex::new(file)).init();
            return;
        }
    }
    tracing_subscriber::fmt().with_env_filter(filter).init();
}

fn main() -> Result<()> {
    let cli = Cli::parse();
    if let Command::Service = cli.command {
        state::secure_data_dir();
        init_logging(true);
        #[cfg(windows)]
        return service::win::run_dispatcher();
        #[cfg(not(windows))]
        anyhow::bail!("The `service` command is only used on Windows; use `run` instead");
    }
    init_logging(false);
    if matches!(cli.command, Command::Enroll { .. } | Command::Install { .. } | Command::Run) {
        state::secure_data_dir();
    }
    runtime()?.block_on(async_main(cli.command))
}

/// The agent runs on one thread: it spends nearly all its time waiting on
/// the network, so a single-threaded runtime keeps memory and idle CPU
/// wake-ups to a minimum. Slow OS commands run on a small blocking pool.
pub fn runtime() -> std::io::Result<tokio::runtime::Runtime> {
    tokio::runtime::Builder::new_current_thread().enable_all().max_blocking_threads(8).thread_keep_alive(Duration::from_secs(10)).build()
}

async fn async_main(cmd: Command) -> Result<()> {
    match cmd {
        Command::Enroll { server, token, fingerprint, install, priority } => {
            if let Some(existing) = state::AgentState::load()? {
                println!("Note: replacing the existing enrollment with {}", existing.server.url);
            }
            let st = agent::enroll(&server, &token, fingerprint).await?;
            println!("Enrolled as endpoint {} with {}", st.endpoint_id, st.server.url);
            if install {
                service::install(priority)?;
                println!("{} installed and running.", service::DISPLAY_NAME);
            } else {
                println!("Next: run `opendirectory-agent install` to keep it running in the background.");
            }
        }
        Command::Run => {
            service::apply_priority(service::Priority::load());
            let (tx, rx) = watch::channel(false);
            tokio::spawn(async move {
                // systemd and launchd stop services with SIGTERM.
                #[cfg(unix)]
                {
                    use tokio::signal::unix::{signal, SignalKind};
                    match signal(SignalKind::terminate()) {
                        Ok(mut term) => {
                            tokio::select! {
                                _ = tokio::signal::ctrl_c() => {}
                                _ = term.recv() => {}
                            }
                        }
                        Err(_) => {
                            let _ = tokio::signal::ctrl_c().await;
                        }
                    }
                }
                #[cfg(not(unix))]
                let _ = tokio::signal::ctrl_c().await;
                let _ = tx.send(true);
            });
            if agent::run(rx).await? {
                // Restart requested: exiting non-zero lets systemd/launchd/SCM start us again cleanly.
                std::process::exit(1);
            }
        }
        Command::Install { priority } => {
            if state::AgentState::load()?.is_none() {
                anyhow::bail!("Enroll first: opendirectory-agent enroll --server <url> --token <token> --fingerprint <fp>");
            }
            service::install(priority)?;
            println!("{} installed and running.", service::DISPLAY_NAME);
        }
        Command::Uninstall { purge, code } => {
            if purge {
                if let Some(st) = state::AgentState::load()? {
                    protection::leave(&st, code.as_deref(), "opendirectory-agent uninstall --purge").await?;
                }
            } else {
                protection::before_service_removal(code.as_deref()).await?;
            }
            service::uninstall()?;
            if purge {
                let _ = std::fs::remove_dir_all(state::data_dir());
                println!("Service removed and local state deleted. Local accounts created by OpenDirectory were left in place.");
            } else {
                println!("Service removed. Enrollment kept; run `install` to start it again.");
            }
        }
        Command::Unenroll { code, reason } => {
            let Some(st) = state::AgentState::load()? else { anyhow::bail!("This computer isn't enrolled.") };
            let reason = reason.unwrap_or_else(|| "opendirectory-agent unenroll".into());
            protection::leave(&st, code.as_deref(), &reason).await?;
            if service::installed() {
                service::uninstall()?;
            }
            let _ = std::fs::remove_dir_all(state::data_dir());
            println!("This computer left management: service removed and local state deleted. Local accounts created by OpenDirectory were left in place.");
        }
        Command::Status => {
            match state::AgentState::load()? {
                Some(s) => {
                    println!("Enrolled:   yes ({})", s.server.url);
                    println!("Endpoint:   {}", s.endpoint_id);
                    println!("Since:      {}", s.enrolled_at.format("%Y-%m-%d %H:%M UTC"));
                    println!("Accounts:   {} managed", s.accounts.len());
                    println!(
                        "Unenroll:   {}",
                        if s.protection.require_unenroll_code { "needs an unenroll code from IT" } else { "no code required" }
                    );
                }
                None => println!("Enrolled:   no"),
            }
            println!("Service:    {} (headless, {} priority)", service::status(), service::Priority::load().label());
            println!("Version:    {}", agent::VERSION);
            match desktop::console_user().await {
                Some(u) => println!("Console:    {} is signed in (notices and prompts appear there)", u.name),
                None => println!("Console:    nobody signed in"),
            }
        }
        Command::Inventory => {
            println!("{}", serde_json::to_string_pretty(&inventory::collect().await)?);
        }
        Command::Service => unreachable!(),
        Command::StreamHost { connect, token, options, display, xauthority, session_label } => {
            stream::host_main(connect, token, options, display, xauthority, session_label).await?
        }
    }
    Ok(())
}
