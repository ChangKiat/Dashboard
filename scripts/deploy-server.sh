#!/usr/bin/env bash
# Installed on the server as /usr/local/sbin/deploy-personal-dashboard (root). GitHub Actions' SSH
# key can run only this. Code is fetched and built as the user "dashboard": packages run their own
# install scripts, and those must not run as root.
set -eu
umask 022

release=/opt/personal-dashboard/release
as_app() {
    runuser -u dashboard -- env -i HOME=/home/dashboard LANG=C.UTF-8 \
        PATH=/snap/node/current/bin:/usr/local/bin:/usr/bin:/bin "$@"
}

cd "$release"
commit=${SSH_ORIGINAL_COMMAND:-}
[[ $commit =~ ^[0-9a-f]{40}$ ]] || exit 2
exec 9>/run/lock/personal-dashboard-deploy.lock
flock 9
as_app git fetch origin main
if [[ $(as_app git rev-parse FETCH_HEAD) != "$commit" ]]; then
    echo "Skipping commit superseded on main."
    exit 0
fi
as_app git diff --quiet && as_app git diff --cached --quiet || { echo "Checkout has local edits."; exit 1; }
previous=$(as_app git rev-parse HEAD)

build_and_restart() {
    as_app npm ci && as_app npm run build && systemctl restart personal-dashboard &&
        curl -fsS --retry 15 --retry-connrefused --retry-delay 2 http://127.0.0.1:3001/api/health
}

as_app git switch --detach "$commit"
if ! build_and_restart; then
    echo "Deployment failed. Restoring previous commit."
    as_app git switch --detach "$previous"
    build_and_restart
    exit 1
fi
