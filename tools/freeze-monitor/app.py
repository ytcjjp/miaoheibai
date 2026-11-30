"""Windows desktop app for five-region window stillness alerts."""

from __future__ import annotations

import os
import queue
import threading
import time
import tkinter as tk
from datetime import datetime
from tkinter import messagebox, ttk

from PIL import Image, ImageTk

from alarm_session import AlarmSession
from feishu_client import FeishuError, FeishuNotifier
from monitor_core import RegionMonitor
from settings import load as load_settings, save as save_settings
from window_capture import (
    WindowInfo, WindowUnavailable, capture_window, focus_for_preview, list_windows,
    set_dpi_awareness, window_pid,
)


SAMPLE_SECONDS = 2
FREEZE_SECONDS = 60
REMINDER_SECONDS = 120
REGION_COLORS = ("#13766f", "#d18434", "#426b9b", "#a85e77", "#6b7c43")


def _sample_region(image: Image.Image, rect: tuple[float, ...]) -> bytes:
    x1, y1, x2, y2 = rect
    box = (
        max(0, int(x1 * image.width)),
        max(0, int(y1 * image.height)),
        min(image.width, max(1, int(x2 * image.width))),
        min(image.height, max(1, int(y2 * image.height))),
    )
    if box[2] <= box[0] or box[3] <= box[1]:
        raise WindowUnavailable("区域过小，无法读取画面")
    return image.crop(box).convert("L").resize((48, 48), Image.Resampling.BILINEAR).tobytes()


def _alarm_message() -> str:
    return "时间：" + datetime.now().strftime("%Y-%m-%d %H:%M:%S") + "\n发现卡死问题"


