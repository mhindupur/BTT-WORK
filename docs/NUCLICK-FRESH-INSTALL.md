# NUCLICK fresh install on EC2 (step-by-step)

Hosts:

| Host | Role |
|------|------|
| `https://nuclick.bttcabs.com` | Frontend (`fleet-web/dist`) |
| `https://apinuclick.bttcabs.com` | API (`fleet-api` on `127.0.0.1:4000`) |

```
Browser → nuclick.bttcabs.com            → Nginx → fleet-web/dist
       → apinuclick.bttcabs.com/api/*    → Nginx → fleet-api :4000 → MySQL :3306
```

DNS A records for **both** names → this EC2 Elastic IP.

---

## 0. Pitfalls from real installs (read first)

| Do this | Not this |
|---------|----------|
| Clone URL: `https://github.com/mhindupur/BTT-WORK.git` | Do not copy `…` from chat |
| Skip `git clone` if `/opt/btt/BTT-WORK` already exists | |
| MySQL port **3306** on EC2 | Not Docker **3308** |
| URL-encode special chars in DB password (`@`→`%40`, `!`→`%21`) | Bare `BttFleet@2026!` inside the URL |
| `pm2 start src/index.js --name btt-fleet-api …` | Bare `pm2 start` (needs ecosystem file) |
| After `.env` change: `pm2 delete` then `pm2 start` | `pm2 restart` alone can keep stale env |
| Create Nginx files with `tee` under `sites-available` **first** | `ln -sf` alone (broken symlink) |
| `ls sites-available` must show `nuclick-api` + `nuclick-fe` before linking | |
| `pm2 flush` before judging error logs | Old `ECONNREFUSED :3308` lines linger |
| HTTP→HTTPS **301** after Certbot is normal | |

---

## 1. Clean old setup

```bash
pm2 delete all 2>/dev/null || true
pm2 save --force 2>/dev/null || true
pkill -f 'node src/index.js' 2>/dev/null || true

sudo rm -f /etc/nginx/sites-enabled/*
sudo mkdir -p /root/nginx-backup-$(date +%Y%m%d)
sudo cp -a /etc/nginx/sites-available/. /root/nginx-backup-$(date +%Y%m%d)/ 2>/dev/null || true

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

Optional — wipe app tree (keeps MySQL unless you also drop DB):

```bash
sudo cp -a /opt/btt/BTT-WORK/fleet-api/.env /root/fleet-api.env.bak 2>/dev/null || true
sudo mv /opt/btt/BTT-WORK /opt/btt/BTT-WORK.bak-$(date +%Y%m%d%H%M) 2>/dev/null || true
sudo mkdir -p /opt/btt
```

Optional — empty database:

```bash
sudo mysql -e "DROP DATABASE IF EXISTS btt_fleet; CREATE DATABASE btt_fleet CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
```

---

## 2. Base packages (skip if already installed)

```bash
sudo apt update
sudo apt install -y git curl build-essential nginx mysql-server certbot python3-certbot-nginx

curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm install -g pm2

sudo systemctl enable --now mysql nginx
node -v && npm -v && mysql --version
```

---

## 3. App code under `/opt/btt/BTT-WORK`

**If the folder already exists** (usual case):

```bash
cd /opt/btt/BTT-WORK
git remote -v   # https://github.com/mhindupur/BTT-WORK.git
git fetch origin
git checkout cursor/btt-fleet-proposal
git pull origin cursor/btt-fleet-proposal
```

**Only if the folder does not exist:**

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

---

## 4. MySQL database + user

Replace `CHANGE_ME_DB_PASSWORD` with your real password everywhere in this section.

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

Prove CLI login (use your real password):

```bash
mysql -ubtt -p'CHANGE_ME_DB_PASSWORD' -h 127.0.0.1 -P 3306 btt_fleet -e 'SELECT 1'
sudo ss -lntp | grep 3306
```

Load schema + migrations:

```bash
cd /opt/btt/BTT-WORK
mysql -ubtt -p'CHANGE_ME_DB_PASSWORD' -h 127.0.0.1 btt_fleet < fleet-db/schema.sql
for m in fleet-db/migration_0*.sql; do
  echo "Applying $m"
  mysql -ubtt -p'CHANGE_ME_DB_PASSWORD' -h 127.0.0.1 btt_fleet < "$m" || true
done
```

---

## 5. API `.env` + PM2

```bash
cd /opt/btt/BTT-WORK/fleet-api
cp .env.example .env
nano .env
```

**Rules for `.env`:**

1. Port is **3306** (not 3308).
2. **Only one** `PUBLIC_WEB_ORIGIN=` line (dotenv keeps the first).
3. If password has `@` `!` `#` `/`, URL-encode in `DATABASE_URL`.

Example when password is `BttFleet@2026!`:

