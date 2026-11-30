# Privacy

- **No telemetry.** OpenDirectory doesn't collect usage data and has no crash reporter.
- **Update checks** are plain HTTPS requests for `latest.json` on GitHub, with no identifiers, once a day at most (you can turn them off). GitHub sees the request like any download.
- **Your directory stays on your servers.** The Admin Center, the apps and the Endpoint Agents talk only to your Management Server, over TLS with its certificate pinned.
- **The Endpoint Agent** reports inventory and compliance to your Management Server: hardware, OS version, installed software and updates, network addresses and security settings. It doesn't read users' files, messages or browsing. The Android agent shows exactly what it reports before you enroll.
- **Logs** leave out passwords, tokens and secrets. **Copy diagnostics** in Settings leaves out names and addresses too.
- **Single sign-on**, when you turn it on, sends people to your identity provider and back. OpenDirectory only reads the account name or email from the ID token.
