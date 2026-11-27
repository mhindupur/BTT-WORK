# NUCLICK fresh install on EC2 (split DNS + Nginx)

Use this when the existing setup is messy and you want a **clean install**.

| Host | Role |
|------|------|
| `https://nuclick.bttcabs.com` | Frontend (`fleet-web/dist`) |
| `https://apinuclick.bttcabs.com` | API (`fleet-api` → `127.0.0.1:4000`) |

```
Browser → nuclick.bttcabs.com          → Nginx → fleet-web/dist (static)
       → apinuclick.bttcabs.com/api…   → Nginx → fleet-api :4000 → MySQL
       → apinuclick.bttcabs.com/uploads → Nginx → fleet-api static files
```

DNS A records for both hostnames → this EC2 Elastic IP.

---

## A. Clean the old setup (on the EC2 server)

SSH in, then run:

```bash
# Stop app processes
pm2 delete all 2>/dev/null || true
pm2 save --force 2>/dev/null || true
pkill -f 'node src/index.js' 2>/dev/null || true
pkill -f vite 2>/dev/null || true

# Disable ALL old Nginx sites (keep folders; just unlink)
sudo rm -f /etc/nginx/sites-enabled/*
# Optional: archive old site files
sudo mkdir -p /root/nginx-backup-$(date +%Y%m%d)
sudo cp -a /etc/nginx/sites-available/. /root/nginx-backup-$(date +%Y%m%d)/ 2>/dev/null || true

# Temporary default so Nginx still starts
sudo tee /etc/nginx/sites-available/default >/dev/null <<'EOF'
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name _;
    return 200 'nuclick host ready — configure sites next\n';
    add_header Content-Type text/plain;
}
EOF
sudo ln -sf /etc/nginx/sites-available/default /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

**Optional — wipe app files and start from git again** (keeps MySQL data unless you also drop the DB):

```bash
# Backup current .env if any
sudo cp -a /opt/btt/BTT-WORK/fleet-api/.env /root/fleet-api.env.bak 2>/dev/null || true

# Remove old tree (or rename)
sudo mv /opt/btt/BTT-WORK /opt/btt/BTT-WORK.bak-$(date +%Y%m%d%H%M) 2>/dev/null || true
sudo mkdir -p /opt/btt
```

**Optional — wipe database** (destroys all vehicles/users — only if you want empty DB):

```bash
sudo mysql -e "DROP DATABASE IF EXISTS btt_fleet; CREATE DATABASE btt_fleet CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
```

---

## B. Base packages (skip if already installed)

```bash
sudo apt update
sudo apt install -y git curl build-essential nginx mysql-server

# Node 20
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm install -g pm2

sudo systemctl enable --now mysql nginx
node -v && npm -v && mysql --version
```

---

## C. Clone / place the app under `/opt/btt/BTT-WORK`

**If `/opt/btt/BTT-WORK` already exists** (most common — skip `git clone`):

```bash
cd /opt/btt/BTT-WORK
git remote -v
# should show: https://github.com/mhindupur/BTT-WORK.git

git fetch origin
git checkout cursor/btt-fleet-proposal
git pull origin cursor/btt-fleet-proposal
```

**Only if the folder does not exist** — clone with the full URL (do **not** copy `…` from chat summaries):

```bash
sudo mkdir -p /opt/btt
sudo chown -R ubuntu:ubuntu /opt/btt
cd /opt/btt
git clone https://github.com/mhindupur/BTT-WORK.git BTT-WORK
cd BTT-WORK
git fetch origin
git checkout cursor/btt-fleet-proposal
git pull origin cursor/btt-fleet-proposal
```

If the repo is already elsewhere (`~/BTT-WORK`), sync once:

```bash
rsync -a --delete \
  --exclude node_modules --exclude fleet-api/uploads --exclude fleet-api/.env \
  ~/BTT-WORK/ /opt/btt/BTT-WORK/
