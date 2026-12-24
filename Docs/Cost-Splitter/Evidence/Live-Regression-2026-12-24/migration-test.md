# Ledger migration fixture rejects a valid test database URL

Tested at 8027a794484ad9911b6aa0b73a122ddfbe2acfb4 on 24 December 2026 with a disposable PostgreSQL 14.20 instance on a local Unix socket.

## Observations

Both test_cst_m01_m02_migration_keeps_every_balance and test_cst_m03_corrupt_data_aborts_with_the_tour_id stopped at backend/tests/test_ledgers_api.py:525 before executing the migrations.

| Connection form | Outcome |
|---|---|
| Local socket directory in the host query parameter of TEST_DATABASE_URL | 2 fixture errors |
| Same socket supplied through PGHOST and PGPORT, same disposable database | 2 passed, 43 deselected |

The fixture splits the entire connection string at the last slash before removing the query. The final slash can belong to a socket path. The shared test helper parses the URL path. Keep the test-only database restriction and validate the parsed database name before any schema operations.

These results describe a test setup problem. Both balance migration and rollback checks passed when connected through the environment variables.
