//! The management API. Every feature in the Admin Center and CLI goes
//! through these routes; nothing is UI-only.

mod ad_diagnose;
pub mod ad_sync;
mod agent;
pub mod agent_updates;
pub mod backups;
mod branding;
mod ca;
mod conditional_access;
mod delegation;
pub mod device_backups;
pub mod directory;
mod downloads;
mod endpoint_notifications;
mod endpoints;
mod enroll_files;
mod features;
mod helpdesk;
mod iam;
pub mod integrations;
mod lab;
pub mod maintenance;
pub(crate) mod manage;
pub mod mfa;
mod mobile;
mod netsvc;
mod oidc;
pub mod passwords;
pub(crate) mod policies;
pub mod protection;
pub mod recycle;
mod remote;
pub mod replication;
pub mod samba;
mod scripts;
pub(crate) mod security_alerts;
pub mod server_updates;
pub mod shell;
pub(crate) mod vulnerabilities;

use axum::routing::{delete, get, patch, post, put};
use axum::Router;
use tower_http::trace::TraceLayer;

use crate::error::{ApiError, ApiResult};
use crate::AppState;

pub fn router(state: AppState) -> Router {
    let api = Router::new()
        .route("/health", get(directory::health))
        .route("/server/updates", get(server_updates::get))
        .route("/server/updates/check", post(server_updates::check_now))
        .route("/server/updates/settings", put(server_updates::put_settings))
        .route("/server/updates/install", post(server_updates::install))
        .route("/setup", get(directory::setup_status).post(directory::setup))
        .route("/setup/directory-test", post(ad_sync::setup_test))
        .route("/setup/directory-discover", post(ad_sync::setup_discover))
        .route("/branding", get(branding::get).put(branding::set))
        .route("/baselines", get(directory::baselines))
        .route("/baselines/preview", post(directory::preview_baseline))
        .route("/auth/login", post(directory::login))
        .route("/auth/logout", post(directory::logout))
        .route("/auth/machine/challenge", post(conditional_access::challenge))
        .route("/auth/machine/prove", post(conditional_access::prove))
        .route("/conditional-access", get(conditional_access::get))
        .route("/conditional-access/mode", put(conditional_access::set_mode))
        .route("/conditional-access/confirm", post(conditional_access::confirm))
        .route("/conditional-access/off", post(conditional_access::turn_off))
        .route("/conditional-access/risk", put(conditional_access::set_risk))
        .route("/conditional-access/machines/{key}", put(conditional_access::set_machine))
        .route("/conditional-access/sign-ins", get(conditional_access::signins))
        .route("/conditional-access/check", get(conditional_access::check))
        .route("/auth/oidc", get(oidc::info))
        .route("/auth/oidc/mfa", post(oidc::mfa))
        .route("/auth/oidc/start", get(oidc::start))
        .route("/auth/oidc/callback", get(oidc::callback))
        .route("/sso/oidc", get(oidc::get_settings).put(oidc::put_settings))
        .route("/auth/change-password", post(passwords::self_service_change))
        .route("/password-policy", get(passwords::get_domain).put(passwords::set_domain))
        .route("/password-policies", get(passwords::list_psos).post(passwords::create_pso))
        .route("/password-policies/{id}", put(passwords::update_pso).delete(passwords::delete_pso))
        .route("/users/{id}/resultant-password-policy", get(passwords::user_resultant))
        .route("/users/{id}/reset-code", post(passwords::issue_reset_code))
        .route("/auth/me", get(directory::me))
        .route("/auth/mfa/setup", post(mfa::setup))
        .route("/auth/mfa/enable", post(mfa::enable))
        .route("/auth/mfa/disable", post(mfa::disable))
        .route("/mfa-policy", get(mfa::get_policy).put(mfa::set_policy))
        .route("/users/{id}/mfa", delete(mfa::reset_for_user))
        .route("/delegations", get(delegation::list).post(delegation::create))
        .route("/delegations/{id}", put(delegation::update).delete(delegation::remove))
        .route("/iam/catalog", get(iam::catalog))
        .route("/iam/policies", get(iam::list_policies).post(iam::create_policy))
        .route("/iam/policies/validate", post(iam::validate))
        .route("/iam/policies/{*id}", get(iam::get_policy).put(iam::update_policy).delete(iam::delete_policy))
        .route("/iam/attachments", get(iam::list_attachments).post(iam::attach))
        .route("/iam/attachments/{id}", delete(iam::detach))
        .route("/iam/roles", get(iam::list_roles).post(iam::create_role))
        .route("/iam/roles/release", post(iam::release_role))
        .route("/iam/roles/{id}", put(iam::update_role).delete(iam::delete_role))
        .route("/iam/roles/{id}/assume", post(iam::assume_role))
        .route("/iam/tags", get(iam::list_tags))
        .route("/iam/tags/{kind}/{id}", put(iam::set_tags))
        .route("/iam/simulate", post(iam::simulate))
        .route("/iam/analyzer", get(iam::analyzer))
        .route("/iam/who-has-access", get(iam::who_has_access))
        .route("/overview", get(directory::overview))
        .route("/search", get(directory::search))
        .route("/audit", get(directory::audit))
        .route("/ous", get(directory::list_ous).post(directory::create_ou))
        .route("/ous/{id}", get(directory::get_ou).patch(directory::update_ou).delete(directory::delete_ou))
        .route("/users", get(directory::list_users).post(directory::create_user))
        .route("/users/{id}", get(directory::get_user).patch(directory::update_user).delete(directory::delete_user))
        .route("/users/{id}/password", post(directory::reset_password))
        .route("/users/{id}/groups", put(directory::set_user_groups))
        .route("/groups", get(directory::list_groups).post(directory::create_group))
        .route("/groups/{id}", get(directory::get_group).patch(directory::update_group).delete(directory::delete_group))
        .route("/groups/{id}/members", put(directory::set_group_members))
        .route("/groups/{id}/endpoints", put(directory::set_group_endpoints))
        .route("/scripts", get(scripts::list).post(scripts::create))
        .route("/scripts/templates", get(scripts::list_templates))
        .route("/scripts/{id}", get(scripts::get).put(scripts::update).delete(scripts::remove))
        .route("/scripts/{id}/run", post(scripts::run))
        .route("/scripts/{id}/jobs", get(scripts::script_jobs))
        .route("/scripts/{id}/usage", get(scripts::usage))
        .route("/batches/{id}/jobs", get(scripts::batch_jobs))
        .route("/endpoints", get(endpoints::list))
        .route("/endpoints/{id}", get(endpoints::get).patch(endpoints::update).delete(endpoints::remove))
        .route("/endpoints/{id}/jobs", get(endpoints::list_endpoint_jobs).post(endpoints::create_job))
        .route("/endpoints/{id}/rsop", get(policies::rsop))
        .route("/endpoints/{id}/laps", get(endpoints::laps))
        .route("/endpoints/{id}/shell", post(shell::open))
        .route("/endpoints/{id}/manage/services", get(manage::services))
        .route("/endpoints/{id}/manage/software", get(manage::software))
        .route("/endpoints/{id}/manage/processes", get(manage::processes))
        .route("/endpoints/{id}/manage/containers", get(manage::containers))
        .route("/endpoints/{id}/manage/containers/{cid}/logs", get(manage::container_logs))
        .route("/endpoints/{id}/manage/containers/{cid}/exec", post(manage::exec))
        .route("/endpoints/{id}/manage/actions", post(manage::act))
        .route("/portainer", get(manage::get_portainer).put(manage::set_portainer))
        .route("/shell/{id}/ws", get(shell::admin_ws))
        .route("/remote/capabilities", get(remote::capabilities))
        .route("/remote/settings", get(remote::get_settings).put(remote::put_settings))
        .route("/settings/features", get(features::get_features).put(features::put_features))
        .route("/settings/endpoint-protection", get(protection::get_settings).put(protection::put_settings))
        .route("/endpoints/{id}/unenroll-code", post(protection::issue_code))
        .route("/settings/endpoint-notifications", get(endpoint_notifications::get_settings).put(endpoint_notifications::put_settings))
        .route("/endpoints/{id}/remote-desktop", post(remote::start))
        .route("/remote/{id}/guac", get(remote::guac_ws))
        .route("/endpoints/{id}/laps/rotate", post(endpoints::laps_rotate))
        .route("/jobs", get(endpoints::list_jobs))
        .route("/patches/run", post(endpoints::patch_run))
        .route("/security-alerts", get(security_alerts::list))
        .route("/security-alerts/{id}/close", post(security_alerts::close))
        .route("/security-alerts/{id}/unmute", post(security_alerts::unmute))
        .route("/security-alerts/{id}/packets", get(security_alerts::packets))
        .route("/security-alerts/{id}/packets/file", get(security_alerts::packets_file))
        .route("/settings/security-alerts", get(security_alerts::get_settings).put(security_alerts::put_settings))
        .route("/vulnerabilities", get(vulnerabilities::list))
        .route("/vulnerabilities/summary", get(vulnerabilities::summary))
        .route("/vulnerabilities/endpoints", get(vulnerabilities::endpoints))
        .route("/vulnerabilities/fixed", get(vulnerabilities::fixed))
        .route("/vulnerabilities/scan", post(vulnerabilities::scan))
        .route("/vulnerabilities/fix", post(vulnerabilities::fix))
        .route("/vulnerabilities/cve/{cve}", get(vulnerabilities::cve))
        .route("/settings/vulnerabilities", get(vulnerabilities::get_settings).put(vulnerabilities::put_settings))
        .route("/endpoints/{id}/vulnerabilities", get(vulnerabilities::endpoint))
        .route("/endpoints/{id}/vulnerabilities/auto-fix", put(vulnerabilities::set_auto_mode))
        .route("/jobs/{id}", get(endpoints::get_job))
        .route("/jobs/{id}/cancel", post(endpoints::cancel_job))
        .route("/enrollment-tokens", get(endpoints::list_tokens).post(endpoints::create_token))
        .route("/enrollment-tokens/{token}", delete(endpoints::delete_token))
        .route("/enrollment-tokens/{token}/file", post(enroll_files::create))
        .route("/policies", get(policies::list).post(policies::create))
        .route("/policies/catalog", get(policies::catalog))
        .route("/policies/{id}", get(policies::get).put(policies::update).delete(policies::remove))
        .route("/backups/plans", get(backups::list).post(backups::create))
        .route("/backups/plans/{id}", put(backups::update).delete(backups::remove))
        .route("/backups/plans/{id}/run", post(backups::run_now))
        .route("/backups/plans/{id}/runs", get(backups::runs))
        .route("/backups/plans/{id}/test", post(backups::test_plan))
        .route("/backups/plans/{id}/files", get(backups::files))
        .route("/backups/plans/{id}/restore", post(backups::restore_from_plan))
        .route("/device-backups", get(device_backups::overview))
        .route("/device-backups/drives", get(device_backups::drives))
        .route("/device-backups/destinations", get(device_backups::destinations).post(device_backups::create_destination))
        .route("/device-backups/destinations/{id}", put(device_backups::update_destination).delete(device_backups::delete_destination))
        .route("/device-backups/destinations/{id}/test", post(device_backups::test_destination))
        .route("/device-backups/jobs", get(device_backups::jobs).post(device_backups::create_job))
        .route("/device-backups/jobs/{id}", put(device_backups::update_job).delete(device_backups::delete_job))
        .route("/device-backups/jobs/{id}/run", post(device_backups::run_now))
        .route("/device-backups/repos/{repo}/runs/{run}", patch(device_backups::edit_run).delete(device_backups::delete_run))
        .route("/device-backups/repos/{repo}/runs/{run}/browse", get(device_backups::browse))
        .route("/device-backups/repos/{repo}/runs/{run}/restore", post(device_backups::restore))
        .route("/device-backups/repos/{repo}/verify", post(device_backups::verify))
        .route("/endpoints/{id}/backups", get(device_backups::for_endpoint))
        .route("/agent/backups/report", post(device_backups::report))
        .route("/agent/backups/repos/{repo}/key", get(device_backups::key))
        .route("/agent/backups/repos/{repo}/lease", post(device_backups::lease).delete(device_backups::release))
        .route("/agent/backups/repos/{repo}/{kind}", get(device_backups::list_files))
        .route(
            "/agent/backups/repos/{repo}/{kind}/{name}",
            get(device_backups::read_file)
                .put(device_backups::write_file)
                .layer(axum::extract::DefaultBodyLimit::max(od_backup::MAX_FILE_BYTES)),
        )
        .route("/recycle-bin", get(recycle::list))
        .route("/recycle-bin/{id}/restore", post(recycle::restore))
        .route("/recycle-bin/{id}", delete(recycle::purge))
        .route("/dns", get(netsvc::get_dns))
        .route("/dns/config", put(netsvc::set_dns_config))
        .route("/dns/records", put(netsvc::set_dns_records))
        .route("/dc", get(samba::status))
        .route("/dc/provision", post(samba::provision))
        .route("/dc/sync", post(samba::sync))
        .route("/dc/info", get(samba::info))
        .route("/dc/action", post(samba::action))
        .route("/mobile-devices", get(mobile::list).post(mobile::create))
        .route("/mobile-devices/{id}", put(mobile::update).delete(mobile::remove))
        .route("/mobile-profiles/apple", post(mobile::apple_profile))
        .route("/ca", get(ca::get).post(ca::init))
        .route("/ca/issue", post(ca::issue))
        .route("/ca/certificates/{id}", get(ca::download))
        .route("/ca/certificates/{id}/revoke", post(ca::revoke))
        .route("/ca/root.pem", get(ca::root_pem))
        .route("/ca/crl.pem", get(ca::crl))
        .route("/dhcp", get(netsvc::get_dhcp).put(netsvc::set_dhcp))
        .route("/ldap", get(netsvc::get_ldap).put(netsvc::set_ldap))
        .route("/radius", get(netsvc::get_radius).put(netsvc::set_radius))
        .route("/lab/designs", get(lab::get).put(lab::set))
        .route("/integrations", get(integrations::list).post(integrations::create))
        .route("/integrations/{id}", put(integrations::update).delete(integrations::remove))
        .route("/integrations/{id}/test", post(integrations::test))
        .route("/integrations/{id}/import", post(integrations::import))
        .route("/integrations/{id}/browse", get(ad_sync::browse))
        .route("/integrations/{id}/migration", get(ad_sync::migration))
        .route("/integrations/{id}/cutover", post(ad_sync::cutover))
        .route("/directory/links", get(ad_sync::links))
        .route("/directory/discover", post(ad_sync::discover))
        .route("/backups/test", post(backups::test_new))
        .route("/backups/download", post(backups::download_now))
        .route("/maintenance/reset-settings", get(maintenance::settings_scope).post(maintenance::reset_settings))
        .route("/maintenance/factory-reset", post(maintenance::authorize_factory_reset))
        .route("/backups/restore", post(backups::restore_upload).layer(axum::extract::DefaultBodyLimit::max(256 * 1024 * 1024)))
        .route("/replication", get(replication::status))
        .route("/replication/role", get(replication::role))
        .route("/replication/replicas", post(replication::add))
        .route("/replication/replicas/{id}", delete(replication::remove))
        .route("/replication/pull", post(replication::serve_pull))
        .route("/replication/join", post(replication::join))
        .route("/replication/sync", post(replication::sync))
        .route("/replication/promote", post(replication::promote))
        .route("/agent-updates", get(agent_updates::status).put(agent_updates::set_policy))
        .route("/agent-updates/rollout", post(agent_updates::rollout_action))
        .route("/agent-updates/fetch", post(agent_updates::fetch_all))
        .route(
            "/agent-updates/upload/{platform}",
            post(agent_updates::upload).layer(axum::extract::DefaultBodyLimit::max(256 * 1024 * 1024)),
        )
        .route("/agent/update/{platform}", get(agent_updates::download))
        .route("/agent/downloads/{platform}", get(agent_updates::enroll_download))
        .route("/agent/enroll", post(agent::enroll))
        .route("/agent/checkin", post(agent::checkin))
        .route("/agent/jobs/{id}/result", post(agent::job_result))
        .route("/agent/script-runs", post(agent::script_run))
        .route("/agent/software", post(vulnerabilities::agent_report))
        .route("/agent/network-watch", get(security_alerts::agent_config))
        .route("/agent/network-findings", post(security_alerts::agent_findings))
        .route("/agent/packets/{alert}", post(security_alerts::agent_packets))
        .route("/agent/laps", post(agent::laps_escrow))
        .route("/agent/unenroll", post(protection::agent_unenroll))
        .route("/agent/tamper", post(protection::agent_tamper))
        .route("/agent/certificate", post(ca::agent_enroll))
        .route("/agent/wait", get(shell::wait))
        .route("/agent/queries/{id}", post(manage::agent_result))
        .route("/agent/chat", post(helpdesk::agent_post))
        .route("/agent/chat/close", post(helpdesk::agent_close))
        .route("/agent/downloads/android-agent.apk", get(downloads::android_apk))
        .route("/agent/device-certificate", post(crate::gateway::agent_certificate))
        .route("/internet-gateway", get(crate::gateway::get).put(crate::gateway::set))
        .route("/internet-gateway/ways/{kind}", axum::routing::put(crate::gateway::set_way))
        .route("/internet-gateway/ways/{kind}/test", post(crate::gateway::test))
        .route("/internet-gateway/cloudflare", post(crate::cloudflare::create))
        .route("/helpdesk", get(helpdesk::threads))
        .route("/helpdesk/settings", get(helpdesk::get_settings).put(helpdesk::put_settings))
        .route("/helpdesk/tickets/{id}", patch(helpdesk::set_status))
        .route("/helpdesk/tickets/{id}/messages", get(helpdesk::ticket_messages).post(helpdesk::ticket_reply))
        .route("/endpoints/{id}/chat", get(helpdesk::messages).post(helpdesk::reply))
        .route("/agent/shell/{id}", get(shell::agent_ws));

    let api = api.layer(axum::middleware::from_fn_with_state(state.clone(), crate::access::enforce));
    let api = api.layer(axum::middleware::from_fn_with_state(state.clone(), replication::read_only_guard));
    let api = api.layer(axum::middleware::from_fn(crate::ops::rate_limit));
    let mut router = Router::new().nest("/api/v1", api).merge(crate::ops::routes());
    // Only for running the Admin Center UI in a browser during development.
    if std::env::var("OD_DEV_CORS").as_deref() == Ok("1") {
        router = router.layer(tower_http::cors::CorsLayer::permissive());
    }
    router.layer(TraceLayer::new_for_http()).layer(axum::extract::DefaultBodyLimit::max(4 * 1024 * 1024)).with_state(state)
}

