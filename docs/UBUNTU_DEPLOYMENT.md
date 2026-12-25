# Deploy dashboard.example.com on Ubuntu

> `203.0.113.10` and `dashboard.example.com` are placeholders. Replace them with your server’s IP address and domain.

For a first deployment, follow steps 1–4 to build the dashboard, keep it running after logout, and connect the domain. Steps 5–7 enable future deployments from GitHub Actions. For an existing installation that returns HTTP 502, go to [service recovery](#service-recovery).

Run Linux commands in **PuTTY** as `root` on `203.0.113.10`, port `22`. The deployed checkout is `/opt/personal-dashboard/release`. Steps 1–4 document the initial setup for Ubuntu 24.04.

## 1. Prepare the checkout and environment

Check the prerequisites. The GitHub build uses Node.js 22. Use a supported Node.js 22 installation with npm on the server.

```bash
git --version
node -v
npm -v
```

On a fresh server, clone the repository using credentials that can read it. If the checkout already exists, use it directly.

```bash
useradd --system --create-home --home-dir /home/dashboard --shell /usr/sbin/nologin dashboard
install -d -o dashboard -g dashboard /opt/personal-dashboard
runuser -u dashboard -- git clone https://github.com/ChangKiat/Dashboard.git /opt/personal-dashboard/release
```

Open the environment file. The copy command preserves any existing configuration.

```bash
cd /opt/personal-dashboard/release
umask 077
cp -n .env.example .env
chown root:dashboard .env
chmod 640 .env
nano .env
```

For `DATABASE_URL`, use the limited `tracking_dashboard` database account from `scripts/limited-db-accounts.sql`, not `postgres`. Copy the working production values for `TELEGRAM_USER_ID`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_ALLOWED_EMAILS`, and `AUTH_SESSION_SECRET`. Set these entries:

```dotenv
PORT=3001
SCHEDULER_ENABLED=1
GOOGLE_REDIRECT_URI=https://dashboard.example.com/api/auth/google/callback
```

Register that exact redirect URI on the Google OAuth web client. Save in Nano with **Ctrl+O**, **Enter**, then **Ctrl+X**. Keep the production environment file on the server.

## 2. Build and start the systemd service

The dashboard is built and run by the user `dashboard`, never by root. The paths below assume Node.js from the snap package; change `PATH` here and `ExecStart` in the unit if yours is elsewhere.

```bash
cd /opt/personal-dashboard/release
runuser -u dashboard -- env HOME=/home/dashboard PATH=/snap/node/current/bin:/usr/bin:/bin sh -c 'npm ci && npm run build'
```

After the build succeeds, install the unit from the repository. If the service already exists, inspect it with `systemctl cat personal-dashboard` before making changes.

```bash
install -m 644 scripts/personal-dashboard.service /etc/systemd/system/personal-dashboard.service
systemctl daemon-reload
systemctl enable --now personal-dashboard
curl --retry 10 --retry-connrefused --retry-delay 2 -fsS http://127.0.0.1:3001/api/health
```

Expect `"ok":true`, `"telegramUser":"configured"`, and `"scheduler":"off"`. The health endpoint checks configuration presence. Sign in and load your data in step 4 to verify the user experience.

## 3. Configure Caddy for HTTPS

Check which service owns the web ports with `ss -ltnp '( sport = :80 or sport = :443 )'`. On the original server both ports were free. Allow inbound TCP 80 and 443 through the server and hosting firewalls. Keep application port 3001 restricted to local access through firewall rules.

If needed, install Caddy using its [Ubuntu installation instructions](https://caddyserver.com/docs/install#debian-ubuntu-raspbian). Open its configuration:

```bash
cp -n /etc/caddy/Caddyfile /etc/caddy/Caddyfile.before-dashboard
nano /etc/caddy/Caddyfile
```

Add this site block after the closing brace of the previous site, or edit the existing block for this hostname:

```caddyfile
dashboard.example.com {
    reverse_proxy 127.0.0.1:3001
}
```

```bash
caddy validate --config /etc/caddy/Caddyfile && systemctl reload caddy
```

## 4. Point the domain to Ubuntu and verify HTTPS

In the active DNS zone for `example.com`, replace the old `dashboard` CNAME pointing to `your-old-app.onrender.com` with this record:

| Type | Name | IPv4 address | TTL |
| --- | --- | --- | --- |
| A | dashboard | 203.0.113.10 | 300 seconds or the provider default |

The existing TTL of 14440 seconds is valid. Resolvers can continue returning the old destination until their cached answers expire.

If the panel locks the record type, remove only the old `dashboard` CNAME and add the A record immediately. If the correct A record already exists, proceed to verification. Caddy obtains the certificate once the hostname resolves to the server and certificate validation can reach it.

In **Windows PowerShell**, first test the new server directly with the correct hostname and certificate. Then test through normal DNS:

```powershell
curl.exe -fsS --resolve dashboard.example.com:443:203.0.113.10 https://dashboard.example.com/api/health
curl.exe -fsS -w "\nConnected to %{remote_ip}\n" https://dashboard.example.com/api/health
```

When the second command shows `203.0.113.10`, open the dashboard, sign in with Google, and load a page containing your data. [Open the dashboard](https://dashboard.example.com/)

<a id="step-5"></a>

## 5. Install or repair the server deployment command

GitHub Actions connects over SSH and requests a commit by its SHA. The server’s SSH configuration calls a script installed at a fixed path. Run the following in **PuTTY** to install the version from GitHub. Repeat this step after intentional updates to `scripts/deploy-server.sh`.

```bash
cd /opt/personal-dashboard/release && (
  set -e
  runuser -u dashboard -- env GIT_TERMINAL_PROMPT=0 git fetch origin main
  script=$(mktemp)
  trap 'rm -f "$script"' EXIT
  runuser -u dashboard -- git show FETCH_HEAD:scripts/deploy-server.sh > "$script"
  sed -i 's/\r$//' "$script"
  bash -n "$script"
  install -m 700 "$script" /usr/local/sbin/deploy-personal-dashboard
  ls -l /usr/local/sbin/deploy-personal-dashboard
)
```

Expect `-rwx------` and the installed path on the last line. If the fetch needs a login, configure unattended read access to the repository on the server before retrying. If `git show` reports a missing path, check that the script is committed to GitHub’s `main` branch.

## 6. Configure the GitHub Actions SSH key once

Skip this step if the workflow already reached the server and reported the missing script. For a fresh setup, generate a dedicated key in **PuTTY**. Preserve any existing deployment key when prompted.

```bash
install -d -m 700 /root/.ssh
ssh-keygen -t ed25519 -f /root/.ssh/dashboard-github-actions -C dashboard-github-actions -N ''
printf 'restrict,command="/usr/local/sbin/deploy-personal-dashboard" %s\n' \
  "$(cat /root/.ssh/dashboard-github-actions.pub)" >> /root/.ssh/authorized_keys
chmod 600 /root/.ssh/authorized_keys
```

Create these two repository secrets under **Settings → Secrets and variables → Actions**. Copy each command’s output directly into its secret field. [Open Actions secrets](https://github.com/ChangKiat/Dashboard/settings/secrets/actions)

| Secret | Command in PuTTY |
| --- | --- |
| `DASHBOARD_DEPLOY_KEY` | `cat /root/.ssh/dashboard-github-actions` |
| `DASHBOARD_KNOWN_HOSTS` | `awk '{print "203.0.113.10", $1, $2}' /etc/ssh/ssh_host_ed25519_key.pub` |

Include both boundary lines of the private key. Whoever can push to the deployment branch controls the code that reads and changes your data, so restrict write access to the deployment branch to trusted maintainers.

## 7. Run and verify a deployment

1. Open **Dashboard CI and deployment** in [GitHub Actions](https://github.com/ChangKiat/Dashboard/actions/workflows/deploy.yml).
2. For the missing-script error, open the failed run and select **Re-run jobs → Re-run failed jobs**. To start a fresh deployment, select **Run workflow** and choose `main`.
3. Confirm that **build** and **deploy** succeed. Open the deployment log. If it says `Skipping commit superseded on main.`, check the run for the newest commit.
4. In **PuTTY**, verify the running service, deployed SHA, and HTTPS response:

```bash
systemctl is-active personal-dashboard
runuser -u dashboard -- git -C /opt/personal-dashboard/release rev-parse HEAD
curl -fsS --resolve dashboard.example.com:443:203.0.113.10 https://dashboard.example.com/api/health
```

Expect `active`, the SHA from the successful workflow, and healthy JSON. Future pull requests targeting `main` build automatically. Pushes to `main` trigger a build and deployment. The server checks out the exact commit in detached HEAD mode and attempts to restore the previous commit if building, restarting, or checking health fails.

### If a deployment fails

<a id="service-recovery"></a>

**Dashboard briefly works, then returns HTTP 502.** In PuTTY, inspect the application before restarting it:

```bash
systemctl show personal-dashboard -p ActiveState -p Result -p ExecMainStatus -p NRestarts -p Restart
journalctl -u personal-dashboard --since '15 minutes ago' -n 60 --no-pager
ss -ltnp 'sport = :3001'
```

In the observed outage, the service became inactive after 45 seconds, with status 15, a successful result, and zero restarts. Caddy then logged a refused connection to port 3001. The signal source was unknown. For an existing unit using `Restart=on-failure`, apply the recovery policy from step 2 with a drop-in:

```bash
mkdir -p /etc/systemd/system/personal-dashboard.service.d
printf '[Service]\nRestart=always\nRestartSec=5s\n' > /etc/systemd/system/personal-dashboard.service.d/restart.conf
systemctl daemon-reload
systemctl restart personal-dashboard
```

Sample health and restart counts for 90 seconds while opening the dashboard:

```bash
for i in $(seq 1 18); do
  date '+%T'
  systemctl show personal-dashboard -p ActiveState -p NRestarts
  curl -sS --max-time 3 -o /dev/null -w 'Local HTTP %{http_code}\n' http://127.0.0.1:3001/api/health
  sleep 5
done
```

Look for sustained HTTP 200 and a stable restart count after startup. If the count rises, inspect the journal around the timestamps of the restarts. If local health stays up, repeat the HTTPS tests in step 4.

| Symptom | What to check |
| --- | --- |
| Missing `/usr/local/sbin/deploy-personal-dashboard` | Repeat step 5, then retry the failed job. |
| `Checkout has local edits.` | Run `runuser -u dashboard -- git -C /opt/personal-dashboard/release status --short`. Review and preserve tracked edits before retrying. |
| App fails to start | Run `journalctl -u personal-dashboard -n 40 --no-pager` and check the first startup error. |
| Local health works but HTTPS fails | Run `journalctl -u caddy -n 40 --no-pager`, check DNS, and verify inbound ports 80 and 443. |
| Direct HTTPS works but normal DNS still reaches Render | Keep the A record in place and repeat the normal DNS test after cached answers expire. |

The Linux scheduler remains off with this configuration. If migrating scheduled jobs, disable the previous scheduler before enabling its replacement and update any external job URL to the production domain.
