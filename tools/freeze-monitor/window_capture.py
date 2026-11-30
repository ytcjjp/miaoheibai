"""Read a visible Windows application's client area without taking focus or input."""

from __future__ import annotations

import ctypes
import math
import os
from ctypes import wintypes
from dataclasses import dataclass


class WindowUnavailable(RuntimeError):
    """The target cannot be captured reliably at this moment."""


@dataclass(frozen=True)
class WindowInfo:
    hwnd: int
    pid: int
    title: str
    exe: str
    exe_path: str = ""


if os.name == "nt":
    user32 = ctypes.WinDLL("user32", use_last_error=True)
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    dwmapi = ctypes.WinDLL("dwmapi", use_last_error=True)

    WNDENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    user32.EnumWindows.argtypes = (WNDENUMPROC, wintypes.LPARAM)
    user32.EnumWindows.restype = wintypes.BOOL
    user32.IsWindow.argtypes = (wintypes.HWND,)
    user32.IsWindow.restype = wintypes.BOOL
    user32.IsWindowVisible.argtypes = (wintypes.HWND,)
    user32.IsWindowVisible.restype = wintypes.BOOL
    user32.IsIconic.argtypes = (wintypes.HWND,)
    user32.IsIconic.restype = wintypes.BOOL
    user32.GetWindowTextLengthW.argtypes = (wintypes.HWND,)
    user32.GetWindowTextLengthW.restype = ctypes.c_int
    user32.GetWindowTextW.argtypes = (wintypes.HWND, wintypes.LPWSTR, ctypes.c_int)
    user32.GetWindowTextW.restype = ctypes.c_int
    user32.GetWindowThreadProcessId.argtypes = (wintypes.HWND, ctypes.POINTER(wintypes.DWORD))
    user32.GetWindowThreadProcessId.restype = wintypes.DWORD
    user32.GetClientRect.argtypes = (wintypes.HWND, ctypes.POINTER(wintypes.RECT))
    user32.GetClientRect.restype = wintypes.BOOL
    user32.ClientToScreen.argtypes = (wintypes.HWND, ctypes.POINTER(wintypes.POINT))
    user32.ClientToScreen.restype = wintypes.BOOL
    user32.GetWindowRect.argtypes = (wintypes.HWND, ctypes.POINTER(wintypes.RECT))
    user32.GetWindowRect.restype = wintypes.BOOL
    user32.GetWindow.argtypes = (wintypes.HWND, wintypes.UINT)
    user32.GetWindow.restype = wintypes.HWND
    user32.GetWindowLongPtrW.argtypes = (wintypes.HWND, ctypes.c_int)
    user32.GetWindowLongPtrW.restype = ctypes.c_ssize_t
    user32.GetLayeredWindowAttributes.argtypes = (
        wintypes.HWND, ctypes.POINTER(wintypes.DWORD), ctypes.POINTER(wintypes.BYTE),
        ctypes.POINTER(wintypes.DWORD),
    )
    user32.GetLayeredWindowAttributes.restype = wintypes.BOOL
    user32.SetForegroundWindow.argtypes = (wintypes.HWND,)
    user32.SetForegroundWindow.restype = wintypes.BOOL
    user32.GetSystemMetrics.argtypes = (ctypes.c_int,)
    user32.GetSystemMetrics.restype = ctypes.c_int
    user32.OpenInputDesktop.argtypes = (wintypes.DWORD, wintypes.BOOL, wintypes.DWORD)
    user32.OpenInputDesktop.restype = wintypes.HANDLE
    user32.GetUserObjectInformationW.argtypes = (
        wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD,
        ctypes.POINTER(wintypes.DWORD),
    )
    user32.GetUserObjectInformationW.restype = wintypes.BOOL
    user32.CloseDesktop.argtypes = (wintypes.HANDLE,)
    user32.CloseDesktop.restype = wintypes.BOOL
    dwmapi.DwmGetWindowAttribute.argtypes = (
        wintypes.HWND, wintypes.DWORD, ctypes.c_void_p, wintypes.DWORD
    )
    dwmapi.DwmGetWindowAttribute.restype = ctypes.c_long
    kernel32.OpenProcess.argtypes = (wintypes.DWORD, wintypes.BOOL, wintypes.DWORD)
    kernel32.OpenProcess.restype = wintypes.HANDLE
    kernel32.QueryFullProcessImageNameW.argtypes = (
        wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)
    )
    kernel32.QueryFullProcessImageNameW.restype = wintypes.BOOL
    kernel32.CloseHandle.argtypes = (wintypes.HANDLE,)
    kernel32.CloseHandle.restype = wintypes.BOOL


def set_dpi_awareness() -> None:
    """Call before creating a Tk window so screen and Win32 coordinates agree."""
    if os.name != "nt":
        return
    try:
        user32.SetProcessDpiAwarenessContext.argtypes = (ctypes.c_void_p,)
        user32.SetProcessDpiAwarenessContext.restype = wintypes.BOOL
        if user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4)):
            return
    except (AttributeError, OSError):
        pass
    try:
        shcore = ctypes.WinDLL("shcore", use_last_error=True)
        shcore.SetProcessDpiAwareness.argtypes = (ctypes.c_int,)
        if shcore.SetProcessDpiAwareness(2) == 0:
            return
    except (AttributeError, OSError):
        pass
    user32.SetProcessDPIAware()


