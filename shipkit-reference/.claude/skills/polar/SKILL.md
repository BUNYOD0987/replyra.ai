---
name: polar
description: "Polar.sh API: creating products, checkout, webhooks, subscriptions for app monetization"
---

# Polar.sh — Monetization

**API:** https://api.polar.sh
**Auth header:** `Authorization: Bearer YOUR_POLAR_ACCESS_TOKEN`
**Dashboard:** https://polar.sh (production) or https://sandbox.polar.sh (testing)

**Required env vars:**
```
POLAR_ACCESS_TOKEN=your-access-token
POLAR_WEBHOOK_SECRET=your-webhook-secret
POLAR_ORGANIZATION_ID=your-org-id
POLAR_PRODUCT_ID_FREE=your-free-product-id
POLAR_PRODUCT_ID_PRO_MONTHLY=your-monthly-product-id
POLAR_PRODUCT_ID_PRO_ANNUAL=your-annual-product-id
```

## Create a product

```bash
curl -s -X POST "https://api.polar.sh/v1/products/" \
  -H "Authorization: Bearer YOUR_POLAR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "YourApp Pro",
    "description": "Unlimited access to all features",
    "prices": [
      {
        "type": "recurring",
        "amount": 1900,
        "currency": "usd",
        "recurring_interval": "month"
      },
      {
        "type": "recurring",
        "amount": 14400,
        "currency": "usd",
        "recurring_interval": "year"
      }
    ]
  }'
```

## Create a checkout session

```bash
curl -s -X POST "https://api.polar.sh/v1/checkouts/" \
  -H "Authorization: Bearer YOUR_POLAR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "product_id": "YOUR_PRODUCT_ID",
    "success_url": "https://yourapp.com/dashboard?upgraded=true",
    "metadata": {
      "userId": "user-123"
    }
  }'
```

## List products

```bash
curl -s -H "Authorization: Bearer YOUR_POLAR_ACCESS_TOKEN" \
  "https://api.polar.sh/v1/products/"
```

## List subscriptions

```bash
# Active subscriptions
curl -s -H "Authorization: Bearer YOUR_POLAR_ACCESS_TOKEN" \
  "https://api.polar.sh/v1/subscriptions/?active=true"
```

## Check metrics

```bash
curl -s -H "Authorization: Bearer YOUR_POLAR_ACCESS_TOKEN" \
  "https://api.polar.sh/v1/metrics/?start_date=2026-01-01&end_date=2026-12-31&interval=month"
```

## Webhook setup

1. In Polar dashboard → Settings → Webhooks → Add endpoint
2. URL: `https://yourapp.com/api/v1/webhooks/polar`
3. Events to subscribe:
   - `subscription.created`
   - `subscription.updated`
   - `subscription.canceled`
4. Copy the webhook secret to `POLAR_WEBHOOK_SECRET` env var

## Freemium architecture

Each app built with this boilerplate uses:

1. **Free tier** — limited usage (N requests/day, tracked in Redis)
2. **Pro tier** — $9-19/month via Polar checkout (monthly + annual options)
3. Usage limits stored in Redis: `usage:{userId}:daily` with 24h TTL
4. On limit exceeded → return `{ error: 'upgrade_required', upgradeUrl: '/pricing' }`

The checkout controller is at `apps/api/src/modules/v1/checkout/controller.ts`.
The subscriptions table is in `packages/db/drizzle/schema.ts`.

## Integration checklist

- [ ] Products created in Polar dashboard (Free + Pro monthly + Pro annual)
- [ ] Product IDs added to `.env`
- [ ] Webhook URL registered in Polar dashboard
- [ ] Webhook secret added to `.env`
- [ ] DB migration run for `subscriptions` table (`bun run db:push`)
- [ ] Test checkout flow in sandbox mode
- [ ] Test webhook delivery (Polar provides test webhook button)
- [ ] Verify subscription status API returns correct data
