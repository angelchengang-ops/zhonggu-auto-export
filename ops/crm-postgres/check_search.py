"""Compare the SQL result with the existing CRM rules in a separate fixture database."""
import json
import os
import subprocess

import psycopg
from psycopg.types.json import Jsonb
from inquiry_search import REGISTRY_KEY, search_page, store_summaries
from storage import store_record

assert os.environ["PGDATABASE"] == "crm_search_test"
script = ["node", "tests/inquiry-search-fixtures.cjs"]
fixture = json.loads(subprocess.check_output(script))
with psycopg.connect(autocommit=True) as conn:
    with conn.transaction():
        for record in fixture["records"]:
            store_record(conn, record)
        for marked in fixture["marks"]:
            conn.execute("INSERT INTO crm.owner_test VALUES (%s)", (marked,))
        conn.execute("INSERT INTO crm.metadata VALUES (%s,%s)", (REGISTRY_KEY, Jsonb(fixture["registry"])))

    def warm():
        with conn.transaction():
            batch = search_page(conn, {"warmOnly": True})
        assert batch["pending"]
        rows = json.loads(subprocess.check_output(script + ["project"], input=json.dumps(batch).encode()))
        with conn.transaction():
            store_summaries(conn, rows)

    warm()
    for case in fixture["cases"]:
        with conn.transaction():
            assert search_page(conn, case["request"]) == case["expected"], case["request"]

    request = next(c["request"] for c in fixture["cases"] if c["request"]["actor"]["role"] == "sales")
    for change in ("reassign", "mark", "registry"):
        with conn.transaction():
            if change == "reassign":
                store_record(conn, {**fixture["records"][0], "assignedTo": "S2"})
            elif change == "mark":
                conn.execute("INSERT INTO crm.owner_test VALUES ('f')")
            else:
                conn.execute("UPDATE crm.metadata SET document='{}'::jsonb WHERE key=%s", (REGISTRY_KEY,))
        with conn.transaction():
            assert "pending" in search_page(conn, request)
        warm()
        with conn.transaction():
            assert "a" not in [r["id"] for r in search_page(conn, request)["items"]]
print("SQL and legacy results match for", len(fixture["cases"]), "cases. Stale assignments and test marks invalidated.")

# Measure the warm SQL path independently of Internet and Netlify latency.
import statistics
import time
with psycopg.connect(autocommit=True) as conn:
    with conn.transaction():
        conn.execute("""
          INSERT INTO crm.lead(id,document)
          SELECT 'sample-'||n, jsonb_build_object('id','sample-'||n,'name','Performance Sample '||n,
                  'message','Performance batch','createdAt','2026-12-12T00:00:00Z','source','website')
          FROM generate_series(1,1200) AS n
        """)
    for _ in range(19):
        warm()
    base = {"actor": {"id": "fixture-admin", "role": "admin"}, "page": 1, "size": 50}
    for keyword, expected in (("performance batch", 1200), ("performance sample 1200", 1), ("empty fixture xyz", 0)):
        times = []
        for _ in range(7):
            start = time.perf_counter()
            with conn.transaction():
                page = search_page(conn, {**base, "filters": {"exact": {"is_test": False}, "q": keyword}})
            times.append(1000 * (time.perf_counter() - start))
            assert page["total"] == expected and len(page["items"]) == min(50, expected)
        print(f"Search benchmark matched={expected} returned={len(page['items'])} median_ms={statistics.median(times):.1f}")
