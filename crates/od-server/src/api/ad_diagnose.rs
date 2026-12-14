//! Turn a failed LDAP connection test into a plain diagnosis with next
//! steps. The raw error (I/O, TLS or LDAP result) is matched as text,
//! because it arrives through anyhow chains and the OS wording differs
//! between Windows ("os error 10054") and Linux ("os error 104").

use serde::Serialize;

#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Diagnosis {
    /// Stable identifier, e.g. `no_ldaps_cert`.
    pub code: &'static str,
    /// One-line headline of what went wrong.
    pub title: String,
    /// Why it happens, in a sentence or two.
    pub summary: String,
    /// What to do, in order. Text in `backticks` is a command or value.
    pub steps: Vec<String>,
}

/// What the test was connecting to.
pub struct Target<'a> {
    pub url: &'a str,
    pub starttls: bool,
    pub skip_tls_verify: bool,
    pub base_dn: &'a str,
}

impl Target<'_> {
    fn scheme(&self) -> &str {
        self.url.split_once("://").map(|(s, _)| s).unwrap_or("ldap")
    }
    fn tls(&self) -> bool {
        self.scheme().eq_ignore_ascii_case("ldaps") || self.starttls
    }
    /// Host and port, with the scheme's default port filled in.
    fn host_port(&self) -> (String, u16) {
        let rest = self.url.split_once("://").map(|(_, r)| r).unwrap_or(self.url);
        let hp = rest.split(['/', '?']).next().unwrap_or("");
        let default = if self.scheme().eq_ignore_ascii_case("ldaps") { 636 } else { 389 };
        // [v6]:port, host:port or a bare host.
        if let Some(r) = hp.strip_prefix('[') {
            let (h, p) = r.split_once(']').unwrap_or((r, ""));
            return (h.to_string(), p.trim_start_matches(':').parse().unwrap_or(default));
        }
        match hp.rsplit_once(':') {
            Some((h, p)) if !h.contains(':') => (h.to_string(), p.parse().unwrap_or(default)),
            _ => (hp.to_string(), default),
        }
    }
    fn is_ip(&self) -> bool {
        self.host_port().0.parse::<std::net::IpAddr>().is_ok()
    }
}

fn any(t: &str, needles: &[&str]) -> bool {
    needles.iter().any(|n| t.contains(n))
}

/// How to make this computer trust the DC's CA. rustls reads the OS trust
/// store once at start-up, so the Admin Center must restart afterwards.
const TRUST_ROOT: &str = "To trust your CA on this computer instead, export its root certificate on the CA with `certutil -ca.cert C:\\root.cer`, copy it here and import it: Windows `certutil -addstore -f Root root.cer` (admin PowerShell); Linux `sudo openssl x509 -inform der -in root.cer -out /usr/local/share/ca-certificates/ad-root.crt && sudo update-ca-certificates`; macOS `sudo security add-trusted-cert -d -r trustRoot -k /Library/Keychains/System.keychain root.cer`. Then quit and reopen the Admin Center.";

fn d(code: &'static str, title: impl Into<String>, summary: impl Into<String>, steps: &[String]) -> Diagnosis {
    Diagnosis { code, title: title.into(), summary: summary.into(), steps: steps.to_vec() }
}

