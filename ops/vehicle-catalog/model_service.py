"""Internal, single-flight model adapter. No database, admin sessions or publication rights."""
import hashlib
import hmac
import http.client
import ipaddress
import json
import os
from pathlib import Path
import re
import socket
import time
from http.server import BaseHTTPRequestHandler, HTTPServer

ROOT = Path("/run/vehicle-ai")
GEMINI = "gemini-3.8-flash"
DEEPSEEK = "deepseek-flash"
FACTS = {"brand", "model", "trim", "year", "energy", "range", "engine", "transmission",
         "power", "seats", "dimensions", "battery", "body"}
COPY = {"brand", "model", "trim", "title", "caption", "description", "specs", "seo", "fr", "es", "ru", "ar"}


def verified(key, stamp, signature, body, seen):
    now = time.time()
    if not re.fullmatch(r"[0-9]{10}", stamp) or abs(now - int(stamp)) > 45:
        raise ValueError()
    mac = hmac.new(key, stamp.encode() + b"." + body, hashlib.sha256).hexdigest()
    if not re.fullmatch(r"[0-9a-f]{64}", signature) or not hmac.compare_digest(mac, signature):
        raise ValueError()
    request = json.loads(body)
    if not isinstance(request, dict) or set(request) != {"nonce", "step", "rules", "input"}:
        raise ValueError()
    for token, expiry in list(seen.items()):
        if expiry < now:
            del seen[token]
    nonce, step = request["nonce"], request["step"]
    if not re.fullmatch(r"[a-f0-9-]{36}", nonce) or nonce in seen or step not in ("draft", "review"):
        raise ValueError()
    if not isinstance(request["rules"], str) or not 20 < len(request["rules"]) < 2400:
        raise ValueError()
    data = request["input"]
    if not isinstance(data, dict):
        raise ValueError()
    if step == "review":
        if (set(data) != {"facts", "candidate"} or not isinstance(data["candidate"], dict)
                or set(data["candidate"]) != COPY
                or not all(isinstance(x, str) and 0 < len(x) <= 5000 for x in data["candidate"].values())):
            raise ValueError()
        data = data["facts"]
    if (not isinstance(data, dict) or not {"brand", "model", "trim", "year"} <= set(data) <= FACTS
            or not all(isinstance(x, str) and 0 < len(x) <= 98 for x in data.values())):
        raise ValueError()
    seen[nonce] = now + 100
    return request


def complete(request):
    draft = request["step"] == "draft"
    rules = request["rules"]
    payload = json.dumps(request["input"], ensure_ascii=False)
    headers = {"Content-Type": "application/json"}
    if draft:
        conn = http.client.HTTPSConnection("zhonggu-google-proxy", 7890, timeout=16)
        conn.set_tunnel("generativelanguage.googleapis.com", 443)
        path = "/v1beta/models/" + GEMINI + ":generateContent"
        headers["x-goog-api-key"] = (ROOT / "gemini").read_text(encoding="utf-8-sig").strip()
        body = {"systemInstruction": {"parts": [{"text": rules}]},
                "contents": [{"role": "user", "parts": [{"text": payload}]}],
                "generationConfig": {"responseMimeType": "application/json", "maxOutputTokens": 3400,
                                     "thinkingConfig": {"thinkingLevel": "LOW"}}}
    else:
        conn = http.client.HTTPSConnection("api.deepseek.com", timeout=16)
        path = "/chat/completions"
        headers["Authorization"] = "Bearer " + (ROOT / "deepseek").read_text(encoding="utf-8-sig").strip()
        body = {"model": DEEPSEEK, "max_tokens": 2000, "thinking": {"type": "enabled"},
                "response_format": {"type": "json_object"}, "stream": False, "messages": [
                    {"role": "system", "content": rules}, {"role": "user", "content": payload}]}
    try:
        conn.request("POST", path, json.dumps(body, ensure_ascii=False).encode(), headers)
        res = conn.getresponse()
        if res.status != 200:
            raise OSError()
        data = json.loads(res.read(98304))
    finally:
        conn.close()
    if draft:
        result = data["candidates"][0]
        if result["finishReason"] != "STOP":
            raise ValueError()
        text = "".join(p["text"] for p in result["content"]["parts"] if not p.get("thought"))
    else:
        result = data["choices"][0]
        if result["finish_reason"] != "stop":
            raise ValueError()
        text = result["message"]["content"]
    if not isinstance(text, str) or not 2 <= len(text.encode()) <= 22000:
        raise ValueError()
    return {"provider": "gemini" if draft else "deepseek", "content": text}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def setup(self):
        super().setup()
        self.connection.settimeout(22)

    def reply(self, code, obj=None):
        data = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        try:
            n = int(self.headers.get("Content-Length", "0"))
            if self.path != "/copy" or not 1 <= n <= 24000:
                return self.reply(400)
            req = verified(self.server.key, self.headers.get("X-Time", ""), self.headers.get("X-Signature", ""),
                           self.rfile.read(n), self.server.seen)
        except Exception:
            return self.reply(403)
        try:
            answer = complete(req)
        except (OSError, http.client.HTTPException):
            return self.reply(503)
        except Exception:
            return self.reply(422)
        self.reply(200, answer)


if __name__ == "__main__":
    network = ipaddress.ip_network(os.environ["VEHICLE_SUBNET"])
    addresses = socket.gethostbyname_ex(socket.gethostname())[2]
    address, = {ip for ip in addresses if ipaddress.ip_address(ip) in network}
    for name in ["gemini", "deepseek"]:
        if not (ROOT / name).read_bytes().strip():
            raise SystemExit("missing model")
    key = (ROOT / "authorization").read_bytes()
    if len(key) != 32:
        raise SystemExit("missing signature")
    server = HTTPServer((address, 8786), Handler)
    server.key = key
    server.seen = {}
    server.serve_forever()
