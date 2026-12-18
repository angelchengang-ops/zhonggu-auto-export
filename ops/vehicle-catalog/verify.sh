#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
# Never run against an existing installation, its secrets or its volumes.
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]]
[[ ! -e private && ! -e backups ]]
python3 -B -m unittest test_intake.py test_model_service.py
# The signed preview loads the generated, versioned enquiry shell before
# the subsequent full build. Use the same generator as the site.
(cd "$GITHUB_WORKSPACE" && npm run build)
# Simulate the NAS directory outside the web checkout, including private backups.
target=$(mktemp -d "$RUNNER_TEMP/vehicle.XXXXXX")
mkdir -p "$target/ops/vehicle-catalog"
cp ../../cars.json "$target/"
cp compose.yaml Dockerfile .dockerignore schema.sql gateway.py intake.py backup.sh seed.sql seed.py integration.py "$target/ops/vehicle-catalog/"
cd "$target/ops/vehicle-catalog"
export VEHICLE_PORT=18759
project="vehicle-test-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}-$$"
dc() { docker compose -p "$project" -f compose.yaml "$@"; }
# This peer has no network and no shared mounts. No CRM settings are imported.
peer=""
cleanup() {
  dc down -v --remove-orphans
  if [[ -n "$peer" ]]; then docker rm -fv "$peer" >/dev/null; fi
}
trap cleanup EXIT
peer=$(docker run -d --network none -e POSTGRES_DB=crm_integration_test \
  -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16 -c listen_addresses='')
fixture(){ docker exec -i -u postgres "$peer" psql -XAt -v ON_ERROR_STOP=1 -d crm_integration_test "$@"; }
for i in {1..60}; do
  if docker exec -u postgres "$peer" pg_isready -q -d crm_integration_test && \
    [[ "$(docker exec "$peer" cat /proc/1/comm)" == "postgres" ]]; then break; fi
  sleep 1
done
fixture < "$GITHUB_WORKSPACE/ops/crm-postgres/schema.sql"
fixture -c "INSERT INTO crm.lead (id,document) VALUES ('control',jsonb_build_object('id','control'));"
fingerprint(){ fixture -c "SELECT md5(row_to_json(l)::text) FROM crm.lead l ORDER BY id"; }
initial=$(fingerprint)
[[ -n "$initial" ]]
mkdir -p private/model backups
openssl rand -hex 32 > private/vehicle.key
chmod 400 private/vehicle.key
sudo chown 17772 private/vehicle.key
dc up -d --build --wait --wait-timeout 120 || { dc logs db --tail=25; exit 1; }
db() { dc exec -T -u postgres db "$@"; }
sql() { db psql -XAt -v ON_ERROR_STOP=1 -d vehicle_catalog "$@"; }
python3 seed.py | sql
python3 seed.py | sql
if fixture < schema.sql 2>"$target/expected-rejection"; then exit 1; fi
grep -q 'Wrong target database' "$target/expected-rejection"
[[ "$(fixture -c "SELECT count(*) FROM pg_namespace WHERE nspname='catalog'")" == 0 ]]
[[ "$(sql -c "SELECT count(*) FROM pg_namespace WHERE nspname='crm'")" == 0 ]]
sql < schema.sql
sudo cat private/vehicle.key | python3 integration.py
python3 seed.py | sql
sudo cat private/vehicle.key | node "$GITHUB_WORKSPACE/tests/vehicle-catalog-bridge.cjs"
[[ "$(sql -c "SELECT count(*) FROM catalog.history")" == 2 ]]
[[ "$(sql -c "SELECT count(*) FROM catalog.vehicle WHERE revision=1")" == 2 ]]
[[ "$(sql -c "SHOW listen_addresses")" == "" ]]
[[ "$(sql -c "SELECT has_table_privilege('vehicle_api','catalog.vehicle','delete')")" == f ]]
[[ "$(sql -c "SELECT has_column_privilege('vehicle_api','catalog.vehicle','source','update')")" == f ]]
[[ "$(sql -c "SELECT count(*) FROM pg_database WHERE datname NOT IN ('postgres','template0','template1','vehicle_catalog')")" == 0 ]]
# Restore into a second, empty database inside the disposable test instance.
dc exec -T backup sh /opt/vehicle-backup.sh once
db createdb vehicle_restore
sudo cat backups/verify.dump | db pg_restore --exit-on-error -d vehicle_restore
for database in vehicle_catalog vehicle_restore; do
  db psql -XAt -v ON_ERROR_STOP=1 -d "$database" -c '
    SELECT jsonb_agg(v ORDER BY position) FROM catalog.vehicle v;
    SELECT jsonb_agg(e ORDER BY id) FROM catalog.edition e;
    SELECT jsonb_agg(j ORDER BY sequence) FROM catalog.journal j;
    SELECT jsonb_agg(h ORDER BY id,revision) FROM catalog.history h;' > "$RUNNER_TEMP/$database.txt"
done
cmp "$RUNNER_TEMP/vehicle_catalog.txt" "$RUNNER_TEMP/vehicle_restore.txt"
echo "Restored sources, order, drafts, revisions and history are identical"
[[ "$(fingerprint)" == "$initial" ]]
dc stop api db
[[ "$(fingerprint)" == "$initial" ]]
fixture -c "INSERT INTO crm.note VALUES ('control',0,'{}')"
[[ "$(fixture -c 'SELECT count(*) FROM crm.note')" == 1 ]]
dc start db
for i in {1..30}; do
  if db pg_isready -q -d vehicle_catalog; then break; fi
  sleep 1
done
[[ "$(sql -c 'SELECT count(*) FROM catalog.history')" == 2 ]]
[[ "$(fingerprint)" == "$initial" ]]
echo "Independent CRM fixture retained data and accepted a note while the catalog was offline"
dc stop db
