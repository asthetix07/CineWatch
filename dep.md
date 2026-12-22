# Deploy Cinewatch on an Altare Ubuntu sandbox

**Already live?** Start with [section 14](#14-continuous-deployment-with-github-actions) to enable automatic deployments from GitHub.

This guide covers the single-server deployment from SSH setup through the first public HTTPS request. The site came online after a sandbox restart and a manual Supervisor start. [Automatic startup](#12-start-supervisor-after-a-sandbox-restart) is a follow-up procedure with a separate reboot test.

Three issues shaped the order of these steps. A literal port placeholder prevented Nginx from starting. Old development processes kept listening after SSH disconnected and blocked Supervisor. Finally, the domain and certificate became active while requests to the new allocation still timed out. The steps below prevent each problem and include checks to isolate it if it recurs.

| Component | Where it listens | Purpose |
| --- | --- | --- |
| Altare HTTPS | Public domain, port 443 | Issues the certificate and forwards HTTP to the assigned web port |
| Nginx | `0.0.0.0` on the extra Altare port | Proxies the website and API requests to Next.js |
| Next.js | `127.0.0.1:3000` | Serves the UI and handles the browser's `/api/*` requests |
| FastAPI with Uvicorn | `127.0.0.1:8000` | Loads the catalog, ranks movies and calls optional providers |
| Supervisor | Local Unix socket | Starts and monitors all three processes |
| SSH | Primary Altare port | Provides administrative access |

The deployment used Ubuntu 24.04, 4 GiB RAM, 125% shared CPU and 15 GiB disk. Check the resources assigned in your console. The sandbox shares a kernel and has no systemd. The four catalog files ship with the repository, so this setup needs no separate database service or training job.

**Privacy and scope.** All hostnames in examples use a reserved example domain or public vendor infrastructure. Supply your own repository URL, domain, SSH endpoint and port numbers. Keep keys, environment files, account identifiers and unsanitized logs out of Git. Run the Windows commands on your computer and the Bash commands as root inside your own sandbox. Stop at any failed check before moving on.

[SSH and sandbox](#1-create-a-dedicated-ssh-key) · [Install](#4-install-ubuntu-packages-and-nodejs) · [App](#5-clone-cinewatch-and-check-the-catalog) · [Nginx](#8-configure-nginx) · [Supervisor](#9-run-the-three-services-under-supervisor) · [DNS and HTTPS](#10-connect-the-domain-and-enable-https) · [Checks](#11-verify-the-public-site) · [Operations](#13-operate-and-troubleshoot-the-deployment)

## 1. Create a dedicated SSH key

In Windows PowerShell, check that OpenSSH is available and choose a fresh key name. Leave existing keys and SSH configuration in place.

```powershell
Get-Command ssh.exe, ssh-keygen.exe
$sshDir = Join-Path $HOME '.ssh'
New-Item -ItemType Directory -Force -Path $sshDir | Out-Null
$key = Join-Path $sshDir 'cinewatch_altare'
if ((Test-Path -LiteralPath $key) -or (Test-Path -LiteralPath "$key.pub")) {
    throw 'Choose a different key filename or use the existing pair you intended.'
}
ssh-keygen.exe -t ed25519 -f $key -C "cinewatch-deploy"
if ($LASTEXITCODE -ne 0) { throw 'Key generation failed.' }
ssh-keygen.exe -lf "$key.pub"
Get-Content -LiteralPath "$key.pub" -Raw | Set-Clipboard
```

Choose a passphrase when prompted and keep it private. The clipboard now contains the public key. Paste only the single `ssh-ed25519 ...` line from the `.pub` file into Altare. The file without the extension stays on your computer.

## 2. Provision Ubuntu and connect

1. In Altare, choose **Apps → New app → Sandboxes → Ubuntu 24.04 → Fresh install**.
2. In **SSH access**, enable SSH keys, give the key a descriptive label, paste the public key and select **Add key**. Confirm that the new key is selected. Password login is optional.
3. Choose a region and allocate memory, CPU and disk. Review the settings and create the app. Wait for installation to finish, then select **Start** if the sandbox is stopped.
4. Copy the SSH hostname and primary port from **Overview** or **Settings → SSH**. Enter them in PowerShell when prompted.

```powershell
$key = Join-Path $HOME '.ssh\cinewatch_altare'
$sshHost = Read-Host 'Altare SSH hostname'
$sshPort = Read-Host 'Altare SSH port'
ssh.exe -o IdentitiesOnly=yes -i $key -p $sshPort "root@$sshHost"
```

Check the server host key fingerprint against a trusted source before accepting the first connection. The server fingerprint differs from the client key fingerprint printed in step 1. A prompt for a key passphrase unlocks the local key. A prompt for the remote root password means SSH has fallen back to password authentication. Check the key path and the selected key in Altare before retrying.

## 3. Allocate the web port and restart the sandbox

Do this before starting any application processes. During the original deployment the port was added later, and the public site returned HTTP 502 until the sandbox was restarted.

1. Open **Network → Allocations**. Keep the primary SSH port unchanged.
2. If there is no free slot, the team owner can obtain an extra port slot from the store and assign it to the app. Check the displayed cost first. The [Altare store](https://docs.altare.gg/platform/bolts) also lists ways to earn credits.
3. Choose **New allocation**. Record the assigned web port. One extra port covers the frontend and API. Leave ports 3000 and 8000 private.
4. Save work, then select **Power → Restart** in Altare. This disconnects SSH and stops processes. Restarting Nginx alone cannot apply a new platform allocation.
5. Wait until the sandbox is running and reconnect with the PowerShell command from step 2. Leave Altare's original sandbox startup command in place so SSH remains available.

See [Altare port allocations](https://altare.gg/en/help/getting-started/port-allocations) and [sandbox behavior](https://docs.altare.gg/sandboxes).

## 4. Install Ubuntu packages and Node.js

Check the OS, architecture and available resources. The console shows the enforced limits. Some Linux tools report totals for the underlying host.

```bash
whoami
cat /etc/os-release
uname -m
df -h
free -h
apt-get update
apt-get install -y git curl wget nano unzip xz-utils ca-certificates \
  python3 python3-pip python3-venv build-essential nginx supervisor \
  iproute2 htop tmux util-linux
python3 --version
git --version
nginx -v
supervisord --version
command -v flock
```

Expect Python 3.12 on Ubuntu 24.04. If `tzdata` asks for a time zone, select the region and city you want for log timestamps. For India, choose **Asia → Kolkata**. The **Indian** menu covers Indian Ocean islands. To correct a selection, run `dpkg-reconfigure tzdata` and verify with `date`. A fallback from Dialog to Readline just changes the prompt interface.

The original instructions selected Node.js 22.24.0. For a fresh sandbox, this block selects the architecture, downloads the latest [official Node.js 22 Linux binary](https://nodejs.org/download/release/latest-v22.x/), verifies its SHA-256 checksum and installs under `/usr/local`. If Node is already installed, check its version and path before replacing it.

```bash
(
  set -euo pipefail
  case "$(dpkg --print-architecture)" in
    amd64) arch=x64 ;;
    arm64) arch=arm64 ;;
    *) echo 'Unsupported CPU architecture' >&2; exit 1 ;;
  esac
  cd "$(mktemp -d)"
  base=https://nodejs.org/download/release/latest-v22.x
  curl -fsSLO "$base/SHASUMS256.txt"
  file=$(awk -v suffix="-linux-$arch.tar.xz" 'index($2,suffix) && $2 ~ /\.tar\.xz$/ {print $2; exit}' SHASUMS256.txt)
  test -n "$file"
  curl -fsSLO "$base/$file"
  grep -F "  $file" SHASUMS256.txt | sha256sum -c -
  tar -xJf "$file" -C /usr/local --strip-components=1
)
/usr/local/bin/node -v
npm -v
```

## 5. Clone Cinewatch and check the catalog

Copy the HTTPS clone URL from the repository's **Code** menu. A public clone needs no credentials. Never embed a token in the URL. On an existing deployment, skip cloning and follow the [update procedure](#update-or-roll-back).

```bash
mkdir -p /opt
cd /opt
read -rp 'Repository HTTPS clone URL: ' REPO_URL
git clone --branch master --single-branch "$REPO_URL" cinewatch
cd /opt/cinewatch
git log -1 --oneline
ls -lh backend/res/{catalog.sqlite,features.npz,tfidf_matrix.npz,manifest.json}
git check-ignore backend/.env frontend/.env.local
```

Confirm that all four files exist and both environment paths are ignored by Git. Keep the catalog files together when upgrading. Record the deployed commit for recovery.

## 6. Set up FastAPI

Use the repository root as the working directory. Install the runtime requirements into a virtual environment. Preserve any existing settings.

```bash
cd /opt/cinewatch
python3 -m venv venv
venv/bin/python -m pip install --upgrade pip
venv/bin/python -m pip install -r backend/requirements.txt
venv/bin/python -m pip check
test -e backend/.env || install -m 600 backend/.env.example backend/.env
chmod 600 backend/.env
nano backend/.env
```

Replace `https://cinewatch.example.com` with your intended HTTPS origin, without a path or trailing slash. Save in Nano with **Ctrl+O**, **Enter**, then **Ctrl+X**.

```dotenv
FRONTEND_ORIGIN=https://cinewatch.example.com
TMDB_API_KEY=
INTERNAL_API_SECRET=
OPENROUTER_API_KEY=
AI_RERANK_ENABLED=false
AI_RERANK_TIMEOUT_SECONDS=5
AI_MAX_CANDIDATES=30
```

- The bundled catalog supports local search and recommendations with blank credentials. For live movie feeds and details, enter a TMDB API key privately in `backend/.env`. If the checked-out [backend example](backend/.env.example) includes `TMDB_READ_TOKEN`, that version also accepts a raw read token and gives it precedence over the v3 key.
- Leave AI reranking disabled for the initial deployment. If enabling it later, use a separate random `INTERNAL_API_SECRET` shared by both server environments, keep the provider key in the backend only and enforce a trusted per-client rate limit on `POST /api/recommend/rerank`. Never use a `NEXT_PUBLIC_` variable for secrets.

In **SSH session A**, start one worker to limit memory use. Keep this process in the foreground during the frontend build.

```bash
cd /opt/cinewatch
venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --workers 1
```

Open **SSH session B** using step 2 and check both endpoints.

```bash
curl -fsS http://127.0.0.1:8000/health
curl -fsS http://127.0.0.1:8000/health/catalog | python3 -m json.tool
```

The first should return `{"status":"ok"}`. The second loads and validates the catalog. For the bundled release, expect `source` to be `csv` and both `rows` and `verified` to be `100000`.

## 7. Build and test Next.js

In **session B**, install the locked dependencies and configure the private API connection.

```bash
cd /opt/cinewatch/frontend
npm ci
test -e .env.local || install -m 600 .env.example .env.local
chmod 600 .env.local
nano .env.local
```

Use the same public origin as in step 6. Next.js reads `SITE_URL` for canonical links and the sitemap. Set it before building.

```dotenv
API_BASE=http://127.0.0.1:8000
SITE_URL=https://cinewatch.example.com
INTERNAL_API_SECRET=
```

```bash
cd /opt/cinewatch/frontend
npm run build
npm start -- --hostname 127.0.0.1 --port 3000
```

Optional build settings include `export NEXT_TELEMETRY_DISABLED=1` to opt out of Next.js telemetry and `export NODE_OPTIONS="--max-old-space-size=2048"` to set a 2 GiB V8 old-generation heap limit. Start with defaults. That heap setting neither reserves memory nor caps total process memory. Exports last for the current shell and its children.

In **session C**, verify the frontend and its [API route](frontend/app/api/%5B...path%5D/route.js).

```bash
curl -fsSI http://127.0.0.1:3000/
curl -fsS http://127.0.0.1:3000/api/moods | python3 -c 'import json,sys; print(json.load(sys.stdin)["version"])'
```

Expect HTTP 200 and the catalog version. Stop the foreground processes in A and B with **Ctrl+C**. Continue in C. Check that neither port still has a listener.

```bash
ss -lntp | grep -E ':(3000|8000) ' || true
```

If a disconnected SSH session left a process running, use the [port conflict procedure](#resolve-a-port-conflict) before starting Supervisor.

## 8. Configure Nginx

Keep deployment configuration outside the Git checkout. The command below creates a template and substitutes the assigned port before Nginx reads it. Run once on a fresh installation. Back up existing deployment files before replacing them.

```bash
mkdir -p /etc/cinewatch /var/log/cinewatch
cat > /etc/cinewatch/nginx.conf.template <<'NGINX'
daemon off;
worker_processes 1;
pid /run/cinewatch-nginx.pid;
error_log /var/log/cinewatch/nginx-error.log;

events {
    worker_connections 1024;
}

http {
    include /etc/nginx/mime.types;
    default_type application/octet-stream;
    server_tokens off;
    log_format cinewatch '$time_local $request_method $uri $status';
    access_log /var/log/cinewatch/nginx-access.log cinewatch;
    sendfile on;
    keepalive_timeout 65;
    gzip on;
    gzip_types text/plain text/css application/json application/javascript image/svg+xml;

    map $http_user_agent $blocked_crawler {
        default 0;
        ~*(GPTBot|ClaudeBot|GoogleOther) 1;
    }

    server {
        listen 0.0.0.0:__WEB_PORT__;
        server_name _;
        client_max_body_size 2m;

        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto https;
        proxy_http_version 1.1;
        proxy_buffering off;
        proxy_read_timeout 60s;

        location = /robots.txt {
            proxy_pass http://127.0.0.1:3000;
        }

        location / {
            if ($blocked_crawler) { return 403; }
            proxy_pass http://127.0.0.1:3000;
        }
    }
}
NGINX
```

Enter the **web** port from step 3. The quoted heredoc above preserves Nginx variables such as `$host`. A shell variable alone cannot replace a literal placeholder in an existing file.

```bash
(
  set -eu
  read -rp 'Extra Altare web port: ' WEB_PORT
  [[ "$WEB_PORT" =~ ^[1-9][0-9]{0,4}$ ]] && (( WEB_PORT <= 65535 )) || {
    echo 'Invalid port' >&2
    exit 1
  }
  cd /etc/cinewatch
  sed "s/__WEB_PORT__/$WEB_PORT/g" nginx.conf.template > nginx.conf.new
  grep 'listen ' nginx.conf.new
  nginx -t -c /etc/cinewatch/nginx.conf.new
  mv nginx.conf.new nginx.conf
)
```

Check for a numeric listener and a successful configuration test. The exact `/robots.txt` location preserves the crawler exception. Other requests go through Next.js, including `/api/*`. Altare terminates TLS, so this listener speaks HTTP and needs no local Certbot setup.

## 9. Run the three services under Supervisor

Use this dedicated configuration for `/opt/cinewatch`. The repository's [alternative configuration](supervisord.conf) expects `/app` and covers only the two application processes. The original deployment passed `-g "daemon off;"` on the Nginx command line. This guide puts `daemon off;` in the Nginx template instead. Use only one of those settings to keep Nginx in the foreground.

```bash
cat > /etc/cinewatch/supervisord.conf <<'SUPERVISOR'
[unix_http_server]
file=/run/cinewatch-supervisor.sock
chmod=0700

[supervisord]
nodaemon=false
logfile=/var/log/cinewatch/supervisord.log
pidfile=/run/cinewatch-supervisord.pid
childlogdir=/var/log/cinewatch

[rpcinterface:supervisor]
supervisor.rpcinterface_factory=supervisor.rpcinterface:make_main_rpcinterface

[supervisorctl]
serverurl=unix:///run/cinewatch-supervisor.sock

[program:backend]
directory=/opt/cinewatch
command=/opt/cinewatch/venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --workers 1
autostart=true
autorestart=true
startsecs=5
priority=10
stopasgroup=true
killasgroup=true
environment=OPENBLAS_NUM_THREADS="1",OMP_NUM_THREADS="1"
stdout_logfile=/var/log/cinewatch/backend.log
stdout_logfile_maxbytes=10MB
stdout_logfile_backups=3
redirect_stderr=true

[program:frontend]
directory=/opt/cinewatch/frontend
command=/usr/local/bin/node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3000
autostart=true
autorestart=true
startsecs=5
priority=20
stopasgroup=true
killasgroup=true
environment=NODE_ENV="production",NEXT_TELEMETRY_DISABLED="1"
stdout_logfile=/var/log/cinewatch/frontend.log
stdout_logfile_maxbytes=10MB
stdout_logfile_backups=3
redirect_stderr=true

[program:nginx]
command=/usr/sbin/nginx -c /etc/cinewatch/nginx.conf
autostart=true
autorestart=true
priority=30
stopasgroup=true
killasgroup=true
stdout_logfile=/var/log/cinewatch/nginx.log
stdout_logfile_maxbytes=10MB
stdout_logfile_backups=3
redirect_stderr=true
SUPERVISOR
chmod 600 /etc/cinewatch/supervisord.conf
supervisord -c /etc/cinewatch/supervisord.conf
sleep 8
supervisorctl -c /etc/cinewatch/supervisord.conf status
ss -lntp
```

Expect `backend`, `frontend` and `nginx` to show `RUNNING`. Check the entire request path from inside the sandbox.

```bash
WEB_PORT=$(sed -nE 's/^[[:space:]]*listen 0\.0\.0\.0:([0-9]+);.*/\1/p' /etc/cinewatch/nginx.conf)
curl -fsSI "http://127.0.0.1:$WEB_PORT/"
curl -fsS "http://127.0.0.1:$WEB_PORT/api/moods" | python3 -c 'import json,sys; print(json.load(sys.stdin)["version"])'
curl -fsS http://127.0.0.1:8000/health
```

## 10. Connect the domain and enable HTTPS

1. In **Network → Domains**, optionally add a temporary Altare HTTPS name on the web port. Verify it before moving existing traffic. Leave the SSH name alone.
2. Choose **Add custom domain**, enter your fully qualified hostname, choose **HTTPS** and select the Nginx web port. Check the destination port in the domain list.
3. For a live migration, expand **Moving a live site?** and add the exact TXT records Altare supplies. Wait for certificate readiness before changing the existing CNAME when that option is available. Keep the previous hosting deployment available for rollback.
4. At the authoritative DNS provider, open the parent domain. In Namecheap, choose **Domain List → Manage → Advanced DNS → Host Records**. Record the old subdomain target privately. Edit the existing record for that host or add one if absent. Avoid conflicting records for the same hostname. Leave the apex, mail and unrelated records alone.

| Namecheap field | Example for `cinewatch.example.com` |
| --- | --- |
| Type | CNAME Record |
| Host | `cinewatch` |
| Target | `edge.go.altare.global` or the current target shown by Altare |
| TTL | Automatic |

5. Save the record. Namecheap appends the parent domain. Omit the URL scheme, port and path from the target. If the DNS provider has an additional proxy, leave that record in DNS-only mode.
6. In Altare, select **Check now**. Wait for **Active**. Check the certificate and application separately in step 11.

References include [Namecheap's CNAME instructions](https://www.namecheap.com/support/knowledgebase/article.aspx/9646/2237/how-to-create-a-cname-record-for-your-domain/) and [Altare's HTTPS routing guide](https://docs.altare.gg/platform/connecting).

## 11. Verify the public site

From Windows PowerShell, outside the sandbox, enter the public hostname without `https://`. Keep certificate verification enabled.

```powershell
$site = Read-Host 'Public hostname'
Resolve-DnsName -Name $site -Type CNAME -DnsOnly
Resolve-DnsName -Name $site -Type CNAME -Server 1.1.1.1
Resolve-DnsName -Name $site -Type CNAME -Server 8.8.8.8
curl.exe -fsSI "https://$site/"
curl.exe -fsS "https://$site/api/moods" | ConvertFrom-Json | Select-Object version
curl.exe -fsSI "https://$site/robots.txt"
curl.exe -fsSI "https://$site/sitemap.xml"
```

Confirm the CNAME matches Altare, HTTPS returns 200 and the API returns the expected catalog version. In a fresh browser window, open the homepage, search for a film, inspect its details and complete a mood quiz. Test live feeds separately if configured. Keep `/health` and `/health/catalog` checks on the private FastAPI port.

## 12. Start Supervisor after a sandbox restart

**Manual recovery, verified during deployment.** Reconnect after a restart and check whether Supervisor is already running. If the socket is unavailable and no Cinewatch Supervisor process exists, start it once.

```bash
supervisorctl -c /etc/cinewatch/supervisord.conf status
ps -C supervisord -o pid,args
```

```bash
supervisord -c /etc/cinewatch/supervisord.conf
sleep 8
supervisorctl -c /etc/cinewatch/supervisord.conf status
```

**Optional automatic startup, pending a full reboot test.** The observed sandbox started `/bin/bash -l`, which sources `/etc/profile.d/*.sh` through `/etc/profile`. This workaround depends on that behavior. It can also start Supervisor at a later root login. Leave Altare's `./.sandbox/start.sh` intact.

```bash
cat > /etc/profile.d/cinewatch.sh <<'PROFILE'
if [ "$(id -u)" = "0" ]; then
    /usr/bin/flock -n -o /run/cinewatch-boot.lock /bin/sh -c '
        CONF=/etc/cinewatch/supervisord.conf
        if ! /usr/bin/supervisorctl -c "$CONF" pid 2>/dev/null |
             grep -Eq "^[1-9][0-9]*$"; then
            echo "$(date) Starting Cinewatch Supervisor"
            /usr/bin/supervisord -c "$CONF"
        fi
    ' </dev/null >> /var/log/cinewatch/startup.log 2>&1 || true
fi
PROFILE
chmod 644 /etc/profile.d/cinewatch.sh
sh -n /etc/profile.d/cinewatch.sh
supervisorctl -c /etc/cinewatch/supervisord.conf pid
bash -lc 'echo "Login shell completed"'
supervisorctl -c /etc/cinewatch/supervisord.conf pid
```

The two PIDs should match when Supervisor is already running. The lock prevents simultaneous starts. To test boot, schedule a short interruption, restart the sandbox from Altare, and repeat the external HTTPS and API checks **before opening SSH or the console shell**. A login could otherwise start the services and mask a failed boot. Reconnect afterward and check `/var/log/cinewatch/startup.log` and Supervisor status.

To disable the hook without deleting it, run `mv /etc/profile.d/cinewatch.sh /etc/profile.d/cinewatch.sh.disabled`. This leaves currently running processes alone.

## 13. Operate and troubleshoot the deployment

### Check services and logs

```bash
CONF=/etc/cinewatch/supervisord.conf
supervisorctl -c "$CONF" status
tail -n 40 /var/log/cinewatch/{supervisord,backend,frontend,nginx-error}.log
tail -n 20 /var/log/cinewatch/nginx-access.log
df -h
du -sh /var/log/cinewatch /opt/cinewatch
```

Review logs locally and redact request details and credentials before sharing. Supervisor rotates its managed process logs. Arrange rotation for the separate Nginx access and error logs as traffic grows.

### Trace a gateway error

Start in Ubuntu. These read-only checks follow a request from the backend to the web listener. Enter the same port and hostname used in Altare.

```bash
read -rp 'Extra Altare web port: ' WEB_PORT
read -rp 'Public hostname without https://: ' SITE_HOST
ss -lntp
curl -fsS http://127.0.0.1:8000/health
curl -fsSI http://127.0.0.1:3000/
curl -fsSI -H "Host: $SITE_HOST" "http://127.0.0.1:$WEB_PORT/"
curl -fsSI "http://$(hostname -I | awk '{print $1}'):$WEB_PORT/"
```

Then compare the direct allocation with the HTTPS domain from PowerShell. Send only a public request without cookies or credentials over the plain HTTP connection.

```powershell
$nodeHost = Read-Host 'Allocation hostname from Altare Network'
$webPort = Read-Host 'Extra Altare web port'
$site = Read-Host 'Public hostname'
curl.exe -sSI --max-time 15 -H "Host: $site" "http://${nodeHost}:$webPort/"
curl.exe -sSI --max-time 20 "https://$site/"
```

In the original incident, the internal checks returned 200. The direct allocation timed out, the HTTPS domain returned 502 and the public requests were absent from Nginx's access log. That combination pointed to the platform's port mapping. A working certificate alone only confirms the browser can reach the HTTPS endpoint.

### Common failures

| Symptom | Check and recovery |
| --- | --- |
| SSH requests a root password | Use the dedicated private key with `-i`, the primary SSH port and the matching public key in Altare. |
| Nginx reports `invalid port` | Inspect `grep listen /etc/cinewatch/nginx.conf`. Replace any literal placeholder with the extra port and run `nginx -t -c /etc/cinewatch/nginx.conf`. |
| Supervisor shows `FATAL` or `spawn error` | Read the service log. Check the venv, Node path, working directory, `frontend/.next/BUILD_ID` and port ownership. |
| Local `/health` works but recommendations fail | Check `/health/catalog` on FastAPI, verify the four matched files, then check `/api/moods` through Next.js and Nginx. |
| Altare reports **Waiting for DNS** or **MPIC failure** | Compare the CNAME across resolvers. Certificate validation checks multiple locations. Allow cached responses to expire, check the exact TXT records and retry **Check now**. If it persists, review [certificate validation troubleshooting](https://developers.cloudflare.com/ssl/edge-certificates/changing-dcv-method/troubleshooting/). |
| HTTPS succeeds but Altare returns **502** or **This app isn't responding** | Confirm the domain selects the web port, Nginx listens on `0.0.0.0` and local requests succeed. If public requests never reach the access log, check the allocation. Restart the sandbox after a new allocation, restore Supervisor and retest. |
| Nginx logs a 502 | Check Next.js on 3000 and the Nginx error log. Verify `API_BASE` and FastAPI on 8000 if only API requests fail. |

### Resolve a port conflict

Closing the SSH client can leave manually launched processes alive. Confirm the exact PID, command and Supervisor status before sending a signal. Avoid killing unrelated Python, Node or Nginx processes.

```bash
ss -lntp | grep -E ':(3000|8000) '
supervisorctl -c /etc/cinewatch/supervisord.conf status
read -rp 'PID of a leftover manual process: ' OLD_PID
[[ "$OLD_PID" =~ ^[1-9][0-9]*$ ]] && ps -p "$OLD_PID" -o pid,ppid,args
```

Only after confirming it is the old manual process, run the following. Repeat for a second leftover process if necessary.

```bash
[[ "$OLD_PID" =~ ^[1-9][0-9]*$ ]] && kill -TERM "$OLD_PID"
sleep 3
ss -lntp | grep -E ':(3000|8000) ' || true
```

If Supervisor is running and both services failed, use `supervisorctl -c /etc/cinewatch/supervisord.conf start backend frontend`. Otherwise start only the failed service or proceed with step 9 for the first launch.

### Update or roll back

These manual commands apply to the original root-owned checkout. After enabling GitHub Actions, use [section 14](#14-continuous-deployment-with-github-actions) for updates and recovery.

Local edits do not deploy automatically. For future updates, schedule downtime for this in-place build. Record the previous commit and take a snapshot or a private backup of the working deployment, configuration and environment files. Check for local changes before pulling. Stop if the working tree is dirty or the branch differs from the intended release.

```bash
cd /opt/cinewatch
git status --short --branch
git rev-parse HEAD
```

After reviewing the release, run the update. The commands below assume the deployed checkout tracks `master`. They only pull changes.

```bash
(
  set -e
  cd /opt/cinewatch
  test "$(git branch --show-current)" = master
  test -z "$(git status --porcelain)"
  CONF=/etc/cinewatch/supervisord.conf
  git fetch origin master
  git merge-base --is-ancestor HEAD origin/master
  supervisorctl -c "$CONF" stop frontend backend
  git pull --ff-only origin master
  venv/bin/python -m pip install -r backend/requirements.txt
  venv/bin/python -m pip check
  supervisorctl -c "$CONF" start backend
  curl -fsS http://127.0.0.1:8000/health/catalog >/dev/null
  npm --prefix frontend ci
  npm --prefix frontend run build
  supervisorctl -c "$CONF" start frontend
  supervisorctl -c "$CONF" status
)
```

Repeat step 11. If an update fails, the stopped services may remain offline. Restore the known-good snapshot or rebuild the previous recorded revision with its matching dependencies and environment. Recheck the catalog, Supervisor and public routes. If a DNS migration fails, restore the previous subdomain target while the previous host remains available.

For a Supervisor configuration change, run `supervisorctl -c /etc/cinewatch/supervisord.conf reread` followed by `supervisorctl -c /etc/cinewatch/supervisord.conf update`. For an Nginx change, validate with `nginx -t -c /etc/cinewatch/nginx.conf` before `supervisorctl -c /etc/cinewatch/supervisord.conf restart nginx`. Restart affected services after changing environment files and rebuild the frontend when build-time values change.

## 14. Continuous deployment with GitHub Actions

Once enabled, merging a PR or pushing to `master` triggers the [workflow](.github/workflows/cinewatch.yml). GitHub checks the deployment scripts, runs the Python tests and builds Next.js. If any check fails, the live site stays untouched. Pull requests only run checks.

After checks pass, GitHub sends the tested commit ID over SSH. [The deployment script](deploy/altare.sh) fetches that commit into `/opt/cinewatch`, preserves both ignored environment files, updates dependencies and rebuilds on Altare. Supervisor starts FastAPI on 8000 and Next.js on 3000. Nginx, DNS and HTTPS stay in place.

**Expect downtime during installation and the server build.** A failed deployment can leave the site offline. This simple version has no automatic rollback. Take a private snapshot before setup and keep a known-good backup for recovery.

### Step A. Put the workflow on GitHub

1. Include `.github/workflows/cinewatch.yml`, `.gitattributes`, `.gitignore`, `deploy/altare.sh`, `deploy/setup-altare.sh`, `AGENTS.md` and this guide in a feature branch. Include the four deleted `.cjs` files under `frontend/test/` in the same commit. Review the scripts before running them as described below. Leave `ALTARE_DEPLOY_ENABLED` unset.
2. Open a PR targeting `master`. Look for **Python tests and Next.js build** under Checks. Merge when ready. **Deploy to Altare** should be skipped until step E.
3. In **Settings → Environments → New environment**, create `production`. Under **Deployment branches and tags**, choose **Selected branches and tags** and add a **Branch** rule for `master` only. Leave required reviewers off for automatic deployment. For extra protection, require the CI check and PR review on `master` through repository rulesets.

### Step B. Create one new key on Windows

In PowerShell, run the following once. Press Enter twice for an empty passphrase so Actions can use this dedicated key unattended. Keep your existing administrator key separate. Keep the same PowerShell window open.

```powershell
$cdKey = Join-Path $HOME '.ssh\cinewatch_actions'
if ((Test-Path $cdKey) -or (Test-Path "$cdKey.pub")) { throw 'Choose a new key filename.' }
ssh-keygen.exe -t ed25519 -f $cdKey -C cinewatch-actions
if ($LASTEXITCODE) { throw 'Key generation failed.' }
Get-Content -Raw "$cdKey.pub" | Set-Clipboard
```

The clipboard now contains the **public** line starting with `ssh-ed25519`. Use it at the installer prompt in step C. Copying other commands can replace the clipboard. Repeat the last PowerShell command when needed.

### Step C. Prepare Altare once

Open a separate administrator SSH session using section 2. Keep it open during setup. These commands assume the public HTTPS clone and Supervisor config from sections 5–9. Check the working tree and services first. Stop if there are local changes, a different branch, or any service is down.

```bash
cd /opt/cinewatch
git status --short --branch
supervisorctl -c /etc/cinewatch/supervisord.conf status
```

The [one-time installer](deploy/setup-altare.sh) creates the `cinewatch` Linux user, transfers ownership of `/opt/cinewatch`, backs up the Supervisor config to `/etc/cinewatch/supervisord.conf.before-cd` and restarts the two app services as that user. The new key is restricted to the deployment command. The account can use sudo only for specific Supervisor operations. Your administrator login stays available.

Run this block as root. It fetches the installer without updating live application files. Paste the public key from step B when prompted. Do not add the automation key to the general Altare administrator key list.

```bash
(
  set -e
  cd /opt/cinewatch
  command -v sudo >/dev/null || (apt-get update && apt-get install -y sudo)
  git fetch origin master
  release=$(git rev-parse FETCH_HEAD)
  git show "$release:deploy/setup-altare.sh" > /root/setup-cinewatch-cd.sh
  bash /root/setup-cinewatch-cd.sh "$release"
)
```

Expect `Preflight passed` and a **server public key**. Save that last `ssh-ed25519 ...` line for GitHub. To display it again, run `cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub` in your trusted administrator session.

In the original PowerShell window, use the primary SSH hostname and port from Altare. Compare any new host fingerprint prompt against `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` in your trusted session before accepting.

```powershell
$sshHost = Read-Host 'Altare SSH hostname'
$sshPort = Read-Host 'Altare primary SSH port'
ssh.exe -T -o IdentitiesOnly=yes -i $cdKey -p $sshPort "cinewatch@$sshHost" check
```

Look for `Preflight passed. No changes deployed.` This checks SSH, repository access, environment files and Supervisor. If access fails, keep CD disabled. Check that Altare allows SSH for the `cinewatch` user and that its authorized key has the forced command. Keep the key restricted. Also verify the public site using section 11.

### Step D. Add four GitHub environment secrets

Open **Settings → Environments → production → Environment secrets → Add environment secret**. Add each value separately.

| Secret name | Value |
| --- | --- |
| `ALTARE_HOST` | SSH hostname from step C, without the username, scheme or port |
| `ALTARE_PORT` | Primary SSH port from step C, distinct from the web allocation |
| `ALTARE_HOST_KEY` | Server public key printed by the installer, including `ssh-ed25519` |
| `ALTARE_SSH_KEY` | Entire new private key from Windows, including its BEGIN and END lines |

To copy the private key directly into the last secret, run `Get-Content -Raw $cdKey | Set-Clipboard` in PowerShell. Clear the clipboard after saving with `Set-Clipboard -Value ''`. Keep private keys out of chat, Git, logs and screenshots. Application secrets stay in `backend/.env` and `frontend/.env.local` on Altare.

### Step E. Enable and verify deployment

1. In **Settings → Secrets and variables → Actions → Variables → New repository variable**, create `ALTARE_DEPLOY_ENABLED` with value `true`. This switch must be a **repository variable** so GitHub can evaluate it before starting the environment job.
2. In **Actions → Cinewatch CI/CD → Run workflow**, select `master` and click **Run workflow**. This performs a real deployment. Enabling the variable alone does not start one.
3. Watch both jobs turn green. The server checks FastAPI liveness, the catalog against its manifest, the local UI and `/api/moods`. The runner checks the public homepage and API at `https://cinewatch.doodle-ai.me`. Open the site and try a recommendation.
4. Future updates to `master` follow this process automatically. Change the variable to `false` to pause future deployments while CI keeps running. Let any active deployment finish.

### If deployment fails

- **Checks failed or deploy skipped.** Review the failed test or confirm the event, branch and repository variable. CI runs without provider credentials.
- **SSH or preflight failed.** Repeat the Windows `check` command. Verify the four secrets and the server key through your administrator session. A stale run exits before stopping services. Use the latest `master` run.
- **Server build or restart failed.** Check Supervisor and logs in section 13. For a transient failure, rerun the workflow on current `master`. For a broken change, revert it through a PR and deploy the new commit, or restore the known-good snapshot. The deployment can resume with stopped services. It refuses a dirty checkout or a non-fast-forward update.
- **Public verification failed.** The new code may already be running. Follow the gateway checks in section 13 before redeploying.

After setup, run Git and package commands on the server as `cinewatch`, for example `runuser -u cinewatch -- git -C /opt/cinewatch status --short --branch`. Keep Supervisor administration under root. The installed `/usr/local/bin/cinewatch-deploy` is separate from the checkout. After reviewing a change to `deploy/altare.sh` and deploying it, update the installed copy as root with `install -o root -g root -m 755 /opt/cinewatch/deploy/altare.sh /usr/local/bin/cinewatch-deploy`. Do not rerun the one-time installer.

See [GitHub environment settings](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments) and [OpenSSH key restrictions](https://man.openbsd.org/sshd.8#AUTHORIZED_KEYS_FILE_FORMAT).
