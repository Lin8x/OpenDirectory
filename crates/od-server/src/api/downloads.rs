//! Agent downloads served by the Management Server itself, so devices get
//! the agent from your own server instead of the internet.

use axum::http::header;
use axum::response::IntoResponse;

/// The Android agent, bundled at build time (`./scripts/build-android.sh`).
const ANDROID_APK: &[u8] = include_bytes!("../../assets/opendirectory-agent-android.apk");

/// The bundled agent as an update for phones: (bytes, SHA-256).
pub(crate) fn android_build() -> (&'static [u8], &'static str) {
    static SHA: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    (ANDROID_APK, SHA.get_or_init(|| crate::crypto::sha256_hex(ANDROID_APK)))
}

/// No sign-in: a phone downloads this before it's enrolled. It contains no
/// secrets; enrolling still needs a token.
pub async fn android_apk() -> impl IntoResponse {
    (
        [
            (header::CONTENT_TYPE, "application/vnd.android.package-archive"),
            (header::CONTENT_DISPOSITION, "attachment; filename=\"opendirectory-agent.apk\""),
        ],
        ANDROID_APK,
    )
}
