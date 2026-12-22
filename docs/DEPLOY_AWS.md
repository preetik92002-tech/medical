# Put MedSono live on AWS (free plan)

You get one small server (EC2 `t3.micro`), a free web address (`<ip>.sslip.io`) and free HTTPS (Caddy + Let's Encrypt).
HTTPS matters: browsers only allow the camera on `https://` pages.

New AWS accounts get up to $200 in credits on the Free plan for 6 months. A `t3.micro` server is covered.
See [AWS Free Tier](https://aws.amazon.com/free/free-tier-faqs/).

## 0. Before you start (5 min)

1. Push this repo to GitHub (public is simplest).
2. In `deploy/user-data.sh`, set `REPO_URL` to your repo, then commit and push.
3. Make an AWS account at [aws.amazon.com/free](https://aws.amazon.com/free/) and pick the **Free plan**.
4. Set a budget alarm: **Billing → Budgets → Create budget → Zero spend budget**, using your email.

## 1. Launch the server (5 min)

In the AWS console: **EC2 → Launch instance**.

| Setting | Value |
|---|---|
| Name | `medsono` |
| Image | **Amazon Linux 2023** |
| Instance type | **t3.micro** (shows "Free tier eligible") |
| Key pair | Create one and download the `.pem` file |
| Network → Security group | Allow **HTTP (80)** and **HTTPS (443)** from anywhere. Allow **SSH (22)** from **My IP** only. |
| Storage | 8 GB gp3 (the default) |
| Advanced → User data | Paste all of `deploy/user-data.sh` |

Click **Launch instance**.

## 2. Wait, then open it (5-10 min)

1. Copy the instance's **Public IPv4 address**, for example `13.201.5.9`.
2. Open `https://13-201-5-9.sslip.io` (dashes instead of dots).
3. The first start builds the app, so give it 5-10 minutes.

## 3. Update after you change the code

```bash
ssh -i medsono.pem ec2-user@<public-ip>
cd /opt/medsono && sudo git pull && cd deploy && sudo docker compose up -d --build
```

## Check or fix

| Problem | Do this |
|---|---|
| Page does not open | `sudo docker compose -f /opt/medsono/deploy/docker-compose.yml ps` |
| See errors | `sudo docker compose -f /opt/medsono/deploy/docker-compose.yml logs --tail 50` |
| Setup script log | `sudo cat /var/log/cloud-init-output.log` |
| HTTPS warning | Wait 2 minutes, because Caddy is still getting the certificate |
| IP changed after a stop/start | Get a free **Elastic IP** while the server runs, or re-run the `.env` step |

## Stop paying (undo)

**EC2 → Instances → medsono → Instance state → Terminate.** This deletes the server and its disk.
Terminating can't be undone. The code stays safe on GitHub.

## Safety

- SSH is open only to your own IP.
- The site has no login. Anyone with the link can use it.
- Camera video stays in each visitor's browser. The server never receives it.
