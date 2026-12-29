//! Folders that only the service itself and administrators can open. They
//! hold repository passwords and files on their way to or from a backup.

use std::path::Path;

use anyhow::{bail, Context, Result};

/// Make `dir` a private folder. One that someone else put there first, or a
/// link to another place, isn't trusted.
pub fn private_dir(dir: &Path) -> Result<()> {
    if let Some(p) = dir.parent() {
        std::fs::create_dir_all(p).with_context(|| format!("create {}", p.display()))?;
    }
    if dir.symlink_metadata().is_ok_and(|m| !m.is_dir()) {
        bail!("{} is in the way: it isn't a folder", dir.display());
    }
    protect(dir).with_context(|| format!("protect {}", dir.display()))
}

/// A new, empty private folder for temporary files, removed when dropped.
pub struct PrivateTemp(std::path::PathBuf);

impl PrivateTemp {
    pub fn new() -> Result<PrivateTemp> {
        let p = std::env::temp_dir().join(format!("od-{}", uuid::Uuid::new_v4()));
        private_dir(&p)?;
        Ok(PrivateTemp(p))
    }

    pub fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for PrivateTemp {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[cfg(unix)]
fn protect(dir: &Path) -> Result<()> {
    use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
    match std::fs::DirBuilder::new().mode(0o700).create(dir) {
        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {}
        r => return Ok(r?),
    }
    Ok(std::fs::set_permissions(dir, std::fs::Permissions::from_mode(0o700))?)
}

#[cfg(windows)]
fn protect(dir: &Path) -> Result<()> {
    if dir.exists() {
        match windows::state(dir)? {
            windows::State::Private => return Ok(()),
            windows::State::Open => return windows::close(dir),
            // Whoever owns a folder can open it up again at any time.
            windows::State::NotOurs => std::fs::remove_dir_all(dir)?,
        }
    }
    windows::create(dir)
}

#[cfg(windows)]
mod windows {
    use std::os::windows::ffi::OsStrExt;
    use std::path::Path;
    use std::ptr::null_mut;

    use anyhow::Result;
    use windows_sys::Win32::Foundation::{CloseHandle, LocalFree, ERROR_SUCCESS, PSID};
    use windows_sys::Win32::Security::Authorization::{
        ConvertSidToStringSidW, ConvertStringSecurityDescriptorToSecurityDescriptorW, GetNamedSecurityInfoW, SetNamedSecurityInfoW,
        SE_FILE_OBJECT,
    };
    use windows_sys::Win32::Security::{
        EqualSid, GetSecurityDescriptorControl, GetSecurityDescriptorDacl, GetTokenInformation, IsWellKnownSid, TokenUser,
        WinBuiltinAdministratorsSid, WinLocalSystemSid, DACL_SECURITY_INFORMATION, OWNER_SECURITY_INFORMATION,
        PROTECTED_DACL_SECURITY_INFORMATION, SECURITY_ATTRIBUTES, SE_DACL_PROTECTED, TOKEN_QUERY, TOKEN_USER,
    };
    use windows_sys::Win32::Storage::FileSystem::CreateDirectoryW;
    use windows_sys::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};

    /// Full control for SYSTEM and Administrators, also for everything
    /// inside, and nothing from the parent folder.
    const ONLY_ADMINS: &str = "D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)";

    /// The account this program runs as. The desktop app hosts a server
    /// without being an administrator.
    fn me() -> Result<Vec<u64>> {
        let mut token = 0;
        // SAFETY: the handle is closed below; `buf` is aligned and as large
        // as it says.
        unsafe {
            if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) == 0 {
                return Err(std::io::Error::last_os_error().into());
            }
            let (mut buf, mut len) = (vec![0u64; 32], 0);
            let ok = GetTokenInformation(token, TokenUser, buf.as_mut_ptr() as _, (buf.len() * 8) as u32, &mut len);
            let e = std::io::Error::last_os_error();
            CloseHandle(token);
            if ok == 0 {
                return Err(e.into());
            }
            Ok(buf)
        }
    }

    /// The SID in what `me` returned.
    fn sid(me: &[u64]) -> PSID {
        // SAFETY: Windows filled the buffer with a TOKEN_USER.
        unsafe { (*(me.as_ptr() as *const TOKEN_USER)).User.Sid }
    }

    pub enum State {
        Private,
        Open,
        NotOurs,
    }

    fn wide(s: &std::ffi::OsStr) -> Vec<u16> {
        s.encode_wide().chain([0]).collect()
    }

    fn error(code: u32) -> anyhow::Error {
        std::io::Error::from_raw_os_error(code as i32).into()
    }

    /// A security descriptor that Windows allocated.
    struct Descriptor(*mut core::ffi::c_void);
    impl Drop for Descriptor {
        fn drop(&mut self) {
            // SAFETY: allocated by the call that filled it in, freed once.
            unsafe { LocalFree(self.0 as _) };
        }
    }

