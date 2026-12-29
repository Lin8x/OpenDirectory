//! Official release identity and verification, shared by the Admin Center,
//! the Management Server and the Endpoint Agent.
//!
//! Every release's `SHA256SUMS` is signed twice:
//! - `SHA256SUMS.sig`: minisign, with the in-app update key below. The apps
//!   check this before installing anything they download.
//! - `SHA256SUMS.asc`: OpenPGP, with the release key, for people checking
//!   downloads by hand (see docs/verify.md).

use base64::Engine;

/// The GitHub repository releases come from.
pub const REPO: &str = "Lin8x/OpenDirectory";
/// Base64 of the minisign public key file for in-app updates (key ID
/// `A6F71513D82343EC`). The same value is in the Admin Center's
/// tauri.conf.json, where Tauri's updater reads it.
pub const UPDATE_PUBKEY: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IEE2RjcxNTEzRDgyMzQzRUMKUldUc1F5UFlFeFgzcHBaWDN0OGVCaTBFbkhaaTFWYzVXcVVqZGJ6Yy94a1hEVXFVMVpqVll3TDUK";
pub const UPDATE_KEY_ID: &str = "A6F71513D82343EC";
/// The OpenPGP release key's fingerprint, as published in SECURITY.md.
pub const RELEASE_KEY_FINGERPRINT: &str = "4B51 2DE1 32A9 FA7A BE6B CD91 43CC 60D1 FA77 EB79";

/// URL of a file in release `version` (without the leading `v`).
pub fn asset_url(version: &str, asset: &str) -> String {
    format!("https://github.com/{REPO}/releases/download/v{}/{asset}", version.trim_start_matches('v'))
}

/// Checks a minisign signature (`.sig` file contents: base64 of the
/// signature file, as `tauri signer sign` writes it) over `data`.
pub fn verify_signature(data: &[u8], sig_b64: &str) -> Result<(), String> {
    let b64 = base64::engine::general_purpose::STANDARD;
    let key = b64.decode(UPDATE_PUBKEY).map_err(|e| e.to_string())?;
    let key = String::from_utf8(key).map_err(|e| e.to_string())?;
    let sig = b64.decode(sig_b64.trim()).map_err(|_| "The signature file is damaged.".to_string())?;
    let sig = String::from_utf8(sig).map_err(|e| e.to_string())?;
    let pk = minisign_verify::PublicKey::decode(&key).map_err(|e| format!("update key: {e}"))?;
    let s = minisign_verify::Signature::decode(&sig).map_err(|e| format!("signature: {e}"))?;
    pk.verify(data, &s, false).map_err(|_| "Not signed by the official OpenDirectory key.".to_string())
}

/// The SHA-256 listed for `asset` in a `SHA256SUMS` file.
pub fn checksum_for(sums: &str, asset: &str) -> Option<String> {
    sums.lines().find_map(|l| {
        let mut it = l.split_whitespace();
        let (h, f) = (it.next()?, it.next()?);
        (f.trim_start_matches('*') == asset).then(|| h.to_lowercase())
    })
}

/// Checks `data` is the official `asset` of a release: `sums` (its
/// `SHA256SUMS`) carries our signature and lists this file's SHA-256.
pub fn verify_asset(sums: &[u8], sig_b64: &str, asset: &str, data: &[u8]) -> Result<(), String> {
    use sha2::Digest;
    verify_signature(sums, sig_b64).map_err(|e| format!("SHA256SUMS: {e} Nothing was installed."))?;
    let want = checksum_for(&String::from_utf8_lossy(sums), asset).ok_or_else(|| format!("{asset} isn't in this release"))?;
    let got: String = sha2::Sha256::digest(data).iter().map(|b| format!("{b:02x}")).collect();
    if got != want {
        return Err(format!("{asset} doesn't match the signed checksum. Nothing was installed."));
    }
    Ok(())
}

/// True when version `a` is newer than `b` (semver, `v` prefix optional;
/// a release beats its own pre-releases).
pub fn is_newer(a: &str, b: &str) -> bool {
    let parse = |v: &str| {
        let v = v.trim().trim_start_matches('v');
        let (core, pre) = v.split_once('-').map(|(c, p)| (c, Some(p))).unwrap_or((v, None));
        let n: Vec<u64> = core.split('.').map(|x| x.parse().unwrap_or(0)).collect();
        (n, pre.map(str::to_string))
    };
    let (na, pa) = parse(a);
    let (nb, pb) = parse(b);
    match na.cmp(&nb) {
        std::cmp::Ordering::Greater => true,
        std::cmp::Ordering::Less => false,
        std::cmp::Ordering::Equal => match (pa, pb) {
            (None, Some(_)) => true,
            (Some(x), Some(y)) => x > y,
            _ => false,
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn versions() {
        assert!(is_newer("0.14.0", "0.13.0"));
        assert!(is_newer("v0.14.0", "0.14.0-beta.2"));
        assert!(is_newer("0.14.0-beta.3", "0.14.0-beta.2"));
        assert!(!is_newer("0.13.0", "0.13.0"));
        assert!(!is_newer("0.13.9", "0.14.0"));
    }

    #[test]
    fn signature() {
        // Signed with the real update key.
        let sums = include_bytes!("../tests-data/SHA256SUMS");
        let sig = include_str!("../tests-data/SHA256SUMS.sig");
        assert!(verify_signature(sums, sig).is_ok());
        let mut tampered = sums.to_vec();
        tampered[0] = b'f';
        assert!(verify_signature(&tampered, sig).is_err());
        assert!(verify_signature(sums, "not base64!").is_err());
    }

    #[test]
    fn assets_must_match_the_signed_list() {
        let sums = include_bytes!("../tests-data/SHA256SUMS");
        let sig = include_str!("../tests-data/SHA256SUMS.sig");
        let listed = std::str::from_utf8(sums).unwrap().split_whitespace().nth(1).unwrap().trim_start_matches('*');
        assert!(verify_asset(sums, sig, listed, b"something else").unwrap_err().contains("signed checksum"));
        assert!(verify_asset(sums, sig, "not-listed", b"x").unwrap_err().contains("isn't in this release"));
        // A list the attacker wrote to match their own file fails on the signature.
        let forged = format!("{}  {listed}\n", "0".repeat(64));
        assert!(verify_asset(forged.as_bytes(), sig, listed, b"x").unwrap_err().contains("SHA256SUMS"));
    }

    #[test]
    fn same_key_as_the_admin_center_updater() {
        let conf = include_str!("../../../apps/admin-center/src-tauri/tauri.conf.json");
        assert!(conf.contains(UPDATE_PUBKEY), "tauri.conf.json's updater pubkey must equal release::UPDATE_PUBKEY");
    }

    #[test]
    fn checksums() {
        let s = "abc  one.zip\nDEF *two.msi\n";
        assert_eq!(checksum_for(s, "two.msi").as_deref(), Some("def"));
        assert_eq!(checksum_for(s, "three"), None);
    }
}
