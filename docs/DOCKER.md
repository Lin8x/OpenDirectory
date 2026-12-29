# Running OpenDirectory in Docker

The Docker image runs the **Management Server** and serves the **Admin Center in your browser** (the web console). The Compose file adds **guacd**, so Windows Remote Desktop (RDP) also works in the browser. It's the easiest way to run OpenDirectory on a NAS, a home server, or any Linux host with Docker, and it works with Docker Compose and Portainer.

> The desktop Admin Center and the `od` CLI can connect to the same server. Endpoint Agents enroll against it exactly as they do with any other Management Server.

## Quick start

```bash
docker run -d --name opendirectory --restart unless-stopped \
  -p 8443:8443 \
  -e OD_PUBLIC_HOST=od.example.lan \
  -v opendirectory-data:/var/lib/opendirectory \
  ghcr.io/lin8x/opendirectory:latest
```

The image is built for **amd64 and arm64** (so it runs on a Raspberry Pi 4/5 and Apple silicon too), on a distroless base with no shell or package manager. It's signed with cosign; see [verify.md](verify.md#container-images). Tags: `latest`, the minor version (`0.14`) and the exact version (`0.14.0`).

1. Open `https://<host>:8443`. The server makes its own certificate, so your browser warns the first time; continue, or supply your own certificate (below).
2. The setup wizard creates your domain, the first Domain Admin and a security baseline.
3. Go to **Enrollment** for the command to run on each computer.

To see the TLS fingerprint the agents and CLI pin:

```bash
docker logs opendirectory | grep fingerprint
```

## Docker Compose (recommended)

The repository has a ready [`compose.yaml`](../compose.yaml) with two services: `opendirectory` (the server and web console) and `guacd` (the RDP helper, reachable only inside the stack):

```bash
OD_PUBLIC_HOST=192.168.1.10 docker compose up -d
```

Use the address other computers will use for `OD_PUBLIC_HOST`. To build the image from source instead of pulling it, uncomment `build: .` in the file.

## Reaching the web console from another computer

1. On any computer on the same network, open `https://<OD_PUBLIC_HOST>:8443/` in a browser.
2. Accept the certificate warning the first time, or give the server your own certificate (see Settings below).
3. Sign in. Domain Admins get the full console. Accounts you've delegated devices to (**Delegation of Control**) get a console with only those devices.

From outside your network, use a VPN or a private network tool such as Tailscale or WireGuard, and open the same address. Forwarding port 8443 on your router works too, but turn on **two-factor sign-in** for every account first (**Settings > Two-factor sign-in**) and use a trusted certificate. Ports 8444 and 8445 (internet access for agents) only serve Endpoint Agents and never the web console.

## Endpoint Agents outside your network

Turn it on in **Settings > Internet access for agents**, then:

- **Port forwarding:** publish `8444:8444` and forward that port on your router.
- **Cloudflare Tunnel:** add the `cloudflared` service the page gives you to your compose file. It reaches the server inside the compose network, so no port is published. The server's service must be called `opendirectory`, as in the included files.
- **Other tunnel or reverse proxy:** publish `8445:8445`, or use `https://opendirectory:8445` from a container in the same compose network.
- **VPN:** install it on the Docker host and enter the host's VPN address with port 8443.

## Remote desktop in the browser

Open an endpoint and pick **Low-latency stream**, **Remote Desktop (RDP)** or **VNC**. Everything travels through the agent's outbound connection, so endpoints open no inbound ports.

- **RDP** goes through `guacd`. The server connects to it with `OD_GUACD`, and guacd connects back to the server for the RDP leg at `OD_GUACD_CALLBACK`. Compose sets both. Without guacd, the RDP option is greyed out and the other two still work.
- **The low-latency stream** needs FFmpeg on the endpoint. It encodes on the endpoint's GPU (NVENC, AMF, Quick Sync, VAAPI or VideoToolbox) and falls back to software.
- **VNC** needs a VNC server on the endpoint, or Screen Sharing on a Mac.

Running the server without Docker? Run guacd next to it and point the server at it:

```bash
docker run -d --name guacd --network host guacamole/guacd:1.6.0
OD_GUACD=127.0.0.1:4822 OD_GUACD_CALLBACK=127.0.0.1 opendirectory-server run
```

## Portainer

1. In Portainer, open **Stacks** and click **Add stack**.
2. Name it `opendirectory`, choose **Web editor**, and paste [`packaging/docker/portainer-stack.yml`](../packaging/docker/portainer-stack.yml).
3. Under **Environment variables**, add `OD_PUBLIC_HOST` with the name or IP your endpoints will use.
4. Click **Deploy the stack**, then open `https://<host>:8443`.

