//! Endpoint Agent gateway: enrollment, check-in and job results.

use std::collections::HashMap;
use std::net::SocketAddr;

use axum::extract::{ConnectInfo, Path, State};
use axum::Json;
use chrono::Utc;
use od_core::policy::{effective_settings, Setting};
use od_core::protocol::*;
use od_core::Endpoint;
use uuid::Uuid;

use crate::auth::EndpointCaller;
use crate::crypto::{random_token, sha256_hex};
use crate::error::{ApiError, ApiResult};
use crate::{AppState, CHECKIN_INTERVAL_SECS};

pub async fn enroll(
    State(s): State<AppState>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    Json(req): Json<EnrollRequest>,
) -> ApiResult<Json<EnrollResponse>> {
    let token =
        s.db.consume_token(req.token.trim())?.ok_or_else(|| ApiError::forbidden("That enrollment token is invalid, expired or used up"))?;
    let secret = random_token(32);
    let hostname = if req.inventory.hostname.trim().is_empty() { "unnamed-endpoint".to_string() } else { req.inventory.hostname.clone() };
    let e = Endpoint {
        id: Uuid::new_v4(),
        hostname: hostname.clone(),
        os: req.os,
        ou_id: token.ou_id,
        notes: String::new(),
        agent_version: req.agent_version,
        enrolled_at: Utc::now(),
        last_seen_at: Some(Utc::now()),
        online: true,
        inventory: req.inventory,
        compliance: vec![],
        public_ip: peer.ip().to_string(),
        unenrolled_at: None,
        unenroll_reason: String::new(),
        last_tamper_at: None,
        protection: None,
        connected_via: String::new(),
        connections: Default::default(),
    };
    s.db.insert_endpoint(&e, &sha256_hex(secret.as_bytes()))?;
    super::ad_sync::on_enroll(&s, &e);
    s.db.audit(
        "Endpoint Agent",
        "endpoint.enroll",
        &hostname,
        &if token.description.is_empty() {
            format!("{} via enrollment token", e.os.label())
        } else {
            format!("{} via enrollment token \"{}\"", e.os.label(), token.description)
        },
    );
    Ok(Json(EnrollResponse { endpoint_id: e.id, endpoint_secret: secret, checkin_interval_secs: CHECKIN_INTERVAL_SECS }))
}

