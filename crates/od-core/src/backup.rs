//! Device backups: what a job copies from each kind of device, where it goes,
//! when it runs and which backups are kept. (The Management Server's own
//! configuration backup is separate; see `od_server::backup`.)

use std::collections::{BTreeMap, BTreeSet, HashSet};

use chrono::{DateTime, Datelike, Local, TimeZone, Timelike, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::schedule::Schedule;
use crate::{Disk, OsFamily};

/// What a device is, as far as backups go. A Proxmox VE host runs the Linux
/// agent, but its guests are what matters.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Platform {
    Windows,
    Macos,
    Linux,
    ProxmoxVe,
    Android,
}

impl Platform {
    pub fn new(os: OsFamily, proxmox_ve: bool) -> Platform {
        match os {
            OsFamily::Windows => Platform::Windows,
            OsFamily::Macos => Platform::Macos,
            OsFamily::Linux if proxmox_ve => Platform::ProxmoxVe,
            OsFamily::Linux => Platform::Linux,
            OsFamily::Android => Platform::Android,
        }
    }
}

/// One kind of thing a job can back up.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Content {
    /// Accounts, home folders, app settings and the list of installed apps.
    Users,
    /// The paths in [`Selection::paths`].
    Files,
    WholeComputer,
    Databases,
    Containers,
    /// Proxmox VMs and containers.
    Guests,
    ProxmoxHost,
    PhoneFiles,
    Contacts,
    /// Whatever [`Selection::command`] prints.
    Command,
}

impl Content {
    pub const ALL: [Content; 10] = [
        Content::Users,
        Content::Files,
        Content::WholeComputer,
        Content::Databases,
        Content::Containers,
        Content::Guests,
        Content::ProxmoxHost,
        Content::PhoneFiles,
        Content::Contacts,
        Content::Command,
    ];

    pub fn available_on(self, p: Platform) -> bool {
        use Platform::*;
        match self {
            Content::Users | Content::WholeComputer | Content::Databases | Content::Containers => matches!(p, Windows | Macos | Linux),
            Content::Files | Content::Command => p != Android,
            Content::Guests | Content::ProxmoxHost => p == ProxmoxVe,
            Content::PhoneFiles | Content::Contacts => p == Android,
        }
    }
}

/// A ready-made choice of what to back up. The job stores the preset, so each
/// device gets the parts that fit it, including devices added later.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Preset {
    Everything,
    PeoplesFiles,
    AppsAndDatabases,
    VirtualMachines,
    DisasterRecovery,
}

impl Preset {
    pub fn contents(self) -> &'static [Content] {
        use Content::*;
        match self {
            // `Users` is part of `WholeComputer`.
            Preset::Everything => &[WholeComputer, Databases, Containers, Guests, ProxmoxHost, PhoneFiles, Contacts],
            Preset::PeoplesFiles => &[Users, PhoneFiles, Contacts],
            Preset::AppsAndDatabases => &[Databases, Containers],
            Preset::VirtualMachines => &[Guests, ProxmoxHost],
            Preset::DisasterRecovery => &[WholeComputer, Guests, ProxmoxHost],
        }
    }
}

/// Which Proxmox VMs and containers, and how they are held still meanwhile.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Guests {
    pub pick: GuestPick,
    /// VMIDs, for `Only` and `Except`.
    pub ids: BTreeSet<u32>,
    pub mode: GuestMode,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum GuestPick {
    #[default]
    All,
    Only,
    Except,
}

/// The modes of Proxmox's own `vzdump`.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum GuestMode {
    #[default]
    Snapshot,
    Suspend,
    Stop,
}

impl Guests {
    pub fn includes(&self, vmid: u32) -> bool {
        match self.pick {
            GuestPick::All => true,
            GuestPick::Only => self.ids.contains(&vmid),
            GuestPick::Except => !self.ids.contains(&vmid),
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Selection {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub preset: Option<Preset>,
    /// On their own without a preset, or on top of it.
    #[serde(default)]
    pub contents: BTreeSet<Content>,
    #[serde(default)]
    pub paths: Vec<String>,
    /// Patterns to leave out.
    #[serde(default)]
    pub exclude: Vec<String>,
    #[serde(default)]
    pub command: String,
    #[serde(default)]
    pub guests: Guests,
    /// Endpoints whose drives and folders were picked for them alone.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub locations: BTreeMap<Uuid, Locations>,
}

/// The drives and folders of one endpoint, instead of the job's own.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Locations {
    /// Where each drive or partition is mounted: `D:\\` or `/srv`.
    #[serde(default)]
    pub drives: BTreeSet<String>,
    #[serde(default)]
    pub paths: Vec<String>,
}

/// What a job comes down to on one device.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct DeviceScope {
    pub contents: BTreeSet<Content>,
    pub paths: Vec<String>,
    pub drives: Drives,
}

/// The drives a device backs up on top of [`Content::WholeComputer`], which
/// only covers the system drive and what is mounted inside it.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Drives {
    pub mounts: Vec<String>,
    /// Drives to leave out, wherever they are mounted.
    #[serde(default)]
    pub skip: Vec<String>,
    /// Someone picked these, so one that isn't there is a failure.
    #[serde(default)]
    pub picked: bool,
}

