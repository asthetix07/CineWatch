"""Exercise the poller's CI gate without network access or a live checkout."""

import io
import json
import runpy
import unittest
from contextlib import redirect_stdout, redirect_stderr
from pathlib import Path
from unittest.mock import patch


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        self.check = runpy.run_path(str(Path(__file__).with_name("check-release.py")))["check"]
        self.head = "1" * 40
        self.target = "2" * 40
        self.run = dict(event="push", head_branch="master", head_sha=self.target,
                        status="completed", conclusion="success")
        self.stdout = self.enterContext(redirect_stdout(io.StringIO()))
        self.enterContext(redirect_stderr(io.StringIO()))
        self.git = self.enterContext(patch.dict(self.check.__globals__, git=self.lookup, urlopen=self.api))

    def lookup(self, *args):
        return {"branch": "master", "status": "", "rev-parse": self.head,
                "ls-remote": self.target + "\trefs/heads/master"}[args[0]]

    def api(self, request, timeout):
        self.assertIn("head_sha=" + self.target, request.full_url)
        return io.BytesIO(json.dumps({"workflow_runs": [self.run] if self.run else []}).encode())

    def test_successful_push(self):
        self.check()
        self.assertEqual(self.stdout.getvalue().strip(), self.target)

    def test_missing_failed_or_unfinished_run(self):
        for status, outcome in (("queued", None), ("completed", "failure"), ("completed", "cancelled")):
            self.run.update(status=status, conclusion=outcome)
            self.check()
        self.run = None
        self.check()
        self.assertEqual(self.stdout.getvalue(), "")

    def test_wrong_commit_branch_or_event(self):
        for field, value in (("head_sha", self.head), ("head_branch", "other"), ("event", "pull_request")):
            with patch.dict(self.run, {field: value}), self.assertRaises(ValueError):
                self.check()
        self.assertEqual(self.stdout.getvalue(), "")

    def test_retry_still_requires_ci_after_git_advanced(self):
        self.head = self.target
        self.check()
        self.run["conclusion"] = "failure"
        self.check(retry=True)
        self.assertEqual(self.stdout.getvalue(), "")
        self.run["conclusion"] = "success"
        self.check(retry=True)
        self.assertEqual(self.stdout.getvalue().strip(), self.target)
