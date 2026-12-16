\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
  IF current_database() <> 'vehicle_catalog' THEN RAISE EXCEPTION 'Wrong target'; END IF;
END $$;
LOCK TABLE catalog.vehicle IN EXCLUSIVE MODE;
CREATE TEMP TABLE incoming (doc jsonb NOT NULL) ON COMMIT DROP;
-- The seed generator supplies one JSON array in a CSV field.
\copy incoming FROM STDIN WITH (FORMAT csv)
-- DATA
\.
CREATE TEMP TABLE initial ON COMMIT DROP AS
  SELECT v->>'id' AS id, n::int AS position, v AS source
  FROM incoming, jsonb_array_elements(doc) WITH ORDINALITY AS cars(v,n);
DO $$
BEGIN
  IF (SELECT count(*) FROM initial)<>48 OR (SELECT count(DISTINCT id) FROM initial)<>48
     OR (SELECT count(*) FROM initial WHERE source->>'category'='new')<>37
     OR (SELECT count(*) FROM initial WHERE source->>'category'='used')<>11
     OR EXISTS (SELECT FROM initial WHERE NOT source ? 'brand' OR NOT source ? 'model') THEN
    RAISE EXCEPTION 'Invalid initial catalog';
  END IF;
  IF NOT EXISTS (SELECT FROM catalog.vehicle) THEN
    INSERT INTO catalog.vehicle(id,position,source) SELECT id,position,source FROM initial;
  END IF;
  IF EXISTS ((SELECT id,position,source FROM initial EXCEPT SELECT id,position,source FROM catalog.vehicle)
       UNION ALL (SELECT id,position,source FROM catalog.vehicle EXCEPT SELECT id,position,source FROM initial)) THEN
    RAISE EXCEPTION 'Existing source differs. Aborting without overwrite';
  END IF;
END $$;
SELECT source->>'category',count(*) FROM catalog.vehicle GROUP BY 1;
COMMIT;
