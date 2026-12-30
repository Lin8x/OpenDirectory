//! Conditional Access: how much an account can do from the machine it's used
//! on. Shared by the server, the Endpoint Agent (which signs proofs) and the
//! clients (which ask for them).

use serde::{Deserialize, Serialize};

/// The most an account can do from a machine. Levels only take away: nobody
/// gets more than their account already has.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Level {
    /// Can't use the Admin Center.
    Blocked,
    /// Look, but change nothing.
    View,
    /// Also Help Desk chat, and remote help that the user agrees to.
    HelpDesk,
    /// Also manage one endpoint at a time and reset standard users' passwords.
    EndpointAdmin,
    /// Everything the account is allowed to do.
    Full,
}

impl Level {
    pub fn label(self) -> &'static str {
        match self {
            Level::Blocked => "Blocked",
            Level::View => "View only",
            Level::HelpDesk => "Help desk",
            Level::EndpointAdmin => "Endpoint admin",
            Level::Full => "Full access",
        }
    }
}

/// Where the Endpoint Agent answers proof requests, on this machine only.
pub const PROOF_PORT: u16 = 47801;
/// Has to be on every request to that port. Websites can't send it.
pub const PROOF_HEADER: &str = "x-od-machine-proof";
/// Shows which machine an API request comes from: `<key>.<time>.<signature>`.
pub const MACHINE_HEADER: &str = "x-od-machine";
/// The server's answer when it doesn't know the key (after a restart).
pub const MACHINE_UNKNOWN_HEADER: &str = "x-od-machine-unknown";

/// What a client asks the Endpoint Agent on its machine.
#[derive(Debug, Serialize, Deserialize)]
pub struct ProofRequest {
    pub challenge: String,
    /// The client's own public key (Ed25519, hex) that the proof is for.
    pub key: String,
}

/// The Endpoint Agent's answer.
#[derive(Debug, Serialize, Deserialize)]
pub struct Proof {
    pub cert_pem: String,
    /// ECDSA P-256 over [`proof_statement`] (hex, ASN.1).
    pub signature: String,
}

/// What the client sends to the server.
#[derive(Debug, Serialize, Deserialize)]
pub struct ProveInput {
    pub challenge: String,
    pub key: String,
    #[serde(flatten)]
    pub proof: Proof,
}

/// Exactly what an agent signs. It names its purpose, so the signature can't
/// be used for anything else.
pub fn proof_statement(challenge: &str, key: &str) -> Option<String> {
    let ok = |v: &str, max: usize| !v.is_empty() && v.len() <= max && v.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'.');
    (ok(challenge, 200) && ok(key, 64)).then(|| format!("opendirectory machine proof v1\n{challenge}\n{key}"))
}

/// What a client signs for each API request.
pub fn request_statement(method: &str, path: &str, time: i64, authorization: &str) -> String {
    format!("opendirectory request v1\n{method}\n{path}\n{time}\n{authorization}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn statements_cant_be_confused() {
        assert!(proof_statement("abc.123", "00ff").is_some());
        assert!(proof_statement("abc\nother", "00ff").is_none());
        assert!(proof_statement("", "00ff").is_none());
        assert!(proof_statement("abc", "00 ff").is_none());
    }

    #[test]
    fn levels_are_ordered() {
        assert!(Level::Blocked < Level::View && Level::View < Level::HelpDesk);
        assert!(Level::HelpDesk < Level::EndpointAdmin && Level::EndpointAdmin < Level::Full);
    }
}
