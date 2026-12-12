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