cd /opt/btt/BTT-WORK
git checkout cursor/btt-fleet-proposal
git pull origin cursor/btt-fleet-proposal
```

---

## D. MySQL database + user

```bash
sudo mysql <<'SQL'
CREATE DATABASE IF NOT EXISTS btt_fleet CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'btt'@'localhost' IDENTIFIED BY 'CHANGE_ME_DB_PASSWORD';
CREATE USER IF NOT EXISTS 'btt'@'127.0.0.1' IDENTIFIED BY 'CHANGE_ME_DB_PASSWORD';
ALTER USER 'btt'@'localhost' IDENTIFIED BY 'CHANGE_ME_DB_PASSWORD';
ALTER USER 'btt'@'127.0.0.1' IDENTIFIED BY 'CHANGE_ME_DB_PASSWORD';
GRANT ALL PRIVILEGES ON btt_fleet.* TO 'btt'@'localhost';
GRANT ALL PRIVILEGES ON btt_fleet.* TO 'btt'@'127.0.0.1';
FLUSH PRIVILEGES;
SQL
```

Load schema + migrations:

```bash
cd /opt/btt/BTT-WORK
mysql -ubtt -pCHANGE_ME_DB_PASSWORD -h 127.0.0.1 btt_fleet < fleet-db/schema.sql
for m in fleet-db/migration_0*.sql; do
  echo "Applying $m"
  mysql -ubtt -pCHANGE_ME_DB_PASSWORD -h 127.0.0.1 btt_fleet < "$m" || true
done
```

---

## E. API `.env` (one clean file — no duplicate keys)

```bash
cd /opt/btt/BTT-WORK/fleet-api
cp .env.example .env
nano .env
```

**Important:**
- `.env.example` may show port **3308** (Docker). On EC2 MySQL is **3306**.
- If the DB password contains `@`, `!`, `#`, `/`, etc., **URL-encode** them in `DATABASE_URL` (e.g. `@` → `%40`, `!` → `%21`). Otherwise the host/port parse wrong and you get connection errors.

**Use exactly this shape** (replace secrets; **only one** `PUBLIC_WEB_ORIGIN`):

```env
PORT=4000
DATABASE_URL=mysql://btt:CHANGE_ME_DB_PASSWORD@127.0.0.1:3306/btt_fleet
JWT_SECRET=CHANGE_ME_LONG_RANDOM_STRING

PUBLIC_WEB_ORIGIN=https://nuclick.bttcabs.com
PAYMENT_PUBLIC_BASE_URL=https://nuclick.bttcabs.com

UPLOAD_DIR=./uploads
WHATSAPP_PROVIDER=stub

ADMIN_EMAIL=admin@btt.fleet
ADMIN_PASSWORD=Admin@123
DEMO_SM_EMAIL=supervisor@btt.fleet
DEMO_SM_PASSWORD=Supervisor@123
DEMO_AM_EMAIL=account@btt.fleet
DEMO_AM_PASSWORD=Account@123

INDIANAPI_IFSC_URL=https://ifsc.indianapi.in/ifsc
INDIANAPI_IFSC_KEY=YOUR_INDIANAPI_KEY
```

Install, seed, start with PM2:

```bash
cd /opt/btt/BTT-WORK/fleet-api
npm install --omit=dev
npm run seed
mkdir -p uploads

# After editing .env: delete + start (do not only `restart` — PM2 can keep a stale DATABASE_URL)
unset DATABASE_URL
pm2 delete btt-fleet-api 2>/dev/null || true
pm2 start src/index.js --name btt-fleet-api --cwd /opt/btt/BTT-WORK/fleet-api
pm2 save
pm2 startup
# run the command pm2 prints if asked

pm2 logs btt-fleet-api --lines 30
# Expect: BTT Fleet API http://127.0.0.1:4000
# Expect: [cors] PUBLIC_WEB_ORIGIN=https://nuclick.bttcabs.com
# If you still see port 3308: grep DATABASE_URL .env  (must be 3306) then delete+start again
# Note: pm2 logs keep OLD error lines across restarts — flush before judging:
#   pm2 flush btt-fleet-api
```

Local API check:

```bash
curl -sS http://127.0.0.1:4000/api/health
# {"status":"ok","app":"btt-fleet-api"}
```

---

## F. Build frontend

```bash
cd /opt/btt/BTT-WORK/fleet-web
npm install
npm run build

# Must exist and map nuclick → apinuclick
grep -n apinuclick dist/config.js
grep -n config.js dist/index.html
```

---

## G. Nginx — fresh site files

### G1. API site — `apinuclick.bttcabs.com`