/// Folders of a system that a whole computer leaves out, though disks can be
/// mounted in them.
pub const LINUX_MOUNTS: [&str; 2] = ["/mnt", "/media"];

/// Is `path` the folder `dir` or something in it?
pub fn within(path: &str, dir: &str) -> bool {
    let dir = dir.trim_end_matches(['/', '\\']);
    path.strip_prefix(dir).is_some_and(|r| r.is_empty() || r.starts_with(['/', '\\']))
}

fn system_drive(d: &Disk) -> bool {
    d.mount == "/" || d.mount.eq_ignore_ascii_case("C:\\")
}

fn network(d: &Disk) -> bool {
    let fs = d.file_system.to_ascii_lowercase();
    fs.starts_with("nfs") || fs.starts_with("smb") || ["cifs", "afpfs", "webdav", "fuse.sshfs", "9p", "ceph", "glusterfs"].contains(&&*fs)
}

impl Selection {
    /// What one device copies. Unless someone picked its drives, a whole
    /// computer is every disk that is built in.
    pub fn for_device(&self, id: Uuid, p: Platform, disks: &[Disk]) -> DeviceScope {
        let mut contents = self.for_platform(p);
        if p == Platform::Android {
            return DeviceScope { contents, ..Default::default() };
        }
        // macOS shows its system disk twice.
        let disks: Vec<&Disk> = disks.iter().filter(|d| !d.mount.starts_with("/System/Volumes/")).collect();
        let (picked, own) = (self.locations.get(&id), |d: &&&Disk| !system_drive(d));
        let mut paths = self.paths.clone();
        let mut skip = vec![];
        let wanted: Vec<String> = match picked {
            Some(l) => {
                paths = l.paths.clone();
                let sys = |m: &String| m == "/" || m.eq_ignore_ascii_case("C:\\");
                if l.drives.iter().any(sys) {
                    contents.insert(Content::WholeComputer);
                } else {
                    contents.remove(&Content::WholeComputer);
                }
                skip = disks.iter().filter(own).map(|d| d.mount.clone()).filter(|m| !l.drives.contains(m)).collect();
                l.drives.iter().filter(|m| !sys(m)).cloned().collect()
            }
            None if contents.contains(&Content::WholeComputer) => {
                disks.iter().filter(own).filter(|d| !d.removable && !network(d)).map(|d| d.mount.clone()).collect()
            }
            None => vec![],
        };
        if picked.is_some() {
            if paths.is_empty() {
                contents.remove(&Content::Files);
            } else {
                contents.insert(Content::Files);
            }
        }
        // Disks mounted inside the system drive come with it.
        let whole = contents.contains(&Content::WholeComputer);
        let covered = |m: &str| {
            whole
                && matches!(p, Platform::Linux | Platform::ProxmoxVe)
                && !LINUX_MOUNTS.iter().chain(&["/run", "/tmp"]).any(|d| within(m, d))
                && !skip.iter().any(|s| within(m, s))
        };
        let mounts: Vec<String> = wanted.into_iter().filter(|m| !covered(m)).collect();
        if picked.is_some() && !mounts.is_empty() {
            contents.insert(Content::Files);
        }
        DeviceScope { contents, paths, drives: Drives { mounts, skip, picked: picked.is_some() } }
    }

    /// What this job copies from one kind of device. Empty means the device
    /// would have no backup, which the job editor warns about.
    pub fn for_platform(&self, p: Platform) -> BTreeSet<Content> {
        let preset = self.preset.map(|x| x.contents()).unwrap_or_default();
        preset.iter().copied().chain(self.contents.iter().copied()).filter(|c| c.available_on(p)).collect()
    }
}

