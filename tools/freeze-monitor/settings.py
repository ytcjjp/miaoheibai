"""Local UI preferences; optional secret is encrypted to this Windows user."""

import base64
import ctypes
import json
import os
from ctypes import wintypes
from pathlib import Path


SETTINGS_PATH = Path(os.environ.get("APPDATA") or Path.home()) / "FreezeMonitor" / "settings.json"


class _Blob(ctypes.Structure):
    _fields_ = [("size", wintypes.DWORD), ("data", ctypes.POINTER(ctypes.c_byte))]


def _protect(data: bytes, decrypt=False) -> bytes:
    if os.name != "nt":
        raise OSError("只能在 Windows 上保存密钥")
    crypt32 = ctypes.WinDLL("crypt32", use_last_error=True)
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    function = crypt32.CryptUnprotectData if decrypt else crypt32.CryptProtectData
    function.argtypes = (
        ctypes.POINTER(_Blob), ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p,
        ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(_Blob),
    )
    function.restype = wintypes.BOOL
    kernel32.LocalFree.argtypes = (ctypes.c_void_p,)
    kernel32.LocalFree.restype = ctypes.c_void_p
    buffer = ctypes.create_string_buffer(data)
    source = _Blob(len(data), ctypes.cast(buffer, ctypes.POINTER(ctypes.c_byte)))
    output = _Blob()
    if not function(ctypes.byref(source), None, None, None, None, 1, ctypes.byref(output)):
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        return ctypes.string_at(output.data, output.size)
    finally:
        kernel32.LocalFree(ctypes.cast(output.data, ctypes.c_void_p))


def load() -> dict:
    if not SETTINGS_PATH.exists():
        return {}
    data = json.loads(SETTINGS_PATH.read_text(encoding="utf-8"))
    legacy_recipient = data.pop("recipient", None)
    legacy_type = data.pop("recipient_type", None)
    app_id = data.get("app_id") or ""
    if "recipient_open_id" not in data and legacy_type == "open_id" and legacy_recipient:
        data["recipient_open_id"] = legacy_recipient
        data["recipient_app_id"] = app_id
    if data.get("recipient_app_id") != app_id:
        data["recipient_open_id"] = ""
        data["recipient_app_id"] = ""
    encrypted = data.pop("encrypted_secret", None)
    if encrypted:
        try:
            data["app_secret"] = _protect(base64.b64decode(encrypted), decrypt=True).decode("utf-8")
            data["remember_secret"] = True
        except (OSError, ValueError):
            data["app_secret"] = ""
            data["remember_secret"] = False
    return data


def save(data: dict) -> None:
    settings = {key: data.get(key) for key in (
        "app_id", "target_exe", "regions", "minimize_on_start"
    )}
    settings["recipient_open_id"] = str(data.get("recipient_open_id") or "").strip()
    settings["recipient_app_id"] = settings["app_id"] if settings["recipient_open_id"] else ""
    if data.get("remember_secret") and data.get("app_secret"):
        encrypted = _protect(data["app_secret"].encode("utf-8"))
        settings["encrypted_secret"] = base64.b64encode(encrypted).decode("ascii")
    SETTINGS_PATH.parent.mkdir(parents=True, exist_ok=True)
    temporary = SETTINGS_PATH.with_suffix(".tmp")
    temporary.write_text(json.dumps(settings, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(temporary, SETTINGS_PATH)
