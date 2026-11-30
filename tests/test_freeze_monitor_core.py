"""Unit tests for the desktop screen monitor's stillness state machine."""

import importlib.util
from pathlib import Path
import unittest


SOURCE = Path(__file__).resolve().parents[1] / "tools" / "freeze-monitor" / "monitor_core.py"
SPEC = importlib.util.spec_from_file_location("monitor_core", SOURCE)
monitor_core = importlib.util.module_from_spec(SPEC)
import sys

sys.modules[SPEC.name] = monitor_core
SPEC.loader.exec_module(monitor_core)
RegionMonitor = monitor_core.RegionMonitor


class RegionMonitorTests(unittest.TestCase):
    def test_first_sample_starts_timer_and_identical_sample_alerts_once(self):
        monitor = RegionMonitor(region_ids=[1], freeze_seconds=60)
        first = monitor.update(1, bytes([0] * 100), 100)
        self.assertEqual(first.elapsed, 0)
        self.assertFalse(first.newly_frozen)
        self.assertFalse(monitor.update(1, bytes([0] * 100), 159.9).frozen)
        result = monitor.update(1, bytes([0] * 100), 160)
        self.assertTrue(result.newly_frozen)
        self.assertTrue(result.frozen)
        self.assertEqual(result.elapsed, 60)
        self.assertFalse(monitor.update(1, bytes([0] * 100), 200).newly_frozen)

    def test_meaningful_change_rearms_after_freeze(self):
        monitor = RegionMonitor(region_ids=[1])
        monitor.update(1, bytes([0] * 100), 0)
        monitor.update(1, bytes([0] * 100), 60)
        moving = monitor.update(1, bytes([20] + [0] * 99), 61)
        self.assertTrue(moving.changed)
        self.assertFalse(moving.frozen)
        self.assertEqual(moving.elapsed, 0)
        self.assertFalse(monitor.update(1, bytes([20] + [0] * 99), 120).frozen)
        self.assertTrue(monitor.update(1, bytes([20] + [0] * 99), 121).newly_frozen)

    def test_small_changes_accumulate_against_reference(self):
        monitor = RegionMonitor(region_ids=[1], pixel_delta=12)
        monitor.update(1, bytes([0] * 100), 0)
        self.assertFalse(monitor.update(1, bytes([7] + [0] * 99), 30).changed)
        self.assertTrue(monitor.update(1, bytes([14] + [0] * 99), 50).changed)
        self.assertFalse(monitor.update(1, bytes([14] + [0] * 99), 60).frozen)

    def test_changed_pixel_fraction_ignores_small_area(self):
        monitor = RegionMonitor(region_ids=[1], changed_pixel_fraction=0.1)
        monitor.update(1, bytes([0] * 100), 0)
        result = monitor.update(1, bytes([255] * 9 + [0] * 91), 1)
        self.assertFalse(result.changed)
        result = monitor.update(1, bytes([255] * 10 + [0] * 90), 2)
        self.assertTrue(result.changed)

    def test_regions_keep_independent_timers(self):
        monitor = RegionMonitor(region_ids=[1, 2])
        monitor.update(1, b"\x00", 0)
        monitor.update(2, b"\x00", 20)
        self.assertTrue(monitor.update(1, b"\x00", 60).newly_frozen)
        self.assertFalse(monitor.update(2, b"\x00", 60).newly_frozen)
        self.assertTrue(monitor.update(2, b"\x00", 80).newly_frozen)

    def test_reset_clears_baseline_and_clock(self):
        monitor = RegionMonitor(region_ids=[1, 2])
        monitor.update(1, b"\x00", 10)
        monitor.reset(1)
        self.assertEqual(monitor.update(1, b"\x00\x01", 1).elapsed, 0)
        monitor.update(2, b"\x00", 10)
        monitor.reset_all()
        self.assertFalse(monitor.update(2, b"\x00\x01", 0).newly_frozen)

    def test_invalid_input_does_not_corrupt_state(self):
        monitor = RegionMonitor(region_ids=[1])
        monitor.update(1, b"\x00", 10)
        with self.assertRaises(ValueError):
            monitor.update(1, b"\x00\x00", 11)
        with self.assertRaises(ValueError):
            monitor.update(1, b"\x00", 9)
        with self.assertRaises(ValueError):
            monitor.update(1, b"", 11)
        self.assertTrue(monitor.update(1, b"\x00", 70).newly_frozen)


if __name__ == "__main__":
    unittest.main()
