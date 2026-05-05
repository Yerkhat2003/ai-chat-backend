# AI Chat Backend

Бэкенд для capstone-проекта: NestJS API с auth, чатами, сообщениями, ролями и админ-функциями.

## Что умеет

- Auth: register, verify email, login, refresh, logout
- JWT + роли: `USER`, `ADMIN`, `SUPERADMIN`
- RBAC: роли/права, назначение ролей пользователям
- CRUD для чатов + rename title
- Сообщения: обычные и streaming-ответы
- История редактирования сообщений
- Audit log для админ-действий
- Swagger-документация

## Стек

- NestJS 10
- Prisma ORM
- PostgreSQL (Neon)
- JWT + Passport
- Google Gemini API

## Локальный запуск

```bash
npm install
cp .env.example .env
npm run prisma:generate
npx prisma migrate dev
npm run prisma:seed
npm run start:dev
```

API поднимается на `http://localhost:3001`.

## Переменные окружения

Смотри `.env.example`, ключевые:

- `PORT`
- `DATABASE_URL`
- `DATABASE_URL_UNPOOLED`
- `JWT_SECRET`
- `JWT_EXPIRES_IN`
- `REFRESH_TOKEN_EXPIRES_IN_DAYS`
- `GEMINI_API_KEY`
- `GEMINI_MODEL`
- `CORS_ORIGIN`
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`

## Swagger

- `GET /docs`

Там можно сразу проверить protected routes через Bearer token.

## Основные API маршруты

### Auth

- `POST /auth/register`
- `POST /auth/verify-email`
- `POST /auth/login`
- `POST /auth/refresh`
- `POST /auth/logout`

### Chats

- `GET /chats?page=1&limit=10&search=...`
- `POST /chats`
- `GET /chats/:id`
- `PATCH /chats/:id` (rename title)
- `DELETE /chats/:id`

### Messages

- `POST /messages`
- `POST /messages/stream`
- `PATCH /messages/:id`
- `GET /messages/:id/edits`

### Admin / RBAC

- `GET /admin/stats`
- `GET /admin/stats/stream`
- `GET /admin/permissions`
- `GET /admin/roles`
- `POST /admin/roles`
- `PATCH /admin/roles/:id`
- `DELETE /admin/roles/:id`
- `GET /admin/users`
- `POST /admin/users/:id/roles`
- `DELETE /admin/users/:id/roles/:roleId`
- `GET /admin/audit-logs`

## Тесты

```bash
npm run test:integration
```

Плюс фронт гоняет e2e (Playwright) поверх API.

## Deploy checklist (изи версия)

1. Поднять PostgreSQL и прокинуть `DATABASE_URL` + `DATABASE_URL_UNPOOLED`
2. Залить бэк на Render/Railway
3. Прописать все env в dashboard
4. Проверить CORS: `CORS_ORIGIN=https://ai-chat-frontend-three.vercel.app/`
5. Прогнать health-check:
   - register/login
   - `/chats`
   - `/messages/stream`
   - `/docs`

## AI tools (как использовал)

По-честному:

- Cursor - кодинг, рефакторы, быстрые фиксы, тесты
- ChatGPT - архитектура, разбор сложных кейсов по auth/rbac/streaming

AI был как помощник, финальные решения и интеграцию делал осознанно, йоу.
