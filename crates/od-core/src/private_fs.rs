//! Files and folders that only the service and local administrators may open.
//!
//! The Management Server and the Endpoint Agent keep keys and credentials in
//! their data folders. On Unix these get owner-only modes. On Windows the
//! folder gets its own access list (SYSTEM and Administrators, nothing
//! inherited), because folders under `C:\ProgramData` otherwise inherit
//! access for every local user.

use std::io::{self, Write};
use std::path::Path;

/// Write a file only its owner can read. On Unix a new file is created with
/// that mode, so it's never readable by others, not even briefly. On Windows
/// the file inherits its folder's access list (see [`lock_dir`]).
pub fn write(path: &Path, data: &[u8]) -> io::Result<()> {
    let mut o = std::fs::OpenOptions::new();
    o.write(true).create(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        o.mode(0o600);
    }
    let mut f = o.open(path)?;
    // An existing file keeps its old mode when opened, so set it before writing.
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        f.set_permissions(std::fs::Permissions::from_mode(0o600))?;
    }
    f.write_all(data)
}

/// Whether `dir` is a folder we may lock down: our default one, or one that
/// is new, empty or already holds one of `markers`. An administrator can
/// point a data folder anywhere, and locking a shared folder would cut
/// others off from their files.
fn is_ours(dir: &Path, default: &Path, markers: &[&str]) -> bool {
    if dir == default {
        return true;
    }
    if dir.parent().is_none() {
        return false;
    }
    match std::fs::read_dir(dir) {
        Ok(mut rd) => rd.next().is_none() || markers.iter().any(|m| dir.join(m).exists()),
        Err(e) => e.kind() == io::ErrorKind::NotFound,
    }
}

/// Create `dir` if needed and lock it down. `mode` is the Unix mode; on
/// Windows only SYSTEM and Administrators keep access, to the folder and to
/// everything already in it. `Ok(false)` means the folder was left as it is
/// because it holds other files too.
pub fn lock_dir(dir: &Path, default: &Path, markers: &[&str], mode: u32) -> io::Result<bool> {
    let ours = is_ours(dir, default, markers);
    #[cfg(windows)]
    if ours && dir == default {
        // `C:\ProgramData\OpenDirectory`: whoever controls it could swap our folder.
        if let Some(p) = dir.parent().filter(|p| p.file_name().is_some_and(|n| n == "OpenDirectory")) {
            std::fs::create_dir_all(p)?;
            windows::lock(p, false)?;
        }
    }
    std::fs::create_dir_all(dir)?;
    if !ours {
        return Ok(false);
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(dir, std::fs::Permissions::from_mode(mode))?;
    }
    #[cfg(windows)]
    windows::lock(dir, true)?;
    let _ = mode;
    Ok(true)
}

#[cfg(windows)]
mod windows {
    use std::io;
    use std::os::windows::ffi::OsStrExt;
    use std::os::windows::fs::MetadataExt;
    use std::path::Path;