```env
PORT=4000
DATABASE_URL=mysql://btt:BttFleet%402026%21@127.0.0.1:3306/btt_fleet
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

Confirm:

```bash
grep DATABASE_URL .env
# must show :3306/ and encoded password if special chars
```

Install, seed, start:

```bash
cd /opt/btt/BTT-WORK/fleet-api
npm install --omit=dev
npm run seed
mkdir -p uploads

unset DATABASE_URL
pm2 delete btt-fleet-api 2>/dev/null || true
pm2 start src/index.js --name btt-fleet-api --cwd /opt/btt/BTT-WORK/fleet-api
pm2 save
pm2 startup
# run the sudo command PM2 prints, if any

pm2 flush btt-fleet-api
curl -sS http://127.0.0.1:4000/api/health
# {"status":"ok","app":"btt-fleet-api"}

curl -sS -X POST http://127.0.0.1:4000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@btt.fleet","password":"Admin@123"}'
# expect otp_required / token — not ECONNREFUSED

pm2 logs btt-fleet-api --lines 20 --nostream
# expect: BTT Fleet API … and [cors] PUBLIC_WEB_ORIGIN=https://nuclick.bttcabs.com
```

---

## 6. Build frontend

```bash
cd /opt/btt/BTT-WORK/fleet-web
npm install
npm run build

ls dist/index.html
grep -n apinuclick dist/config.js
grep -n config.js dist/index.html
```

---

## 7. Nginx — create files, then enable

**Order matters:** write files under `sites-available` → verify with `ls` → then symlink → then `nginx -t`.

```bash
sudo rm -f /etc/nginx/sites-enabled/nuclick-api /etc/nginx/sites-enabled/nuclick-fe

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

sudo tee /etc/nginx/sites-available/nuclick-fe >/dev/null <<'EOF'
server {
    listen 80;
    server_name nuclick.bttcabs.com;
    root /opt/btt/BTT-WORK/fleet-web/dist;
    index index.html;
    client_max_body_size 100M;
    access_log /var/log/nginx/nuclick-access.log;
    error_log  /var/log/nginx/nuclick-error.log;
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

# MUST list both files before linking
ls -la /etc/nginx/sites-available/nuclick-api /etc/nginx/sites-available/nuclick-fe

sudo rm -f /etc/nginx/sites-enabled/*
sudo ln -sf /etc/nginx/sites-available/nuclick-api /etc/nginx/sites-enabled/nuclick-api
sudo ln -sf /etc/nginx/sites-available/nuclick-fe  /etc/nginx/sites-enabled/nuclick-fe
ls -la /etc/nginx/sites-enabled/

sudo nginx -t && sudo systemctl reload nginx
```

---

## 8. HTTPS (Let’s Encrypt)

DNS for both names must already point here.

```bash
sudo certbot --nginx -d nuclick.bttcabs.com -d apinuclick.bttcabs.com
sudo nginx -t && sudo systemctl reload nginx
```

---

## 9. Verify end-to-end

```bash
curl -sS https://apinuclick.bttcabs.com/api/health
# {"status":"ok","app":"btt-fleet-api"}

curl -sS -X POST https://apinuclick.bttcabs.com/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@btt.fleet","password":"Admin@123"}'

curl -sSI https://nuclick.bttcabs.com/ | head -n 5
# HTTP/1.1 200 OK

curl -sS https://nuclick.bttcabs.com/config.js | head
```

Browser:

1. Hard refresh `https://nuclick.bttcabs.com`
2. Network → login must be `POST https://apinuclick.bttcabs.com/api/auth/login`
3. Seed logins:
   - Admin: `admin@btt.fleet` / `Admin@123` (OTP; stub prints `dev_otp` / PM2 WhatsApp stub log)
   - Site manager: site code from seed (often `DEMOSITE1`) / `Supervisor@123`
   - Account manager: `account@btt.fleet` / `Account@123`

Note: `curl http://…` may return **301** after Certbot — use `https://`.

---

## 10. Day-2 update (after git pull)

```bash
cd /opt/btt/BTT-WORK
git pull origin cursor/btt-fleet-proposal

# Required if DB was reset from an older schema (missing driver/bank columns crash Add Vehicle).
# Idempotent; API boot also auto-adds these columns via ensureVehicleSchema.
mysql -ubtt -p -h 127.0.0.1 btt_fleet < fleet-db/migration_015_passbook_driver_bank.sql
mysql -ubtt -p -h 127.0.0.1 btt_fleet < fleet-db/migration_016_lifetime_tax_owner_aadhaar_bank.sql
mysql -ubtt -p -h 127.0.0.1 btt_fleet < fleet-db/migration_019_driver_vehicle_doc_types.sql

cd fleet-api && npm install --omit=dev
unset DATABASE_URL
pm2 delete btt-fleet-api
pm2 start src/index.js --name btt-fleet-api --cwd /opt/btt/BTT-WORK/fleet-api
pm2 save

cd ../fleet-web && npm install && npm run build
sudo systemctl reload nginx
```
