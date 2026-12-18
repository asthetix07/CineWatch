import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from backend.cinewatch import config
from backend.cinewatch.integrations.openrouter import available


class ConfigTests(unittest.TestCase):
    def setUp(self):
        folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.backend = folder / "backend"
        self.backend.mkdir()
        self.enterContext(patch.object(config, "BACKEND_DIR", self.backend))
        self.enterContext(patch.dict(os.environ, {"INTERNAL_API_SECRET": "test-secret"}, clear=True))

    def test_backend_env(self):
        (self.backend / ".env").write_text("OPENROUTER_API_KEY=local-key\n")
        config.load_environment()
        self.assertEqual(os.environ["OPENROUTER_API_KEY"], "local-key")
        self.assertTrue(available())

    def test_host_settings_take_precedence(self):
        (self.backend / ".env").write_text("OPENROUTER_API_KEY=local-key\n")
        for value in ("host-key", "", "  "):
            with self.subTest(value=value):
                os.environ["OPENROUTER_API_KEY"] = value
                config.load_environment()
                self.assertEqual(os.environ["OPENROUTER_API_KEY"], value)
                self.assertEqual(available(), bool(value.strip()))

    def test_missing_key_does_not_search_other_files(self):
        (self.backend.parent / ".env").write_text("OPENROUTER_API_KEY=unrelated\n")
        config.load_environment()
        self.assertNotIn("OPENROUTER_API_KEY", os.environ)
        self.assertFalse(available())

    def test_double_quoted_env_values(self):
        (self.backend / ".env").write_text('OPENROUTER_API_KEY="quoted-key"\nTMDB_API_KEY=""\n')
        config.load_environment()
        self.assertEqual(os.environ["OPENROUTER_API_KEY"], "quoted-key")
        self.assertEqual(os.environ["TMDB_API_KEY"], "")
        self.assertTrue(available())
