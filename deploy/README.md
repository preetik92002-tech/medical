# deploy/ — self-host on one small server (AWS EC2 free tier)

| File | Job |
|---|---|
| `docker-compose.yml` | Runs the app container and Caddy. |
| `Caddyfile` | HTTPS and reverse proxy to the app. |
| `user-data.sh` | EC2 first-boot script: installs Docker and starts the stack. |

Full steps: `docs/DEPLOY_AWS.md`. The live site today runs on Vercel instead.
