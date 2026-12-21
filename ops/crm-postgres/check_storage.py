"""Runs only in the empty CI database. All records are invented fixtures."""
import copy
import os
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4
import psycopg
from storage import commit, snapshot
from migrate import transfer

assert os.environ["PGDATABASE"] == "crm_integration_test"
fixture = {"format":1,"etag":"test","leads":[{"id":"old-1","vendor_field":{"untouched":True},"assignedTo":"s1","notes":[{"text":"legacy note"}]}],
           "marked":["old-1"],"metadata":{"approved-test-isolation-20260903.json":{"fixture":True}}}
with psycopg.connect() as conn:
    transfer(conn, fixture, True)
with psycopg.connect() as conn:
    transfer(conn, fixture, False)

def add(i):
    with psycopg.connect() as conn:
        scope={"kind":"create","id":f"test-{i}"}
        snap=snapshot(conn,scope)
        assert commit(conn,scope,snap["version"],[{"id":scope["id"],"notes":[]}])["modified"]

with ThreadPoolExecutor(max_workers=8) as pool:
    list(pool.map(add,range(50)))
with psycopg.connect() as conn:
    assert len(snapshot(conn,{"kind":"all"})["items"]) == 51
    scope={"kind":"ids","ids":["old-1"]}
    first=snapshot(conn,scope)
    saved = copy.deepcopy(first["items"][0])
    saved["notes"].append({"id":str(uuid4()),"text":"follow up"})
    assert commit(conn,scope,first["version"],[saved])["modified"]
    assert not commit(conn,scope,first["version"],first["items"])["modified"]
    assert snapshot(conn,scope)["items"] == [saved]
print("Verified legacy round-trip, isolated metadata, 50 independent writes and stale update handling")

# Use the same dispatcher as the service against disposable PostgreSQL.
import tempfile
from pathlib import Path
with tempfile.TemporaryDirectory() as tmp:
    os.environ["CRM_KEY_FILE"] = str(Path(tmp) / "test.key")
    Path(os.environ["CRM_KEY_FILE"]).write_bytes(os.urandom(48).hex().encode())
    from gateway import dispatch, Conflict

def query(data):
    with psycopg.connect() as conn:
        return dispatch(conn, data)

scope = {"kind":"ids","ids":["test-0"]}
read = {"op":"snapshot","scope":scope,"includeFlags":True}
initial = query(read)
assert "old-1" in initial["marked"] and initial["registry"]["fixture"]
assert initial["followupProtocol"] == 1
note = {"requestId":str(uuid4()),"requestHash":"fixture", "id":"note-1",
        "authorId":"a", "text":"test follow-up"}
write = {"op":"appendFollowup","actor":{"id":"a","role":"admin"},
         "version":initial["version"], "id":"test-0","note":note,
         "patch":{"status":"contacted","updatedAt":"2026-12-10T00:00:00Z",
                  "followup":{"events":[{"noteId":"note-1"}]}}}

def must_conflict(payload):
    try:
        query(payload)
    except Conflict:
        return
    raise AssertionError("Expected conflict")

must_conflict({**write, "actor":{"id":"a","role":"sales"}})
with ThreadPoolExecutor(max_workers=6) as pool:
    replies = list(pool.map(query, [write]*12))
assert sum(not r["replayed"] for r in replies)==1
after = query(read)
assert after["items"][0]["notes"]==[note] and after["version"]!=initial["version"]
must_conflict({**write, "note":{**note, "requestHash":"changed"}})
must_conflict({**write, "note":{**note, "requestId":str(uuid4())}})
query({"op":"mark","id":"test-0","enabled":True})
must_conflict(write)
must_conflict({**write,"version":after["version"],"note":{**note,"requestId":str(uuid4())}})
assert query(read)["items"][0]["notes"]==[note]
print("Verified follow-up CAS, replay, current owner, manual isolation and atomic flags")
