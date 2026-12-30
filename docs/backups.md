# Backups

OpenDirectory makes two kinds of backups:

- **[Endpoint backups](#endpoint-backups)**, under **Endpoints > Backups**: computers, servers, phones, databases, containers and Proxmox VE guests.
- **[Management Server backups](#management-server-backups)**, under **Replication & Failover > Server Backup**: the directory itself.

Endpoint backups are encrypted with keys that only the Management Server holds. **Back up the Management Server too, to storage that isn't on it.** Without its keys, endpoint backups can't be opened.

## Endpoint backups

Every endpoint needs Endpoint Agent 0.26.0 or later.

### Set one up

1. Open **Endpoints > Backups > New backup job**.
2. Choose the endpoints: pick them, choose organizational units, or cover all endpoints. Endpoints added to the unit later are covered too.
3. Choose what to back up. A preset gives each endpoint the parts that fit it.
4. Choose one or more repositories. Two in different places give you an off-site copy.
5. Set the schedule and the retention policy, then choose **Create job**.
6. Choose **Run now**, wait for **Success**, and do a [test restore](#restore).

### What can be backed up

| Content | Where | Notes |
| --- | --- | --- |
| User profiles | Windows, macOS, Linux | The accounts, whole home folders with app settings, and a list of installed apps. Caches and temporary files are left out. |
| Files and folders | Windows, macOS, Linux, Proxmox VE | Any paths, with exclusions |
| Entire computer | Windows, macOS, Linux | Every file on every built-in drive and partition; removable disks and network shares only if you pick them. It isn't a disk image: to recover, install the system, enroll it and restore the files. |
| Databases | Linux, macOS | PostgreSQL, MySQL, MariaDB, MongoDB and Redis, dumped while they run |
| Docker containers | Windows, macOS, Linux | Volumes, bind mounts and each container's settings. Docker Desktop keeps volumes inside its own virtual machine, so there the job names them and fails; use bind mounts or a command |
| Virtual machines and containers | Proxmox VE | All guests, only some, or all except some, with `vzdump` in snapshot, suspend or stop mode |
| Proxmox VE host configuration | Proxmox VE | Cluster, storage, network and guest settings |
| Shared storage, contacts and call log | Android | Only after the phone's user allows it in the app |
| Custom command | Windows, macOS, Linux, Proxmox VE | Whatever the command prints is the backup |

### Drives and folders

An **Entire computer** backup covers every built-in drive and partition. To change that for one endpoint, choose **Customize** next to it under **Drives and folders** in the job. You see each drive with its size and use, and can tick the ones to back up and add folders on any drive the endpoint can reach. The other endpoints keep the job's choices.

If a drive you picked isn't connected when the backup runs, the rest is backed up and the run is marked **Failed**, so somebody notices. Drives besides the system drive need Endpoint Agent 0.27.0 or later.

### How it works

- **Encryption:** the endpoint encrypts everything before it leaves. The format is restic's repository format, with one repository for each endpoint and storage place.
- **Only what changed is sent.** Each restore point still holds everything.
- **The path:** endpoints send backups through the Management Server, which stores them in the repository. A repository path such as `/mnt/backup` is a path on the Management Server, not on the endpoint. **Add repository** and **Edit** list its drives, partitions and mounted shares with their free space; pick one, then adjust the folder. Changing the folder later doesn't move the backups already there, so copy them first. For a disk that isn't listed, mount it on the Management Server; for a network share, mount it or, on a Windows server, enter `\\server\share`.
- **No connection:** if the repository or the server can't be reached, the encrypted backup waits on the endpoint and is sent later. It stops before the endpoint's disk is full.
- **Missed backups:** an endpoint that was off runs the backup once it's on again.
- **Retention:** keep last, hourly, daily, weekly, monthly and yearly, with the rules of Proxmox VE. Old restore points are removed only after a new backup finishes. A protected restore point always stays.
- **Verification:** part of the stored data is read back and checked every week. **Verify all data** on the endpoint's **Backups** tab checks all of it.
- **Alerts:** three failures in a row, a backup more than a day overdue and a failed verification go to the Audit Log and to webhooks, Slack and Teams.

### Proxmox Backup Server

Every kind of endpoint can store its backups on a Proxmox Backup Server, phones included, because the Management Server passes them on. It needs an API token, which these commands on the Proxmox Backup Server create. Replace `main` with the name of your datastore:

```bash
proxmox-backup-manager user create od@pbs
proxmox-backup-manager user generate-token od@pbs backup
proxmox-backup-manager acl update /datastore/main DatastorePowerUser --auth-id 'od@pbs'
proxmox-backup-manager acl update /datastore/main DatastorePowerUser --auth-id 'od@pbs!backup'
```

The second command prints the token's secret once. In **Backups > Backup repositories**, choose **Add repository > Proxmox Backup Server** and enter the server, the datastore, the token ID `od@pbs!backup` and the secret. Then compare the certificate fingerprint with the one `proxmox-backup-manager cert info` prints.

- Each endpoint is one backup group on the Proxmox side, named after it. A snapshot there holds all of the endpoint's restore points, and the two newest are kept.
- The data is encrypted before it arrives. Proxmox can verify, sync and copy it to tape, but restores are done in OpenDirectory.
- The retention policy of the backup job applies. If you also have a prune job on the Proxmox side, let it keep at least the last snapshot.
- Space is freed by Proxmox's own garbage collection, about a day after old backups are removed. Schedule it on the datastore.

### Restore

Open the endpoint's **Backups** tab and choose **Restore** next to a restore point, or **Restore to another endpoint** to move someone to a new computer.

- Restore everything in it, one part, or browse to one file or folder.
- **Run test restore** reads everything back, checks it and lists what would happen. It changes nothing.
- **Alternate location** puts the files in a folder you choose. **Original location** puts them back where they came from; choose whether to keep both, overwrite or skip files that exist.
- For another person's account, enter it under **Restore to a different account**. The account must exist already.
- A Proxmox guest whose ID is in use gets the next free ID and new network addresses, unless you choose to overwrite. Restored guests aren't started.
- An entire computer can't be restored over the one that's running. Restore it to a folder, or pick files.

Passwords saved in browsers, Windows Hello, keychains and app licenses are tied to the old device and need signing in again.

### Limits

- **Windows:** files that a program has locked are skipped and counted. Databases aren't dumped; use a custom command.
- **Proxmox VE:** bind mounts are never included.
- **Android:** other apps' data and messages can't be read. Android stops long background work unless the user also allows **Let long backups finish**.
- **iPhone and iPad** can't be backed up.

## Management Server backups

**Replication & Failover > Server Backup** in the Admin Center saves the whole configuration (the directory, Group Policy, endpoints, scripts, keys and certificates) to one `.odbackup` file.

- **Encryption:** on by default. The key comes from your passphrase through Argon2id, and the file is sealed with XChaCha20-Poly1305. Keep the passphrase somewhere safe: without it the backup can't be restored.
- **Repositories:** the same ones endpoint backups use: a local folder or SMB/NFS share, SFTP, FTP/FTPS, WebDAV (Nextcloud), S3-compatible storage (AWS, MinIO, Backblaze B2, Cloudflare R2, Wasabi), Proxmox Backup Server, any HTTPS endpoint (PUT or POST, with an optional auth header), Google Drive, OneDrive and Dropbox. Each has a **Test connection** button.
- **Schedules:** manual, hourly, daily, weekly, monthly (31 means the last day), every N minutes, hours, days, weeks or months, or a five-field cron expression in the server's local time. Each job has its own repository and schedule.
- **Retention:** keep the newest N, keep the newest copy of each of the last N days, weeks and months, and delete anything older than N days.
- **Failures:** a failed backup is retried after 5 minutes, 15 minutes and an hour. After three failures in a row, a `backup.failing` event goes to the audit log and to any webhook, Slack or Teams integration. Each job shows its last successful backup and when the next one is due.
- **Missed runs:** if the server was off when a backup was due (for example the Admin Center hosting it was closed), it runs as soon as the server starts again.
- **History:** open a job to see every backup, retry, check and restore, with its size, duration, who started it, what it contained, what retention removed and a log.
- **Restoring:** open a backup in the history and choose **Check backup** first. That's a dry run: it decrypts the file, checks its integrity and shows what's inside without changing anything. A restore keeps the current data in a `pre-restore` folder.

The format carries a version number, and newer servers keep reading older backups.
