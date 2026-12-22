#!/bin/bash
# One-time migration of the root-owned deployment in dep.md, sections 5–9.
set -euo pipefail
[[ $EUID == 0 ]] || { echo "Run as root on Altare." >&2; exit 1; }
cd /opt/cinewatch
conf=/etc/cinewatch/supervisord.conf
script=/usr/local/bin/cinewatch-deploy
rules=/etc/sudoers.d/cinewatch
for path in "$script" "$rules" "$conf.before-cd" /home/cinewatch; do
    [[ ! -e $path ]] || { echo "Already exists: $path. Inspect before proceeding." >&2; exit 1; }
done
if id cinewatch &>/dev/null; then echo "User cinewatch already exists." >&2; exit 1; fi
for cmd in sudo visudo flock runuser node npm; do command -v "$cmd" >/dev/null; done
[[ -x /usr/bin/supervisorctl && -x venv/bin/python && -f backend/.env && -f frontend/.env.local ]]
[[ -r /etc/ssh/ssh_host_ed25519_key.pub ]]
changes=$(git status --porcelain)
[[ $(git branch --show-current) == master && -z $changes ]] || {
    echo "Setup needs a clean master checkout." >&2
    exit 1
}
git check-ignore -q backend/.env
git check-ignore -q frontend/.env.local
grep -Fxq '[program:frontend]' "$conf"
grep -Fxq '[program:backend]' "$conf"
if grep -Eq '^[[:space:]]*user[[:space:]]*=' "$conf"; then
    echo "Already has user settings. Review Supervisor configuration first." >&2
    exit 1
fi
supervisorctl -c "$conf" status
read -rp 'Paste the new GitHub Actions PUBLIC key: ' key
[[ $key =~ ^ssh-ed25519\ [a-zA-Z0-9+/=]+(\ .*)?$ ]] || exit 1
printf '%s\n' "$key" | ssh-keygen -lf -

work=$(mktemp -d)
trap 'rm -f "$work/deploy" "$work/rules"; rmdir "$work"' EXIT
git show "${1:?Supply the reviewed commit}:deploy/altare.sh" > "$work/deploy"
bash -n "$work/deploy"
for action in status 'status backend' 'status frontend' 'stop frontend' 'stop backend' 'start backend' 'start frontend'; do
    printf 'cinewatch ALL=(root) NOPASSWD: /usr/bin/supervisorctl -c %s %s\n' "$conf" "$action"
done > "$work/rules"
visudo -cf "$work/rules"

useradd --create-home --user-group --shell /bin/bash cinewatch
install -m 755 "$work/deploy" "$script"
install -m 440 "$work/rules" "$rules"
install -d -m 700 -o cinewatch -g cinewatch /home/cinewatch/.ssh
printf 'restrict,command="%s" %s\n' "$script" "$key" > /home/cinewatch/.ssh/authorized_keys
chmod 600 /home/cinewatch/.ssh/authorized_keys
chown cinewatch:cinewatch /home/cinewatch/.ssh/authorized_keys

cp -p "$conf" "$conf.before-cd"
sed -i '/^\[program:\(backend\|frontend\)\]$/a user=cinewatch' "$conf"
supervisorctl -c "$conf" reread
chown -R cinewatch:cinewatch /opt/cinewatch
chmod 600 backend/.env frontend/.env.local
supervisorctl -c "$conf" update backend frontend
runuser -u cinewatch -- env SSH_ORIGINAL_COMMAND=check "$script"
echo "Copy the following server public key to ALTARE_HOST_KEY:"
cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub
