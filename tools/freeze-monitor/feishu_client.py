"""Feishu bot direct messages with short-lived tenant-token caching."""

import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request


TOKEN_URL = "https://accounts.feishu.cn/oauth/v3/token"
MESSAGE_URL = "https://open.feishu.cn/open-apis/im/v1/messages"


class FeishuError(RuntimeError):
    def __init__(self, message: str, code=None):
        super().__init__(message)
        self.code = code


class FeishuNotifier:
    def __init__(self, app_id: str, app_secret: str, recipient_open_id: str):
        if not all((app_id.strip(), app_secret.strip(), recipient_open_id.strip())):
            raise ValueError("App ID、App Secret 和本人 Open ID 都不能为空")
        recipient_open_id = recipient_open_id.strip()
        if not re.fullmatch(r"ou_[A-Za-z0-9_-]+", recipient_open_id):
            raise ValueError("本人 Open ID 应以 ou_ 开头；请填写当前智能体应用对应的用户 Open ID")
        self.app_id = app_id.strip()
        self.app_secret = app_secret.strip()
        self.recipient_open_id = recipient_open_id
        self._token = ""
        self._expires_at = 0.0

    @staticmethod
    def _request(url: str, data: bytes, content_type: str, token="") -> dict:
        headers = {"Content-Type": content_type}
        if token:
            headers["Authorization"] = "Bearer " + token
        request = urllib.request.Request(url, data=data, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(request, timeout=10) as response:
                result = json.load(response)
        except urllib.error.HTTPError as exc:
            try:
                details = json.load(exc)
                reason = details.get("msg") or details.get("error_description") or details.get("error")
            except (ValueError, AttributeError):
                reason = None
            raise FeishuError(f"飞书接口 HTTP {exc.code}: {reason or '请求失败'}", exc.code) from exc
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            raise FeishuError(f"无法连接飞书: {exc.reason if hasattr(exc, 'reason') else exc}") from exc
        except ValueError as exc:
            raise FeishuError("飞书接口返回了无效数据") from exc
        if not isinstance(result, dict) or result.get("code") != 0:
            code = result.get("code", "未知") if isinstance(result, dict) else "未知"
            msg = (
                result.get("msg") or result.get("error_description") or result.get("error")
                if isinstance(result, dict) else "无效响应"
            )
            raise FeishuError(f"飞书接口错误 {code}: {msg or '请检查应用权限和配置'}", code)
        return result

    def _access_token(self) -> str:
        if self._token and time.monotonic() < self._expires_at:
            return self._token
        payload = urllib.parse.urlencode({
            "grant_type": "client_credentials",
            "client_id": self.app_id,
            "client_secret": self.app_secret,
        }).encode("utf-8")
        result = self._request(TOKEN_URL, payload, "application/x-www-form-urlencoded")
        token = result.get("access_token")
        if not token:
            raise FeishuError("飞书没有返回应用访问令牌")
        self._token = token
        try:
            lifetime = int(result.get("expires_in", 0))
        except (TypeError, ValueError) as exc:
            raise FeishuError("飞书返回的令牌有效期无效") from exc
        self._expires_at = time.monotonic() + max(0, lifetime - 60)
        return token

    def send(self, message: str) -> str:
        url = MESSAGE_URL + "?receive_id_type=open_id"
        payload = {
            "receive_id": self.recipient_open_id,
            "msg_type": "text",
            "content": json.dumps({"text": message}, ensure_ascii=False),
        }
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        try:
            try:
                result = self._request(url, body, "application/json; charset=utf-8", self._access_token())
            except FeishuError as exc:
                if exc.code not in (401, 99991663, 99991665, 99991668):
                    raise
                self._token = ""
                self._expires_at = 0
                result = self._request(url, body, "application/json; charset=utf-8", self._access_token())
        except FeishuError as exc:
            reason = str(exc).lower()
            if ("open_id" in reason and ("not a valid" in reason or "not exists" in reason)) or "invalid receive_id" in reason:
                raise FeishuError(
                    "飞书未识别本人 Open ID。请确认它来自当前智能体关联的应用（ou_ 开头），"
                    "本人在应用可用范围内。", exc.code
                ) from exc
            raise
        return str(result.get("data", {}).get("message_id", ""))