def _cloaked(hwnd: int) -> bool:
    if os.name != "nt":
        return False
    value = wintypes.DWORD()
    result = dwmapi.DwmGetWindowAttribute(
        hwnd, 14, ctypes.byref(value), ctypes.sizeof(value)
    )
    return result == 0 and bool(value.value)


def _client_rect(hwnd: int) -> tuple[int, int, int, int]:
    rect = wintypes.RECT()
    point = wintypes.POINT(0, 0)
    if not user32.GetClientRect(hwnd, ctypes.byref(rect)) or not user32.ClientToScreen(
        hwnd, ctypes.byref(point)
    ):
        raise WindowUnavailable("无法读取目标窗口的位置")
    width, height = rect.right - rect.left, rect.bottom - rect.top
    if width <= 0 or height <= 0:
        raise WindowUnavailable("目标窗口的画面区域为空")
    return point.x, point.y, width, height


def _window_rect(hwnd: int) -> tuple[int, int, int, int] | None:
    rect = wintypes.RECT()
    if dwmapi.DwmGetWindowAttribute(hwnd, 9, ctypes.byref(rect), ctypes.sizeof(rect)) != 0:
        if not user32.GetWindowRect(hwnd, ctypes.byref(rect)):
            return None
    return rect.left, rect.top, rect.right, rect.bottom


def _intersects(a: tuple[int, int, int, int], b: tuple[int, int, int, int]) -> bool:
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


def _inside(a: tuple[int, int, int, int], b: tuple[int, int, int, int]) -> bool:
    return b[0] <= a[0] < a[2] <= b[2] and b[1] <= a[1] < a[3] <= b[3]


def _region_rects(
    client: tuple[int, int, int, int],
    regions: dict[int, tuple[float, float, float, float]],
) -> dict[int, tuple[int, int, int, int]]:
    left, top, width, height = client
    result = {}
    for region_id, region in regions.items():
        try:
            x1, y1, x2, y2 = region
            valid = (
                all(math.isfinite(value) for value in region)
                and 0 <= x1 < x2 <= 1
                and 0 <= y1 < y2 <= 1
            )
        except (TypeError, ValueError):
            valid = False
        if not valid:
            raise WindowUnavailable(f"区域 {region_id} 的坐标无效，请重新划定")
        result[region_id] = (
            left + math.floor(x1 * width),
            top + math.floor(y1 * height),
            left + math.ceil(x2 * width),
            top + math.ceil(y2 * height),
        )
    if not result:
        raise WindowUnavailable("尚未划定监控区域")
    return result


def _pass_through_overlay(hwnd: int) -> bool:
    # These layered, click-through, color-keyed tool windows use their large
    # bounds as a canvas even when most pixels are transparent (e.g. a cursor).
    exstyle = user32.GetWindowLongPtrW(hwnd, -20)
    if exstyle & 0x08080020 != 0x08080020:  # LAYERED | TRANSPARENT | NOACTIVATE
        return False
    color_key = wintypes.DWORD()
    alpha = wintypes.BYTE()
    flags = wintypes.DWORD()
    if not user32.GetLayeredWindowAttributes(
        hwnd, ctypes.byref(color_key), ctypes.byref(alpha), ctypes.byref(flags)
    ):
        return False
    return bool((flags.value & 0x02 and alpha.value == 0) or (flags.value & 0x01))


def _process_path(pid: int) -> str:
    process = kernel32.OpenProcess(0x1000, False, pid)
    if not process:
        return ""
    try:
        buffer = ctypes.create_unicode_buffer(32768)
        size = wintypes.DWORD(len(buffer))
        if kernel32.QueryFullProcessImageNameW(process, 0, buffer, ctypes.byref(size)):
            return buffer.value
        return ""
    finally:
        kernel32.CloseHandle(process)


def _input_desktop_available() -> bool:
    desktop = user32.OpenInputDesktop(0, False, 0x0001)
    if not desktop:
        return False
    try:
        name = ctypes.create_unicode_buffer(128)
        required = wintypes.DWORD()
        return bool(
            user32.GetUserObjectInformationW(
                desktop, 2, name, ctypes.sizeof(name), ctypes.byref(required)
            )
            and name.value.lower() == "default"
        )
    finally:
        user32.CloseDesktop(desktop)


def window_pid(hwnd: int) -> int:
    """Return the owning PID, or zero if the HWND no longer exists."""
    if os.name != "nt" or not user32.IsWindow(hwnd):
        return 0
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    return int(pid.value)


def focus_for_preview(hwnd: int) -> bool:
    """Bring the selected target forward only on an explicit preview request."""
    return bool(os.name == "nt" and user32.IsWindow(hwnd) and user32.SetForegroundWindow(hwnd))