class MonitorApp:
    def __init__(self, root: tk.Tk):
        self.root = root
        self.root.title("画面卡顿监控器")
        self.root.geometry("1180x750")
        self.root.minsize(1060, 700)
        self.root.configure(bg="#f5f7f8")
        self.root.protocol("WM_DELETE_WINDOW", self._close)

        self.events: queue.Queue = queue.Queue()
        self.stop_event: threading.Event | None = None
        self.running = False
        self.notification_error = ""
        self.worker_error = ""
        self.windows: list[WindowInfo] = []
        self.target: WindowInfo | None = None
        self.regions: dict[int, tuple[float, float, float, float]] = {}
        self.selected_region = 1
        self.preview: Image.Image | None = None
        self.photo: ImageTk.PhotoImage | None = None
        self.preview_geometry: tuple[int, int, int, int] | None = None
        self.drag_start: tuple[int, int] | None = None
        self.drag_current: tuple[int, int] | None = None
        self.region_status = {index: ("待划分", "--") for index in range(1, 6)}

        try:
            saved = load_settings()
        except (OSError, ValueError, TypeError):
            saved = {}
        self.saved_target = str(saved.get("target_exe") or "")
        self.app_id = tk.StringVar(value=str(saved.get("app_id") or ""))
        self.app_secret = tk.StringVar(value=str(saved.get("app_secret") or ""))
        saved_type = saved.get("recipient_type") if saved.get("recipient_type") in ("email", "open_id") else "email"
        self.recipient_type = tk.StringVar(value=saved_type)
        self.recipient_values = {
            kind: tk.StringVar(value=str(saved.get("recipient") or "") if kind == saved_type else "")
            for kind in ("email", "open_id")
        }
        self.recipient = self.recipient_values[saved_type]
        self.recipient_label = tk.StringVar(value="飞书邮箱" if saved_type == "email" else "Open ID")
        self.remember_secret = tk.BooleanVar(value=bool(saved.get("remember_secret")))
        self.minimize_on_start = tk.BooleanVar(value=saved.get("minimize_on_start", True))
        self.target_label = tk.StringVar(value="请选择窗口")
        self.preview_label = tk.StringVar(value="画面预览")
        self.status = tk.StringVar(value="未启动")
        self.notice = tk.StringVar(value="")
        self._saved_regions = saved.get("regions") if isinstance(saved.get("regions"), dict) else {}

        self._style()
        self._build_ui()
        self._refresh_windows()
        self.root.after(150, self._drain_events)

    def _style(self) -> None:
        style = ttk.Style(self.root)
        style.theme_use("clam")
        style.configure("TFrame", background="#f5f7f8")
        style.configure("TLabel", background="#f5f7f8", foreground="#23303a", font=("Microsoft YaHei UI", 10))
        style.configure("Heading.TLabel", font=("Microsoft YaHei UI", 16, "bold"))
        style.configure("Section.TLabel", font=("Microsoft YaHei UI", 11, "bold"))
        style.configure("Muted.TLabel", foreground="#66737e")
        style.configure("Status.TLabel", font=("Microsoft YaHei UI", 10, "bold"))
        style.configure("TButton", padding=(10, 7), font=("Microsoft YaHei UI", 10))
        style.configure("Accent.TButton", background="#14766f", foreground="white")
        style.map("Accent.TButton", background=[("active", "#0c625c"), ("disabled", "#bcc8c6")])
        style.configure("TEntry", padding=6)
        style.configure("TCombobox", padding=5)
        style.configure("Treeview", rowheight=25, font=("Microsoft YaHei UI", 10))
        style.configure("Treeview.Heading", font=("Microsoft YaHei UI", 9, "bold"))

    def _build_ui(self) -> None:
        container = ttk.Frame(self.root, padding=(22, 16))
        container.pack(fill="both", expand=True)
        header = ttk.Frame(container)
        header.pack(fill="x", pady=(0, 14))
        ttk.Label(header, text="画面卡顿监控器", style="Heading.TLabel").pack(side="left")
        ttk.Label(header, textvariable=self.status, style="Status.TLabel").pack(side="right")

        target_row = ttk.Frame(container)
        target_row.pack(fill="x", pady=(0, 12))
        ttk.Label(target_row, text="目标程序窗口").pack(side="left", padx=(0, 12))
        self.window_combo = ttk.Combobox(target_row, state="readonly", width=78)
        self.window_combo.pack(side="left", fill="x", expand=True)
        self.window_combo.bind("<<ComboboxSelected>>", self._select_target)
        self.refresh_button = ttk.Button(target_row, text="刷新列表", command=self._refresh_windows)
        self.refresh_button.pack(side="left", padx=(10, 0))

        body = ttk.Frame(container)
        body.pack(fill="both", expand=True)
        left = ttk.Frame(body)
        left.pack(side="left", fill="both", expand=True, padx=(0, 20))
        right = ttk.Frame(body, width=305)
        right.pack(side="right", fill="y")
        right.pack_propagate(False)

        preview_heading = ttk.Frame(left)
        preview_heading.pack(fill="x", pady=(0, 7))
        ttk.Label(preview_heading, textvariable=self.preview_label, style="Section.TLabel").pack(side="left")
        ttk.Label(preview_heading, textvariable=self.target_label, style="Muted.TLabel").pack(side="right")
        self.canvas = tk.Canvas(left, bg="#e5eaed", highlightthickness=1, highlightbackground="#cbd4d9", height=460)
        self.canvas.pack(fill="both", expand=True)
        self.canvas.bind("<Configure>", lambda unused: self._draw_preview())
        self.canvas.bind("<ButtonPress-1>", self._drag_begin)
        self.canvas.bind("<B1-Motion>", self._drag_move)
        self.canvas.bind("<ButtonRelease-1>", self._drag_end)
        left_actions = ttk.Frame(left)
        left_actions.pack(fill="x", pady=(10, 0))
        self.preview_button = ttk.Button(left_actions, text="截取窗口画面", command=self._capture_preview)
        self.preview_button.pack(side="left")
        self.clear_button = ttk.Button(left_actions, text="清除当前区域", command=self._clear_region)
        self.clear_button.pack(side="left", padx=(10, 0))
        ttk.Label(left, textvariable=self.notice, style="Muted.TLabel", wraplength=780).pack(anchor="w", pady=(7, 0))

        ttk.Label(right, text="监控区域", style="Section.TLabel").pack(anchor="w", pady=(0, 8))
        self.region_tree = ttk.Treeview(right, columns=("state", "elapsed"), show="tree headings", height=5, selectmode="browse")
        self.region_tree.heading("#0", text="区域")
        self.region_tree.heading("state", text="状态")
        self.region_tree.heading("elapsed", text="静止")
        self.region_tree.column("#0", width=65, stretch=False)
        self.region_tree.column("state", width=135, stretch=True)
        self.region_tree.column("elapsed", width=58, stretch=False, anchor="e")
        for index in range(1, 6):
            self.region_tree.insert("", "end", iid=str(index), text=f"{index:02d}", values=("待划分", "--"))
        self.region_tree.pack(fill="x")
        self.region_tree.selection_set("1")
        self.region_tree.bind("<<TreeviewSelect>>", self._region_selected)

        ttk.Separator(right, orient="horizontal").pack(fill="x", pady=12)
        ttk.Label(right, text="飞书通知", style="Section.TLabel").pack(anchor="w", pady=(0, 7))
        self._field(right, "App ID", self.app_id)
        self._field(right, "App Secret", self.app_secret, secret=True)
        recipient_row = ttk.Frame(right)
        recipient_row.pack(fill="x", pady=4)
        ttk.Label(recipient_row, text="收件人类型", width=14).pack(side="left")
        self.type_combo = ttk.Combobox(recipient_row, textvariable=self.recipient_type, values=("email", "open_id"), state="readonly")
        self.type_combo.pack(side="left", fill="x", expand=True)
        self.type_combo.bind("<<ComboboxSelected>>", self._recipient_type_changed)
        self.recipient_entry = self._field(right, self.recipient_label, self.recipient)
        ttk.Checkbutton(right, text="记住密钥（Windows 加密）", variable=self.remember_secret).pack(anchor="w", pady=(6, 0))
        ttk.Checkbutton(right, text="启动后最小化", variable=self.minimize_on_start).pack(anchor="w")
        config_actions = ttk.Frame(right)
        config_actions.pack(fill="x", pady=(8, 0))
        self.save_button = ttk.Button(config_actions, text="保存配置", command=self._save)
        self.save_button.pack(side="left")
        self.test_button = ttk.Button(config_actions, text="发送测试消息", command=self._test_notification)
        self.test_button.pack(side="right")

        bottom = ttk.Frame(container)
        bottom.pack(fill="x", pady=(14, 0))
        ttk.Label(bottom, text="监控间隔 2 秒  ·  静止 1 分钟触发  ·  告警每 2 分钟提醒", style="Muted.TLabel").pack(side="left")
        self.stop_button = ttk.Button(bottom, text="停止监控", command=self._stop, state="disabled")
        self.stop_button.pack(side="right")
        self.start_button = ttk.Button(bottom, text="启动监控", style="Accent.TButton", command=self._start)
        self.start_button.pack(side="right", padx=(0, 10))

    @staticmethod
    def _field(parent: ttk.Frame, title: str | tk.StringVar, variable: tk.StringVar, secret=False) -> ttk.Entry:
        row = ttk.Frame(parent)
        row.pack(fill="x", pady=4)
        if isinstance(title, tk.StringVar):
            ttk.Label(row, textvariable=title, width=14).pack(side="left")
        else:
            ttk.Label(row, text=title, width=14).pack(side="left")
        entry = ttk.Entry(row, textvariable=variable, show="*" if secret else "")
        entry.pack(side="left", fill="x", expand=True)
        return entry

    def _recipient_type_changed(self, unused=None) -> None:
        kind = self.recipient_type.get()
        self.recipient = self.recipient_values[kind]
        self.recipient_label.set("飞书邮箱" if kind == "email" else "Open ID")
        self.recipient_entry.configure(textvariable=self.recipient)

    def _refresh_windows(self) -> None:
        try:
            self.windows = [window for window in list_windows() if window.pid != os.getpid()]
        except WindowUnavailable as exc:
            messagebox.showerror("窗口列表", str(exc), parent=self.root)
            return
        labels = [f"{w.exe}  |  PID {w.pid}  |  {w.title[:85]}" for w in self.windows]
        self.window_combo.configure(values=labels)
        preferred = next((i for i, w in enumerate(self.windows) if self.target and w.hwnd == self.target.hwnd), None)
        if preferred is None and self.saved_target and self.target is None:
            matches = [i for i, w in enumerate(self.windows) if w.exe_path == self.saved_target]
            if len(matches) == 1:
                preferred = matches[0]
        if preferred is not None:
            self.window_combo.current(preferred)
            self._select_target()
        elif self.target:
            self.target = None
            self.regions.clear()
            self.preview = None
            self.window_combo.set("")
            self.target_label.set("目标窗口已关闭")
            self.preview_label.set("画面预览")
            self._update_region_rows()
            self._draw_preview()

    def _select_target(self, unused=None) -> None:
        index = self.window_combo.current()
        if index < 0 or index >= len(self.windows):
            return
        chosen = self.windows[index]
        if self.target and self.target.hwnd == chosen.hwnd:
            return
        self.target = chosen
        self.target_label.set(f"{chosen.exe} · PID {chosen.pid}")
        self.preview = None
        self.preview_label.set("画面预览")
        self.regions.clear()
        if chosen.exe_path and chosen.exe_path == self.saved_target:
            for key, value in self._saved_regions.items():
                if key in ("1", "2", "3", "4", "5") and self._valid_rect(value):
                    self.regions[int(key)] = tuple(float(x) for x in value)
        self._update_region_rows()
        self._draw_preview()

    @staticmethod
    def _valid_rect(value) -> bool:
        try:
            x1, y1, x2, y2 = value
            return 0 <= float(x1) < float(x2) <= 1 and 0 <= float(y1) < float(y2) <= 1
        except (TypeError, ValueError):
            return False

    def _capture_preview(self) -> None:
        if not self.target:
            messagebox.showwarning("目标窗口", "请先选择目标程序窗口", parent=self.root)
            return
        if self.running:
            return
        self.notice.set("正在截取...")
        self.root.withdraw()
        self.root.after(150, lambda: focus_for_preview(self.target.hwnd))
        self.root.after(650, self._capture_preview_now)

    def _capture_preview_now(self) -> None:
        failure = None
        try:
            if window_pid(self.target.hwnd) != self.target.pid:
                raise WindowUnavailable("目标程序窗口已关闭，请刷新列表")
            self.preview, _ = capture_window(self.target.hwnd)
            self.preview_label.set(f"画面预览  ·  {self.preview.width} × {self.preview.height}")
            self.notice.set("选择区域后在画面上拖动")
        except WindowUnavailable as exc:
            self.notice.set("预览不可用")
            failure = str(exc)
        finally:
            self.root.deiconify()
            self._draw_preview()
        if failure:
            messagebox.showwarning("无法截取窗口", failure, parent=self.root)

    def _draw_preview(self) -> None:
        canvas = self.canvas
        canvas.delete("all")
        width, height = max(1, canvas.winfo_width()), max(1, canvas.winfo_height())
        if self.preview is None:
            self.preview_geometry = None
            canvas.create_text(width // 2, height // 2, text="暂无目标画面", fill="#6c7b84", font=("Microsoft YaHei UI", 12))
            return
        scale = min(width / self.preview.width, height / self.preview.height)
        display_w = max(1, int(self.preview.width * scale))
        display_h = max(1, int(self.preview.height * scale))
        offset_x = (width - display_w) // 2
        offset_y = (height - display_h) // 2
        self.preview_geometry = offset_x, offset_y, display_w, display_h
        resized = self.preview.resize((display_w, display_h), Image.Resampling.LANCZOS)
        self.photo = ImageTk.PhotoImage(resized)
        canvas.create_image(offset_x, offset_y, image=self.photo, anchor="nw")
        for index, (x1, y1, x2, y2) in self.regions.items():
            a = offset_x + int(x1 * display_w)
            b = offset_y + int(y1 * display_h)
            c = offset_x + int(x2 * display_w)
            d = offset_y + int(y2 * display_h)
            color = REGION_COLORS[index - 1]
            canvas.create_rectangle(a, b, c, d, outline=color, width=3 if index == self.selected_region else 2)
            canvas.create_rectangle(a, b, a + 25, b + 23, fill=color, outline=color)
            canvas.create_text(a + 12, b + 11, text=str(index), fill="white", font=("Microsoft YaHei UI", 10, "bold"))
        if self.drag_start and self.drag_current:
            color = REGION_COLORS[self.selected_region - 1]
            canvas.create_rectangle(*self.drag_start, *self.drag_current, outline=color, width=2, dash=(5, 3))

    def _clamp_to_image(self, x: int, y: int) -> tuple[int, int]:
        ox, oy, w, h = self.preview_geometry
        return min(max(x, ox), ox + w), min(max(y, oy), oy + h)

    def _drag_begin(self, event) -> None:
        if self.running or self.preview_geometry is None:
            return
        x, y = self._clamp_to_image(event.x, event.y)
        if (x, y) != (event.x, event.y):
            return
        self.drag_start = (x, y)
        self.drag_current = (x, y)

    def _drag_move(self, event) -> None:
        if self.drag_start is None:
            return
        self.drag_current = self._clamp_to_image(event.x, event.y)
        self._draw_preview()

    def _drag_end(self, event) -> None:
        if self.drag_start is None:
            return
        end = self._clamp_to_image(event.x, event.y)
        start = self.drag_start
        self.drag_start = self.drag_current = None
        if abs(end[0] - start[0]) < 12 or abs(end[1] - start[1]) < 12:
            self.notice.set("区域太小，请重新拖动")
            self._draw_preview()
            return
        ox, oy, w, h = self.preview_geometry
        self.regions[self.selected_region] = (
            (min(start[0], end[0]) - ox) / w,
            (min(start[1], end[1]) - oy) / h,
            (max(start[0], end[0]) - ox) / w,
            (max(start[1], end[1]) - oy) / h,
        )
        self._update_region_rows()
        next_region = next((i for i in range(1, 6) if i not in self.regions), None)
        if next_region:
            self.region_tree.selection_set(str(next_region))
            self.selected_region = next_region
        self.notice.set(f"已划分 {len(self.regions)}/5 个区域")
        self._draw_preview()

    def _region_selected(self, unused=None) -> None:
        selected = self.region_tree.selection()
        if selected:
            self.selected_region = int(selected[0])
            self._draw_preview()

    def _clear_region(self) -> None:
        if self.running:
            return
        self.regions.pop(self.selected_region, None)
        self._update_region_rows()
        self._draw_preview()

    def _update_region_rows(self) -> None:
        for index in range(1, 6):
            state, elapsed = self.region_status[index]
            if index not in self.regions:
                state, elapsed = "待划分", "--"
            elif not self.running:
                state, elapsed = "已划分", "--"
            self.region_tree.item(str(index), values=(state, elapsed))

    def _config(self) -> dict:
        return {
            "app_id": self.app_id.get().strip(),
            "app_secret": self.app_secret.get().strip(),
            "recipient": self.recipient.get().strip(),
            "recipient_type": self.recipient_type.get(),
            "remember_secret": self.remember_secret.get(),
            "minimize_on_start": self.minimize_on_start.get(),
            "target_exe": self.target.exe_path if self.target else self.saved_target,
            "regions": {str(key): list(value) for key, value in self.regions.items()},
        }

    def _save(self) -> None:
        try:
            save_settings(self._config())
            self.notice.set("配置已保存")
        except (OSError, ValueError) as exc:
            messagebox.showerror("保存失败", str(exc), parent=self.root)

    def _test_notification(self) -> None:
        try:
            notifier = FeishuNotifier(**{key: self._config()[key] for key in ("app_id", "app_secret", "recipient", "recipient_type")})
        except ValueError as exc:
            messagebox.showwarning("飞书配置", str(exc), parent=self.root)
            return
        self.test_button.configure(state="disabled")
        self.notice.set("正在发送测试消息...")

        def send_test():
            try:
                notifier.send("画面卡顿监控器：测试消息")
                self.events.put(("test", True, "测试消息已发送"))
            except FeishuError as exc:
                self.events.put(("test", False, str(exc)))

        threading.Thread(target=send_test, daemon=True).start()

    def _start(self) -> None:
        if self.running:
            return
        if not self.target or len(self.regions) != 5:
            messagebox.showwarning("监控区域", "请先选定程序并划分全部 5 个区域", parent=self.root)
            return
        try:
            config = self._config()
            notifier = FeishuNotifier(**{key: config[key] for key in ("app_id", "app_secret", "recipient", "recipient_type")})
        except ValueError as exc:
            messagebox.showwarning("飞书配置", str(exc), parent=self.root)
            return
        self._save()
        self.running = True
        self.notification_error = ""
        self.worker_error = ""
        self.stop_event = threading.Event()
        self.start_button.configure(state="disabled")
        self.stop_button.configure(state="normal")
        self.preview_button.configure(state="disabled")
        self.refresh_button.configure(state="disabled")
        self.window_combo.configure(state="disabled")
        self.status.set("监控中")
        self.notice.set("等待目标画面")
        regions = dict(self.regions)
        target = self.target
        if self.minimize_on_start.get():
            self.root.iconify()
        self.root.after(700, lambda: threading.Thread(
            target=self._monitor_worker,
            args=(target, regions, notifier, self.stop_event),
            daemon=True,
        ).start())

    def _monitor_worker(self, target: WindowInfo, regions: dict, notifier: FeishuNotifier, stop: threading.Event) -> None:
        detector = RegionMonitor(freeze_seconds=FREEZE_SECONDS)
        alarm = AlarmSession(REMINDER_SECONDS)
        capture_status = "正常"
        try:
            while not stop.is_set():
                now = time.monotonic()
                try:
                    if window_pid(target.hwnd) != target.pid:
                        raise WindowUnavailable("目标程序已关闭，请停止监控并重新选择")
                    image, unused, visible_ids = capture_window(target.hwnd, monitored_regions=regions)
                    results = {}
                    for index, rect in regions.items():
                        if index not in visible_ids:
                            detector.reset(index)
                            results[index] = None
                            continue
                        result = detector.update(index, _sample_region(image, rect), now)
                        results[index] = result
                        if result.newly_frozen:
                            alarm.trigger(index, now)
                    capture_status = "正常" if len(visible_ids) == len(regions) else "部分区域被遮挡或超出屏幕"
                    self.events.put(("samples", results, bool(alarm.triggered_regions)))
                except WindowUnavailable as exc:
                    detector.reset_all()
                    capture_status = str(exc)
                    self.events.put(("paused", capture_status, bool(alarm.triggered_regions)))
                if alarm.due(time.monotonic()) and not stop.is_set():
                    alarm.mark_attempted(time.monotonic())
                    threading.Thread(
                        target=self._send_alarm,
                        args=(notifier, _alarm_message(), stop, self.events),
                        daemon=True,
                    ).start()
                stop.wait(SAMPLE_SECONDS)
        except Exception as exc:
            self.events.put(("worker_error", str(exc)))
        finally:
            self.events.put(("stopped",))

    @staticmethod
    def _send_alarm(notifier: FeishuNotifier, message: str, stop: threading.Event, events: queue.Queue) -> None:
        if stop.is_set():
            return
        try:
            notifier.send(message)
            events.put(("sent",))
        except FeishuError as exc:
            events.put(("send_error", str(exc)))
        except Exception as exc:
            events.put(("send_error", "飞书发送异常: " + str(exc)))

    def _stop(self) -> None:
        if self.stop_event:
            self.stop_event.set()
            self.status.set("正在停止...")
            self.stop_button.configure(state="disabled")

    def _drain_events(self) -> None:
        try:
            while True:
                event = self.events.get_nowait()
                kind = event[0]
                if kind == "samples" and self.running and not self.stop_event.is_set():
                    for index, result in event[1].items():
                        if result is None:
                            self.region_status[index] = ("暂停", "--")
                        else:
                            state = "卡死" if result.frozen else "监测中"
                            self.region_status[index] = (state, f"{int(result.elapsed)} 秒")
                    self._update_region_rows()
                    self.status.set("飞书发送失败" if self.notification_error else ("持续告警中" if event[2] else "监控中"))
                    if self.notification_error:
                        self.notice.set(self.notification_error)
                    elif not event[2]:
                        self.notice.set("部分区域暂停" if any(result is None for result in event[1].values()) else "画面读取正常")
                elif kind == "paused" and self.running and not self.stop_event.is_set():
                    for index in range(1, 6):
                        self.region_status[index] = ("暂停", "--")
                    self._update_region_rows()
                    self.status.set("飞书发送失败" if self.notification_error else ("持续告警中" if event[2] else "画面暂停"))
                    self.notice.set(self.notification_error or event[1])
                elif kind == "sent" and self.running:
                    self.notification_error = ""
                    self.status.set("持续告警中")
                    self.notice.set("告警已发送；每 2 分钟继续提醒")
                elif kind == "send_error" and self.running:
                    self.notification_error = event[1]
                    self.status.set("飞书发送失败")
                    self.notice.set(event[1])
                elif kind == "worker_error":
                    self.worker_error = "监控异常: " + event[1]
                    self.notice.set(self.worker_error)
                elif kind == "stopped":
                    self.running = False
                    self.stop_event = None
                    self.start_button.configure(state="normal")
                    self.preview_button.configure(state="normal")
                    self.refresh_button.configure(state="normal")
                    self.window_combo.configure(state="readonly")
                    self.status.set("异常停止" if self.worker_error else "已停止")
                    self.notice.set(self.worker_error or "告警任务已结束")
                    self._update_region_rows()
                elif kind == "test":
                    self.test_button.configure(state="normal")
                    self.notice.set(event[2])
                    if not event[1]:
                        messagebox.showerror("测试消息失败", event[2], parent=self.root)
        except queue.Empty:
            pass
        self.root.after(150, self._drain_events)

    def _close(self) -> None:
        if self.stop_event:
            self.stop_event.set()
        self.root.destroy()


def main() -> None:
    set_dpi_awareness()
    root = tk.Tk()
    MonitorApp(root)
    root.mainloop()


if __name__ == "__main__":
    main()
