# @workspace/auth

Better Auth integration for the monorepo with Drizzle ORM, PostgreSQL, and Redis support.

## Features

- Email/Password authentication
- Session management with cookie-based auth
- Type-safe client and server APIs
- Drizzle ORM integration with PostgreSQL
- CORS configured for Next.js frontend
- Protected route middleware

## Setup

### 1. Environment Variables

Add to your `.env` file:

```env
# Required
BETTER_AUTH_SECRET=your-secret-key-min-32-characters-long
BETTER_AUTH_URL=http://localhost:3001
POSTGRES_HOST=localhost
POSTGRES_PORT=5432
POSTGRES_USER=postgres
POSTGRES_PASSWORD=postgres
POSTGRES_DB=fullstack_mono

# Optional - for Redis session caching
REDIS_HOST=localhost
REDIS_PORT=6379
```

### 2. Database Migration

Generate and run migrations for auth tables:

```bash
cd packages/db
bun run db:generate
bun run db:migrate
```

### 3. Start Development Servers

```bash
# Terminal 1 - API
turbo dev --filter=api

# Terminal 2 - Web
turbo dev --filter=web
```

## Usage

### Backend (Elysia API)

Auth endpoints are automatically mounted at `/api/auth/*`:

- `POST /api/auth/sign-up` - Register new user
- `POST /api/auth/sign-in/email` - Login with email/password
- `POST /api/auth/sign-out` - Logout
- `GET /api/auth/session` - Get current session

#### Protected Routes

```typescript
import { authMiddleware } from "./lib/auth-middleware";

app
  .use(authMiddleware)
  .get(
    "/api/v1/protected",
    ({ user, session }) => {
      return {
        message: "Hello " + user?.name,
        userId: user?.id,
      };
    },
    { auth: true } // Enable auth guard
  );
```

### Frontend (Next.js)

```typescript
"use client";

import { signIn, signUp, signOut, useSession } from "@/lib/auth";

export function AuthExample() {
  const { data: session, isPending } = useSession();

  const handleSignUp = async () => {
    await signUp.email({
      email: "user@example.com",
      password: "securepassword",
      name: "John Doe",
    });
  };

  const handleSignIn = async () => {
    await signIn.email({
      email: "user@example.com",
      password: "securepassword",
    });
  };

  if (isPending) return <div>Loading...</div>;

  if (session) {
    return (
      <div>
        <p>Welcome, {session.user.name}!</p>
        <button onClick={() => signOut()}>Sign Out</button>
      </div>
    );
  }

  return (
    <div>
      <button onClick={handleSignUp}>Sign Up</button>
      <button onClick={handleSignIn}>Sign In</button>
    </div>
  );
}
```

## API Endpoints

All auth endpoints are available at `http://localhost:3001/api/auth/*`:

### Sign Up
```bash
curl -X POST http://localhost:3001/api/auth/sign-up/email \
  -H "Content-Type: application/json" \
  -d '{
    "email": "user@example.com",
    "password": "password123",
    "name": "John Doe"
  }'
```

### Sign In
```bash
curl -X POST http://localhost:3001/api/auth/sign-in/email \
  -H "Content-Type: application/json" \
  -d '{
    "email": "user@example.com",
    "password": "password123"
  }'
```

### Get Session
```bash
curl http://localhost:3001/api/auth/session \
  -H "Cookie: better-auth.session_token=YOUR_TOKEN"
```

## Database Schema

Auth tables are defined in `packages/db/drizzle/schema.ts`:

- `user` - User accounts
- `session` - Active sessions
- `account` - OAuth provider accounts
- `verification` - Email verification tokens

## Architecture

```
packages/auth/
├── src/
│   ├── server.ts                  # Better Auth instance (backend)
│   ├── client.ts                  # Auth client config (frontend)
│   ├── schema.ts                  # Drizzle schema definitions
│   ├── redis-session-storage.ts   # Redis caching for sessions
│   └── index.ts                   # Public exports
└── README.md
```

## Redis Session Caching

Sessions are automatically cached in Redis для улучшения производительности:

- **Кеширование при входе/регистрации** - Сессии сохраняются в Redis
- **TTL: 7 дней** - Автоматическая очистка старых сессий
- **Быстрая валидация** - Проверка сессий через Redis вместо БД
- **Автоочистка при выходе** - Сессии удаляются из Redis при logout

### Redis Keys Pattern

```
better-auth:session:{token} → JSON session data
```

### Manual Redis Operations

```typescript
import { redisSessionStorage } from "@workspace/auth";

// Get session from cache
const session = await redisSessionStorage.get(token);

// Manually set session
await redisSessionStorage.set(token, sessionData);

// Delete session
await redisSessionStorage.delete(token);

// Update TTL
await redisSessionStorage.touch(token);

// Clear all sessions (use with caution!)
await redisSessionStorage.clear();
```

## Extending

### Add OAuth Providers

```typescript
// packages/auth/src/server.ts
export const auth = betterAuth({
  // ... existing config
  socialProviders: {
    github: {
      clientId: process.env.GITHUB_CLIENT_ID!,
      clientSecret: process.env.GITHUB_CLIENT_SECRET!,
    },
  },
});
```

### Add 2FA

Better Auth supports 2FA through plugins. See official docs for setup.
