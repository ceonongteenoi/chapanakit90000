# Source-only migrations

SQL files in this directory are reviewed proposals that have **not** been applied to Production. They are intentionally kept outside `supabase/migrations` so automated migration runners do not apply them implicitly.

To promote one, review its security, dependencies, and rollout plan; then create a newly timestamped migration under `supabase/migrations` and obtain explicit approval before applying it to Production.
