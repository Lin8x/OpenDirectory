//! Settings > Appearance > App icon: switches the icon of the running app.
//!
//! Windows and Linux change the window and taskbar icon, and the tray icon if
//! there is one. macOS changes the Dock icon. The installed icon (Start menu,
//! Finder, application menu) belongs to the installer and stays as it is.
//! The pictures are exported by scripts/icons.sh.

use tauri::AppHandle;

/// The pictures for one version of the icon, or nothing for the default.
macro_rules! alternates {
    ($($name:literal: $png:literal, $mac:literal;)+) => {
        fn known(variant: &str) -> bool {
            variant == "default" || [$($name),+].contains(&variant)
        }

        #[cfg(not(target_os = "macos"))]
        fn picture(variant: &str) -> Option<tauri::image::Image<'static>> {
            match variant {
                $($name => Some(tauri::include_image!($png)),)+
                _ => None,
            }
        }

        #[cfg(target_os = "macos")]
        fn picture(variant: &str) -> Option<&'static [u8]> {
            match variant {
                $($name => Some(include_bytes!($mac).as_slice()),)+
                _ => None,
            }
        }
    };
}
alternates! {
    "dark": "icons/alt/dark.png", "../icons/alt/dark-macos.png";
    "light": "icons/alt/light.png", "../icons/alt/light-macos.png";
    "minimal": "icons/alt/minimal.png", "../icons/alt/minimal-macos.png";
    "teal": "icons/alt/teal.png", "../icons/alt/teal-macos.png";
    "forest": "icons/alt/forest.png", "../icons/alt/forest-macos.png";
    "sunset": "icons/alt/sunset.png", "../icons/alt/sunset-macos.png";
    "grape": "icons/alt/grape.png", "../icons/alt/grape-macos.png";
}

#[tauri::command]
pub fn set_app_icon(app: AppHandle, variant: String) -> Result<(), String> {
    if !known(&variant) {
        return Err(format!("There's no app icon called {variant}."));
    }
    apply(&app, &variant)
}

#[cfg(not(target_os = "macos"))]
fn apply(app: &AppHandle, variant: &str) -> Result<(), String> {
    use tauri::Manager;
    let Some(icon) = picture(variant).or_else(|| app.default_window_icon().cloned()) else {
        return Ok(());
    };
    for w in app.webview_windows().values() {
        w.set_icon(icon.clone()).map_err(|e| e.to_string())?;
    }
    if let Some(tray) = app.tray_by_id(crate::TRAY_ID) {
        tray.set_icon(Some(icon)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(target_os = "macos")]
fn apply(app: &AppHandle, variant: &str) -> Result<(), String> {
    use objc2::{AllocAnyThread, MainThreadMarker};
    use objc2_app_kit::{NSApplication, NSImage};
    use objc2_foundation::NSData;
    let png = picture(variant);
    app.run_on_main_thread(move || {
        let Some(mtm) = MainThreadMarker::new() else { return };
        // No image puts the app's own icon back.
        let image = png.and_then(|b| NSImage::initWithData(NSImage::alloc(), &NSData::with_bytes(b)));
        unsafe { NSApplication::sharedApplication(mtm).setApplicationIconImage(image.as_deref()) };
    })
    .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    #[test]
    fn every_version_has_a_picture() {
        for v in ["dark", "light", "minimal", "teal", "forest", "sunset", "grape"] {
            assert!(super::known(v) && super::picture(v).is_some(), "{v}");
        }
        assert!(super::known("default") && super::picture("default").is_none());
        assert!(!super::known("../secret"));
    }
}
