"""Print a candidate commit only when the current master push passed CI.

Run as the application user. This check never updates the checkout or services.
"""

import json
import os
import re
import subprocess
import sys
from urllib.request import Request, urlopen


REPO = "asthetix07/CineWatch"
WORKFLOW = f"https://api.github.com/repos/{REPO}/actions/workflows/cinewatch.yml"


def git(*args):
    return subprocess.check_output(
        ["git", "--no-optional-locks", *args],
        cwd="/opt/cinewatch",
        env={**os.environ, "GIT_TERMINAL_PROMPT": "0"},
        text=True,
        timeout=25,
    ).strip()


def check(retry=False):
    if git("branch", "--show-current") != "master" or git("status", "--porcelain"):
        raise ValueError("Expected a clean master checkout")

    current = git("rev-parse", "HEAD")
    remote = git("ls-remote", "--exit-code", "origin", "refs/heads/master")
    target, ref = remote.split()
    if ref != "refs/heads/master" or not re.fullmatch("[0-9a-f]{40}", target):
        raise ValueError("Invalid master reference")
    print(f"Server: {current[:12]}  GitHub: {target[:12]}", file=sys.stderr)
    if current == target and not retry:
        print("Checkout already matches master.", file=sys.stderr)
        return

    request = Request(
        f"{WORKFLOW}/runs?branch=master&event=push&head_sha={target}&per_page=1",
        headers={"User-Agent": "cinewatch-release-check", "Accept": "application/vnd.github+json"},
    )
    with urlopen(request, timeout=20) as response:
        runs = json.load(response)["workflow_runs"]
    if not runs:
        print("Waiting for a push workflow for this commit.", file=sys.stderr)
        return
    run = runs[0]
    if (run["event"], run["head_branch"], run["head_sha"]) != ("push", "master", target):
        raise ValueError("The workflow does not match the master commit")
    print(f"CI: {run['status']} / {run['conclusion']}", file=sys.stderr)
    if run["status"] == "completed" and run["conclusion"] == "success":
        print(target)


if __name__ == "__main__":
    try:
        check(retry=sys.argv[1:] == ["--retry"])
    except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError) as error:
        sys.exit(f"Release check failed: {error}")