/// Which devices a job covers.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Scope {
    Endpoints {
        ids: Vec<Uuid>,
    },
    /// Everything in these OUs, including endpoints added later.
    OrgUnits {
        ids: Vec<Uuid>,
    },
    All,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Job {
    pub id: Uuid,
    pub name: String,
    /// The name follows the chosen devices until someone types one.
    #[serde(default)]
    pub auto_name: bool,
    pub enabled: bool,
    pub scope: Scope,
    pub what: Selection,
    /// More than one keeps a second copy elsewhere.
    pub destinations: Vec<Uuid>,
    pub schedule: Schedule,
    pub keep: Keep,
}

/// A job's name from what it covers: "FS-01 and web-01", or "FS-01, web-01,
/// pve-01 and 2 others" when there are more than three or they get long.
pub fn auto_name(names: &[String]) -> String {
    const MAX: usize = 40;
    let mut n = names.len().min(3);
    while n > 1 && names[..n].join(", ").chars().count() > MAX {
        n -= 1;
    }
    let shown = names[..n].join(", ");
    match (names.len() - n, n) {
        (0, 0 | 1) => shown,
        (0, _) => format!("{} and {}", names[..n - 1].join(", "), names[n - 1]),
        (1, _) => format!("{shown} and 1 other"),
        (rest, _) => format!("{shown} and {rest} others"),
    }
}

// ---------------------------------------------------------------- server <-> agent

/// A job as one device gets it: resolved to what fits that device.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeviceJob {
    pub id: Uuid,
    pub name: String,
    pub contents: BTreeSet<Content>,
    #[serde(default)]
    pub paths: Vec<String>,
    #[serde(default)]
    pub drives: Drives,
    #[serde(default)]
    pub exclude: Vec<String>,
    #[serde(default)]
    pub command: String,
    #[serde(default)]
    pub guests: Guests,
    pub schedule: Schedule,
    pub repos: Vec<DeviceRepo>,
    /// Goes up when an admin presses "Back up now".
    #[serde(default)]
    pub run_now: u32,
}

/// Where a device's backups go. One repository for each device and
/// destination, so no device can read another's.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeviceRepo {
    pub id: Uuid,
    pub destination: String,
    pub password: String,
}

/// One part of a run, stored as its own snapshot.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct BackupPart {
    /// The snapshot's id in the repository.
    pub id: String,
    pub content: Content,
    /// Which one, where there are several: a VM, a database.
    #[serde(default)]
    pub item: String,
    pub taken_at: DateTime<Utc>,
    pub total_bytes: u64,
    pub added_bytes: u64,
    pub files: u64,
    #[serde(default)]
    pub unreadable: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RunState {
    Running,
    /// Taken, and waiting on the device until the destination answers.
    Queued,
    Done,
    Failed,
}

/// How one run is going at one destination.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RunReport {
    pub run_id: Uuid,
    pub job_id: Uuid,
    pub repo_id: Uuid,
    pub state: RunState,
    pub started_at: DateTime<Utc>,
    #[serde(default)]
    pub message: String,
    #[serde(default)]
    pub parts: Vec<BackupPart>,
    #[serde(default)]
    pub next_run_at: Option<DateTime<Utc>>,
}

/// How to put a backup back.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct RestoreOptions {
    /// Where to: empty for where it came from.
    pub folder: String,
    /// Put the person's files in this account's home folder instead.
    pub as_user: String,
    pub existing: Existing,
    /// Install the apps from the list in the backup.
    pub apps: bool,
    /// Change nothing; report what would happen and what wouldn't work.
    pub test: bool,
}

/// What to do about a file that is already there.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Existing {
    #[default]
    KeepBoth,
    Replace,
    Skip,
}

/// The first Endpoint Agent that can run backup jobs.
pub const MIN_AGENT: &str = "0.26.0";
/// The first agent that can back up drives besides the system drive.
pub const DRIVES_AGENT: &str = "0.27.0";

/// How many backups to keep, with the rules of Proxmox VE and Proxmox Backup
/// Server: the options apply in this order, each keeps the newest backup of
/// each of its periods, and periods an earlier option already covers don't
/// count. All zero keeps everything.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Keep {
    pub last: u32,
    pub hourly: u32,
    pub daily: u32,
    pub weekly: u32,
    pub monthly: u32,
    pub yearly: u32,
}

/// A stored backup, as far as [`Keep`] is concerned.
#[derive(Debug, Clone)]
pub struct Snapshot {
    pub id: String,
    pub taken_at: DateTime<Utc>,
    /// Never removed, and doesn't count toward the limits.
    pub protected: bool,
}

impl Keep {
    pub fn everything(&self) -> bool {
        *self == Keep::default()
    }