pub async fn checkin(
    State(s): State<AppState>,
    EndpointCaller(auth): EndpointCaller,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    via: Option<axum::Extension<crate::gateway::Via>>,
    headers: axum::http::HeaderMap,
    Json(req): Json<CheckinRequest>,
) -> ApiResult<Json<CheckinResponse>> {
    s.db.record_checkin(auth.id, &req.agent_version, req.inventory.as_ref(), &req.compliance, &peer.ip().to_string())?;
    let host = headers.get(axum::http::header::HOST).and_then(|h| h.to_str().ok());
    s.db.set_connected_via(auth.id, via.map(|v| v.0 .0).unwrap_or_else(|| crate::gateway::via_main_port(&s, host)))?;
    if let Some(p) = &req.protection {
        s.db.set_protection_status(auth.id, p)?;
    }
    super::replication::note_agent_epoch(&s, req.known_epoch);
    let replica = s.replication.is_replica();

    let ou_parent: HashMap<Uuid, Option<Uuid>> = s.db.list_ous()?.into_iter().map(|o| (o.id, o.parent_id)).collect();
    let endpoint = s.db.get_endpoint(auth.id)?;
    let endpoint_os = endpoint.as_ref().map(|e| e.os);
    if !req.tamper.is_empty() {
        let host = endpoint.as_ref().map(|e| e.hostname.clone()).unwrap_or_default();
        super::protection::record_tamper(&s, auth.id, &host, &req.tamper);
    }
    let scope = match &endpoint {
        Some(e) => od_core::policy::PolicyScope::endpoint(e),
        None => od_core::policy::PolicyScope::ou(auth.ou_id),
    };
    let eff = effective_settings(&s.db.list_policies()?, scope, &ou_parent);
    // Phones can't run scripts or hold local sign-in accounts.
    let mobile = endpoint_os == Some(od_core::OsFamily::Android);

    // Resolve sign-in account settings into concrete accounts.
    let mut accounts: HashMap<Uuid, ManagedAccount> = HashMap::new();
    let groups = s.db.list_groups()?;
    let users: HashMap<Uuid, od_core::User> = s.db.list_users()?.into_iter().map(|u| (u.id, u)).collect();
    let mut settings = Vec::new();
    let mut scripts = Vec::new();
    for es in eff {
        match es.setting {
            Setting::RunScript { .. } | Setting::LocalAccounts { .. } if mobile => {}
            Setting::RunScript { script_id, trigger, params } => {
                let Some(sc) = s.db.get_script(script_id)? else { continue };
                if endpoint_os.map(|os| !sc.supports(os)).unwrap_or(false) {
                    continue;
                }
                let Ok(env) = od_core::scripts::param_env(&sc.params, &params) else { continue };
                let revision = sha256_hex(serde_json::to_string(&(&sc.shell, &sc.body, &env, &trigger)).unwrap_or_default().as_bytes());
                scripts.push(od_core::scripts::PolicyScript {
                    script_id,
                    name: sc.name.clone(),
                    revision: revision[..16].to_string(),
                    shell: sc.shell,
                    body: sc.body,
                    env,
                    trigger,
                    source: format!("GPO \"{}\"", es.policy_name),
                });
            }
            Setting::LocalAccounts { group_id, admin } => {
                let Some(g) = groups.iter().find(|g| g.id == group_id) else { continue };
                for uid in &g.member_ids {
                    let Some(u) = users.get(uid) else { continue };
                    let secrets = s.db.user_secrets(u.id)?;
                    let Some(sealed) = secrets.password_sealed else { continue };
                    let entry = accounts.entry(u.id).or_insert_with(|| ManagedAccount {
                        username: u.username.clone(),
                        display_name: u.display_name.clone(),
                        admin: false,
                        enabled: u.enabled,
                        password_version: secrets.password_version,
                        password: None,
                    });
                    entry.admin |= admin;
                    let applied = req.account_versions.get(&u.username).copied().unwrap_or(0);
                    if applied != secrets.password_version && entry.password.is_none() {
                        entry.password = Some(String::from_utf8(s.sealer.open(&sealed)?).map_err(|e| anyhow::anyhow!(e))?);
                    }
                }
            }
            other => settings.push(other),
        }
    }

    // Older agents can't read settings or jobs added after them: a single
    // unknown entry would make the whole reply unreadable. Send each agent
    // only what its version understands.
    let agent_v = req.agent_version.as_str();
    let mut settings: Vec<Setting> =
        settings.into_iter().filter(|st| od_core::policy::version_at_least(agent_v, st.min_agent_version())).collect();
    settings.retain(|st| !matches!(st, Setting::Unknown));
    // Jobs and shells only come from the primary, so nothing runs twice.
    let mut jobs = vec![];
    if !replica {
        for j in s.db.claim_jobs(auth.id)? {
            if od_core::policy::version_at_least(agent_v, j.kind.min_agent_version()) {
                jobs.push(AgentJob { id: j.id, kind: j.kind });
            } else {
                let msg = format!(
                    "This endpoint's agent ({agent_v}) is too old for this job. Update the Endpoint Agent to {} or later.",
                    j.kind.min_agent_version()
                );
                let _ = s.db.finish_job(j.id, auth.id, false, None, &msg);
            }
        }
    }
    let (mut servers, epoch) = super::replication::servers_for_agents(&s);
    // Addresses for outside the local network come after every LAN address.
    let public = crate::gateway::public_endpoints(&s);
    if !public.is_empty() {
        if servers.is_empty() {
            servers.push(ServerEndpoint { url: s.info.endpoint_url.clone(), fingerprint: s.info.tls_fingerprint.clone(), primary: true });
        }
        servers.extend(public);
    }
    // Only the primary knows about jobs changed in the last minute, and a
    // failure here must not stop the check-in.
    let backups = match &endpoint {
        Some(e) if !replica => crate::device_backups::jobs_for(&s, e, &ou_parent)
            .inspect_err(|err| tracing::error!("backup jobs for {}: {err:#}", e.hostname))
            .ok(),
        _ => None,
    };
    let mut accounts: Vec<ManagedAccount> = accounts.into_values().collect();
    accounts.sort_by(|a, b| a.username.cmp(&b.username));
    Ok(Json(CheckinResponse {
        checkin_interval_secs: CHECKIN_INTERVAL_SECS,
        jobs,
        settings,
        accounts,
        want_inventory: auth.want_inventory,
        scripts,
        laps_rotate: s.db.get_laps(auth.id)?.map(|l| l.4).unwrap_or(false),
        shells: if replica { vec![] } else { s.hub.take_requests(auth.id) },
        servers,
        epoch,
        update: super::agent_updates::offer(&s, auth.id, &req.agent_version, &req.platform, auth.ou_id, &ou_parent),
        chat: s.db.chat_after(auth.id, req.chat_since.max(0), 100)?,
        notifications: super::endpoint_notifications::for_agents(&s),
        protection: super::protection::policy_for(&s, auth.id),
        backups,
    }))
}

