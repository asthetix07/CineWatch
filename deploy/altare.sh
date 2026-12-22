#!/bin/bash
# Installed outside the checkout. OpenSSH supplies the requested command as data.
set -euo pipefail
export PATH=/usr/local/bin:/usr/bin:/bin GIT_TERMINAL_PROMPT=0 NEXT_TELEMETRY_DISABLED=1
cd /opt/cinewatch

fail() { echo "$*" >&2; exit 1; }
control() { sudo -n /usr/bin/supervisorctl -c /etc/cinewatch/supervisord.conf "$@"; }
probe() { curl -fsS --retry 4 --retry-connrefused --retry-delay 2 --max-time 25 "$1"; }

case ${SSH_ORIGINAL_COMMAND:-} in
    check) target= ;;
    *)
        [[ ${SSH_ORIGINAL_COMMAND:-} =~ ^deploy\ ([0-9a-f]{40})$ ]] || fail "Expected check or deploy <commit>."
        target=${BASH_REMATCH[1]}
        ;;
esac

exec 9>.git/cinewatch-deploy.lock
flock -n 9 || fail "Another deployment is running."
[[ $(git branch --show-current) == master ]] || fail "Expected a master checkout."
changes=$(git status --porcelain)
[[ -z $changes ]] || fail "The server checkout has local changes."
git fetch --quiet --no-tags origin refs/heads/master
latest=$(git rev-parse FETCH_HEAD)
[[ -z $target || $target == "$latest" ]] || fail "This run is stale. Only current master can deploy."
git merge-base --is-ancestor HEAD "$latest" || fail "Server history diverged from master."
for file in backend/.env frontend/.env.local; do
    [[ -r $file ]] && git check-ignore -q "$file" || fail "Missing, unreadable or tracked $file."
    tracked=$(git ls-tree -r --name-only "$latest" -- "$file")
    [[ -z $tracked ]] || fail "Release would replace $file."
done
[[ -x venv/bin/python ]] || fail "Missing Python environment."
node --version
venv/bin/python --version
if [[ -z $target ]]; then
    control status
    echo "Preflight passed. No changes deployed."
    exit 0
fi

echo "Updating $(git rev-parse HEAD) to $target"
# A retry can resume after a failed in-place build left a service stopped.
for service in frontend backend; do
    state=$(control status "$service" || true)
    case $state in
        "$service "*RUNNING*) control stop "$service" ;;
        "$service "*STOPPED*|"$service "*FATAL*|"$service "*EXITED*) ;;
        *) fail "Unable to confirm $service state. Check Supervisor." ;;
    esac
done
git merge --ff-only --no-overwrite-ignore "$target"
venv/bin/python -m pip install -r backend/requirements.txt
venv/bin/python -m pip check
control start backend
probe http://127.0.0.1:8000/health >/dev/null
probe http://127.0.0.1:8000/health/catalog | venv/bin/python -c '
import json, sys
with open("backend/res/manifest.json") as f:
    expected = json.load(f)
live = json.load(sys.stdin)
if not live.get("version") or any(live.get(k) != expected[k] for k in ("version", "rows", "verified", "source")):
    sys.exit("Running catalog does not match the release")
print("Catalog ready:", live["version"], live["verified"])
'
npm --prefix frontend ci
npm --prefix frontend run build
control start frontend
probe http://127.0.0.1:3000/ >/dev/null
probe http://127.0.0.1:3000/api/moods | venv/bin/python -c '
import json, sys
with open("backend/res/manifest.json") as f:
    if json.load(sys.stdin).get("version") != json.load(f)["version"]:
        sys.exit("Frontend returned the wrong catalog version")
'
control status