/// Classify the raw error of a failed test. `None` when it's not one of the
/// failures we know, in which case the UI shows the raw error alone.
pub fn diagnose(raw: &str, t: &Target) -> Option<Diagnosis> {
    let e = raw.to_lowercase();
    let (host, port) = t.host_port();
    let hp = format!("{host}:{port}");
    let ldaps_check = format!("open `ldp.exe` on the DC, choose Connection > Connect, enter `{host}`, port `636`, tick SSL. It should connect and show the rootDSE.");
    let ps_check = format!("From this computer, run `Test-NetConnection {host} -Port {port}` (PowerShell) or `nc -vz {host} {port}`.");

    // --- Name resolution
    if any(
        &e,
        &[
            "failed to lookup address",
            "name or service not known",
            "no such host is known",
            "nodename nor servname",
            "temporary failure in name resolution",
            "no address associated with hostname",
            "os error 11001",
            "os error 11004",
        ],
    ) {
        return Some(d(
            "dns",
            format!("DNS can't resolve {host}"),
            "This computer couldn't look up the domain controller's name. It usually means it isn't using the domain's DNS servers, or the name is misspelled.",
            &[
                format!("Check the spelling of `{host}`. Use the DC's fully qualified domain name (FQDN), e.g. `dc01.corp.example.com`."),
                format!("Run `nslookup {host}` here. If it fails, set this computer's DNS server to the DC's IP address (run `ipconfig` on the DC to see it): Windows Settings > Network > your adapter > DNS server assignment > Edit; on Linux, NetworkManager or `resolvectl dns <interface> <DC IP>`."),
                format!("Or, for a single lab machine, add a hosts file line `<DC IP> {host}` to `C:\\Windows\\System32\\drivers\\etc\\hosts` (Windows, as admin) or `/etc/hosts` (Linux, macOS)."),
                "To list the DCs of a domain, run `nslookup -type=SRV _ldap._tcp.dc._msdcs.<your domain>`, or `nltest /dsgetdc:<your domain>` on a domain-joined Windows PC.".into(),
            ],
        ));
    }

    // --- TCP refused: something answered but nothing listens on the port.
    if any(&e, &["connection refused", "actively refused", "os error 111", "os error 10061", "os error 61)"]) {
        return Some(d(
            "refused",
            format!("Connection refused on {hp}"),
            format!("{host} answered, but nothing accepts connections on port {port}. Either the port is wrong, the host isn't a domain controller, or a host firewall rejects it."),
            &[
                "Use port `636` for `ldaps://` or `389` for `ldap://` (with or without StartTLS). Global Catalog ports are `3269`/`3268`.".into(),
                format!("Make sure `{host}` is a domain controller: `nltest /dsgetdc:<your domain>` lists them."),
                format!("On the DC, check something is listening: `netstat -ano | findstr :{port}` should show `LISTENING`."),
                "On the DC, make sure the firewall rules are on: `Get-NetFirewallRule -DisplayGroup \"Active Directory Domain Services\" | Format-Table DisplayName, Enabled`, and enable any that are off with `Enable-NetFirewallRule -DisplayGroup \"Active Directory Domain Services\"`.".into(),
                ps_check.clone(),
            ],
        ));
    }

    // --- No route / timeout: packets dropped on the way.
    if any(
        &e,
        &[
            "timed out",
            "timeout:",
            "deadline has elapsed",
            "os error 110",
            "os error 10060",
            "no route to host",
            "network is unreachable",
            "host is unreachable",
            "os error 113",
            "os error 10051",
            "os error 10065",
        ],
    ) {
        return Some(d(
            "timeout",
            format!("No response from {hp}"),
            "The connection attempt timed out or the host is unreachable. A firewall is usually dropping the traffic, or the address points at the wrong machine or network.",
            &[
                format!("Check that `{host}` is the right address and that this computer can reach it (`ping {host}`)."),
                ps_check.clone(),
                format!("On the DC, enable the built-in rules with `Enable-NetFirewallRule -DisplayGroup \"Active Directory Domain Services\"` (they include LDAP and Secure LDAP), and allow TCP {port} on any router, VPN, cloud security group or hypervisor firewall in between."),
            ],
        ));
    }

    // --- Certificate verification (rustls wording).
    if e.contains("certificate") && !t.skip_tls_verify || any(&e, &["unknownissuer", "notvalidforname", "invalid peer certificate"]) {
        if any(&e, &["notvalidforname", "not valid for name", "name mismatch", "subjectaltname"]) {
            let ip = t.is_ip();
            return Some(d(
                "cert_name",
                "The certificate doesn't match the server name",
                format!(
                    "The DC's certificate is valid, but its subject / subject alternative names (SAN) don't include `{host}`{}.",
                    if ip { ", and certificates rarely list IP addresses" } else { "" }
                ),
                &[
                    "See which names the certificate has: on the DC run `certlm.msc`, open Personal > Certificates, double-click the certificate with Server Authentication, and read Details > Subject Alternative Name.".into(),
                    "Enter the domain controller as one of those names, usually its FQDN, e.g. `ldaps://dc01.corp.example.com`. If this computer can't resolve that name, add it to DNS or the hosts file.".into(),
                    "Or issue a certificate that has the name you use: on the DC run `Get-Certificate -Template DomainController -CertStoreLocation Cert:\\LocalMachine\\My` (admin PowerShell), which puts the DC's FQDN in the SAN.".into(),
                ],
            ));
        }
        if e.contains("expired") || e.contains("notvalidyet") {
            return Some(d(
                "cert_expired",
                "The DC's certificate has expired or isn't valid yet",
                "The LDAPS certificate's validity dates don't cover today. Check both the certificate and this computer's clock.",
                &[
                    "Check this computer's date, time and time zone first; a wrong clock makes a good certificate look expired.".into(),
                    "On the DC, see the dates: `Get-ChildItem Cert:\\LocalMachine\\My | Format-List Subject, NotBefore, NotAfter`.".into(),
                    "Get a new one in an admin PowerShell on the DC: `Get-Certificate -Template DomainController -CertStoreLocation Cert:\\LocalMachine\\My`. Delete the expired one in `certlm.msc` > Personal > Certificates.".into(),
                    "Restart the DC (`Restart-Computer`) so LDAP loads the new certificate, then click Test connection again.".into(),
                ],
            ));
        }
        return Some(d(
            "cert_untrusted",
            "The DC's certificate isn't trusted",
            "The DC presented a certificate issued by a CA this computer doesn't trust, such as your enterprise CA or a self-signed certificate.",
            &[
                "Quickest, for a lab: turn on \"Accept a self-signed certificate\" above and test again. This skips certificate checks, so don't use it in production.".into(),
                TRUST_ROOT.into(),
            ],
        ));
    }

    // --- StartTLS refused by the DC (the only extended operation during connect).
    if t.starttls && e.contains("couldn't reach") && e.contains("ldap operation result") {
        if any(&e, &["error initializing ssl/tls", "rc=52"]) {
            return Some(no_ldaps_cert(&host, &ldaps_check, true));
        }
        return Some(d(
            "starttls_unsupported",
            "The server doesn't support StartTLS",
            "The DC refused the StartTLS request on the LDAP port.",
            &[
                format!("Connect with `ldaps://{host}` on port 636 instead, with StartTLS off."),
                "If that fails too, the DC has no LDAPS certificate. Test with `ldaps://` and the app shows the steps to add one.".into(),
            ],
        ));
    }

    // --- Plain LDAP port spoken to with TLS, or the other way round.
    if t.tls()
        && any(
            &e,
            &["corrupt message", "invalidcontenttype", "invalid content type", "wrong version number", "invalidmessage", "record overflow"],
        )
    {
        return Some(d(
            "tls_wrong_port",
            format!("Port {port} doesn't speak TLS"),
            "The server answered in plain LDAP, so the TLS handshake failed. `ldaps://` must point at the LDAPS port.",
            &[format!("Use `ldaps://{host}:636`, or `ldap://{host}:389` with StartTLS on.")],
        ));
    }

    // --- Connection dropped. During a TLS handshake that's the classic "no LDAPS certificate" case.
    if any(
        &e,
        &[
            "connection reset",
            "forcibly closed",
            "os error 10054",
            "os error 104",
            "os error 54)",
            "connection aborted",
            "os error 10053",
            "unexpected eof",
            "unexpectedeof",
            "handshake eof",
            "close_notify",
            "broken pipe",
        ],
    ) {
        if t.tls() {
            return Some(no_ldaps_cert(&host, &ldaps_check, t.starttls));
        }
        return Some(d(
            "dropped",
            "The domain controller closed the connection",
            "The DC accepted the TCP connection and then dropped it. A firewall or IPS in between, or a DC policy, ended the session.",
            &[
                format!("Try `ldaps://{host}` on port 636 instead."),
                "Check the DC's Directory Service event log for errors around the time of the test.".into(),
            ],
        ));
    }

    // --- Bind (LDAP result 49 and friends).
    if e.contains("enter the bind account's password") {
        return Some(d("no_password", "Enter the bind account's password", "An empty password would be an anonymous bind.", &[]));
    }
    if any(&e, &["rc=8 ", "strongerauthrequired", "integrity checking", "rc=13 ", "confidentialityrequired"]) {
        return Some(d(
            "signing_required",
            "The DC requires LDAP signing or an encrypted connection",
            "The domain requires LDAP signing (\"Domain controller: LDAP server signing requirements\"), so it rejects simple binds over unencrypted LDAP.",
            &[
                format!("Change the domain controller to `ldaps://{host}` (port 636) and test again. If the DC has no LDAPS certificate yet, the app then shows how to add one."),
                "Don't turn off the signing requirement on the DC to make this work; encrypting the connection is the fix.".into(),
            ],
        ));
    }
    if any(&e, &["rejected the bind account", "rc=49 ", "invalidcredentials"]) {
        let upn = "Enter the bind account as a UPN (`svc-od@corp.example.com`) or full DN (`CN=svc-od,OU=Service Accounts,DC=corp,DC=example,DC=com`)";
        let (code, title, summary, steps): (_, &str, &str, Vec<String>) = if e.contains("data 52e") {
            (
                "bad_credentials",
                "Wrong user name or password (LDAP 49, data 52e)",
                "The DC found no account with that name and password combination.",
                vec![
                    "Re-enter the password; check Caps Lock and the keyboard layout.".into(),
                    format!("{upn}. A bare `sAMAccountName` isn't accepted for a simple bind."),
                    "To see the exact name, run `Get-ADUser <name> | Format-List UserPrincipalName, DistinguishedName` on the DC. To set a new password, run `Set-ADAccountPassword <name> -Reset`.".into(),
                ],
            )
        } else if e.contains("data 525") {
            (
                "user_not_found",
                "Bind account not found (LDAP 49, data 525)",
                "No account matches the bind DN or UPN you entered.",
                vec![
                    format!("{upn}."),
                    "On the DC, find the account's exact names: `Get-ADUser -Filter \"Name -like '*svc*'\" | Format-List Name, UserPrincipalName, DistinguishedName`.".into(),
                    "If the account doesn't exist yet, create it: `New-ADUser svc-opendirectory -AccountPassword (Read-Host -AsSecureString) -Enabled $true -PasswordNeverExpires $true`, then enter it as `svc-opendirectory@<your domain>`.".into(),
                ],
            )
        } else if e.contains("data 775") {
            (
                "locked_out",
                "Bind account is locked out (LDAP 49, data 775)",
                "Too many failed sign-ins locked the account.",
                vec![
                    "Unlock it in Active Directory Users and Computers (Account tab) or with `Unlock-ADAccount <name>`.".into(),
                    "Find what's using an old password before trying again, or it will lock out again.".into(),
                ],
            )
        } else if e.contains("data 532") {
            (
                "password_expired",
                "Bind account's password has expired (LDAP 49, data 532)",
                "The account's password is past its maximum age.",
                vec![
                    "On the DC, set a new password: `Set-ADAccountPassword <name> -Reset`, then enter it here.".into(),
                    "Stop it expiring again: `Set-ADUser <name> -PasswordNeverExpires $true`.".into(),
                ],
            )
        } else if e.contains("data 773") {
            (
                "must_change_password",
                "Bind account must change its password (LDAP 49, data 773)",
                "\"User must change password at next logon\" is set, so it can't bind until the password is changed.",
                vec![
                    "On the DC, set a password: `Set-ADAccountPassword <name> -Reset`.".into(),
                    "Clear the flag: `Set-ADUser <name> -ChangePasswordAtLogon $false`, then enter the new password here.".into(),
                ],
            )
        } else if e.contains("data 533") {
            (
                "disabled",
                "Bind account is disabled (LDAP 49, data 533)",
                "The account exists but is disabled.",
                vec!["Enable it with `Enable-ADAccount <name>` or in Active Directory Users and Computers.".into()],
            )
        } else if e.contains("data 701") {
            (
                "account_expired",
                "Bind account has expired (LDAP 49, data 701)",
                "The account's expiration date has passed.",
                vec!["On the DC, clear it: `Clear-ADAccountExpiration <name>` (or Active Directory Users and Computers > the account > Account tab > Account expires: Never).".into()],
            )
        } else if e.contains("data 530") || e.contains("data 531") {
            (
                "logon_restricted",
                "Bind account can't sign in now or from here (LDAP 49, data 530/531)",
                "Logon hours or \"Log On To\" workstation restrictions block this sign-in.",
                vec!["In Active Directory Users and Computers, open the account > Account tab. Set Logon Hours to \"Logon permitted\" for all times, and set Log On To to \"All computers\".".into()],
            )
        } else {
            (
                "bad_credentials",
                "The DC rejected the bind account (LDAP 49)",
                "The bind DN or password wasn't accepted.",
                vec![format!("{upn}."), "Re-enter the password.".into()],
            )
        };
        return Some(Diagnosis { code, title: title.into(), summary: summary.into(), steps });
    }
    if any(&e, &["rc=34 ", "invaliddnsyntax"]) {
        return Some(d(
            "bad_dn",
            "A DN isn't valid",
            "The bind DN or base DN isn't in distinguished name format.",
            &["Use `svc-od@corp.example.com` for the bind account and `DC=corp,DC=example,DC=com` for the base DN.".into()],
        ));
    }

    // --- Base DN
    if e.contains("naming context") {
        return Some(d(
            "base_dn_missing",
            "Enter the base DN",
            "The DC didn't report its default naming context.",
            &["Enter the domain's DN, e.g. `DC=corp,DC=example,DC=com` for corp.example.com. On the DC, `(Get-ADDomain).DistinguishedName` prints it.".into()],
        ));
    }
    if any(&e, &["rc=32 ", "nosuchobject", "no_object", "0000208d"]) {
        return Some(d(
            "base_dn_not_found",
            format!("Base DN not found: {}", if t.base_dn.is_empty() { "(default)" } else { t.base_dn }),
            "No object exists at the base DN you entered on this domain controller.",
            &[
                "Leave Base DN empty to use the domain's default naming context, or enter it as `DC=corp,DC=example,DC=com`. On the DC, `(Get-ADDomain).DistinguishedName` prints it.".into(),
                "To start at an OU, copy its distinguishedName from the Attribute Editor tab in Active Directory Users and Computers."
                    .into(),
            ],
        ));
    }
    if any(&e, &["rc=10 ", "(referral)"]) {
        return Some(d(
            "referral",
            "The base DN is in another domain",
            "The DC answered with a referral, so the base DN belongs to a different domain or forest.",
            &["Connect to a DC of the domain that holds the base DN, or use the Global Catalog (`ldaps://<dc>:3269`) for a forest-wide read.".into()],
        ));
    }
    if any(&e, &["rc=50 ", "insufficientaccessrights"]) {
        return Some(d(
            "access_denied",
            "The bind account can't read the directory",
            "The bind succeeded but the account lacks read access under the base DN.",
            &["Use an account in Domain Users (it has read access by default), and check for deny ACEs on the OU.".into()],
        ));
    }
    None
}