    fn only_admins() -> Result<Descriptor> {
        let (user, mut text, mut sd) = (me()?, null_mut(), null_mut());
        // SAFETY: the SID is valid while `user` lives; `text` ends in 0 and
        // is freed once.
        let user = unsafe {
            if ConvertSidToStringSidW(sid(&user), &mut text) == 0 {
                return Err(std::io::Error::last_os_error().into());
            }
            let n = (0..).take_while(|i| *text.add(*i) != 0).count();
            let s = String::from_utf16_lossy(std::slice::from_raw_parts(text, n));
            LocalFree(text as _);
            s
        };
        let text = wide(format!("{ONLY_ADMINS}(A;OICI;FA;;;{user})").as_ref());
        // SAFETY: `text` ends in 0 and `sd` receives the new descriptor.
        if unsafe { ConvertStringSecurityDescriptorToSecurityDescriptorW(text.as_ptr(), 1, &mut sd, null_mut()) } == 0 {
            return Err(std::io::Error::last_os_error().into());
        }
        Ok(Descriptor(sd))
    }

    pub fn create(dir: &Path) -> Result<()> {
        let (name, sd) = (wide(dir.as_os_str()), only_admins()?);
        let sa = SECURITY_ATTRIBUTES {
            nLength: std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32,
            lpSecurityDescriptor: sd.0,
            bInheritHandle: 0,
        };
        // SAFETY: both pointers are valid for the call.
        if unsafe { CreateDirectoryW(name.as_ptr(), &sa) } == 0 {
            return Err(std::io::Error::last_os_error().into());
        }
        Ok(())
    }

    pub fn state(dir: &Path) -> Result<State> {
        let (name, mut owner, mut sd) = (wide(dir.as_os_str()), null_mut(), null_mut());
        let what = OWNER_SECURITY_INFORMATION | DACL_SECURITY_INFORMATION;
        // SAFETY: `name` ends in 0; `owner` points into `sd`, which outlives it.
        let r =
            unsafe { GetNamedSecurityInfoW(name.as_ptr(), SE_FILE_OBJECT, what, &mut owner, null_mut(), null_mut(), null_mut(), &mut sd) };
        if r != ERROR_SUCCESS {
            return Err(error(r));
        }
        let sd = Descriptor(sd);
        let user = me()?;
        // SAFETY: `owner` is a valid SID inside `sd`, the other one inside `user`.
        let ours = unsafe {
            IsWellKnownSid(owner, WinLocalSystemSid) != 0
                || IsWellKnownSid(owner, WinBuiltinAdministratorsSid) != 0
                || EqualSid(owner, sid(&user)) != 0
        };
        if !ours {
            return Ok(State::NotOurs);
        }
        let (mut control, mut revision) = (0, 0);
        // SAFETY: `sd` is valid and the other two receive the result.
        if unsafe { GetSecurityDescriptorControl(sd.0, &mut control, &mut revision) } == 0 {
            return Err(std::io::Error::last_os_error().into());
        }
        Ok(if control & SE_DACL_PROTECTED != 0 { State::Private } else { State::Open })
    }

    /// Replaces the permissions of the folder and of everything in it.
    pub fn close(dir: &Path) -> Result<()> {
        let (name, sd) = (wide(dir.as_os_str()), only_admins()?);
        let (mut present, mut acl, mut default) = (0, null_mut(), 0);
        // SAFETY: `acl` points into `sd`, which outlives the next call.
        unsafe {
            if GetSecurityDescriptorDacl(sd.0, &mut present, &mut acl, &mut default) == 0 {
                return Err(std::io::Error::last_os_error().into());
            }
            let what = DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION;
            match SetNamedSecurityInfoW(name.as_ptr() as _, SE_FILE_OBJECT, what, null_mut(), null_mut(), acl, null_mut()) {
                ERROR_SUCCESS => Ok(()),
                e => Err(error(e)),
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// What the folder and a file in it allow, in the system's own words.
    #[cfg(windows)]
    fn check(d: &Path) {
        std::fs::write(d.join("secret"), "x").unwrap();
        for p in [d.to_path_buf(), d.join("secret")] {
            // S-1-1-0 Everyone, -11 Authenticated Users, -32-545 Users.
            for sid in ["*S-1-1-0", "*S-1-5-11", "*S-1-5-32-545"] {
                let o = std::process::Command::new("icacls").arg(&p).args(["/findsid", sid]).output().unwrap();
                let t = String::from_utf8_lossy(&o.stdout).to_string();
                assert!(!t.contains("SID Found"), "{sid} can open {}: {t}", p.display());
            }
            let o = std::process::Command::new("icacls").arg(&p).output().unwrap();
            let t = String::from_utf8_lossy(&o.stdout).to_string();
            assert!(t.contains("SYSTEM") && t.contains("Administrators") && t.matches(":(").count() <= 3, "{t}");
        }
    }
    #[cfg(unix)]
    fn check(d: &Path) {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(d.metadata().unwrap().permissions().mode() & 0o777, 0o700);
    }

    #[test]
    fn only_admins_can_open_a_private_folder() {
        let t = PrivateTemp::new().unwrap();
        check(t.path());
        // One that was made without protection gets it, with its contents.
        let open = std::env::temp_dir().join(format!("od-open-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir(&open).unwrap();
        std::fs::write(open.join("secret"), "x").unwrap();
        private_dir(&open).unwrap();
        check(&open);
        private_dir(&open).unwrap();
        assert!(open.join("secret").exists());
        std::fs::remove_dir_all(open).unwrap();

        let kept = t.path().to_path_buf();
        drop(t);
        assert!(!kept.exists());
    }

    #[cfg(unix)]
    #[test]
    fn a_link_is_not_a_private_folder() {
        let t = PrivateTemp::new().unwrap();
        std::os::unix::fs::symlink("/tmp", t.path().join("x")).unwrap();
        assert!(private_dir(&t.path().join("x")).is_err());
    }
}
