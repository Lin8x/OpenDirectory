//! Which apps are looked up in the National Vulnerability Database, and how
//! they are recognised on Windows and macOS.

use od_core::vuln::InstalledPackage;

pub struct App {
    pub label: &'static str,
    /// `vendor:product` in the CPE dictionary.
    pub cpe: &'static str,
    /// winget ids (also as a prefix followed by a dot) and Homebrew names.
    ids: &'static [&'static str],
    /// How the name in the OS's list of programs starts.
    names: &'static [&'static str],
}

const fn app(label: &'static str, cpe: &'static str, ids: &'static [&'static str], names: &'static [&'static str]) -> App {
    App { label, cpe, ids, names }
}

pub const APPS: &[App] = &[
    app("Google Chrome", "google:chrome", &["google.chrome", "google-chrome"], &["google chrome"]),
    app("Microsoft Edge", "microsoft:edge_chromium", &["microsoft.edge", "microsoft-edge"], &["microsoft edge"]),
    app("Mozilla Firefox", "mozilla:firefox", &["mozilla.firefox", "firefox", "firefox@esr"], &["mozilla firefox", "firefox"]),
    app(
        "Mozilla Thunderbird",
        "mozilla:thunderbird",
        &["mozilla.thunderbird", "thunderbird", "thunderbird@esr"],
        &["mozilla thunderbird", "thunderbird"],
    ),
    app("Brave", "brave:brave", &["brave.brave", "brave-browser"], &["brave"]),
    app("Opera", "opera:opera_browser", &["opera.opera", "opera"], &["opera stable"]),
    app("Vivaldi", "vivaldi:vivaldi", &["vivaldi.vivaldi", "vivaldi"], &["vivaldi"]),
    app("7-Zip", "7-zip:7-zip", &["7zip.7zip", "sevenzip"], &["7-zip"]),
    app("WinRAR", "rarlab:winrar", &["rarlab.winrar"], &["winrar"]),
    app("VLC media player", "videolan:vlc_media_player", &["videolan.vlc", "vlc"], &["vlc media player", "vlc"]),
    app("Notepad++", "notepad-plus-plus:notepad\\+\\+", &["notepad++.notepad++"], &["notepad++"]),
    app("PuTTY", "putty:putty", &["putty.putty", "putty"], &["putty release"]),
    app("WinSCP", "winscp:winscp", &["winscp.winscp"], &["winscp"]),
    app("FileZilla", "filezilla-project:filezilla_client", &["timkosse.filezilla.client"], &["filezilla"]),
    app("Wireshark", "wireshark:wireshark", &["wiresharkfoundation.wireshark", "wireshark", "wireshark-app"], &["wireshark"]),
    app("Git", "git-scm:git", &["git.git", "git"], &["git version", "git"]),
    app("Python", "python:python", &["python.python", "python"], &["python 3"]),
    app("Node.js", "nodejs:node.js", &["openjs.nodejs", "node"], &["node.js"]),
    app("PHP", "php:php", &["php.php", "php"], &[]),
    app("Go", "golang:go", &["golang.go", "go"], &["go programming language"]),
    app("LibreOffice", "libreoffice:libreoffice", &["thedocumentfoundation.libreoffice", "libreoffice"], &["libreoffice"]),
    app("GIMP", "gimp:gimp", &["gimp.gimp", "gimp"], &["gimp"]),
    app("Inkscape", "inkscape:inkscape", &["inkscape.inkscape", "inkscape"], &["inkscape"]),
    app("Audacity", "audacityteam:audacity", &["audacity.audacity", "audacity"], &["audacity"]),
    app("Blender", "blender:blender", &["blenderfoundation.blender", "blender"], &["blender"]),
    app("OBS Studio", "obsproject:obs_studio", &["obsproject.obsstudio", "obs"], &["obs studio"]),
    app("KeePass", "keepass:keepass", &["dominikreichl.keepass"], &["keepass password safe"]),
    app("KeePassXC", "keepassxc:keepassxc", &["keepassxcteam.keepassxc", "keepassxc"], &["keepassxc"]),
    app("Zoom Workplace", "zoom:workplace_desktop", &["zoom.zoom", "zoom"], &["zoom workplace", "zoom.us"]),
    app("TeamViewer", "teamviewer:teamviewer", &["teamviewer.teamviewer", "teamviewer"], &["teamviewer"]),
    app("AnyDesk", "anydesk:anydesk", &["anydesk.anydesk", "anydesk"], &["anydesk"]),
    app("RustDesk", "rustdesk:rustdesk", &["rustdesk.rustdesk", "rustdesk"], &["rustdesk"]),
    app("Docker Desktop", "docker:docker_desktop", &["docker.dockerdesktop", "docker-desktop"], &["docker desktop"]),
    app(
        "Oracle VirtualBox",
        "oracle:vm_virtualbox",
        &["oracle.virtualbox", "virtualbox"],
        &["oracle vm virtualbox", "oracle virtualbox", "virtualbox"],
    ),
    app("VMware Workstation", "vmware:workstation", &["vmware.workstationpro"], &["vmware workstation"]),
    app(
        "Visual Studio Code",
        "microsoft:visual_studio_code",
        &["microsoft.visualstudiocode", "visual-studio-code"],
        &["microsoft visual studio code", "visual studio code"],
    ),
    app("PowerShell 7", "microsoft:powershell", &["microsoft.powershell", "powershell"], &["powershell 7"]),
    app("OpenVPN", "openvpn:openvpn", &["openvpntechnologies.openvpn", "openvpn"], &["openvpn 2"]),
    app("Tailscale", "tailscale:tailscale", &["tailscale.tailscale", "tailscale", "tailscale-app"], &["tailscale"]),
    app("curl", "haxx:curl", &["curl.curl", "curl"], &[]),
    app("OpenSSL", "openssl:openssl", &["shininglight.openssl", "openssl@3", "openssl@3.5"], &["openssl 3"]),
    app("ImageMagick", "imagemagick:imagemagick", &["imagemagick.imagemagick", "imagemagick"], &["imagemagick"]),
    app("FFmpeg", "ffmpeg:ffmpeg", &["gyan.ffmpeg", "ffmpeg"], &[]),
    app("Foxit PDF Reader", "foxit:pdf_reader", &["foxit.foxitreader", "foxitreader"], &["foxit pdf reader"]),
    app("iTerm2", "iterm2:iterm2", &["iterm2"], &["iterm"]),
];

