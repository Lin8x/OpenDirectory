# Backups

**Backup & Restore** in the Admin Center saves the whole configuration (the directory, Group Policy, endpoints, scripts, keys and certificates) to one `.odbackup` file.

- **Encryption:** on by default. The key comes from your passphrase through Argon2id, and the file is sealed with XChaCha20-Poly1305. Keep the passphrase somewhere safe: without it the backup can't be restored.
- **Destinations:** a local folder or SMB/NFS share, SFTP, FTP/FTPS, WebDAV (Nextcloud), S3-compatible storage (AWS, MinIO, Backblaze B2, Cloudflare R2, Wasabi), any HTTPS endpoint (PUT or POST, with an optional auth header), Google Drive, OneDrive and Dropbox. Each has a **Test connection** button.
- **Schedules:** manual, hourly, daily, weekly, monthly (31 means the last day), every N minutes, hours, days, weeks or months, or a five-field cron expression in the server's local time. Each plan has its own destination and schedule.
- **Retention:** keep the newest N, keep the newest copy of each of the last N days, weeks and months, and delete anything older than N days.
- **Failures:** a failed backup is retried after 5 minutes, 15 minutes and an hour. After three failures in a row, a `backup.failing` event goes to the audit log and to any webhook, Slack or Teams integration. Each plan shows its last successful backup and when the next one is due.
- **Missed runs:** if the server was off when a backup was due (for example the Admin Center hosting it was closed), it runs as soon as the server starts again.
- **Restoring:** choose a backup and **Check** it first. That's a dry run: it decrypts the file, checks its integrity and shows what's inside without changing anything. A restore keeps the current data in a `pre-restore` folder.

The format carries a version number, and newer servers keep reading older backups.

Phones and tablets don't make backups: the Android and iOS apps are read-only, and the server already backs everything up.
