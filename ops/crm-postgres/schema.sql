BEGIN;
CREATE SCHEMA IF NOT EXISTS crm;
CREATE TABLE IF NOT EXISTS crm.lead (
  id text PRIMARY KEY,
  revision bigint NOT NULL DEFAULT 1,
  document jsonb NOT NULL CHECK (jsonb_typeof(document) = 'object' AND document ? 'id' AND document->>'id' = id)
);
CREATE TABLE IF NOT EXISTS crm.note (
  lead_id text NOT NULL REFERENCES crm.lead(id),
  ordinal integer NOT NULL CHECK (ordinal >= 0),
  document jsonb NOT NULL,
  PRIMARY KEY (lead_id, ordinal)
);
CREATE TABLE IF NOT EXISTS crm.metadata (
  key text PRIMARY KEY,
  document jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS crm.owner_test (lead_id text PRIMARY KEY REFERENCES crm.lead(id));
CREATE INDEX IF NOT EXISTS lead_submission ON crm.lead ((document->>'submissionId'));
CREATE INDEX IF NOT EXISTS lead_forms ON crm.lead ((document->>'sourceSubmissionId'));
CREATE INDEX IF NOT EXISTS lead_test ON crm.lead ((document->>'test_id'));
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'crm_gateway') THEN
    CREATE ROLE crm_gateway LOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA crm TO crm_gateway;
GRANT SELECT, INSERT, UPDATE ON crm.lead, crm.metadata TO crm_gateway;
GRANT SELECT, INSERT ON crm.note TO crm_gateway;
GRANT SELECT, INSERT, DELETE ON crm.owner_test TO crm_gateway;
-- Derived, rebuildable search data. Canonical leads and notes stay in their own tables.
CREATE TABLE IF NOT EXISTS crm.inquiry_search (
  lead_id text PRIMARY KEY REFERENCES crm.lead(id) ON DELETE CASCADE,
  revision bigint NOT NULL,
  marked boolean NOT NULL,
  registry_tag text NOT NULL,
  created_ms bigint,
  summary jsonb NOT NULL,
  search_text text NOT NULL
);
GRANT SELECT, INSERT, UPDATE ON crm.inquiry_search TO crm_gateway;
COMMIT;
