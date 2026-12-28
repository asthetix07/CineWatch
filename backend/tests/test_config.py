import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from backend.cinewatch import config
from backend.cinewatch.integrations.cloudflare import DEFAULT_MODEL, available, rerank_info


class ConfigTests(unittest.TestCase):
    def setUp(self):
        folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.backend = folder / "backend"
        self.backend.mkdir()
        self.enterContext(patch.object(config, "BACKEND_DIR", self.backend))
        self.enterContext(patch.dict(os.environ, {"INTERNAL_API_SECRET": "test-secret"}, clear=True))

    def test_backend_env(self):
        (self.backend / ".env").write_text("CLOUDFLARE_ACCOUNT_ID=account\nCLOUDFLARE_API_TOKEN=local-key\n")
        config.load_environment()
        self.assertEqual(os.environ["CLOUDFLARE_API_TOKEN"], "local-key")
        self.assertTrue(available())

    def test_required_settings_and_model(self):
        os.environ.update(CLOUDFLARE_ACCOUNT_ID="account", CLOUDFLARE_API_TOKEN="token")
        self.assertEqual(rerank_info(), {"ai_available": True, "rerank_model": DEFAULT_MODEL})
        for key in ("CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN", "INTERNAL_API_SECRET"):
            with self.subTest(key=key), patch.dict(os.environ, {key: "  "}):
                self.assertFalse(available())
        os.environ.update(AI_RERANK_ENABLED="false", CLOUDFLARE_RERANK_MODEL="  ")
        self.assertEqual(rerank_info(), {"ai_available": False, "rerank_model": DEFAULT_MODEL})

    def test_host_settings_take_precedence(self):
        (self.backend / ".env").write_text("CLOUDFLARE_ACCOUNT_ID=account\nCLOUDFLARE_API_TOKEN=local-key\n")
        for value in ("host-key", "", "  "):
            with self.subTest(value=value):
                os.environ["CLOUDFLARE_API_TOKEN"] = value
                config.load_environment()
                self.assertEqual(os.environ["CLOUDFLARE_API_TOKEN"], value)
                self.assertEqual(available(), bool(value.strip()))

    def test_missing_key_does_not_search_other_files(self):
        (self.backend.parent / ".env").write_text("CLOUDFLARE_API_TOKEN=unrelated\n")
        config.load_environment()
        self.assertNotIn("CLOUDFLARE_API_TOKEN", os.environ)
        self.assertFalse(available())

    def test_double_quoted_env_values(self):
        (self.backend / ".env").write_text('CLOUDFLARE_ACCOUNT_ID="account"\nCLOUDFLARE_API_TOKEN="quoted-key"\nTMDB_API_KEY=""\n')
        config.load_environment()
        self.assertEqual(os.environ["CLOUDFLARE_API_TOKEN"], "quoted-key")
        self.assertEqual(os.environ["TMDB_API_KEY"], "")
        self.assertTrue(available())
