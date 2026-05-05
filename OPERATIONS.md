# Operations Runbook

## 1) Production vs local database isolation

- Never reuse production `DATABASE_URL` locally.
- Keep two separate projects in Neon:
  - `ai-chat-prod` for Render production.
  - `ai-chat-dev` for local development and CI.
- In Render use only production URLs:
  - `DATABASE_URL`
  - `DATABASE_URL_UNPOOLED`
- In local `.env` use only development URLs.

Quick check before deploy:

1. Compare hostnames in local `.env` and Render env dashboard.
2. Ensure they point to different Neon projects.
3. Run `npm run prisma:migrate` only in deployment environment.

## 2) PostgreSQL backups and restore drill

Neon branch-level backup:

1. Open Neon project dashboard.
2. Create daily branch backup/snapshot schedule.
3. Retain at least 7 daily + 4 weekly snapshots.

Manual SQL dump (for critical release windows):

```bash
pg_dump "$DATABASE_URL_UNPOOLED" --format=custom --file=backup.dump
```

Restore test (monthly):

```bash
createdb restore_test_db
pg_restore --no-owner --no-privileges --dbname=restore_test_db backup.dump
```

Verification checklist after restore:

1. `users`, `chats`, `messages`, `audit_logs`, `refresh_tokens` rows exist.
2. Login with test user succeeds.
3. `POST /auth/refresh` and `POST /messages/stream` return success.
4. Admin dashboard loads analytics.

## 3) Security rate-limits

Current server-side throttles:

- `POST /auth/register`: 5 req/min
- `POST /auth/login`: 7 req/min
- `POST /auth/verify-email`: 8 req/min
- `POST /auth/refresh` and `/auth/logout`: 30 req/min
- `POST /chat/message`: 30 req/min
- `POST /chat/message/stream`: 20 req/min
- `POST /messages/stream`: 25 req/min

Review limits every 2 weeks based on real traffic and false-positive block rate.
