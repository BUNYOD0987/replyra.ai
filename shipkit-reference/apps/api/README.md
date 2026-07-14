# Backend API (Elysia.js)

Backend приложение построено на [Elysia.js](https://elysiajs.com/) - высокопроизводительном фреймворке для Bun.

## Возможности

- **Elysia.js** - быстрый и type-safe фреймворк
- **Swagger/OpenAPI** - автоматическая документация API
- **CORS** - поддержка кросс-доменных запросов
- **TypeScript** - полная типизация
- **Hot Reload** - автоматическая перезагрузка при изменениях

## Установка

```bash
# Из корня монорепозитория
bun install
```

## Запуск

```bash
# Development режим с hot reload
bun run dev

# Production build
bun run build

# Запуск production версии
bun run start
```

## Доступные эндпоинты

- `GET /health` - проверка здоровья сервера
- `GET /api/v1` - информация об API
- `GET /api/v1/users` - получить список пользователей
- `GET /api/v1/users/:id` - получить пользователя по ID
- `GET /swagger` - документация Swagger UI

## Порты

- Development: `http://localhost:3001`
- Swagger документация: `http://localhost:3001/swagger`

## Структура проекта

```
apps/api/
├── src/
│   └── index.ts       # Основной файл сервера
├── package.json
├── tsconfig.json
└── README.md
```

## Использование в Turborepo

Приложение интегрировано с Turborepo:

```bash
# Из корня монорепозитория
turbo dev          # Запустить все приложения в dev режиме
turbo build        # Собрать все приложения
turbo dev --filter=api  # Запустить только API
```

## Type-Safety

Elysia.js предоставляет полную type-safety. Для использования типизированного клиента:

```typescript
// В других приложениях monorepo
import { treaty } from '@elysiajs/eden'
import type app from '../api/src/index'

const client = treaty<typeof app>('localhost:3001')

// Типизированные запросы
const { data } = await client.api.v1.users.get()
```

## Следующие шаги

1. Добавить базу данных (PostgreSQL/MongoDB)
2. Настроить аутентификацию (JWT)
3. Добавить валидацию с помощью Zod
4. Настроить логирование
5. Добавить тесты
