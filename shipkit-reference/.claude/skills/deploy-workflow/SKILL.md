---
name: deploy-workflow
description: "Deploy apps: nginx, systemd, SSL — automated deployment to your Linux server"
---

# Deploy Workflow

**Prerequisites:**
- Linux server (Ubuntu/Debian recommended)
- nginx installed and running
- Wildcard SSL certificate (or per-subdomain cert via certbot)
- Bun installed on server (`curl -fsSL https://bun.sh/install | bash`)

**Variables to set before running:**
```bash
APP_NAME="my-app"           # Your app name
DOMAIN="YOUR_DOMAIN"        # e.g., mycompany.com
WEB_PORT=4001               # Port for Next.js frontend
API_PORT=4002               # Port for Elysia.js API
SERVER_USER="ubuntu"        # Your server username
```

## Deploy a new app

### Step 1: Create nginx config

```bash
sudo tee /etc/nginx/conf.d/${APP_NAME}.conf << EOF
server {
    listen 443 ssl;
    server_name ${APP_NAME}.${DOMAIN};

    # Update SSL paths for your certificate
    ssl_certificate /etc/letsencrypt/live/${DOMAIN}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/${DOMAIN}/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:${WEB_PORT};
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        proxy_cache_bypass \$http_upgrade;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:${API_PORT}/api/;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
    }
}

server {
    listen 80;
    server_name ${APP_NAME}.${DOMAIN};
    return 301 https://\$host\$request_uri;
}
EOF

sudo nginx -t && sudo nginx -s reload
```

### Step 2: Create systemd services

```bash
# API service
mkdir -p ~/.config/systemd/user

cat > ~/.config/systemd/user/${APP_NAME}-api.service << EOF
[Unit]
Description=${APP_NAME} API
After=network.target

[Service]
Type=simple
WorkingDirectory=/home/${SERVER_USER}/apps/${APP_NAME}/apps/api
ExecStart=/home/${SERVER_USER}/.bun/bin/bun run start
Restart=on-failure
RestartSec=5
Environment=NODE_ENV=production
Environment=PORT=${API_PORT}

[Install]
WantedBy=default.target
EOF

# Web (Next.js) service
cat > ~/.config/systemd/user/${APP_NAME}-web.service << EOF
[Unit]
Description=${APP_NAME} Web
After=network.target

[Service]
Type=simple
WorkingDirectory=/home/${SERVER_USER}/apps/${APP_NAME}/apps/web
ExecStart=/home/${SERVER_USER}/.bun/bin/bun run start
Restart=on-failure
RestartSec=5
Environment=NODE_ENV=production
Environment=PORT=${WEB_PORT}

[Install]
WantedBy=default.target
EOF

systemctl --user daemon-reload
systemctl --user enable ${APP_NAME}-api ${APP_NAME}-web
systemctl --user start ${APP_NAME}-api ${APP_NAME}-web
```

### Step 3: Verify

```bash
# Check service status
systemctl --user status ${APP_NAME}-api ${APP_NAME}-web

# Check the site responds
curl -s -o /dev/null -w "%{http_code}" https://${APP_NAME}.${DOMAIN}
```

## Update an existing app

```bash
cd ~/apps/${APP_NAME}
git pull  # or rsync from local
bun run build
systemctl --user restart ${APP_NAME}-api ${APP_NAME}-web
```

## Remove an app

```bash
systemctl --user stop ${APP_NAME}-api ${APP_NAME}-web
systemctl --user disable ${APP_NAME}-api ${APP_NAME}-web
rm ~/.config/systemd/user/${APP_NAME}-*.service
systemctl --user daemon-reload
sudo rm /etc/nginx/conf.d/${APP_NAME}.conf
sudo nginx -s reload
# Optional cleanup:
# rm -rf ~/apps/${APP_NAME}
# psql -U YOUR_DB_USER -c "DROP DATABASE app_${APP_NAME};"
```

## Cloudflare DNS (if using Cloudflare)

To add a subdomain via Cloudflare API:

```bash
CF_ZONE_ID="YOUR_CF_ZONE_ID"
CF_TOKEN="YOUR_CF_TOKEN"
SERVER_IP="YOUR_SERVER_IP"

curl -s -X POST "https://api.cloudflare.com/client/v4/zones/${CF_ZONE_ID}/dns_records" \
  -H "Authorization: Bearer ${CF_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{
    "type": "A",
    "name": "'"${APP_NAME}.${DOMAIN}"'",
    "content": "'"${SERVER_IP}"'",
    "ttl": 1,
    "proxied": true
  }'
```

## SSL with Certbot (if not using wildcard)

```bash
sudo certbot --nginx -d ${APP_NAME}.${DOMAIN}
```

Or for wildcard (requires DNS challenge):
```bash
sudo certbot certonly --dns-cloudflare \
  --dns-cloudflare-credentials ~/.secrets/certbot/cloudflare.ini \
  -d "*.${DOMAIN}" -d "${DOMAIN}"
```