## Unraid, TrueNAS and CasaOS

| Platform | How |
| --- | --- |
| **Unraid** | Copy [`unraid-opendirectory.xml`](../packaging/docker/unraid-opendirectory.xml) to `/boot/config/plugins/dockerMan/templates-user/`, then **Docker → Add Container → Template: OpenDirectory**. It runs as `nobody:users` (99:100), the Unraid default for appdata. |
| **TrueNAS SCALE** (24.10+) | **Apps → Discover Apps → ⋮ → Install via YAML**, and paste [`truenas-compose.yaml`](../packaging/docker/truenas-compose.yaml). Give uid 10001 write access to the dataset. |
| **CasaOS** | **App Store → Custom Install → Import**, and paste [`casaos-compose.yaml`](../packaging/docker/casaos-compose.yaml). |

## Settings

| Variable | Default | What it does |
| --- | --- | --- |
| `OD_PUBLIC_HOST` | detected | Host name or IP put into enrollment commands. Set it in containers, where the detected address is the container's own. |
| `OD_LISTEN` | `0.0.0.0:8443` | Address and port inside the container. |
| `OD_DATA_DIR` | `/var/lib/opendirectory` | Directory database, keys and certificate. **Keep this on a volume.** |
| `OD_TLS_CERT`, `OD_TLS_KEY` | unset | PEM certificate and key to use instead of the self-signed certificate. Mount them read-only. |
| `OD_WEB_UI` | `/usr/share/opendirectory/web` | The web Admin Center. Unset it to run API-only. |
| `OD_GUACD` | unset (`guacd:4822` in Compose) | Where guacd listens. Turns on browser RDP. |
| `OD_TRUST_PROXY` | unset | `1` takes the client address from `X-Forwarded-For`. Set it only behind a reverse proxy. |
| `OD_RATE_LIMIT` | `30` | Sign-in, setup, password-reset and enrollment requests allowed per client address per minute. `0` turns it off. |
| `OD_METRICS`, `OD_METRICS_TOKEN` | unset | `OD_METRICS=1` serves Prometheus metrics at `/metrics`; with a token, scrapers send `Authorization: Bearer <token>`. |
| `OD_LOG_LEVEL`, `OD_LOG_FORMAT` | `info`, text | Log level (`error`, `warn`, `info`, `debug`, `trace`), and `json` for one JSON object per line. |
| `OD_GUACD_CALLBACK` | `127.0.0.1` (`opendirectory` in Compose) | The name or IP guacd uses to reach this server for the RDP connection. |

## Health checks and monitoring

- `GET /healthz` answers `200` while the process is up, and `GET /readyz` answers `200` once the directory database is ready (`503` otherwise). The image's `HEALTHCHECK` uses `opendirectory-server healthcheck`, so `docker ps` shows **healthy**.
- With `OD_METRICS=1`, `GET /metrics` serves Prometheus metrics: users, groups, endpoints, endpoints online, uptime, rate-limited requests and the build version.

## Behind a reverse proxy

Ready-made configurations are in [`packaging/reverse-proxy/`](../packaging/reverse-proxy): [Caddy](../packaging/reverse-proxy/Caddyfile), [nginx](../packaging/reverse-proxy/nginx.conf) and [Traefik](../packaging/reverse-proxy/traefik-compose.yaml). Each one proxies HTTPS to `https://opendirectory:8443`, passes WebSockets (remote shell and desktop), and allows long requests. Set `OD_TRUST_PROXY=1` on the server so the rate limiter and audit log see real client addresses.

Endpoint Agents pin the certificate fingerprint they see, so keep agents on port 8443 directly, or give the server the same certificate the proxy uses (`OD_TLS_CERT`/`OD_TLS_KEY`).

## Backups and updates

- Use **Replication & Failover > Server Backup** in the Admin Center for scheduled, encrypted backups to SFTP, S3, WebDAV and more. Backing up the `opendirectory-data` volume also works. A repository path is a path inside the container, so mount the backup storage into it.
- To update: `docker compose pull && docker compose up -d` (or `docker pull` and re-create the container). The database is migrated automatically on start. The web console tells you when a new version is out.

## Security notes

- The web console uses short sessions, locks out repeated failed sign-ins, supports two-factor sign-in (TOTP authenticator apps, optionally required by policy), and sends strict security headers (CSP, no framing).
- Delegated operators only ever see the endpoints, OUs, groups and users delegated to them, and only with the permissions you ticked. Domain Admin accounts are never in a delegated scope.
- guacd has no published port, and the one-shot connection it makes back to the server is only accepted from guacd's own address.
- Don't publish port 8443 to the internet unless you need endpoints to check in from outside. Use a VPN or restrict it at your firewall.
