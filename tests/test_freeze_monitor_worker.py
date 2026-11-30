"""End-to-end monitor loop timing with simulated pixels and network delivery."""

import importlib.util
from pathlib import Path
import queue
import sys
import threading
import unittest
from unittest.mock import patch

from PIL import Image


SOURCE_DIR = Path(__file__).resolve().parents[1] / "tools" / "freeze-monitor"
sys.path.insert(0, str(SOURCE_DIR))
SPEC = importlib.util.spec_from_file_location("freeze_monitor_app", SOURCE_DIR / "app.py")
module = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = module
SPEC.loader.exec_module(module)


class _Stop:
    def __init__(self, clock, deadline=182, sender_started=None):
        self.clock = clock
        self.deadline = deadline
        self.sender_started = sender_started

    def is_set(self):
        return self.clock[0] >= self.deadline

    def wait(self, seconds):
        if self.clock[0] == 60 and self.sender_started:
            self.sender_started.wait(1)
        self.clock[0] += seconds
        return self.is_set()


class _Notifier:
    def __init__(self, clock):
        self.clock = clock
        self.sent = []

    def send(self, text):
        self.sent.append((self.clock[0], text))


class _ImmediateThread:
    def __init__(self, target, args, daemon):
        self.target, self.args = target, args

    def start(self):
        self.target(*self.args)


class WorkerTests(unittest.TestCase):
    def test_recipient_mode_switch_preserves_separate_values(self):
        class Var:
            def __init__(self, value):
                self.value = value

            def get(self):
                return self.value

            def set(self, value):
                self.value = value

        app = module.MonitorApp.__new__(module.MonitorApp)
        app.recipient_type = Var("open_id")
        app.recipient_values = {"email": Var("me@example.com"), "open_id": Var("")}
        app.recipient_label = Var("飞书邮箱")
        app.recipient_entry = unittest.mock.Mock()
        app._recipient_type_changed()
        self.assertIs(app.recipient, app.recipient_values["open_id"])
        self.assertEqual(app.recipient_label.get(), "Open ID")
        self.assertEqual(app.recipient.get(), "")
        app.recipient.set("ou_abc123")
        app.recipient_type.set("email")
        app._recipient_type_changed()
        self.assertEqual(app.recipient.get(), "me@example.com")
        self.assertEqual(app.recipient_values["open_id"].get(), "ou_abc123")

    def test_latched_alarm_repeats_after_pixels_move(self):
        clock = [0]
        notifier = _Notifier(clock)
        app = module.MonitorApp.__new__(module.MonitorApp)
        app.events = queue.Queue()
        target = module.WindowInfo(hwnd=123, pid=456, title="test", exe="test.exe")
        regions = {index: (0, 0, 1, 1) for index in range(1, 6)}

        def capture(unused, monitored_regions):
            # An initial freeze triggers at 60s; later movement must not cancel reminders.
            tone = 80 if clock[0] >= 80 else 0
            return Image.new("RGB", (100, 100), (tone, tone, tone)), (0, 0, 100, 100), set(monitored_regions)

        with patch.object(module, "window_pid", return_value=456), \
                patch.object(module, "capture_window", side_effect=capture), \
                patch.object(module.threading, "Thread", _ImmediateThread), \
                patch.object(module.time, "monotonic", side_effect=lambda: clock[0]):
            module.MonitorApp._monitor_worker(app, target, regions, notifier, _Stop(clock))

        self.assertEqual([when for when, unused in notifier.sent], [60, 180], list(app.events.queue)[-3:])
        for unused, message in notifier.sent:
            self.assertRegex(message, r"^时间：\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\n发现卡死问题$")
        kinds = [event[0] for event in list(app.events.queue)]
        self.assertIn("stopped", kinds)
        self.assertNotIn("worker_error", kinds)

    def test_slow_network_does_not_block_capture_loop(self):
        clock = [0]
        started = threading.Event()
        release = threading.Event()
        samples = []
        app = module.MonitorApp.__new__(module.MonitorApp)
        app.events = queue.Queue()
        target = module.WindowInfo(hwnd=123, pid=456, title="test", exe="test.exe")

        class SlowNotifier:
            def send(self, unused):
                started.set()
                release.wait(2)

        def capture(unused, monitored_regions):
            samples.append(clock[0])
            return Image.new("RGB", (10, 10)), (0, 0, 10, 10), set(monitored_regions)

        try:
            with patch.object(module, "window_pid", return_value=456), \
                    patch.object(module, "capture_window", side_effect=capture), \
                    patch.object(module.time, "monotonic", side_effect=lambda: clock[0]):
                module.MonitorApp._monitor_worker(
                    app, target, {1: (0, 0, 1, 1)}, SlowNotifier(),
                    _Stop(clock, deadline=66, sender_started=started),
                )
            self.assertTrue(started.is_set(), list(app.events.queue)[-3:])
            self.assertIn(64, samples)
        finally:
            release.set()

    def test_one_occluded_region_does_not_pause_other_regions(self):
        clock = [0]
        notifier = _Notifier(clock)
        app = module.MonitorApp.__new__(module.MonitorApp)
        app.events = queue.Queue()
        target = module.WindowInfo(hwnd=123, pid=456, title="test", exe="test.exe")

        def capture(unused, monitored_regions):
            self.assertEqual(set(monitored_regions), {1, 2})
            return Image.new("RGB", (10, 10)), (0, 0, 10, 10), {1}

        with patch.object(module, "window_pid", return_value=456), \
                patch.object(module, "capture_window", side_effect=capture), \
                patch.object(module.threading, "Thread", _ImmediateThread), \
                patch.object(module.time, "monotonic", side_effect=lambda: clock[0]):
            module.MonitorApp._monitor_worker(
                app, target, {1: (0, 0, .5, .5), 2: (.5, .5, 1, 1)},
                notifier, _Stop(clock, deadline=62),
            )
        self.assertEqual([when for when, unused in notifier.sent], [60])
        samples = [event for event in list(app.events.queue) if event[0] == "samples"]
        self.assertIsNone(samples[-1][1][2])
        self.assertTrue(samples[-1][1][1].frozen)


if __name__ == "__main__":
    unittest.main()
