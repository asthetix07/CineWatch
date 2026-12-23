"""Install the local release watcher in dry-run mode over the administrator SSH connection."""

import argparse
from base64 import b64encode
from pathlib import Path
import subprocess


def payload():
    commands = [
        "set -eu",
        "umask 077",
        "stage=$(mktemp -d /root/cinewatch-setup.XXXXXXXX)",
        'cd "$stage"',
        """trap 'rm -f setup-altare.sh altare.sh check-release.py; cd /; rmdir "$stage"' EXIT""",
    ]
    for name in ("setup-altare.sh", "altare.sh", "check-release.py"):
        data = Path(__file__).with_name(name).read_bytes().replace(b"\r\n", b"\n")
        commands.append(f"printf %s '{b64encode(data).decode()}' | base64 -d > {name}")
    commands.append("bash setup-altare.sh </dev/null")
    return ("\n".join(commands) + "\n").encode()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("host")
    parser.add_argument("port", type=int)
    parser.add_argument("identity", type=Path)
    args = parser.parse_args()
    result = subprocess.run(
        ["ssh", "-T", "-o", "StrictHostKeyChecking=yes", "-o", "IdentitiesOnly=yes",
         "-i", str(args.identity), "-p", str(args.port), f"root@{args.host}", "bash -s"],
        input=payload(),
    )
    raise SystemExit(result.returncode)