    use windows_sys::Win32::Foundation::{CloseHandle, LocalFree, HANDLE, LUID, PSID};
    use windows_sys::Win32::Security::Authorization::{
        ConvertStringSecurityDescriptorToSecurityDescriptorW, SetNamedSecurityInfoW, SDDL_REVISION_1, SE_FILE_OBJECT,
    };
    use windows_sys::Win32::Security::{
        AdjustTokenPrivileges, GetSecurityDescriptorDacl, GetSecurityDescriptorOwner, LookupPrivilegeValueW, ACL,
        DACL_SECURITY_INFORMATION, LUID_AND_ATTRIBUTES, OWNER_SECURITY_INFORMATION, PROTECTED_DACL_SECURITY_INFORMATION,
        PSECURITY_DESCRIPTOR, SE_PRIVILEGE_ENABLED, TOKEN_ADJUST_PRIVILEGES, TOKEN_PRIVILEGES, TOKEN_QUERY,
    };
    use windows_sys::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};

    /// Owner Administrators; full control for SYSTEM and Administrators only.
    const DIR_SDDL: &str = "O:BAD:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)";
    const FILE_SDDL: &str = "O:BAD:P(A;;FA;;;SY)(A;;FA;;;BA)";
    const REPARSE_POINT: u32 = 0x400;

    fn wide(s: &std::ffi::OsStr) -> Vec<u16> {
        s.encode_wide().chain(Some(0)).collect()
    }

    /// Lets an administrator take over files someone else owns and denied
    /// access to. Without these privileges the calls below still work for
    /// ordinary files, so failures are ignored.
    fn enable_privileges() {
        // SAFETY: the token handle is checked before use and closed once; all
        // pointers are to live locals of the documented types.
        unsafe {
            let mut token: HANDLE = 0;
            if OpenProcessToken(GetCurrentProcess(), TOKEN_ADJUST_PRIVILEGES | TOKEN_QUERY, &mut token) == 0 {
                return;
            }
            for name in ["SeTakeOwnershipPrivilege", "SeRestorePrivilege"] {
                let name = wide(name.as_ref());
                let mut luid = LUID { LowPart: 0, HighPart: 0 };
                if LookupPrivilegeValueW(std::ptr::null(), name.as_ptr(), &mut luid) != 0 {
                    let tp = TOKEN_PRIVILEGES {
                        PrivilegeCount: 1,
                        Privileges: [LUID_AND_ATTRIBUTES { Luid: luid, Attributes: SE_PRIVILEGE_ENABLED }],
                    };
                    AdjustTokenPrivileges(token, 0, &tp, 0, std::ptr::null_mut(), std::ptr::null_mut());
                }
            }
            CloseHandle(token);
        }
    }

    fn apply(path: &Path, sddl: &str) -> io::Result<()> {
        let (name, sddl) = (wide(path.as_os_str()), wide(sddl.as_ref()));
        // SAFETY: both strings are NUL-terminated and outlive the calls. The
        // owner and DACL pointers point into `sd`, which is freed last.
        unsafe {
            let mut sd: PSECURITY_DESCRIPTOR = std::ptr::null_mut();
            if ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl.as_ptr(), SDDL_REVISION_1, &mut sd, std::ptr::null_mut()) == 0 {
                return Err(io::Error::last_os_error());
            }
            let (mut owner, mut dacl, mut present, mut defaulted): (PSID, *mut ACL, i32, i32) =
                (std::ptr::null_mut(), std::ptr::null_mut(), 0, 0);
            let ok = GetSecurityDescriptorOwner(sd, &mut owner, &mut defaulted) != 0
                && GetSecurityDescriptorDacl(sd, &mut present, &mut dacl, &mut defaulted) != 0
                && present != 0
                && !dacl.is_null();
            let res = if ok {
                // The owner first: an owner can always rewrite the access list.
                let set = |info, owner, dacl: *mut ACL| {
                    SetNamedSecurityInfoW(name.as_ptr(), SE_FILE_OBJECT, info, owner, std::ptr::null_mut(), dacl, std::ptr::null())
                };
                match set(OWNER_SECURITY_INFORMATION, owner, std::ptr::null_mut()) {
                    0 => set(DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION, std::ptr::null_mut(), dacl),
                    e => e,
                }
            } else {
                io::Error::last_os_error().raw_os_error().unwrap_or(87) as u32
            };
            LocalFree(sd as _);
            if res == 0 {
                Ok(())
            } else {
                Err(io::Error::from_raw_os_error(res as i32))
            }
        }
    }

    pub fn lock(dir: &Path, contents: bool) -> io::Result<()> {
        enable_privileges();
        // A link here would redirect the service's files somewhere else.
        if std::fs::symlink_metadata(dir)?.file_attributes() & REPARSE_POINT != 0 {
            return Err(io::Error::other(format!("{} is a link, not a folder", dir.display())));
        }
        apply(dir, DIR_SDDL)?;
        if contents {
            walk(dir)?;
        }
        Ok(())
    }

    /// Existing files keep their old owner and access list, so set each one.
    /// Links aren't followed.
    fn walk(dir: &Path) -> io::Result<()> {
        let mut first_err = None;
        for e in std::fs::read_dir(dir)?.flatten() {
            let p = e.path();
            let Ok(m) = std::fs::symlink_metadata(&p) else { continue };
            if m.file_attributes() & REPARSE_POINT != 0 {
                continue;
            }
            let r = if m.is_dir() { apply(&p, DIR_SDDL).and_then(|()| walk(&p)) } else { apply(&p, FILE_SDDL) };
            if let Err(e) = r {
                first_err.get_or_insert_with(|| io::Error::new(e.kind(), format!("{}: {e}", p.display())));
            }
        }
        first_err.map_or(Ok(()), Err)
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    fn mode(p: &Path) -> u32 {
        std::fs::metadata(p).unwrap().permissions().mode() & 0o777
    }

    #[test]
    fn locks_our_folders_and_leaves_shared_ones() {
        let base = std::env::temp_dir().join(format!("od-private-{}", uuid::Uuid::new_v4()));
        let default = base.join("default");
        assert!(lock_dir(&default, &default, &["m"], 0o700).unwrap());
        assert_eq!(mode(&default), 0o700);

        let shared = base.join("shared");
        std::fs::create_dir_all(&shared).unwrap();
        std::fs::set_permissions(&shared, std::fs::Permissions::from_mode(0o755)).unwrap();
        std::fs::write(shared.join("photo.jpg"), b"x").unwrap();
        assert!(!lock_dir(&shared, &default, &["m"], 0o700).unwrap());
        assert_eq!(mode(&shared), 0o755);
        std::fs::write(shared.join("m"), b"x").unwrap();
        assert!(lock_dir(&shared, &default, &["m"], 0o700).unwrap());
        assert_eq!(mode(&shared), 0o700);

        // Also tightens a file that was already there.
        let f = base.join("f");
        std::fs::write(&f, b"old").unwrap();
        std::fs::set_permissions(&f, std::fs::Permissions::from_mode(0o644)).unwrap();
        write(&f, b"new").unwrap();
        assert_eq!((mode(&f), std::fs::read(&f).unwrap()), (0o600, b"new".to_vec()));
        let _ = std::fs::remove_dir_all(base);
    }
}

#[cfg(all(test, windows))]
mod windows_tests {
    use super::*;

    /// Needs an elevated administrator, as CI runners are.
    #[test]
    fn only_system_and_administrators_keep_access() {
        let dir = std::env::temp_dir().join(format!("od-private-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(dir.join("sub")).unwrap();
        std::fs::write(dir.join("sub").join("agent.json"), b"secret").unwrap();
        assert!(lock_dir(&dir, &dir, &[], 0o700).unwrap());
        write(&dir.join("new.json"), b"secret").unwrap();
        for p in [dir.clone(), dir.join("sub"), dir.join("sub").join("agent.json"), dir.join("new.json")] {
            // SDDL: SY is SYSTEM, BA is Administrators; no other trustee may appear.
            let out = std::process::Command::new("powershell")
                .args(["-NoProfile", "-Command", &format!("(Get-Acl -LiteralPath '{}').Sddl", p.display())])
                // PowerShell 7 sets this for its children, and Windows PowerShell can't use it.
                .env_remove("PSModulePath")
                .output()
                .unwrap();
            let sddl = String::from_utf8_lossy(&out.stdout).trim().to_string();
            let dacl = sddl.split("D:").nth(1).unwrap_or_default();
            let who: Vec<&str> = dacl.split('(').skip(1).filter_map(|a| a.split(')').next()?.rsplit(';').next()).collect();
            assert!(!who.is_empty() && who.iter().all(|w| ["SY", "BA"].contains(w)), "{}: {sddl}", p.display());
        }
        let _ = std::fs::remove_dir_all(dir);
    }
}
