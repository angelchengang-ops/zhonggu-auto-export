"""Vehicle-only gateway. PostgreSQL peer authentication over a private socket."""
import gzip
import hashlib
import hmac
import json
import re
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import psycopg
from psycopg.types.json import Jsonb


class Invalid(Exception):
    pass


class Conflict(Exception):
    pass


def validate(source, draft):
    if not isinstance(draft, dict) or set(draft) != {"caption", "cover", "visible"}:
        raise Invalid()
    caption, cover = draft["caption"], draft["cover"]
    if (not isinstance(caption, str) or len(caption) > 160 or
            re.search(r"[<>\x00-\x1f]", caption) or type(draft["visible"]) is not bool):
        raise Invalid()
    images = [source.get("image"), source.get("mainImage"), *(source.get("images") or [])]
    if not isinstance(cover, str) or (cover and (cover not in images or not cover.startswith("images/"))):
        raise Invalid()


def execute(data):
    if not isinstance(data, dict) or not re.fullmatch(r"[a-zA-Z0-9_-]{1,96}", str(data.get("actor", ""))):
        raise Invalid()
    with psycopg.connect(host="/var/run/postgresql", dbname="vehicle_catalog",
                         user="vehicle_api", connect_timeout=2) as db:
        if data.get("action") == "list":
            rows = db.execute("SELECT id,source,listing,revision FROM catalog.vehicle ORDER BY position").fetchall()
            if not rows:
                raise Conflict()
            return [{"id": key, "source": source, "draft": fields, "rev": rev}
                    for key, source, fields, rev in rows]
        if data.get("action") != "save" or not isinstance(data.get("id"), str):
            raise Invalid()
        key = data["id"]
        row = db.execute("SELECT source,listing,revision FROM catalog.vehicle WHERE id=%s FOR UPDATE",
                         (key,)).fetchone()
        if not row or type(data.get("rev")) is not int or row[2] != data["rev"]:
            raise Conflict()
        source, before, rev = row
        draft = data.get("draft")
        validate(source, draft)
        if before != draft:
            db.execute("UPDATE catalog.vehicle SET listing=%s,revision=revision+1 WHERE id=%s",
                       (Jsonb(draft), key))
            rev += 1
            db.execute("""INSERT INTO catalog.history(id,revision,actor,before_value,after_value)
                          VALUES (%s,%s,%s,%s,%s)""",
                       (key, rev, data["actor"], Jsonb(before), Jsonb(draft)))
        return {"id": key, "rev": rev}


def verify(key, stamp, sig, body):
    if not re.fullmatch(r"\d{10}", stamp) or abs(time.time() - int(stamp)) > 60:
        return False
    expected = hmac.new(key, stamp.encode() + b"." + body, hashlib.sha256).hexdigest()
    return bool(re.fullmatch("[0-9a-f]{64}", sig)) and hmac.compare_digest(expected, sig)


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(5)

    def log_message(self, *args):
        pass

    def reply(self, status, result=None):
        raw = json.dumps({"data": result}, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        accepted = self.headers.get("Accept-Encoding", "").lower().split(",")
        if isinstance(result, list) and any(enc.strip() == "gzip" for enc in accepted):
            raw = gzip.compress(raw, compresslevel=4)
            self.send_header("Content-Encoding", "gzip")
        self.send_header("Vary", "Accept-Encoding")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def do_POST(self):
        if self.path != "/vehicle-catalog/v1":
            return self.reply(404)
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length < 8192:
                return self.reply(413)
            raw = self.rfile.read(length)
            if not verify(self.server.key, self.headers.get("X-Time", ""),
                          self.headers.get("X-Signature", ""), raw):
                return self.reply(403)
            result = execute(json.loads(raw))
        except (Invalid, ValueError, TypeError):
            return self.reply(400)
        except Conflict:
            return self.reply(409)
        except Exception:
            return self.reply(503)
        self.reply(200, result)


if __name__ == "__main__":
    key = Path("/run/vehicle.key").read_bytes().strip()
    if not re.fullmatch(b"[0-9a-f]{64}", key):
        raise SystemExit("Invalid vehicle key")
    server = HTTPServer(("0.0.0.0", 8080), Handler)
    server.key = key
    server.serve_forever()
