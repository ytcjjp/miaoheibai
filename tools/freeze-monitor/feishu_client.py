"""Feishu bot direct messages with short-lived tenant-token caching."""

import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from email.utils import parseaddr


TOKEN_URL = "https://accounts.feishu.cn/oauth/v3/token"
MESSAGE_URL = "https://open.feishu.cn/open-apis/im/v1/messages"


class FeishuError(RuntimeError):
    def __init__(self, message: str, code=None):
        super().__init__(message)
        self.code = code


class FeishuNotifier:
    def __init__(self, app_id: str, app_secret: str, recipient: str, recipient_type="email"):
        if not all((app_id.strip(), app_secret.strip(), recipient.strip())):
            raise ValueError("App ID、App Secret 和收件人都不能为空")
        if recipient_type not in ("email", "open_id"):
            raise ValueError("收件人类型无效")
        recipient = recipient.strip()
        if recipient_type == "email":
            parsed = parseaddr(recipient, strict=True)[1]
            local, separator, domain = recipient.partition("@")
            if (parsed != recipient or separator != "@" or not local or "@" in domain
                    or any(char.isspace() for char in recipient)
                    or "." not in domain or any(not part for part in domain.split("."))):
                raise ValueError("请填写飞书账号实际绑定的完整邮箱，例如 name@example.com")
        elif not re.fullmatch(r"ou_[A-Za-z0-9_-]+", recipient):
            raise ValueError("Open ID 应以 ou_ 开头，不能填写邮箱；请使用当前飞书应用对应的用户 Open ID")
        self.app_id = app_id.strip()
        self.app_secret = app_secret.strip()
        self.recipient = recipient
        self.recipient_type = recipient_type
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
        url = MESSAGE_URL + "?" + urllib.parse.urlencode({"receive_id_type": self.recipient_type})
        payload = {
            "receive_id": self.recipient,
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
            if self.recipient_type == "email" and "invalid receive_id" in reason:
                raise FeishuError(
                    "飞书未识别该邮箱收件人。请核对完整邮箱是否绑定在当前飞书账号上，"
                    "并确认本人在应用可用范围内。", exc.code
                ) from exc
            if self.recipient_type == "open_id" and (
                "open_id" in reason and ("not a valid" in reason or "not exists" in reason)
            ):
                raise FeishuError(
                    "飞书未识别该 Open ID。请获取当前应用对应的用户 Open ID（ou_ 开头），"
                    "不要填写邮箱。", exc.code
                ) from exc
            raise
        return str(result.get("data", {}).get("message_id", ""))
