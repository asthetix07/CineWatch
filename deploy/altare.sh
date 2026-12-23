#!/bin/bash
# Root-owned Supervisor worker. Never source or execute checkout code as root.
set -euo pipefail
export PATH=/usr/local/bin:/usr/bin:/bin
cd /etc/cinewatch/pull
app() {
    /usr/sbin/runuser -u cinewatch -- env -i PATH="$PATH" HOME=/home/cinewatch USER=cinewatch \
        GIT_TERMINAL_PROMPT=0 NEXT_TELEMETRY_DISABLED=1 \
        /bin/bash -c 'cd /opt/cinewatch && exec "$@"' app "$@"
}
control() { /usr/bin/supervisorctl -c /etc/cinewatch/supervisord.conf "$@"; }
probe() { curl -q -fsS --retry 3 --retry-connrefused --retry-delay 2 --max-time 30 "$1"; }
fail() { echo "$*" >&2; exit 1; }

case ${1:-check} in
    watch)
        while true; do
            /bin/bash ./altare.sh poll || echo "Check failed. See the log above." >&2
            sleep 120
        done ;;
    check|poll) ;;
    *) fail "Usage: altare.sh [check|watch|poll]" ;;
esac

exec 9>/run/cinewatch-pull.lock
flock -n 9 || fail "A check is already running."
date -u
args=()
if [[ -f pending ]]; then args+=(--retry); fi
target=$(app /usr/bin/python3 -I /etc/cinewatch/pull/check-release.py "${args[@]}")
if [[ ${1:-check} == check || ! -f enabled ]]; then
    control status backend frontend nginx
    echo "Dry run. Candidate: ${target:-none}. No changes deployed."
    exit 0
fi
[[ -n $target ]] || exit 0
[[ $target =~ ^[0-9a-f]{40}$ ]] || fail "Invalid commit"

app git fetch --quiet --no-tags origin refs/heads/master
[[ $(app git rev-parse FETCH_HEAD) == "$target" ]] || fail "Master changed. Waiting for CI."
app git merge-base --is-ancestor HEAD "$target" || fail "History diverged."
changes=$(app git status --porcelain)
[[ -z $changes && $(app git branch --show-current) == master ]] || fail "Checkout changed."
for file in backend/.env frontend/.env.local; do
    app test -r "$file" && app git check-ignore -q "$file" || fail "Missing or tracked $file"
    tracked=$(app git ls-tree -r --name-only "$target" -- "$file")
    [[ -z $tracked ]] || fail "Release would replace $file"
done
app test -x venv/bin/python
control status nginx
[[ -f enabled ]] || exit 0

# Pause on failure, even if the checkout has already advanced. Re-enable to retry.
echo "Deploying $target"
echo "$target" > pending
mv -f enabled in-progress
for service in frontend backend; do
    state=$(control status "$service" || true)
    case $state in
        "$service "*RUNNING*) control stop "$service" ;;
        "$service "*STOPPED*|"$service "*FATAL*|"$service "*EXITED*) ;;
        *) fail "Unknown $service state" ;;
    esac
done
app git merge --ff-only --no-overwrite-ignore "$target"
app venv/bin/python -m pip install -r backend/requirements.txt
app venv/bin/python -m pip check
control start backend
probe http://127.0.0.1:8000/health >/dev/null
probe http://127.0.0.1:8000/health/catalog | app /usr/bin/python3 -I -c '
import json, sys
with open("backend/res/manifest.json") as f:
    expected = json.load(f)
live = json.load(sys.stdin)
if not live.get("version") or any(live.get(k) != expected[k] for k in ("version", "rows", "verified", "source")):
    sys.exit("Catalog mismatch")
print("Catalog ready:", live["version"], live["verified"])
'
app npm --prefix frontend ci
app npm --prefix frontend run build
control start frontend
for origin in http://127.0.0.1:3000 https://cinewatch.doodle-ai.me; do
    probe "$origin/" >/dev/null
    probe "$origin/api/moods" | app /usr/bin/python3 -I -c '
import json, sys
with open("backend/res/manifest.json") as f:
    if json.load(sys.stdin).get("version") != json.load(f)["version"]:
        sys.exit("Frontend catalog mismatch")
'
done
control status backend frontend nginx
mv -f pending last-success
mv -f in-progress enabled
echo "Deployed $target"