/// Trim and require a non-empty string field.
pub(crate) fn required(field: &str, value: &str) -> ApiResult<String> {
    let v = value.trim();
    if v.is_empty() {
        return Err(ApiError::bad_request(format!("{field} is required")));
    }
    Ok(v.to_string())
}

/// Account names that must never be created or managed on endpoints.
const RESERVED_ACCOUNTS: &[&str] = &[
    "root",
    "administrator",
    "admin",
    "guest",
    "system",
    "daemon",
    "bin",
    "sys",
    "nobody",
    "defaultaccount",
    "wdagutilityaccount",
    "localsystem",
    "networkservice",
    "localservice",
    "trustedinstaller",
    "krbtgt",
    "wheel",
    "sudo",
    "staff",
    "everyone",
    "users",
    "administrators",
];

/// sAMAccountName-style usernames that are also valid local account names on
/// Windows, macOS and Linux.
pub(crate) fn validate_username(name: &str) -> ApiResult<String> {
    let n = name.trim().to_lowercase();
    let ok_chars = n.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '.' || c == '-' || c == '_');
    if n.is_empty() || n.len() > 20 || !ok_chars || !n.starts_with(|c: char| c.is_ascii_lowercase()) {
        return Err(ApiError::bad_request(
            "Usernames are 1 to 20 characters, start with a letter, and use only letters, numbers, dots, dashes or underscores",
        ));
    }
    if RESERVED_ACCOUNTS.contains(&n.as_str()) {
        return Err(ApiError::bad_request(format!("\"{n}\" is reserved by operating systems; choose another username")));
    }
    Ok(n)
}

pub(crate) fn validate_password(pw: &str) -> ApiResult<()> {
    if pw.chars().count() < 8 {
        return Err(ApiError::bad_request("Passwords must be at least 8 characters"));
    }
    if pw.chars().count() > 256 {
        return Err(ApiError::bad_request("Passwords must be at most 256 characters"));
    }
    if pw.contains(['\n', '\r', '\0']) {
        return Err(ApiError::bad_request("Passwords can't contain line breaks"));
    }
    Ok(())
}

#[cfg(test)]
mod tests;
