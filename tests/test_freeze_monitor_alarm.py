"""Tests for the latched alarm and its two-minute reminders."""

import importlib.util
from pathlib import Path
import sys
import unittest


SOURCE = Path(__file__).resolve().parents[1] / "tools" / "freeze-monitor" / "alarm_session.py"
SPEC = importlib.util.spec_from_file_location("alarm_session", SOURCE)
module = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = module
SPEC.loader.exec_module(module)


class AlarmSessionTests(unittest.TestCase):
    def test_immediate_then_every_two_minutes_until_stop(self):
        alarm = module.AlarmSession()
        alarm.trigger(2, 60)
        self.assertTrue(alarm.due(60))
        alarm.mark_attempted(60)
        self.assertFalse(alarm.due(179.9))
        self.assertTrue(alarm.due(180))
        alarm.mark_attempted(180)
        self.assertTrue(alarm.due(300))
        alarm.clear()
        self.assertFalse(alarm.due(1000))

    def test_multiple_regions_do_not_restart_cadence(self):
        alarm = module.AlarmSession()
        alarm.trigger(1, 60)
        alarm.mark_attempted(60)
        alarm.trigger(3, 130)
        self.assertEqual(alarm.triggered_regions, {1, 3})
        self.assertFalse(alarm.due(130))
        self.assertTrue(alarm.due(180))


if __name__ == "__main__":
    unittest.main()
