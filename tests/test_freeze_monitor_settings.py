"""Saved recipient migration and app-scoped Open ID persistence."""

import importlib.util
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch


SOURCE = Path(__file__).resolve().parents[1] / "tools" / "freeze-monitor" / "settings.py"
SPEC = importlib.util.spec_from_file_location("freeze_monitor_settings", SOURCE)
settings = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = settings
SPEC.loader.exec_module(settings)
PROJECT_ROOT = Path(__file__).resolve().parents[1]


class SettingsRecipientTests(unittest.TestCase):
    def test_legacy_open_id_is_migrated_with_its_app_id(self):
        with tempfile.TemporaryDirectory(dir=PROJECT_ROOT / ".toolchain") as temporary:
            path = Path(temporary) / "settings.json"
            path.write_text(json.dumps({
                "app_id": "cli_old", "recipient_type": "open_id", "recipient": "ou_old",
                "regions": {"1": [0, 0, .2, .2]},
            }), encoding="utf-8")
            with patch.object(settings, "SETTINGS_PATH", path):
                loaded = settings.load()
            self.assertEqual(loaded["recipient_open_id"], "ou_old")
            self.assertEqual(loaded["recipient_app_id"], "cli_old")
            self.assertNotIn("recipient", loaded)
            self.assertNotIn("recipient_type", loaded)
            self.assertEqual(loaded["regions"], {"1": [0, 0, .2, .2]})

    def test_legacy_email_is_not_migrated_as_an_open_id(self):
        with tempfile.TemporaryDirectory(dir=PROJECT_ROOT / ".toolchain") as temporary:
            path = Path(temporary) / "settings.json"
            path.write_text(json.dumps({
                "app_id": "cli_old", "recipient_type": "email", "recipient": "me@example.com",
            }), encoding="utf-8")
            with patch.object(settings, "SETTINGS_PATH", path):
                loaded = settings.load()
            self.assertFalse(loaded.get("recipient_open_id"))
            self.assertFalse(loaded.get("recipient_app_id"))
            self.assertNotIn("recipient", loaded)
            self.assertNotIn("recipient_type", loaded)

    def test_stored_open_id_from_another_app_is_discarded(self):
        with tempfile.TemporaryDirectory(dir=PROJECT_ROOT / ".toolchain") as temporary:
            path = Path(temporary) / "settings.json"
            path.write_text(json.dumps({
                "app_id": "cli_new", "recipient_open_id": "ou_old",
                "recipient_app_id": "cli_old",
            }), encoding="utf-8")
            with patch.object(settings, "SETTINGS_PATH", path):
                loaded = settings.load()
            self.assertFalse(loaded["recipient_open_id"])
            self.assertFalse(loaded["recipient_app_id"])

    def test_save_writes_only_app_scoped_open_id(self):
        with tempfile.TemporaryDirectory(dir=PROJECT_ROOT / ".toolchain") as temporary:
            path = Path(temporary) / "settings.json"
            with patch.object(settings, "SETTINGS_PATH", path):
                settings.save({
                    "app_id": "cli_current", "recipient_open_id": "ou_current",
                    "recipient_app_id": "cli_wrong", "recipient": "me@example.com",
                    "recipient_type": "email", "app_secret": "not-persisted",
                    "remember_secret": False, "regions": {},
                })
            saved = json.loads(path.read_text(encoding="utf-8"))
            self.assertEqual(saved["recipient_open_id"], "ou_current")
            self.assertEqual(saved["recipient_app_id"], "cli_current")
            self.assertNotIn("recipient", saved)
            self.assertNotIn("recipient_type", saved)
            self.assertNotIn("app_secret", saved)


if __name__ == "__main__":
    unittest.main()