fn no_ldaps_cert(host: &str, check: &str, starttls: bool) -> Diagnosis {
    d(
        "no_ldaps_cert",
        "The domain controller has no LDAPS certificate",
        format!(
            "{host} closed the connection during the TLS handshake{}. A DC only accepts LDAPS once it has a server authentication certificate in its computer store. The usual way to get one is an Enterprise CA (Active Directory Certificate Services), which issues it to every DC.",
            if starttls { " (StartTLS)" } else { " on port 636" }
        ),
        &[
            "On the DC, open PowerShell as Administrator, signed in as a member of Enterprise Admins (the domain's built-in Administrator is one). If the domain already has an Enterprise CA, skip to step 4.".into(),
            "Add the role: `Install-WindowsFeature ADCS-Cert-Authority -IncludeManagementTools`.".into(),
            "Configure it as a CA: `Install-AdcsCertificationAuthority -CAType EnterpriseRootCA -Force`. Adding the role alone doesn't create a CA. In Server Manager, the same step is the flag icon > Configure Active Directory Certificate Services > tick Certification Authority > Enterprise CA > Root CA > keep the defaults > Configure.".into(),
            "Request the DC's certificate: `Get-Certificate -Template DomainController -CertStoreLocation Cert:\\LocalMachine\\My`. It should end with `Status: Issued`. If it says the template isn't available, wait two minutes and run it again.".into(),
            format!("Check it's there: `Get-ChildItem Cert:\\LocalMachine\\My | Format-List Subject, DnsNameList, EnhancedKeyUsageList`. You should see `{host}` and Server Authentication. In the GUI: `certlm.msc` > Personal > Certificates."),
            format!("Restart the DC (`Restart-Computer`) so the LDAP service loads the certificate. Then check it: {check}"),
            "The certificate comes from your own CA, which this computer doesn't trust yet. For a lab, turn on \"Accept a self-signed certificate\" here. Otherwise trust the CA on this computer, as the next step explains.".into(),
            TRUST_ROOT.into(),
            "Then click Test connection again.".into(),
        ],
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tgt(url: &str) -> Target<'_> {
        Target { url, starttls: false, skip_tls_verify: true, base_dn: "" }
    }
    fn code(raw: &str, t: &Target) -> &'static str {
        diagnose(raw, t).map(|d| d.code).unwrap_or("none")
    }

    #[test]
    fn host_and_port() {
        assert_eq!(tgt("ldaps://dc01.corp.example.com").host_port(), ("dc01.corp.example.com".into(), 636));
        assert_eq!(tgt("ldap://10.0.0.5:3268/").host_port(), ("10.0.0.5".into(), 3268));
        assert_eq!(tgt("ldaps://[fe80::1]:6360").host_port(), ("fe80::1".into(), 6360));
    }

    #[test]
    fn classifies_common_failures() {
        let ldaps = tgt("ldaps://domaincntrl.lab.example.com");
        let ldap = tgt("ldap://dc01.corp.example.com");
        let pre = "Couldn't reach the domain controller at ldaps://domaincntrl.lab.example.com:";
        // The Windows report that started this.
        assert_eq!(
            code(&format!("{pre} I/O error: An existing connection was forcibly closed by the remote host. (os error 10054)"), &ldaps),
            "no_ldaps_cert"
        );
        assert_eq!(code(&format!("{pre} I/O error: Connection reset by peer (os error 104)"), &ldaps), "no_ldaps_cert");
        assert_eq!(code(&format!("{pre} I/O error: tls handshake eof"), &ldaps), "no_ldaps_cert");
        assert_eq!(code(&format!("{pre} I/O error: unexpected EOF"), &ldaps), "no_ldaps_cert");
        assert_eq!(code("Couldn't reach: I/O error: Connection reset by peer (os error 104)", &ldap), "dropped");
        assert_eq!(code(&format!("{pre} I/O error: Connection refused (os error 111)"), &ldaps), "refused");
        assert_eq!(
            code(
                &format!("{pre} I/O error: No connection could be made because the target machine actively refused it. (os error 10061)"),
                &ldaps
            ),
            "refused"
        );
        assert_eq!(code(&format!("{pre} timeout: deadline has elapsed"), &ldaps), "timeout");
        assert_eq!(code(&format!("{pre} I/O error: failed to lookup address information: Name or service not known"), &ldaps), "dns");
        assert_eq!(code(&format!("{pre} I/O error: No such host is known. (os error 11001)"), &ldaps), "dns");
        let strict = Target { skip_tls_verify: false, ..tgt("ldaps://10.0.0.5") };
        assert_eq!(code(&format!("{pre} I/O error: invalid peer certificate: UnknownIssuer"), &strict), "cert_untrusted");
        assert_eq!(code(&format!("{pre} I/O error: invalid peer certificate: NotValidForName"), &strict), "cert_name");
        assert_eq!(code(&format!("{pre} I/O error: invalid peer certificate: Expired"), &strict), "cert_expired");
        assert_eq!(code(&format!("{pre} I/O error: received corrupt message of type InvalidContentType"), &ldaps), "tls_wrong_port");
    }

    #[test]
    fn classifies_ldap_results() {
        let t = tgt("ldaps://dc01");
        let bind = |data: &str| {
            format!("The domain controller rejected the bind account: x (rc=49 (invalidCredentials), dn: \"\", text: \"80090308: LdapErr: DSID-0C090447, comment: AcceptSecurityContext error, {data}, v4563\")")
        };
        assert_eq!(code(&bind("data 52e"), &t), "bad_credentials");
        assert_eq!(code(&bind("data 525"), &t), "user_not_found");
        assert_eq!(code(&bind("data 775"), &t), "locked_out");
        assert_eq!(code(&bind("data 532"), &t), "password_expired");
        assert_eq!(code(&bind("data 773"), &t), "must_change_password");
        assert_eq!(code(&bind("data 533"), &t), "disabled");
        assert_eq!(
            code("The search under DC=nope,DC=com failed: x (rc=32 (noSuchObject), dn: \"\", text: \"0000208D: NameErr: DSID-03100241, problem 2001 (NO_OBJECT)\")", &t),
            "base_dn_not_found"
        );
        assert_eq!(
            code(
                "The domain controller rejected the bind account: x (rc=8 (strongerAuthRequired), dn: \"\", text: \"\")",
                &tgt("ldap://dc01")
            ),
            "signing_required"
        );
        let st = Target { starttls: true, ..tgt("ldap://dc01") };
        assert_eq!(code("Couldn't reach the domain controller at ldap://dc01: LDAP operation result: rc=2 (protocolError), dn: \"\", text: \"unsupported extended operation\"", &st), "starttls_unsupported");
        assert_eq!(
            code("Couldn't reach the domain controller at ldap://dc01: LDAP operation result: rc=52 (unavailable), dn: \"\", text: \"00000000: LdapErr: DSID-0C0911B5, comment: Error initializing SSL/TLS, data 0, v4563\"", &st),
            "no_ldaps_cert"
        );
        assert_eq!(code("something else entirely", &t), "none");
    }
}
