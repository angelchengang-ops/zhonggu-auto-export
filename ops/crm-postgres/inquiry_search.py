"""Search a revision-checked projection, returning only the selected page."""
from psycopg.types.json import Jsonb

REGISTRY_KEY = "approved-test-isolation-20260903.json"


def store_summaries(conn, rows):
    if not 1 <= len(rows) <= 64:
        raise ValueError("Invalid projection batch")
    with conn.cursor() as cursor:
        cursor.executemany("""
            INSERT INTO crm.inquiry_search (lead_id,revision,marked,registry_tag,created_ms,summary,search_text)
            VALUES (%s,%s,%s,%s,%s,%s,%s)
            ON CONFLICT (lead_id) DO UPDATE SET
                revision=excluded.revision, marked=excluded.marked, registry_tag=excluded.registry_tag,
                created_ms=excluded.created_ms, summary=excluded.summary, search_text=excluded.search_text
            WHERE crm.inquiry_search.revision <= excluded.revision
        """, [(r["summary"]["id"], r["revision"], r["marked"], r["registryTag"], r["createdMs"],
               Jsonb(r["summary"]), r["searchText"]) for r in rows])
    return True


def search_page(conn, request):
    # Never expose an old assignee or classification between the freshness check and page read.
    conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
    registry, tag = conn.execute("""
        SELECT doc, md5(doc::text) FROM (SELECT COALESCE(
            (SELECT document FROM crm.metadata WHERE key=%s), '{}'::jsonb) AS doc) r
    """, (REGISTRY_KEY,)).fetchone()
    pending = conn.execute("""
        SELECT l.document - 'raw' - 'notes', l.revision, m.lead_id IS NOT NULL
        FROM crm.lead l LEFT JOIN crm.owner_test m ON m.lead_id=l.id
        LEFT JOIN crm.inquiry_search s ON s.lead_id=l.id
        WHERE s.revision IS DISTINCT FROM l.revision OR s.registry_tag IS DISTINCT FROM %s
           OR s.marked IS DISTINCT FROM (m.lead_id IS NOT NULL)
        ORDER BY l.id LIMIT 64
    """, (tag,)).fetchall()
    if pending:
        return {"registry": registry, "registryTag": tag,
                "pending": [{"document": d, "revision": rev, "marked": mark} for d, rev, mark in pending]}
    if request.get("warmOnly"):
        return {"ready": True}

    page, size = int(request["page"]), int(request["size"])
    if page < 1 or not 1 <= size <= 100:
        raise ValueError("Invalid page")
    filters = request["filters"]
    actor = request["actor"]
    exact = dict(filters["exact"])
    if actor["role"] != "admin":
        if not actor.get("id") or exact.get("is_test") or exact.get("assignedTo", actor["id"]) != actor["id"]:
            return {"items": [], "total": 0, "page": 1}
        exact.update(assignedTo=actor["id"], is_test=False)
    conditions = ["summary @> %s"]
    params = [Jsonb(exact)]
    if filters.get("types") is not None:
        conditions.append("summary->>'source' = ANY(%s::text[])")
        params.append(filters["types"])
    if filters.get("q"):
        conditions.append("strpos(search_text,%s)>0")
        params.append(filters["q"])
    for key, operator in (("start", ">="), ("end", "<")):
        if key in filters:
            conditions.append(f"created_ms {operator} %s")
            params.append(filters[key])
    where = " AND ".join(conditions)
    total = conn.execute(f"SELECT count(*) FROM crm.inquiry_search WHERE {where}", params).fetchone()[0]
    page = min(page, max(1, (total + size - 1) // size))
    rows = conn.execute(f"""SELECT summary FROM crm.inquiry_search WHERE {where}
                            ORDER BY created_ms DESC NULLS LAST, lead_id COLLATE "C" LIMIT %s OFFSET %s""",
                        [*params, size, (page-1)*size])
    return {"items": [r[0] for r in rows], "total": total, "page": page}
