\set ON_ERROR_STOP on
BEGIN;
DO $$
BEGIN
  IF current_database() <> 'vehicle_catalog' THEN
    RAISE EXCEPTION 'Wrong target database';
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='vehicle_api') THEN
    CREATE ROLE vehicle_api LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE CONNECTION LIMIT 5;
  END IF;
END $$;
REVOKE ALL ON DATABASE vehicle_catalog FROM PUBLIC;
GRANT CONNECT ON DATABASE vehicle_catalog TO vehicle_api;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
CREATE SCHEMA IF NOT EXISTS catalog;
CREATE TABLE IF NOT EXISTS catalog.vehicle (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]+$'),
  position integer UNIQUE NOT NULL,
  source jsonb NOT NULL CHECK (source->>'id'=id AND source->>'category' IN ('new','used')),
  listing jsonb NOT NULL DEFAULT '{}',
  revision bigint NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS catalog.history (
  id text NOT NULL REFERENCES catalog.vehicle,
  revision bigint NOT NULL,
  actor text NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  before_value jsonb NOT NULL,
  after_value jsonb NOT NULL,
  PRIMARY KEY(id, revision)
);
GRANT USAGE ON SCHEMA catalog TO vehicle_api;
GRANT SELECT, UPDATE(listing, revision) ON catalog.vehicle TO vehicle_api;
GRANT INSERT ON catalog.history TO vehicle_api;
ALTER ROLE vehicle_api SET statement_timeout='3s';
ALTER ROLE vehicle_api SET lock_timeout='1s';
COMMIT;
