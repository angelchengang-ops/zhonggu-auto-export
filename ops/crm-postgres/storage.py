"""Row storage used by the private CRM service and the offline cutover verifier."""
import hashlib
import json

from psycopg.types.json import Jsonb


class Conflict(Exception):
    pass


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode()


def selection(scope):
    kind = scope.get("kind")
    if kind == "all":
        return "TRUE", []
    if kind == "ids" and isinstance(scope.get("ids"), list):
        return "l.id = ANY(%s::text[])", [scope["ids"]]
    if kind == "create":
        fields = ("id", "submissionId", "sourceSubmissionId", "test_id")
        clauses, values = [], []
        for field in fields:
            if scope.get(field):
                clauses.append("l.id = %s" if field == "id" else f"l.document->>'{field}' = %s")
                values.append(scope[field])
        if clauses:
            return "(" + " OR ".join(clauses) + ")", values
    raise ValueError("Invalid lead selection")


def snapshot(conn, scope, documents=True):
    where, params = selection(scope)
    projection = ""
    if documents:
        projection = """, l.document, COALESCE(
          (SELECT jsonb_agg(n.document ORDER BY n.ordinal)
             FROM crm.note n WHERE n.lead_id=l.id), '[]'::jsonb)"""
    rows = conn.execute(f"SELECT l.id,l.revision{projection} FROM crm.lead l WHERE {where} ORDER BY l.id", params)
    revision = hashlib.sha256()
    result = []
    for row in rows:
        revision.update(canonical([row[0], row[1]]) + b"\n")
        if documents:
            result.append({**row[2], "notes": row[3]} if row[3] or "notes" in row[2] else row[2])
    return {"version": revision.hexdigest(), "items": result}


def store_record(conn, record, insert_only=False):
    if not isinstance(record, dict) or not isinstance(record.get("id"), str) or not record["id"]:
        raise ValueError("Missing historical lead ID")
    lead_id = record["id"]
    body = dict(record)
    notes = body.get("notes", [])
    if not isinstance(notes, list):
        raise ValueError("Invalid notes")
    if "notes" in body:
        body["notes"] = []  # Preserve distinction between absent notes and an empty list.
    inserted = conn.execute(
        "INSERT INTO crm.lead(id,document) VALUES (%s,%s) ON CONFLICT DO NOTHING RETURNING id",
        (lead_id, Jsonb(body)),
    ).fetchone()
    previous = []
    if not inserted:
        if insert_only:
            raise Conflict("Lead already exists")
        previous = [row[0] for row in conn.execute(
            "SELECT document FROM crm.note WHERE lead_id=%s ORDER BY ordinal", (lead_id,)
        )]
        if notes[:len(previous)] != previous:
            raise Conflict("Existing notes cannot be replaced")
        conn.execute("UPDATE crm.lead SET document=%s,revision=revision+1 WHERE id=%s", (Jsonb(body), lead_id))
    with conn.cursor() as cur:
        cur.executemany("INSERT INTO crm.note(lead_id,ordinal,document) VALUES (%s,%s,%s)",
                        [(lead_id, i, Jsonb(notes[i])) for i in range(len(previous), len(notes))])


def commit(conn, scope, version, records):
    # Very short serialized commit section. No lock is held during network calls
    # or business validation. The comparison is scoped to the rows originally read.
    conn.execute("SELECT pg_advisory_xact_lock(9408201267)")
    if snapshot(conn, scope, documents=False)["version"] != version:
        return {"modified": False}
    where, params = selection(scope)
    for record in records:
        target = conn.execute(f"SELECT {where} FROM crm.lead l WHERE l.id=%s", [*params, record["id"]]).fetchone()
        if target and not target[0]:
            raise Conflict("Write outside the validated selection")
        store_record(conn, record)
    return {"modified": True}
