"""Feishu requests are validated without sending live messages."""

import importlib.util
import io
import json
from pathlib import Path
import sys
import unittest
import urllib.error
from unittest.mock import patch


SOURCE = Path(__file__).resolve().parents[1] / "tools" / "freeze-monitor" / "feishu_client.py"
SPEC = importlib.util.spec_from_file_location("feishu_client", SOURCE)
module = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = module
SPEC.loader.exec_module(module)


class _Response(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *unused):
        self.close()


class FeishuTests(unittest.TestCase):
    def test_recipient_formats_are_checked_before_network(self):
        invalid = (
            ("email", "me@examplecom", "完整邮箱"),
            ("email", "me@@example.com", "完整邮箱"),
            ("open_id", "me@example.com", "ou_"),
        )
        for kind, recipient, explanation in invalid:
            with self.subTest(kind=kind, recipient=recipient):
                with self.assertRaisesRegex(ValueError, explanation):
                    module.FeishuNotifier("app", "secret", recipient, kind)
        self.assertEqual(module.FeishuNotifier("app", "secret", "ou_123abc", "open_id").recipient,
                         "ou_123abc")

    def test_token_cache_and_personal_text_message(self):
        sent = []

        def fake_urlopen(request, timeout):
            self.assertEqual(timeout, 10)
            sent.append(request)
            if "oauth/v3/token" in request.full_url:
                return _Response(b'{"code":0,"access_token":"token","expires_in":7200}')
            return _Response(b'{"code":0,"data":{"message_id":"sent"}}')

        with patch.object(module.urllib.request, "urlopen", side_effect=fake_urlopen):
            notifier = module.FeishuNotifier("app", "private", "me@example.com")
            self.assertEqual(notifier.send("时间：现在\n发现卡死问题"), "sent")
            notifier.send("another message")
        self.assertEqual(len(sent), 3)
        self.assertIn(b"client_secret=private", sent[0].data)
        self.assertTrue(sent[1].full_url.endswith("receive_id_type=email"))
        self.assertEqual(sent[1].get_header("Authorization"), "Bearer token")
        payload = json.loads(sent[1].data)
        self.assertEqual(payload["receive_id"], "me@example.com")
        self.assertEqual(json.loads(payload["content"])["text"], "时间：现在\n发现卡死问题")

    def test_api_error_is_reported(self):
        with patch.object(module.urllib.request, "urlopen", return_value=_Response(b'{"code":999,"msg":"denied"}')):
            with self.assertRaisesRegex(module.FeishuError, "denied"):
                module.FeishuNotifier("app", "secret", "ou_id", "open_id").send("message")

    def test_invalid_email_receiver_has_actionable_error(self):
        replies = iter((
            b'{"code":0,"access_token":"token","expires_in":7200}',
            b'{"code":230034,"msg":"Your request contains an invalid request parameter, ext=invalid receive_id"}',
        ))
        with patch.object(module.urllib.request, "urlopen", side_effect=lambda *args, **kwargs: _Response(next(replies))):
            with self.assertRaisesRegex(module.FeishuError, "绑定在当前飞书账号"):
                module.FeishuNotifier("app", "secret", "me@example.com").send("message")

    def test_http_400_invalid_email_has_actionable_error(self):
        def fake_urlopen(request, timeout):
            if "oauth/v3/token" in request.full_url:
                return _Response(b'{"code":0,"access_token":"token","expires_in":7200}')
            body = _Response(b'{"code":230034,"msg":"ext=invalid receive_id"}')
            raise urllib.error.HTTPError(request.full_url, 400, "Bad Request", {}, body)

        with patch.object(module.urllib.request, "urlopen", side_effect=fake_urlopen):
            with self.assertRaisesRegex(module.FeishuError, "绑定在当前飞书账号"):
                module.FeishuNotifier("app", "secret", "me@example.com").send("message")

    def test_invalid_open_id_receiver_has_actionable_error(self):
        replies = iter((
            b'{"code":0,"access_token":"token","expires_in":7200}',
            b'{"code":230001,"msg":"The request you send is not a valid [open_id] or not exists"}',
        ))
        with patch.object(module.urllib.request, "urlopen", side_effect=lambda *args, **kwargs: _Response(next(replies))):
            with self.assertRaisesRegex(module.FeishuError, "当前应用对应"):
                module.FeishuNotifier("app", "secret", "ou_abc123", "open_id").send("message")

    def test_revoked_cached_token_is_refreshed_once(self):
        replies = iter((
            b'{"code":0,"access_token":"old","expires_in":7200}',
            b'{"code":99991663,"msg":"invalid token"}',
            b'{"code":0,"access_token":"new","expires_in":7200}',
            b'{"code":0,"data":{"message_id":"ok"}}',
        ))
        requests = []

        def fake_urlopen(request, timeout):
            requests.append(request)
            return _Response(next(replies))

        with patch.object(module.urllib.request, "urlopen", side_effect=fake_urlopen):
            notifier = module.FeishuNotifier("app", "private", "me@example.com")
            self.assertEqual(notifier.send("hello"), "ok")
        self.assertEqual(len(requests), 4)
        self.assertEqual(requests[1].get_header("Authorization"), "Bearer old")
        self.assertEqual(requests[3].get_header("Authorization"), "Bearer new")


if __name__ == "__main__":
    unittest.main()
