# Migrating cloud data from Supabase to self-hosted Docker Postgres

This document is the future migration plan for moving ExamForge's cloud backend from the
embedded Supabase project to a self-hosted Docker Postgres deployment. The local
SQLite/IndexedDB database on each device does not move as part of this migration; only the
two cloud tables move.

## Scope

The app currently uses these Supabase objects:

| Object | Used by | Notes |
|---|---|---|
| `public.profile_backups` | `src/services/cloudSyncService.ts` | Per-username SQLite snapshot blobs, read/written with the publishable/anon key |
| `public.daily_quizzes` | `src/services/dailyQuizRemote.ts`, `supabase/functions/upload-daily-quiz/` | Published Daily Quiz JSONB payloads; public read for `published = true`, writes only through the upload Edge Function |
| `upload-daily-quiz` Edge Function | Gemini scheduler / external automation | Token-protected `POST /functions/v1/upload-daily-quiz` |
| `profile_backups` / `daily_quizzes` REST endpoints | `@supabase/supabase-js` in the renderer | URL and anon key are configured in `src/config/cloud.ts` |

The migration does **not** move:

- Local profiles, attempts, results, or tests in IndexedDB/SQLite on users' devices.
- The local `daily_quiz_cache` table; it is rebuilt from `daily_quizzes` on the next load.
- Supabase Auth users, because the app manages its own local profile accounts and uses the
  Supabase anon key only for REST table access.

## Choose a target architecture

### Option A — Self-hosted Supabase stack in Docker

Run the Supabase-compatible stack (Postgres, PostgREST, gateway, Edge runtime) in Docker and
keep the same REST paths:

- `/rest/v1/profile_backups`
- `/rest/v1/daily_quizzes`
- `/functions/v1/upload-daily-quiz`

This requires the fewest app changes: rebuild with new `VITE_SUPABASE_URL` and
`VITE_SUPABASE_ANON_KEY` values. It has the most containers to operate.

### Option B — Docker Postgres + PostgREST + small upload service

Run a plain Postgres container, expose the tables through PostgREST, and implement the
upload endpoint as a small service (Deno, Node, or another runtime) that reuses the existing
validation rules from `supabase/functions/upload-daily-quiz/validation.ts`.

This is lighter than the full Supabase stack but may require client changes if the API shape
differs from Supabase REST. Keep the existing `/rest/v1/...` and
`/functions/v1/upload-daily-quiz` routes behind a reverse proxy (Caddy, Nginx, or Traefik)
if you want the app and scheduler to change only their base URL.

## 1. Inspect and export from Supabase

Use the Supabase Postgres connection string from **Dashboard → Connect**. For `pg_dump`,
use the direct or session connection, not a transaction pooler.

```bash
export SUPABASE_DB_URL="postgresql://postgres:<password>@<host>:5432/postgres"
```

Inspect the exact schema first, especially `profile_backups`:

```bash
psql "$SUPABASE_DB_URL" -c "\d+ public.profile_backups"
psql "$SUPABASE_DB_URL" -c "\d+ public.daily_quizzes"
```

Take a full logical backup of the `public` schema:

```bash
pg_dump "$SUPABASE_DB_URL" \
  --schema=public \
  --format=custom \
  --no-owner \
  --no-privileges \
  --file=examforge-supabase.dump
```

Alternatively, dump schema and data separately for a controlled restore:

```bash
pg_dump "$SUPABASE_DB_URL" --schema=public --schema-only --no-owner --no-privileges > supabase-schema.sql
pg_dump "$SUPABASE_DB_URL" --schema=public --data-only --no-owner --no-privileges > supabase-data.sql
```

The SQLite snapshot values in `profile_backups` are copied as-is; no transformation is
needed. The `daily_quizzes.payload` JSONB values are copied as-is.

## 2. Start Docker Postgres

Example `docker-compose.yml`:

```yaml
services:
  postgres:
    image: postgres:16
    container_name: examforge-postgres
    restart: unless-stopped
    environment:
      POSTGRES_DB: examforge
      POSTGRES_USER: examforge
      POSTGRES_PASSWORD: change-this-password
    volumes:
      - examforge_pgdata:/var/lib/postgresql/data
    ports:
      - "5432:5432"

volumes:
  examforge_pgdata:
```

Start it and wait for readiness:

```bash
docker compose up -d
docker exec examforge-postgres pg_isready -U examforge -d examforge
```

## 3. Restore into Docker Postgres

Copy the dump into the container and restore it:

```bash
docker cp examforge-supabase.dump examforge-postgres:/tmp/
docker exec -i examforge-postgres pg_restore \
  --no-owner \
  --no-privileges \
  -U examforge \
  -d examforge \
  /tmp/examforge-supabase.dump
```

If you dumped schema and data separately:

```bash
docker exec -i examforge-postgres psql -U examforge -d examforge < supabase-schema.sql
docker exec -i examforge-postgres psql -U examforge -d examforge < supabase-data.sql
```

Verify both tables and row counts:

```bash
docker exec -it examforge-postgres psql -U examforge -d examforge \
  -c "select count(*) as profile_backups from public.profile_backups;" \
  -c "select count(*) as daily_quizzes from public.daily_quizzes;"
```

If a fresh restore misses objects from the checked-in Daily Quiz migration, apply
`supabase/migrations/20261222_create_daily_quizzes.sql` or recreate the table manually with
the same columns, primary key, constraints, and indexes.

