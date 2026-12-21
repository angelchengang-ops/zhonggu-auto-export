"""Private, authenticated JSON interface for the existing server-side CRM logic."""
import gzip
import hashlib
import hmac
import json
import os
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import psycopg
from psycopg.types.json import Jsonb
from inquiry_search import search_page, store_summaries
from storage import Conflict, commit, snapshot

SECRET = Path(os.environ["CRM_KEY_FILE"]).read_bytes().strip()
if len(SECRET) < 32:
    raise RuntimeError("CRM transport key must be provisioned")
DSN = "dbname=zhonggu_crm user=crm_gateway host=/var/run/postgresql connect_timeout=3"
META = {"approved-test-isolation-20260903.json", "whatsapp-settings.json"}


def with_flags(conn, scope):
    result = snapshot(conn, scope)
    result["marked"] = [r[0] for r in conn.execute("SELECT lead_id FROM crm.owner_test")]
    result["registry"] = dispatch(conn, {"op": "getMeta", "key": "approved-test-isolation-20260903.json"}) or {}
    result["followupProtocol"] = 1
    return result


def append_followup(conn, data):
    # Serialize against ordinary commits, owner marks and recovery changes.
    # No external calls are made while this transaction holds the lock.
    conn.execute("SELECT pg_advisory_xact_lock(9408201267)")
    target = data["id"]
    scope = {"kind": "ids", "ids": [target]}
    current = with_flags(conn, scope)
    if not current["items"] or target in current["marked"]:
        raise Conflict("Unavailable")
    row = current["items"][0]
    actor, note = data["actor"], data["note"]
    owner = row.get("assignedTo") or row.get("assigned_to") or row.get("owner")
    if (row.get("is_test") or row.get("isTest") or not actor.get("id") or
            actor["id"] != note["authorId"] or actor["role"] not in ("sales", "admin") or
            (actor["role"] == "sales" and owner != actor["id"]) or
            target in current["registry"].get("entries", {})):
        raise Conflict("Unavailable")
    if not note.get("requestId") or not note.get("requestHash"):
        raise ValueError("Missing request identifier")
    for previous in row.get("notes", []):
        if previous.get("requestId") == note["requestId"]:
            if (previous.get("authorId") != actor["id"] or
                    previous.get("requestHash") != note["requestHash"]):
                raise Conflict("Different submission")
            return {**current, "replayed": True}
    if current["version"] != data["version"]:
        raise Conflict("Stale follow-up")
    patch = data["patch"]
    if (set(patch) - {"status", "updatedAt", "followup", "lastFollowUpAt"} or
            patch["followup"].get("duplicateOf") or
            patch["followup"]["events"][-1]["noteId"] != note["id"]):
        raise ValueError("Invalid follow-up")
    # Preserve all unknown fields and all prior notes on the actual row.
    updated = {**row, **patch, "note": note["text"], "notes": [*row.get("notes", []), note]}
    if not commit(conn, scope, current["version"], [updated])["modified"]:
        raise Conflict("Changed")
    return {**with_flags(conn, scope), "replayed": False}


def dispatch(conn, data):
    op = data.get("op")
    if op == "appendFollowup":
        return append_followup(conn, data)
    if op == "snapshot" and data.get("includeFlags") is True:
        conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
        return with_flags(conn, data["scope"])
    if op in ("mark", "setMeta"):
        conn.execute("SELECT pg_advisory_xact_lock(9408201267)")
    if op == "searchPage":
        return search_page(conn, data)
    if op == "storeSummaries":
        return store_summaries(conn, data["rows"])
    if op == "snapshot":
        return snapshot(conn, data["scope"])
    if op == "commit":
        return commit(conn, data["scope"], data["version"], data["records"])
    if op == "marked":
        return [row[0] for row in conn.execute("SELECT lead_id FROM crm.owner_test ORDER BY lead_id")]
    if op == "mark":
        if data["enabled"] is True:
            conn.execute("INSERT INTO crm.owner_test VALUES (%s) ON CONFLICT DO NOTHING", (data["id"],))
        elif data["enabled"] is False:
            conn.execute("DELETE FROM crm.owner_test WHERE lead_id=%s", (data["id"],))
        else:
            raise ValueError("Invalid mark")
        return True
    if op in ("getMeta", "setMeta") and data.get("key") in META:
        if op == "setMeta":
            conn.execute("INSERT INTO crm.metadata VALUES (%s,%s) ON CONFLICT (key) DO UPDATE SET document=excluded.document",
                         (data["key"], Jsonb(data["value"])))
            return True
        row = conn.execute("SELECT document FROM crm.metadata WHERE key=%s", (data["key"],)).fetchone()
        return row[0] if row else None
    raise ValueError("Unknown operation")


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        pass  # Never log customer payloads or authentication headers.

    def reply(self, status, value):
        payload = json.dumps(value, ensure_ascii=False, allow_nan=False).encode()
        encodings = self.headers.get("Accept-Encoding", "").lower().split(",")
        compressed = len(payload) >= 4096 and any(value.strip() == "gzip" for value in encodings)
        if compressed:
            payload = gzip.compress(payload, compresslevel=3)
        if status != 200:
            self.close_connection = True
        self.send_response(status)
        if self.close_connection:
            self.send_header("Connection", "close")
        if compressed:
            self.send_header("Content-Encoding", "gzip")
        self.send_header("Vary", "Accept-Encoding")
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def setup(self):
        super().setup()
        self.connection.settimeout(12)

    def do_POST(self):
        try:
            if self.path != "/crm-storage/v1":
                return self.reply(404, {})
            size = int(self.headers.get("Content-Length", 0))
            stamp = self.headers.get("X-CRM-Time", "")
            if not 0 < size <= 4_000_000 or not stamp.isdigit() or abs(time.time()-int(stamp)) > 60:
                return self.reply(403, {})
            self.connection.settimeout(10)
            body = self.rfile.read(size)
            signature = hmac.new(SECRET, stamp.encode()+b"."+body, hashlib.sha256).hexdigest()
            if not hmac.compare_digest(signature, self.headers.get("X-CRM-Signature", "")):
                return self.reply(403, {})
            with psycopg.connect(DSN, options="-c statement_timeout=10000") as conn:
                result = dispatch(conn, json.loads(body))
            self.reply(200, result)
        except (ValueError, KeyError, TypeError):
            self.reply(400, {})
        except Conflict:
            self.reply(409, {})
        except (OSError, psycopg.Error) as exc:
            print("crm-gateway", type(exc).__name__, flush=True)
            self.reply(503, {})


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
