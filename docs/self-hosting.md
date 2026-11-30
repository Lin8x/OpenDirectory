# Self-hosting the Management Server

| Where | How |
| --- | --- |
| Inside the desktop Admin Center | Start screen → **Create a new directory**. Turn on **Launch at startup** so it's back after a reboot. |
| A Linux, macOS or Windows server | Install the `opendirectory-server` package (or binary), then `sudo opendirectory-server install-service` and `od init`. |
| Docker, Compose, Portainer, Unraid, TrueNAS, CasaOS | See [DOCKER.md](DOCKER.md). |
| High availability | Add replica servers under **Replication & Failover**. |

Configuration is command-line flags or `OD_*` environment variables (`opendirectory-server --help` lists them). The ones most deployments use:

| Variable | What it does |
| --- | --- |
| `OD_PUBLIC_HOST` | Name or IP endpoints and browsers use to reach the server |
| `OD_TLS_CERT`, `OD_TLS_KEY` | Your own certificate instead of the self-signed one |
| `OD_TRUST_PROXY=1` | Behind a reverse proxy: take the client address from `X-Forwarded-For` |
| `OD_PUBLIC_URL` | The console's public address, for single sign-on redirects behind a proxy |
| `OD_RATE_LIMIT` | Sign-in, setup and enrollment requests per client per minute (default 30) |
| `OD_METRICS=1`, `OD_METRICS_TOKEN` | Prometheus metrics at `/metrics` |
| `OD_LOG_LEVEL`, `OD_LOG_FORMAT=json` | Log level and JSON logs |
| `OD_UPDATE_CHECK=0` | No daily update check (air-gapped networks) |
| `OD_DOCKER_SELF_UPDATE=1` | Let **Update now** replace the container (needs the Docker socket) |

Health checks: `GET /healthz` (process up) and `GET /readyz` (database ready).

Reverse proxies: [Caddy](../packaging/reverse-proxy/Caddyfile), [nginx](../packaging/reverse-proxy/nginx.conf), [Traefik](../packaging/reverse-proxy/traefik-compose.yaml).

Backups: [backups.md](backups.md). Updates: [updating.md](updating.md).
