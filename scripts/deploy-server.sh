#!/usr/bin/env bash
set -eu

cd /root/personal-dashboard/release
commit=${SSH_ORIGINAL_COMMAND:-}
[[ $commit =~ ^[0-9a-f]{40}$ ]] || exit 2
exec 9>/run/lock/personal-dashboard-deploy.lock
flock 9
git fetch origin main
if [[ $(git rev-parse FETCH_HEAD) != "$commit" ]]; then
    echo "Skipping commit superseded on main."
    exit 0
fi
git diff --quiet && git diff --cached --quiet || { echo "Checkout has local edits."; exit 1; }
previous=$(git rev-parse HEAD)
# Use the Node installation already configured for the service.
service_env=$(systemctl show personal-dashboard -p Environment --value)
for setting in $service_env; do
    case "$setting" in PATH=*) export "$setting" ;; esac
done

build_and_restart() {
    npm ci && npm run build && systemctl restart personal-dashboard &&
        curl -fsS --retry 15 --retry-connrefused --retry-delay 2 http://127.0.0.1:3001/api/health
}

git switch --detach "$commit"
if ! build_and_restart; then
    echo "Deployment failed. Restoring previous commit."
    git switch --detach "$previous"
    build_and_restart
    exit 1
fi
