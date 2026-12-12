"""Load into an empty staging database, or verify an existing copy, atomically."""
import argparse
import json
from pathlib import Path

import psycopg
from psycopg.types.json import Jsonb
from storage import canonical, snapshot, store_record


def transfer(conn, data, load):
    leads, metadata, marked = data["leads"], data["metadata"], data["marked"]
    if data["format"] != 1 or not data.get("etag"):
        raise ValueError("Missing source version")
    by_id = {row["id"]: row for row in leads}
    if len(by_id) != len(leads) or len(set(marked)) != len(marked) or not set(marked) <= by_id.keys():
        raise ValueError("Source contains duplicate or orphan IDs")
    conn.execute("LOCK TABLE crm.lead,crm.note,crm.owner_test,crm.metadata IN SHARE ROW EXCLUSIVE MODE")
    if load:
        for table in ("lead", "note", "owner_test", "metadata"):
            if conn.execute("SELECT EXISTS(SELECT FROM crm." + table + ")").fetchone()[0]:
                raise ValueError("Load requires an empty target; use verify on an existing database")
        for item in leads:
            store_record(conn, item, insert_only=True)
        for key,value in metadata.items():
            conn.execute("INSERT INTO crm.metadata VALUES (%s,%s)", (key, Jsonb(value)))
        for key in marked:
            conn.execute("INSERT INTO crm.owner_test VALUES (%s)", (key,))
    actual = snapshot(conn, {"kind":"all"})["items"]
    if canonical(by_id) != canonical({row["id"]:row for row in actual}):
        raise ValueError("Full record verification failed")
    if dict(conn.execute("SELECT key,document FROM crm.metadata")) != metadata:
        raise ValueError("Metadata verification failed")
    if {row[0] for row in conn.execute("SELECT lead_id FROM crm.owner_test")} != set(marked):
        raise ValueError("Test isolation verification failed")
    return {"leads":len(actual), "notes":sum(len(r.get("notes", [])) for r in actual), "marks":len(marked)}


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("action", choices=["load","verify"])
    p.add_argument("snapshot", type=Path)
    args = p.parse_args()
    with psycopg.connect() as conn:
        summary = transfer(conn, json.loads(args.snapshot.read_bytes()), args.action == "load")
    print(json.dumps(summary))
