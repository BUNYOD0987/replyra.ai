---
name: dev-workflow
description: "Development workflow: create a new app from boilerplate, configure, build"
---

# Dev Workflow — Creating a New App

## Step 1: Copy the boilerplate

```bash
APP_NAME="my-app"
cp -r ~/apps/_boilerplate ~/apps/$APP_NAME
cd ~/apps/$APP_NAME
rm -rf .git
git init
git add -A
git commit -m "feat: initial setup from boilerplate"
```

## Step 2: Create database

```bash
# Replace YOUR_DB_USER and YOUR_DB_PASSWORD with your credentials
psql "postgresql://YOUR_DB_USER:YOUR_DB_PASSWORD@localhost:5432/postgres" \
  -c "CREATE DATABASE app_${APP_NAME//-/_};"
```

## Step 3: Configure .env

Create `.env` in the project root:

```env
# App URLs
NEXT_PUBLIC_APP_URL=http://localhost:3000
NEXT_PUBLIC_API_URL=http://localhost:3001/api

# PostgreSQL
POSTGRES_HOST=localhost
POSTGRES_PORT=5432
POSTGRES_USER=YOUR_DB_USER
POSTGRES_PASSWORD=YOUR_DB_PASSWORD
POSTGRES_DB=app_your_app_name

# Redis
REDIS_HOST=localhost
REDIS_PORT=6379

# Better Auth
BETTER_AUTH_SECRET=<run: openssl rand -base64 32>
BETTER_AUTH_URL=http://localhost:3001

# Polar.sh (optional — for payments)
POLAR_ACCESS_TOKEN=
POLAR_WEBHOOK_SECRET=
POLAR_ORGANIZATION_ID=
POLAR_PRODUCT_ID_FREE=
POLAR_PRODUCT_ID_PRO_MONTHLY=
POLAR_PRODUCT_ID_PRO_ANNUAL=
```

Copy to subdirectories:
```bash
cp .env apps/api/.env
cp .env packages/db/.env
cp .env packages/auth/.env
```

## Step 4: Adapt to your app

1. **DB Schema**: `packages/db/drizzle/schema.ts` — add your tables
2. **API**: `apps/api/src/modules/v1/` — add controllers for your entities
3. **UI**: `apps/web/app/[locale]/` — add pages for your app
4. **Landing**: `apps/web/components/landing/` — customize hero, features, FAQ
5. **i18n**: `apps/web/messages/` — update translations (en.json required)
6. **Branding**: Update `YourApp` placeholders throughout

## Step 5: Build

```bash
export PATH=$HOME/.bun/bin:$PATH
cd ~/apps/$APP_NAME
bun install
cd packages/db && bun run db:push && cd ../..
bun run build
```

## Step 6: Freemium limits (pattern)

In your API, add usage tracking with Redis:

```typescript
// Check usage limit for free users
const isPro = await checkSubscriptionStatus(userId);
if (!isPro) {
  const usage = await cache.get(`usage:${userId}:daily`);
  const FREE_LIMIT = 10; // requests per day
  if (parseInt(usage || '0') >= FREE_LIMIT) {
    return { error: 'upgrade_required', upgradeUrl: '/pricing' };
  }
  await cache.incr(`usage:${userId}:daily`);
  await cache.expire(`usage:${userId}:daily`, 86400); // 24h TTL
}
```

## Step 7: Add to Polar.sh

1. Create products in https://polar.sh (Free tier + Pro monthly/annual)
2. Copy product IDs to `.env`
3. Register webhook URL: `https://yourapp.com/api/v1/webhooks/polar`
4. Events: `subscription.created`, `subscription.updated`, `subscription.canceled`

## Git commit conventions

- `feat:` — new feature
- `fix:` — bug fix
- `ui:` — UI/styling changes
- `seo:` — SEO improvements
- `chore:` — maintenance

## Port allocation

Keep track of your app ports to avoid conflicts:

| App | Web port | API port |
|-----|----------|----------|
| app1 | 4001 | 4002 |
| app2 | 4003 | 4004 |
| app3 | 4005 | 4006 |

Increment by 2 for each new app.
