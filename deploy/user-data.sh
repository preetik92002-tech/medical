#!/bin/bash
# EC2 "User data" script for Amazon Linux 2023. Paste it when launching the server.
# It installs Docker, downloads MedSono and starts it with free HTTPS.
# CHANGE THIS LINE to your own repository:
REPO_URL="https://github.com/YOUR-USERNAME/medsono.git"
set -euxo pipefail

dnf install -y docker git
systemctl enable --now docker
mkdir -p /usr/local/lib/docker/cli-plugins
curl -fsSL "https://github.com/docker/compose/releases/latest/download/docker-compose-linux-$(uname -m)" -o /usr/local/lib/docker/cli-plugins/docker-compose
chmod +x /usr/local/lib/docker/cli-plugins/docker-compose

# 1 GB of swap, so building fits in the t3.micro's 1 GB memory
if [ ! -f /swapfile ]; then fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile && echo '/swapfile swap swap defaults 0 0' >> /etc/fstab; fi

git clone --depth 1 "$REPO_URL" /opt/medsono
cd /opt/medsono/deploy

# Free hostname from the public IP: 13.201.5.9 -> 13-201-5-9.sslip.io
TOKEN=$(curl -sX PUT http://169.254.169.254/latest/api/token -H "X-aws-ec2-metadata-token-ttl-seconds: 300")
IP=$(curl -s -H "X-aws-ec2-metadata-token: $TOKEN" http://169.254.169.254/latest/meta-data/public-ipv4)
echo "DOMAIN=${IP//./-}.sslip.io" > .env

docker compose up -d --build
echo "MedSono will be at https://${IP//./-}.sslip.io" > /opt/medsono/URL.txt
