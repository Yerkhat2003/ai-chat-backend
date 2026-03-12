# ai-chat-backend

NestJS + Gemini API.

**Запуск**

```bash
npm install
cp .env.example .env
npm run start:dev
```

**API**

- `POST /chat/message` — body: `{ "message": "текст" }`, ответ: `{ "reply": "..." }`
- `POST /chat/message/stream` — стрим текста ответа
