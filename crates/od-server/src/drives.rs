//! The drives, partitions and network shares of the Management Server, for
//! choosing where a backup repository goes.

use std::path::Path;

use od_core::Disk;
use sysinfo::Disks;

/// Places that hold the system's own parts and no room for backups.
const OWN: [&str; 8] = ["/tmp", "/boot", "/efi", "/snap", "/run", "/dev", "/var/lib/docker", "/System/Volumes"];

fn usable(mount: &str, file_system: &str) -> bool {
    !["squashfs", "overlay", "tmpfs", "devtmpfs", "iso9660"].contains(&file_system)
        && (mount.starts_with("/run/media/") || !OWN.iter().any(|o| Path::new(mount).starts_with(o)))
}

pub fn list() -> Vec<Disk> {
    let mut found: Vec<(String, Disk)> = vec![];
    for d in Disks::new_with_refreshed_list().list() {
        let mount = d.mount_point().to_string_lossy().into_owned();
        let fs = d.file_system().to_string_lossy().into_owned();
        // Containers have single files mounted from a disk, like /etc/hosts.
        if d.total_space() == 0 || !usable(&mount, &fs) || !d.mount_point().is_dir() {
            continue;
        }
        let disk =
            Disk { mount, total_bytes: d.total_space(), free_bytes: d.available_space(), file_system: fs, removable: d.is_removable() };
        found.push((d.name().to_string_lossy().into_owned(), disk));
    }
    found.sort_by(|a, b| a.1.mount.len().cmp(&b.1.mount.len()).then(a.1.mount.cmp(&b.1.mount)));
    // One partition can be mounted in several places. Where the system itself
    // is on it, the others are parts of the same system. In a container they
    // are the volumes it was given, so all of them matter.
    let system = found.iter().find(|d| d.1.mount == "/").map(|d| d.0.clone());
    found.retain(|(name, d)| d.mount == "/" || Some(name) != system.as_ref());
    let mut out: Vec<Disk> = found.into_iter().map(|d| d.1).collect();
    #[cfg(target_os = "linux")]
    out.extend(shares(&std::fs::read_to_string("/proc/self/mounts").unwrap_or_default()));
    out
}

/// Mounted network shares. Their size isn't asked for: that can hang for
/// minutes when the file server is away.
#[cfg(any(target_os = "linux", test))]
fn shares(mounts: &str) -> Vec<Disk> {
    mounts
        .lines()
        .filter_map(|l| {
            let mut f = l.split(' ').skip(1);
            let (mount, fs) = (f.next()?, f.next()?);
            ["cifs", "smb3", "nfs", "nfs4", "fuse.sshfs"].contains(&fs).then(|| Disk {
                mount: mount.replace("\\040", " ").replace("\\011", "\t").replace("\\134", "\\"),
                file_system: fs.into(),
                ..Default::default()
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_drives_and_shares() {
        assert!(usable("/", "ext4") && usable("/mnt/usb", "exfat") && usable("/run/media/dan/USB", "vfat") && usable("E:\\", "NTFS"));
        assert!(usable("/bootleg", "ext4"));
        assert!(!usable("/boot/efi", "vfat") && !usable("/run/user/1000", "ext4") && !usable("/", "overlay"));
        // A running AppImage is mounted like a disk.
        assert!(!usable("/tmp/.mount_app", "fuse.app.appimage"));

        let m = "//nas/b /mnt/my\\040nas cifs rw 0 0\nnas:/v /mnt/v nfs4 rw 0 0\n/dev/sda1 / ext4 rw 0 0\n";
        let s: Vec<_> = shares(m).into_iter().map(|d| (d.mount, d.file_system)).collect();
        assert_eq!(s, [("/mnt/my nas".into(), "cifs".into()), ("/mnt/v".into(), "nfs4".into())] as [(String, String); 2]);
    }
}
