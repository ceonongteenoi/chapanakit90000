CREATE TABLE maintenance_backup.kv_pre_migration_20261217 AS
SELECT *, now() AS backup_captured_at
FROM public.kv;