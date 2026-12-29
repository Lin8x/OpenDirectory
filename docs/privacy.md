# Privacy

- **No telemetry.** OpenDirectory doesn't collect usage data and has no crash reporter.
- **Update checks** are plain HTTPS requests for `latest.json` on GitHub, with no identifiers, once a day at most (you can turn them off). GitHub sees the request like any download.
- **Your directory stays on your servers.** The Admin Center, the apps and the Endpoint Agents talk only to your Management Server, over TLS with its certificate pinned.
- **The Endpoint Agent** reports inventory and compliance to your Management Server: hardware, OS version, installed software and updates, network addresses and security settings. It doesn't read users' files, messages or browsing. The Android agent shows exactly what it reports before you enroll.
- **Security Alerts** is off until a Domain Admin turns it on. It keeps failed sign-ins (account name, address and service) for about an hour, the MAC addresses your DHCP server has seen, and closed alerts for 90 days, or until you undo it for ones set to not alert again. All of it stays on your Management Server, unless you send alerts to Slack, Teams or a webhook.
- **Vulnerability scanning** is off until a Domain Admin turns it on. The Management Server then looks up your endpoints' software: package names and versions go to [OSV](https://osv.dev) (Ubuntu and Debian), and names of common apps, without versions, go to the U.S. National Vulnerability Database. It downloads the public lists from Microsoft, CISA and the macOS release feed SOFA without saying what you run. No host names, users or addresses are sent. Those services see your server's IP address.
- **Logs** leave out passwords, tokens and secrets. **Copy diagnostics** in Settings leaves out names and addresses too.
- **Single sign-on**, when you turn it on, sends people to your identity provider and back. OpenDirectory only reads the account name or email from the ID token.