```bash
sudo tee /etc/nginx/sites-available/nuclick-api >/dev/null <<'EOF'
server {
    listen 80;
    server_name apinuclick.bttcabs.com;

    client_max_body_size 100M;

    access_log /var/log/nginx/nuclick-api-access.log;
    error_log  /var/log/nginx/nuclick-api-error.log;

    location / {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_connect_timeout 60s;
        proxy_send_timeout 300s;
        proxy_read_timeout 300s;
    }
}
EOF
```

### G2. Frontend site — `nuclick.bttcabs.com`

```bash
sudo tee /etc/nginx/sites-available/nuclick-fe >/dev/null <<'EOF'
server {
    listen 80;
    server_name nuclick.bttcabs.com;

    root /opt/btt/BTT-WORK/fleet-web/dist;
    index index.html;

    client_max_body_size 100M;

    access_log /var/log/nginx/nuclick-access.log;
    error_log  /var/log/nginx/nuclick-error.log;

    # SPA
    location / {
        try_files $uri $uri/ /index.html;
    }

    location = /index.html {
        add_header Cache-Control "no-cache";
    }

    location = /config.js {
        add_header Cache-Control "no-cache";
    }

    location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2)$ {
        try_files $uri =404;
        expires 7d;
    }

    gzip on;
    gzip_types text/plain text/css application/json application/javascript application/xml;
}
EOF
```

### G3. Enable only these sites

```bash
sudo rm -f /etc/nginx/sites-enabled/*
sudo ln -sf /etc/nginx/sites-available/nuclick-api /etc/nginx/sites-enabled/nuclick-api
sudo ln -sf /etc/nginx/sites-available/nuclick-fe  /etc/nginx/sites-enabled/nuclick-fe
sudo nginx -t
sudo systemctl reload nginx
```

---

## H. HTTPS (Let’s Encrypt)

DNS for both names must already point to this server.

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d nuclick.bttcabs.com -d apinuclick.bttcabs.com
```

Or one domain at a time:

```bash
sudo certbot --nginx -d nuclick.bttcabs.com
sudo certbot --nginx -d apinuclick.bttcabs.com
```

Reload:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

---

## I. Verify end-to-end

```bash
# API health via public hostname
curl -sS https://apinuclick.bttcabs.com/api/health

# Login via API host (not nuclick)
curl -sS -X POST https://apinuclick.bttcabs.com/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@btt.fleet","password":"Admin@123"}'

# Frontend config is live
curl -sS https://nuclick.bttcabs.com/config.js | head
```

Browser:

1. Open `https://nuclick.bttcabs.com` (hard refresh / private window)
2. DevTools → Console: `[nuclick] API base: https://apinuclick.bttcabs.com/api`
3. Network → login must be `POST https://apinuclick.bttcabs.com/api/auth/login` (not nuclick)
4. Seed logins after `npm run seed`:
   - Admin: `admin@btt.fleet` / `Admin@123` (+ OTP if phone/WhatsApp configured; stub OTP in API logs)
   - Site manager: site code from seed (often `DEMOSITE1`) / `Supervisor@123`
   - Account manager: `account@btt.fleet` / `Account@123`

---

## J. Common mistakes

| Mistake | Result |
|---------|--------|
| Two `PUBLIC_WEB_ORIGIN=` lines in `.env` | dotenv keeps the **first** (often localhost) → CORS broken |
| Old `dist/` without `/config.js` | Browser posts to `nuclick.../api` → **405** |
| FE Nginx root still pointing at old path | Old UI / wrong API calls |
| PM2 cwd ≠ `/opt/btt/BTT-WORK/fleet-api` | Wrong `.env` loaded |
| Certbot before DNS propagates | SSL failure |

Check CORS after restart:

```bash
pm2 logs btt-fleet-api --lines 5 | grep cors
# [cors] PUBLIC_WEB_ORIGIN=https://nuclick.bttcabs.com
```

---

## K. Day-2 update (after git pull)

```bash
cd /opt/btt/BTT-WORK
git pull origin cursor/btt-fleet-proposal

# new migrations only
mysql -ubtt -p -h 127.0.0.1 btt_fleet < fleet-db/migration_014_driver_fields_doc_history.sql

cd fleet-api && npm install --omit=dev && pm2 restart btt-fleet-api --update-env
cd ../fleet-web && npm install && npm run build
sudo systemctl reload nginx
```
