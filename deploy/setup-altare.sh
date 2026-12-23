#!/bin/bash
# Run from the uploaded, private staging directory as the Altare administrator.
set -euo pipefail
[[ $EUID == 0 ]] || exit 1
conf=/etc/cinewatch/supervisord.conf
dir=/etc/cinewatch/pull
[[ -x /usr/sbin/runuser ]] || { echo "Missing executable /usr/sbin/runuser" >&2; exit 1; }
id cinewatch >/dev/null
[[ -f $conf && -x /usr/bin/supervisorctl && -x /usr/bin/python3 ]]
[[ ! -f $dir/enabled ]] || { echo "Pause deployment before changing the worker."; exit 1; }
for service in frontend backend; do
    awk -v section="[program:$service]" '
        /^\[/ { active = ($0 == section) }
        active && /^user=cinewatch$/ { found=1 }
        END { exit !found }
    ' "$conf" || { echo "Expected user=cinewatch for $service"; exit 1; }
done
bash -n altare.sh
install -d -m 755 -o root -g root "$dir"
install -m 644 -o root -g root check-release.py "$dir/check-release.py"
install -m 755 -o root -g root altare.sh "$dir/altare.sh"
"$dir/altare.sh" check
if ! grep -Fxq '[program:cinewatch-pull]' "$conf"; then
    cp -p "$conf" "$conf.before-pull"
    cat >> "$conf" <<'EOF'

[program:cinewatch-pull]
directory=/etc/cinewatch/pull
command=/bin/bash /etc/cinewatch/pull/altare.sh watch
user=root
autostart=true
autorestart=true
priority=50
startsecs=2
stopasgroup=true
killasgroup=true
stdout_logfile=/var/log/cinewatch/pull.log
stdout_logfile_maxbytes=5MB
stdout_logfile_backups=2
redirect_stderr=true
EOF
fi
supervisorctl -c "$conf" reread
supervisorctl -c "$conf" update cinewatch-pull
sleep 3
supervisorctl -c "$conf" status cinewatch-pull
echo "Release watcher ready. Automatic deployment is OFF."
