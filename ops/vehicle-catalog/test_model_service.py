import hashlib
import hmac
import json
import time
import unittest
from unittest.mock import patch
import model_service as model


class ModelTest(unittest.TestCase):
    def setUp(self):
        self.key = b"isolated"
        self.data = {"nonce": "a"*36, "step": "draft", "rules": "test only these vehicle facts",
                     "input": dict(brand="Geely", model="Galaxy", trim="Zizai", year="2026")}
        self.seen = {}

    def call(self, offset=0, bad=False):
        body = json.dumps(self.data).encode()
        stamp = str(int(time.time()) + offset)
        sig = hmac.new(self.key, stamp.encode()+b"."+body, hashlib.sha256).hexdigest()
        return model.verified(self.key, stamp, "0"*64 if bad else sig, body, self.seen)

    def test_signature_time_and_replay(self):
        with self.assertRaises(ValueError):
            self.call(bad=True)
        with self.assertRaises(ValueError):
            self.call(-90)
        self.assertEqual(self.call(), self.data)
        with self.assertRaises(ValueError):
            self.call()

    def test_no_extra_fields(self):
        self.data["input"]["price"] = "temporary"
        with self.assertRaises(ValueError):
            self.call()
        del self.data["input"]["price"]
        self.data["step"] = "review"
        with self.assertRaises(ValueError):
            self.call()

    @patch("model_service.Path.read_text", return_value="isolated")
    @patch("model_service.http.client.HTTPSConnection")
    def test_separate_providers_and_stop_on_truncation(self, https, key):
        conn = https.return_value
        res = conn.getresponse.return_value
        res.status = 200
        res.read.return_value = b'{"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":"{}"}]}}]}'
        self.assertEqual(model.complete(self.call())["provider"], "gemini")
        conn.set_tunnel.assert_called_once_with("generativelanguage.googleapis.com", 443)
        self.assertNotIn("Authorization", conn.request.call_args.args[3])
        self.data.update(step="review", nonce="b"*36, input={"facts":self.data["input"],
                                                            "candidate":dict.fromkeys(model.COPY, "example")})
        res.read.return_value = b'{"choices":[{"finish_reason":"stop","message":{"content":"{}"}}]}'
        self.assertEqual(model.complete(self.call())["provider"], "deepseek")
        self.assertEqual(https.call_args.args[0], "api.deepseek.com")
        self.assertNotIn("x-goog-api-key", conn.request.call_args.args[3])
        res.read.return_value = b'{"choices":[{"finish_reason":"length","message":{"content":"{}"}}]}'
        with self.assertRaises(ValueError):
            model.complete(self.data)
