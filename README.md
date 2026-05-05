# ai-chat-backend

NestJS + Prisma + PostgreSQL + JWT + Gemini API.

## Run locally

```bash
npm install
cp .env.example .env
npm run prisma:generate
npm run prisma:migrate:dev
npm run start:dev
```

## Environment

Use `.env.example` as a template:

- `DATABASE_URL`
- `JWT_SECRET`
- `JWT_EXPIRES_IN`
- `GEMINI_API_KEY`
- `GEMINI_MODEL`
- `CORS_ORIGIN`

## API

### Auth

- `POST /auth/register` — `{ "email": "...", "password": "..." }`
- `POST /auth/login` — `{ "email": "...", "password": "..." }`

### Chats (Bearer token required)

- `GET /chats?page=1&limit=10&search=...`
- `POST /chats` — `{ "title": "..." }`
- `GET /chats/:id`
- `DELETE /chats/:id`

### Messages (Bearer token required)

- `POST /messages` — `{ "chatId": "...", "content": "..." }`

Flow: saves user message, calls Gemini, saves AI message, returns AI reply.

## Swagger

OpenAPI docs are available at:

- `GET /docs`

## Deploy checklist

1. Provision PostgreSQL (Neon) and set `DATABASE_URL`.
2. Deploy backend to Render with env values from `.env.example`.
3. Set `CORS_ORIGIN` to your Vercel frontend URL.
4. Verify in production:
   - `POST /auth/register`, `POST /auth/login`
   - `GET /chats?page=1&search=...` with Bearer token
   - `POST /messages` stores both `USER` and `AI` messages
   - Swagger `/docs` loads and Bearer auth works