def list_windows() -> list[WindowInfo]:
    """Return visible top-level windows with titles, PIDs and executable names."""
    if os.name != "nt":
        return []
    windows: list[WindowInfo] = []

    def collect(hwnd: int, unused: int) -> bool:
        if not user32.IsWindowVisible(hwnd) or user32.IsIconic(hwnd) or _cloaked(hwnd):
            return True
        length = user32.GetWindowTextLengthW(hwnd)
        if not length:
            return True
        try:
            _, _, width, height = _client_rect(hwnd)
        except WindowUnavailable:
            return True
        if width < 64 or height < 64:
            return True
        buffer = ctypes.create_unicode_buffer(length + 1)
        user32.GetWindowTextW(hwnd, buffer, len(buffer))
        pid = wintypes.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        path = _process_path(pid.value)
        windows.append(
            WindowInfo(
                hwnd=int(hwnd),
                pid=pid.value,
                title=buffer.value,
                exe=os.path.basename(path) or "未知进程",
                exe_path=path,
            )
        )
        return True

    callback = WNDENUMPROC(collect)
    if not user32.EnumWindows(callback, 0):
        raise WindowUnavailable("无法列出桌面窗口")
    return windows


def _check_visible(
    hwnd: int,
    monitored_regions: dict[int, tuple[float, float, float, float]] | None = None,
) -> tuple[tuple[int, int, int, int], set[int]]:
    if not _input_desktop_available():
        raise WindowUnavailable("Windows 桌面已锁定或不可捕获")
    if not user32.IsWindow(hwnd):
        raise WindowUnavailable("目标窗口已关闭，请重新选择程序")
    if user32.IsIconic(hwnd) or not user32.IsWindowVisible(hwnd) or _cloaked(hwnd):
        raise WindowUnavailable("目标窗口已最小化或不可见")
    client = _client_rect(hwnd)
    left, top, width, height = client
    screen = (
        user32.GetSystemMetrics(76),
        user32.GetSystemMetrics(77),
        user32.GetSystemMetrics(76) + user32.GetSystemMetrics(78),
        user32.GetSystemMetrics(77) + user32.GetSystemMetrics(79),
    )
    if monitored_regions is None:
        targets = {-1: (left, top, left + width, top + height)}
    else:
        targets = _region_rects(client, monitored_regions)
    visible_ids = {region_id for region_id, bounds in targets.items() if _inside(bounds, screen)}
    if not visible_ids:
        if monitored_regions is None:
            raise WindowUnavailable("目标窗口未完整显示在屏幕内")
        raise WindowUnavailable("所有监控区域均未完整显示在屏幕内")

    # GW_HWNDPREV walks top-level windows above the target in Z order.
    above = user32.GetWindow(hwnd, 3)
    seen: set[int] = set()
    while above and int(above) not in seen and visible_ids:
        seen.add(int(above))
        if user32.IsWindowVisible(above) and not user32.IsIconic(above) and not _cloaked(above):
            rect = _window_rect(above)
            if rect and not _pass_through_overlay(above):
                visible_ids = {
                    region_id for region_id in visible_ids
                    if not _intersects(targets[region_id], rect)
                }
        above = user32.GetWindow(above, 3)
    if not visible_ids:
        if monitored_regions is None:
            raise WindowUnavailable("目标窗口被其他窗口遮挡，请移开遮挡窗口")
        raise WindowUnavailable("所有监控区域均被遮挡或位于屏幕外")
    return client, visible_ids


def capture_window(
    hwnd: int,
    monitored_regions: dict[int, tuple[float, float, float, float]] | None = None,
):
    """Return (image, client), plus visible region IDs in monitored mode."""
    if os.name != "nt":
        raise WindowUnavailable("仅支持 Windows 桌面")
    rect, before_ids = _check_visible(hwnd, monitored_regions)
    x, y, width, height = rect
    screen = (
        user32.GetSystemMetrics(76),
        user32.GetSystemMetrics(77),
        user32.GetSystemMetrics(76) + user32.GetSystemMetrics(78),
        user32.GetSystemMetrics(77) + user32.GetSystemMetrics(79),
    )
    clipped = (
        max(x, screen[0]), max(y, screen[1]),
        min(x + width, screen[2]), min(y + height, screen[3]),
    )
    try:
        from PIL import Image, ImageGrab

        grabbed = ImageGrab.grab(bbox=clipped, all_screens=True).convert("RGB")
        if clipped == (x, y, x + width, y + height):
            image = grabbed
        else:
            image = Image.new("RGB", (width, height))
            image.paste(grabbed, (clipped[0] - x, clipped[1] - y))
    except Exception as exc:
        raise WindowUnavailable(f"读取窗口画面失败：{exc}") from exc
    after_rect, after_ids = _check_visible(hwnd, monitored_regions)
    if image.size != (width, height) or after_rect != rect:
        raise WindowUnavailable("目标窗口正在移动或改变大小，请稍后重试")
    visible_ids = before_ids & after_ids
    if not visible_ids:
        raise WindowUnavailable("监控区域在截图期间被遮挡，请稍后重试")
    if monitored_regions is not None:
        return image, rect, visible_ids
    return image, rect