    /// The backups to remove. Run this only after a new backup has finished,
    /// with the backups of one device and job.
    pub fn expired(&self, snapshots: &[Snapshot]) -> Vec<String> {
        self.expired_in(snapshots, &Local)
    }

    fn expired_in<Z: TimeZone>(&self, snapshots: &[Snapshot], zone: &Z) -> Vec<String> {
        if self.everything() {
            return vec![];
        }
        let mut list: Vec<&Snapshot> = snapshots.iter().filter(|s| !s.protected).collect();
        list.sort_by(|a, b| b.taken_at.cmp(&a.taken_at).then_with(|| b.id.cmp(&a.id)));
        let mut kept = vec![false; list.len()];

        type Period = (i32, u32, u32);
        // `last` counts backups, not periods.
        for k in kept.iter_mut().take(self.last as usize) {
            *k = true;
        }
        let mut rule = |count: u32, period: &dyn Fn(&DateTime<Z>) -> Period| {
            if count == 0 {
                return;
            }
            let of: Vec<Period> = list.iter().map(|s| period(&s.taken_at.with_timezone(zone))).collect();
            let covered: HashSet<Period> = of.iter().zip(&kept).filter(|(_, k)| **k).map(|(p, _)| *p).collect();
            let mut found = HashSet::new();
            for (i, p) in of.iter().enumerate() {
                if kept[i] || covered.contains(p) || found.contains(p) {
                    continue;
                }
                if found.len() >= count as usize {
                    break;
                }
                found.insert(*p);
                kept[i] = true;
            }
        };
        rule(self.hourly, &|t| (t.year(), t.ordinal(), t.hour()));
        rule(self.daily, &|t| (t.year(), t.ordinal(), 0));
        rule(self.weekly, &|t| (t.iso_week().year(), t.iso_week().week(), 0));
        rule(self.monthly, &|t| (t.year(), t.month(), 0));
        rule(self.yearly, &|t| (t.year(), 0, 0));
        list.iter().zip(&kept).filter(|(_, k)| !**k).map(|(s, _)| s.id.clone()).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Duration;

    fn names(n: &[&str]) -> Vec<String> {
        n.iter().map(|s| s.to_string()).collect()
    }

    /// One backup every `step`, newest first, named by age.
    fn every(step: Duration, n: i32) -> Vec<Snapshot> {
        let now = Utc.with_ymd_and_hms(2026, 12, 29, 2, 0, 0).unwrap();
        (0..n).map(|i| Snapshot { id: i.to_string(), taken_at: now - step * i, protected: false }).collect()
    }

    fn kept(k: Keep, all: &[Snapshot]) -> Vec<usize> {
        let gone = k.expired_in(all, &Utc);
        (0..all.len()).filter(|i| !gone.contains(&all[*i].id)).collect()
    }

    #[test]
    fn everything_fits_each_platform() {
        let s = Selection { preset: Some(Preset::Everything), ..Default::default() };
        let on = |p| s.for_platform(p).into_iter().collect::<Vec<_>>();
        assert_eq!(on(Platform::Windows), [Content::WholeComputer, Content::Databases, Content::Containers]);
        assert_eq!(on(Platform::ProxmoxVe), [Content::Guests, Content::ProxmoxHost]);
        assert_eq!(on(Platform::Android), [Content::PhoneFiles, Content::Contacts]);
        // Extra paths go on top of a preset, where the device has them.
        let s = Selection { contents: [Content::Files].into(), ..s };
        assert!(s.for_platform(Platform::ProxmoxVe).contains(&Content::Files));
        assert!(!s.for_platform(Platform::Android).contains(&Content::Files));
    }

    #[test]
    fn drives_of_a_device() {
        let disk = |m: &str, fs: &str, removable| Disk { mount: m.into(), file_system: fs.into(), removable, ..Default::default() };
        let (a, b) = (Uuid::from_u128(1), Uuid::from_u128(2));
        let mut s =
            Selection { contents: [Content::WholeComputer, Content::Files].into(), paths: vec!["/data".into()], ..Default::default() };
        let win = [disk("C:\\", "NTFS", false), disk("D:\\", "NTFS", false), disk("E:\\", "exFAT", true)];
        let nix = [
            disk("/", "ext4", false),
            disk("/home", "xfs", false),
            disk("/mnt/data", "ext4", false),
            disk("/mnt/nas", "nfs4", false),
            disk("/srv", "xfs", false),
            disk("/srv/db", "xfs", false),
        ];
        // Not picked: every built-in disk. What's inside "/" comes with it.
        let x = s.for_device(a, Platform::Windows, &win);
        assert_eq!((x.drives.mounts, x.drives.picked), (vec!["D:\\".to_string()], false));
        assert_eq!(s.for_device(a, Platform::Linux, &nix).drives.mounts, ["/mnt/data"]);
        // Picked for one endpoint, the rest stay as they were.
        let l = Locations { drives: ["/".into(), "/srv/db".into(), "/mnt/nas".into()].into(), paths: vec![] };
        s.locations.insert(b, l);
        let x = s.for_device(b, Platform::Linux, &nix);
        assert!(x.contents.contains(&Content::WholeComputer) && x.paths.is_empty() && x.drives.picked);
        assert_eq!(x.drives.skip, ["/home", "/mnt/data", "/srv"]);
        assert_eq!(x.drives.mounts, ["/mnt/nas", "/srv/db"]);
        assert_eq!(s.for_device(a, Platform::Linux, &nix).paths, ["/data"]);
        // Without the system drive, and with a disk that is gone.
        s.locations.insert(b, Locations { drives: ["F:\\".into()].into(), paths: vec!["C:\\Apps".into()] });
        let x = s.for_device(b, Platform::Windows, &win);
        assert_eq!((x.contents, x.drives.mounts), ([Content::Files].into(), vec!["F:\\".to_string()]));
        assert_eq!(x.paths, ["C:\\Apps"]);
        assert!(within("/srv/db", "/srv") && !within("/srv2", "/srv") && within("D:\\x", "D:\\"));
    }

    #[test]
    fn every_platform_and_content_has_a_match() {
        use Platform::*;
        for c in Content::ALL {
            assert!([Windows, Macos, Linux, ProxmoxVe, Android].iter().any(|p| c.available_on(*p)), "{c:?}");
        }
        let vms = Selection { preset: Some(Preset::VirtualMachines), ..Default::default() };
        assert!(vms.for_platform(Windows).is_empty());
        assert_eq!(Platform::new(OsFamily::Linux, true), ProxmoxVe);
    }

    #[test]
    fn names_jobs_after_devices() {
        assert_eq!(auto_name(&[]), "");
        assert_eq!(auto_name(&names(&["FS-01"])), "FS-01");
        assert_eq!(auto_name(&names(&["FS-01", "web-01"])), "FS-01 and web-01");
        assert_eq!(auto_name(&names(&["a", "b", "c"])), "a, b and c");
        assert_eq!(auto_name(&names(&["a", "b", "c", "d"])), "a, b, c and 1 other");
        assert_eq!(auto_name(&names(&["a", "b", "c", "d", "e"])), "a, b, c and 2 others");
        let long = "RECEPTION-DESKTOP-01";
        assert_eq!(auto_name(&names(&[long, long, "x"])), format!("{long} and 2 others"));
    }

    #[test]
    fn keeps_like_proxmox() {
        // The example in the Proxmox VE docs: daily backups kept for ten years.
        let all = every(Duration::days(1), 5000);
        let k = Keep { last: 3, daily: 13, weekly: 8, monthly: 11, yearly: 9, ..Default::default() };
        let left = kept(k, &all);
        assert_eq!(left.len(), 3 + 13 + 8 + 11 + 9);
        // The first 16 days are covered day by day, by `last` and then `daily`.
        assert_eq!(left[..16], (0..16).collect::<Vec<_>>());
        assert!(all[0].taken_at - all[*left.last().unwrap()].taken_at > Duration::days(9 * 365));
    }

    #[test]
    fn newest_of_each_period_survives() {
        // Every 6 hours: the newest of a day is its last one.
        let all = every(Duration::hours(6), 40);
        assert_eq!(kept(Keep { daily: 2, ..Default::default() }, &all), [0, 1]);
        // `last` already covers the 29th, so daily moves on to older days.
        assert_eq!(kept(Keep { last: 1, daily: 1, ..Default::default() }, &all), [0, 1]);
        assert_eq!(kept(Keep { last: 2, ..Default::default() }, &all), [0, 1]);
    }

    #[test]
    fn protected_and_keep_everything() {
        let mut all = every(Duration::days(1), 5);
        assert_eq!(kept(Keep::default(), &all).len(), 5);
        all[4].protected = true;
        // The protected one stays and doesn't use up a slot.
        assert_eq!(kept(Keep { last: 2, ..Default::default() }, &all), [0, 1, 4]);
        // Never the newest.
        for k in [Keep { yearly: 1, ..Default::default() }, Keep { hourly: 1, ..Default::default() }] {
            assert_eq!(kept(k, &all)[0], 0);
        }
    }
}
