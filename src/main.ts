import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { PrismaService } from './prisma/prisma.service';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const prismaService = app.get(PrismaService);

  app.enableCors({
    origin: process.env.CORS_ORIGIN?.split(',').map((origin) => origin.trim()) ?? [
      'http://localhost:3000',
    ],
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  const swaggerConfig = new DocumentBuilder()
    .setTitle('AI Chat Backend API')
    .setDescription(
      [
        '**Роли** (поле `role` у пользователя, значения в JWT): `USER`, `ADMIN`.',
        '',
        '**Публичные маршруты** (без `Authorization`):',
        '- `POST /auth/register` — регистрация',
        '- `POST /auth/login` — вход, в ответе access token (JWT)',
        '- `POST /chat/message` — ответ модели (JSON)',
        '- `POST /chat/message/stream` — потоковый ответ (text/plain)',
        '',
        '**Защищённые маршруты** (нужен заголовок `Authorization: Bearer <JWT>`):',
        '- `POST /chats`, `GET /chats`, `GET /chats/:id`, `DELETE /chats/:id` — роли: **USER**, **ADMIN**',
        '- `POST /messages` — роли: **USER**, **ADMIN**',
        '',
        'Охрана: `JwtAuthGuard` + `RolesGuard`; для чатов и сообщений разрешены обе роли.',
      ].join('\n'),
    )
    .setVersion('1.0.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Токен из ответа POST /auth/login (поле accessToken или аналог в вашем ответе).',
      },
      'JWT',
    )
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, document);

  await prismaService.enableShutdownHooks(app);

  const port = process.env.PORT || 3001;
  await app.listen(port);
}
bootstrap();