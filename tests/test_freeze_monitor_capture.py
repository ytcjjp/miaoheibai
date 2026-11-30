"""Region visibility and clipping checks without changing desktop windows."""

from pathlib import Path
from types import SimpleNamespace
import sys
import unittest
from unittest.mock import patch

from PIL import Image


sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools" / "freeze-monitor"))
import window_capture as capture


class CaptureRegionTests(unittest.TestCase):
    def test_normalized_endpoints_map_to_client_pixels(self):
        bounds = capture._region_rects((-100, 100, 200, 100), {3: (0.1, 0.2, 0.3, 0.4)})
        self.assertEqual(bounds, {3: (-80, 120, -40, 140)})
        with self.assertRaises(capture.WindowUnavailable):
            capture._region_rects((0, 0, 200, 100), {3: (0.8, 0.2, 0.3, 0.4)})

    def test_occlusion_affects_only_intersecting_region(self):
        fake_user32 = SimpleNamespace(
            IsWindow=lambda hwnd: True,
            IsIconic=lambda hwnd: False,
            IsWindowVisible=lambda hwnd: True,
            GetSystemMetrics=lambda index: {76: 0, 77: 0, 78: 500, 79: 500}[index],
            GetWindow=lambda hwnd, relation: 200 if hwnd == 100 else 0,
        )
        with (
            patch.object(capture, "user32", fake_user32),
            patch.object(capture, "_input_desktop_available", return_value=True),
            patch.object(capture, "_cloaked", return_value=False),
            patch.object(capture, "_client_rect", return_value=(50, 50, 200, 200)),
            patch.object(capture, "_window_rect", return_value=(60, 60, 100, 100)),
            patch.object(capture, "_pass_through_overlay", return_value=False),
        ):
            rect, ids = capture._check_visible(
                100, {1: (0.1, 0.1, 0.2, 0.2), 2: (0.6, 0.6, 0.7, 0.7)}
            )
            self.assertEqual(rect, (50, 50, 200, 200))
            self.assertEqual(ids, {2})
            with self.assertRaises(capture.WindowUnavailable):
                capture._check_visible(100)

    def test_partly_offscreen_client_preserves_full_image_coordinates(self):
        fake_user32 = SimpleNamespace(
            GetSystemMetrics=lambda index: {76: 0, 77: 0, 78: 100, 79: 100}[index]
        )
        with (
            patch.object(capture, "user32", fake_user32),
            patch.object(capture, "_check_visible", return_value=((-10, 0, 100, 20), {2})),
            patch("PIL.ImageGrab.grab", return_value=Image.new("RGB", (90, 20), "red")) as grab,
        ):
            image, rect, ids = capture.capture_window(100, {2: (0.2, 0.1, 0.4, 0.5)})
        grab.assert_called_once_with(bbox=(0, 0, 90, 20), all_screens=True)
        self.assertEqual((rect, ids, image.size), ((-10, 0, 100, 20), {2}, (100, 20)))
        self.assertEqual(image.getpixel((0, 0)), (0, 0, 0))
        self.assertEqual(image.getpixel((10, 0)), (255, 0, 0))


if __name__ == "__main__":
    unittest.main()
