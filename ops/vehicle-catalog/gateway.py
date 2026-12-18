"""Vehicle-only gateway. PostgreSQL peer authentication over a private socket."""
import gzip
import hashlib
import hmac
import json
import re
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import intake
import threading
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


def edition(db, data):
    action, actor = data["action"], data["actor"]
    if action == "directory":
        # A single statement pins the journal watermark to the exact rows.
        return list(db.execute("""
            SELECT coalesce((SELECT max(sequence) FROM catalog.journal),0),
              coalesce((SELECT jsonb_agg(jsonb_build_object(
                'id',id,'rev',rev,'doc',document) ORDER BY id) FROM catalog.edition),'[]'),
              (SELECT jsonb_agg(jsonb_build_object('id',id,'source',source,
                'draft',listing,'rev',revision) ORDER BY position) FROM catalog.vehicle)
        """).fetchone())
    key = data.get("id")
    if not isinstance(key, str) or not re.fullmatch("[a-z0-9-]{1,120}", key):
        raise Invalid()
    if action == "timeline":
        return [dict(zip(("rev","actor","event","reason","at","doc"), row))
                for row in db.execute("""
                  SELECT rev,actor,event,reason,recorded::text,document
                    FROM catalog.journal WHERE id=%s AND rev<%s ORDER BY rev DESC LIMIT 30
                """, (key, int(data.get("before", 2**53))))]
    rev, doc, event = data.get("rev"), data.get("doc"), data.get("event")
    reason = data.get("reason", "")
    if (action != "commit" or type(rev) is not int or rev < 0 or
            event not in ("create","edit","submit","withdraw","reject","approve",
                          "price","supply","list","unlist","restore","reprice") or
            not isinstance(reason, str) or len(reason) > 240 or
            not isinstance(doc, dict) or not isinstance(doc.get("offer"), dict) or
            type(doc.get("listed")) is not bool or (doc["listed"] and not doc.get("live"))):
        raise Invalid()
    # Serialize short commits only. A stale reader cannot overwrite another SKU
    # or pass the cross-SKU duplicate check using an obsolete directory.
    db.execute("SELECT pg_advisory_xact_lock(18756,2)")
    head = db.execute("SELECT coalesce(max(sequence),0) FROM catalog.journal").fetchone()[0]
    if data.get("head") != head:
        raise Conflict()
    if rev == 0:
        result = db.execute("""INSERT INTO catalog.edition VALUES (%s,1,%s)
                               ON CONFLICT DO NOTHING""", (key, Jsonb(doc)))
    else:
        result = db.execute("""UPDATE catalog.edition SET rev=rev+1, document=%s
                               WHERE id=%s AND rev=%s""", (Jsonb(doc), key, rev))
    if result.rowcount != 1:
        raise Conflict()
    seq = db.execute("""INSERT INTO catalog.journal(id,rev,actor,event,reason,document)
                         VALUES (%s,%s,%s,%s,%s,%s) RETURNING sequence""",
                     (key, rev+1, actor, event, reason, Jsonb(doc))).fetchone()[0]
    return {"rev": rev+1, "head": seq}


model_slot = threading.BoundedSemaphore(1)
model_nonces = {}


def copy_model(data):
    import http.client
    import uuid
    if (data.get("actor") != "admin_chen" or data.get("step") not in ("draft", "review")
            or set(data) != {"actor", "action", "nonce", "issued", "step", "rules", "input"}
            or not isinstance(data["issued"], int) or abs(time.time()-data["issued"]/1000) > 60
            or not isinstance(data["nonce"], str) or str(uuid.UUID(data["nonce"])) != data["nonce"]):
        raise Invalid()
    if not model_slot.acquire(blocking=False):
        raise Conflict()
    try:
        for token, expiry in list(model_nonces.items()):
            if expiry < time.time():
                del model_nonces[token]
        if data["nonce"] in model_nonces:
            raise Conflict()
        model_nonces[data["nonce"]] = time.time() + 125
        body = json.dumps({k: data[k] for k in ("step", "rules", "input", "nonce")}, ensure_ascii=False).encode()
        if len(body) > 24000:
            raise Invalid()
        key = hmac.digest(Path("/run/vehicle.key").read_bytes().strip(), b"vehicle-copy-v2", "sha256")
        ts = str(int(time.time()))
        sig = hmac.new(key, ts.encode()+b"."+body, hashlib.sha256).hexdigest()
        conn = http.client.HTTPConnection("zhonggu-vehicle-ai", 8786, timeout=20)
        try:
            conn.request("POST", "/copy", body, {"X-Time": ts, "X-Signature": sig, "Content-Type": "application/json"})
            response = conn.getresponse()
            if response.status == 503:
                return {"status": "offline"}
            if response.status != 200:
                return {"status": "invalid"}
            return json.loads(response.read(32768))
        finally:
            conn.close()
    finally:
        model_slot.release()


def execute(data):
    if not isinstance(data, dict) or not re.fullmatch(r"[a-zA-Z0-9_-]{1,96}", str(data.get("actor", ""))):
        raise Invalid()
    if data.get("action") == "copyModel":
        return copy_model(data)
    if data.get("action") in ("recognize", "generate", "photo"):
        if data["actor"] != "admin_chen":
            raise Invalid()
        return intake.handle(data)
    with psycopg.connect(host="/var/run/postgresql", dbname="vehicle_catalog",
                         user="vehicle_api", connect_timeout=2) as db:
        if data.get("action") in ("directory", "timeline", "commit"):
            return edition(db, data)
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


class BoundedServer(ThreadingHTTPServer):
    # Keep slow source pages off the catalogue request loop. Leave capacity
    # for normal catalogue traffic while at most two imports run.
    workers = threading.BoundedSemaphore(8)

    def process_request(self, request, client_address):
        if not self.workers.acquire(blocking=False):
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, client_address)
        except Exception:
            self.workers.release()
            raise

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.workers.release()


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
            if not 0 < length < 131072:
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
    server = BoundedServer(("0.0.0.0", 8080), Handler)
    server.key = key
    server.serve_forever()