/// The app this package is, if it's one that is looked up.
pub fn find(p: &InstalledPackage) -> Option<&'static App> {
    let id = p.id.to_ascii_lowercase();
    let name = p.name.to_ascii_lowercase();
    // Beta channels have versions of their own.
    if ["beta", "canary", "nightly", "insiders", "webview2", "update"].iter().any(|w| name.contains(w) || id.contains(w)) {
        return None;
    }
    if !id.is_empty() {
        if let Some(a) = APPS.iter().find(|a| a.ids.iter().any(|i| id == *i || id.strip_prefix(i).is_some_and(|r| r.starts_with('.')))) {
            return Some(a);
        }
    }
    APPS.iter().find(|a| {
        a.names.iter().any(|n| name.strip_prefix(n).is_some_and(|r| r.is_empty() || r.starts_with([' ', '.', '(', '-'])))
            && (a.label != "Git" || name == "git" || name.starts_with("git version"))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn apps_are_recognised() {
        let p = |name: &str, id: &str| InstalledPackage { name: name.into(), id: id.into(), ..Default::default() };
        let l = |name: &str, id: &str| find(&p(name, id)).map(|a| a.label);
        assert_eq!(l("Mozilla Firefox (x64 en-US)", "Mozilla.Firefox"), Some("Mozilla Firefox"));
        assert_eq!(l("Python 3.12.4", "Python.Python.3.12"), Some("Python"));
        assert_eq!(l("7-Zip 24.08 (x64)", ""), Some("7-Zip"));
        assert_eq!(l("git", "git"), Some("Git"));
        assert_eq!(l("GitHub Desktop", ""), None);
        assert_eq!(l("Git Extensions", ""), None);
        assert_eq!(l("Google Chrome Beta", "Google.Chrome.Beta"), None);
        assert_eq!(l("Microsoft Edge WebView2 Runtime", ""), None);
        assert_eq!(l("VLC media player", ""), Some("VLC media player"));
    }
}