pub async fn job_result(
    State(s): State<AppState>,
    EndpointCaller(auth): EndpointCaller,
    Path(id): Path<Uuid>,
    Json(res): Json<JobResult>,
) -> ApiResult<Json<serde_json::Value>> {
    let mut output = res.output;
    if output.len() > 1024 * 1024 {
        let cut = output.char_indices().map(|(i, _)| i).take_while(|i| *i <= 1024 * 1024).last().unwrap_or(0);
        output.truncate(cut);
        output.push_str("\n… output truncated at 1 MB");
    }
    if !s.db.finish_job(id, auth.id, res.success, res.exit_code, &output)? {
        return Err(ApiError::not_found("Running job"));
    }
    Ok(Json(serde_json::json!({ "ok": true })))
}

/// A GPO script ran on the endpoint: record it in the script history.
pub async fn script_run(
    State(s): State<AppState>,
    EndpointCaller(auth): EndpointCaller,
    Json(r): Json<od_core::scripts::ScriptRunReport>,
) -> ApiResult<Json<serde_json::Value>> {
    let mut output = r.output;
    if output.len() > 1024 * 1024 {
        let cut = output.char_indices().map(|(i, _)| i).take_while(|i| *i <= 1024 * 1024).last().unwrap_or(0);
        output.truncate(cut);
        output.push_str("\n… output truncated at 1 MB");
    }
    let source: String = r.source.chars().take(200).collect();
    let job = od_core::Job {
        id: Uuid::new_v4(),
        endpoint_id: auth.id,
        kind: od_core::JobKind::Script { shell: r.shell, script: r.body, env: Default::default() },
        status: if r.success { od_core::JobStatus::Succeeded } else { od_core::JobStatus::Failed },
        script_id: s.db.get_script(r.script_id)?.map(|sc| sc.id),
        batch_id: None,
        exit_code: r.exit_code,
        output,
        created_by: source,
        created_at: r.started_at,
        started_at: Some(r.started_at),
        finished_at: Some(Utc::now()),
    };
    s.db.insert_finished_job(&job)?;
    Ok(Json(serde_json::json!({ "ok": true })))
}

/// The agent escrows a new LAPS password before setting it locally.
pub async fn laps_escrow(
    State(s): State<AppState>,
    EndpointCaller(auth): EndpointCaller,
    Json(e): Json<od_core::protocol::LapsEscrow>,
) -> ApiResult<Json<serde_json::Value>> {
    if e.password.len() < 14 || e.password.len() > 128 || e.account.is_empty() || e.account.len() > 20 {
        return Err(ApiError::bad_request("Invalid LAPS password or account"));
    }
    s.db.store_laps(auth.id, &e.account, &s.sealer.seal(e.password.as_bytes())?)?;
    let host = s.db.get_endpoint(auth.id)?.map(|x| x.hostname).unwrap_or_default();
    s.db.audit("Endpoint Agent", "laps.rotated", &host, &format!("Account {}", e.account));
    Ok(Json(serde_json::json!({ "ok": true })))
}