## 4. Recreate roles, grants, and RLS

Supabase-specific roles (`anon`, `authenticated`, `service_role`) do not exist automatically
in a plain Postgres container. Recreate the roles your API layer uses. For a PostgREST-style
setup:

```sql
create role anon nologin;
create role service_role nologin bypassrls;

grant usage on schema public to anon, service_role;

-- Existing behavior: cloud snapshots are readable/writable with the public anon key.
-- Recreate the exact policies from Supabase if you want the same behavior.
grant select, insert, update, delete on public.profile_backups to anon;

-- Daily Quiz: public read of published rows only.
grant select on public.daily_quizzes to anon;
grant select, insert, update on public.daily_quizzes to service_role;

alter table public.daily_quizzes enable row level security;

drop policy if exists "Published daily quizzes are publicly readable"
  on public.daily_quizzes;
create policy "Published daily quizzes are publicly readable"
  on public.daily_quizzes
  for select
  to anon
  using (published = true);
```

Notes:

- `public.profile_backups` is intentionally public-read/write with the anon key in the
  current design. If the hosted deployment needs stronger isolation, move writes behind a
  server-side API key and change `cloudSyncService` accordingly rather than exposing anon
  writes.
- `daily_quizzes` has a composite primary key `(quiz_date, paper)` and no serial sequence,
  so no sequence grant is needed.
- If using PostgREST with a JWT secret, configure `PGRST_JWT_SECRET`,
  `PGRST_DB_ANON_ROLE=anon`, and a matching anon JWT. If you use a custom API instead,
  implement equivalent authorization and rate limiting.

## 5. Replace the upload Edge Function

The existing upload function (`supabase/functions/upload-daily-quiz/index.ts`) uses:

- `DAILY_QUIZ_UPLOAD_TOKEN` for `x-upload-token` authentication.
- `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to read/write `daily_quizzes` through
  Supabase REST.
- `validateDailyQuizPayload` and `canonicalDailyQuizHash` from `validation.ts`.

For the Docker deployment, either:

1. Run the same Deno function in a container and replace its Supabase REST calls with direct
   Postgres queries using a `DATABASE_URL` or PostgREST service credentials.
2. Implement the endpoint in a small Node/Deno service using the same validation logic and
   response contract:
   - `201` created
   - `200` updated or unchanged (`status: "updated" | "unchanged"`)
   - `400` invalid JSON
   - `401` missing/wrong `x-upload-token`
   - `405` non-POST/OPTIONS
   - `422` schema validation details
   - `500`/`502` server/database failures

Keep the function route as `/functions/v1/upload-daily-quiz` if possible, or update the
scheduler URL and `docs/DAILY-QUIZ.md` to the new host. Rotate
`DAILY_QUIZ_UPLOAD_TOKEN` during cutover and keep it only in the new service and scheduler
secret store.

## 6. Point the app at the new backend

Set the new base URL and public key at build time:

```env
VITE_SUPABASE_URL=https://api.your-domain.com
VITE_SUPABASE_ANON_KEY=<new-anon-or-publishable-key>
```

The default embedded values live in `src/config/cloud.ts`; update them only if the new
backend is permanent for production builds. Rebuild all targets:

```bash
npm run build:web
npm run build:pages
npm run build:desktop
npm run cap:sync
```

If you replace Supabase REST with a custom API, update the client calls in:

- `src/services/cloudSyncService.ts`
- `src/services/dailyQuizRemote.ts`
- `src/config/cloud.ts`

The app data contract must remain compatible:

- `profile_backups` reads `snapshot` and `updated_at` by `username`, upserts a snapshot per
  username, and deletes by username.
- `daily_quizzes` reads the row for `quiz_date`, `paper`, and `published = true`, including
  `payload`, `revision`, and `uploaded_at`.

## 7. Cutover checklist

1. Announce a short write/maintenance window or pause cloud sync and scheduled uploads.
2. Take a final Supabase `pg_dump` after the last write.
3. Restore the final dump into Docker Postgres and verify row counts and a sample snapshot.
4. Apply roles, grants, and RLS policies.
5. Deploy the new upload service and test it with `public/samples/sample-daily-quiz.json`.
6. Build and deploy the app with the new `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_ANON_KEY`.
7. Update the scheduler endpoint URL and rotated upload token.
8. Smoke-test:
   - cloud profile snapshot push and restore by username
   - username test discovery
   - Daily Quiz load, cache, and offline fallback
   - upload `201`/`200`, invalid payload `422`, wrong token `401`
9. Keep the Supabase database and previous app build available for rollback until the new
   backend has been stable.

## Rollback

If the hosted backend fails after cutover:

1. Stop writes to the new backend.
2. Point the app build back to the old Supabase URL/key and redeploy.
3. Restore the scheduler URL and old token.
4. If new data was written to Docker Postgres, export the affected tables and reconcile
   `profile_backups` by `updated_at` and `daily_quizzes` by `(quiz_date, paper, revision)`
   before switching back permanently.

## Backups after migration

- Schedule regular `pg_dump` backups from the Docker Postgres container and store them off
  host.
- Back up the Docker volume (`examforge_pgdata`) or use volume snapshots for disaster
  recovery.
- Test restoring a backup into a temporary Postgres container before relying on it.
- Keep the existing local SQLite export/backup feature unchanged; it remains the per-user
  recovery path independent of the cloud backend.
