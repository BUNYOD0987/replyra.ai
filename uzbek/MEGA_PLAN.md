# MEGA-REJA: DAVR Voice — O'zbekiston uchun AI ovozli agentlar (zowy.ai dan yaxshiroq)

> **MVP muddati:** ~5 hafta (birinchi mijozlarga tayyor)
> **To'liq production:** +4–6 hafta
> **Tillar:** UZ (lotin) / RU / EN
> **Runtime:** Bun (Node emas)
> **Maqsad:** sayt + platforma, **zowy.ai dan funksionalroq va tezroq**, UZ bozoriga moslangan.

---

## 1. Kontekst — nega va nima uchun yutamiz

**zowy.ai zaif tomonlari (ochiq tahlizdan):**
- React SPA → sekin birinchi render, kontent JS ichida, zaif SEO.
- i18n: o'zbek ko'pincha avtomatik tarjima, first-class emas.
- To'lovlar UZ ga mos emas (Click/Payme/Uzcard/Humo).
- Hosting UZ dan tashqarida → **ZRU-547** qonunini buzish xavfi (O'zR fuqarolarining shaxsiy ma'lumotlari lokalizatsiyasi).
- O'zbek nutqi (STT/TTS) — bozorning zaif nuqtasi.

**Bizning 7 ustunligimiz (100% yaxshiroq):**
1. **Bun + Elysia + Astro (SSG)** — tezlik, SEO top, LCP < 1.5s. Elysia Node-freymvorklaridan tezroq; Eden Treaty = boilerplatesiz tip-xavfsiz API.
2. **Mahalliy i18n** uz/ru/en — o'zbek tili first-class (ona tilisi tekshiruvi).
3. **Mahalliy to'lovlar**: Click, Payme, Uzcard, Humo + Stripe (en).
4. **ZRU-547 ready**: UZ da hosting imkoniyati + shaxsiy ma'lumotlar shifrlash → B2B uchun killer.
5. **O'zbek ovozi**: mahalliy STT/TTS — kam uchraydi.
6. **Telegram-first**: Telegram = O'zR dagi №1 messenger.
7. **Zamonaviy UX**: drag-n-drop IVR, real-time dashboard, analitika, playground.

---

## 2. Arxitektura

```
                ┌───────────────────────────────────────────┐
                │                   MIJOZ                    │
   ┌────────────┴────────────┐              ┌─────────────────┴─┐
   │ Astro SSG (landing)     │              │ Vite + React (ka) │
   │ SEO, statika, CDN       │              │ SPA, Eden Treaty  │
   └────────────┬────────────┘              └─────────────────┬─┘
                │           HTTPS / Eden Treaty                │
                └──────────────────────┬──────────────────────┘
                                       ▼
                      ┌────────────────────────────┐
                      │   Elysia API (Bun)          │
                      │   routes · plugins · svc    │
                      └───┬──────────┬──────────┬───┘
                          │          │          │
              ┌───────────▼──┐ ┌─────▼─────┐ ┌──▼──────────┐
              │ PostgreSQL   │ │ Redis     │ │ Voice (Vapi)│
              │ + Drizzle    │ │ sessiyalar│ │ STT/TTS/LLM │
              │              │ │ navbatlar │ │             │
              └──────────────┘ └───────────┘ └──┬──────────┘
                                                 │
                                  ┌──────────────┴──────────────┐
                                  │ Telephony (SIP +998)        │
                                  │ CRM (amoCRM/Bitriks/1S/TG)  │
                                  │ To'lovlar (Click/Payme)     │
                                  └─────────────────────────────┘
```

**3 ilova (Bun workspaces monorepo):**
- `apps/api` — Elysia backend.
- `apps/dashboard` — Vite + React SPA (kabinet).
- `apps/landing` — Astro SSG (marketing + SEO).

**Front↔api aloqa:** Eden Treaty — tip-xavfsiz RPC-chaqiruvlar, tiplar Elysia- marshrutlardan avtomatik generatsiya qilinadi.

---

## 3. Texnologik stack

| Qatlam | Texnologiya | Nega |
|------|-----------|--------|
| Runtime | **Bun** | tez, native TS, ichki bundler/test/SQLite |
| Backend | **ElysiaJS** | tezlik, type-safe schema'lar, plaginlar, middleware |
| API client | **Eden Treaty** | end-to-end tip-xavfsizlik |
| Frontend (kabinet) | **React 18 + Vite** | tez, HMR, ulkan ekotizim |
| Frontend (landing) | **Astro** (SSG) | SEO, statika, island-komponentlar |
| UI | **Tailwind CSS + shadcn/ui** + Framer Motion | tez, shablon emas |
| IVR | **React Flow** | drag-n-drop graf'lar |
| i18n | **i18next + react-i18next** | uz/ru/en |
| DB | **PostgreSQL + Drizzle ORM** | tiplar, migratsiya, UZ da self-host |
| Auth | **Lucia Auth** (Elysia session) yoki JWT | soddalik, nazorat |
| Kesh/navbat | **Redis (ioredis)** / Upstash | rate limit, jobs, sessiyalar |
| Voice engine | **Vapi** yoki **Retell AI** (MVP) | 3–4 haftani tejaydi |
| STT/TTS | Vapi/Retell + o'zb. modellar (Piper/Whisper/ElevenLabs) | o'zbek nutqi |
| LLM | AI SDK / Vercel AI Gateway → Claude/GPT | fallback, observability |
| To'lovlar | **Click, Payme, Uzcard/Humo** + Stripe (en) | mahalliy + global |
| CRM | amoCRM, Bitriks24, 1S, HubSpot, Telegram | O'zR bozori |
| Real-time | WebSocket (Elysia `@/ws`) | qo'ng'iroqlarning live-holati |
| Monitoring | Sentry + Better Stack | xatolar, perf |
| Hosting | **Fly.io / Railway / VPS** (Bun) → UZ-server (ZRU-547) | trivial self-host |

---

## 4. Loyiha tuzilmasi

```
davr-voice/                       # Bun workspaces monorepo
├── apps/
│   ├── api/                      # Elysia backend
│   │   ├── src/
│   │   │   ├── routes/
│   │   │   │   ├── auth.ts       # login/register/logout/session
│   │   │   │   ├── billing.ts    # rejalar, daqiqalar, invoyslar
│   │   │   │   ├── agents.ts     # agentlar CRUD
│   │   │   │   ├── ivr.ts        # IVR ssenariylari CRUD
│   │   │   │   ├── calls.ts      # tarix, yozuvlar, xulosa
│   │   │   │   ├── webhooks.ts   # Vapi/Click/Payme/CRM hodisalari
│   │   │   │   ├── integrations.ts
│   │   │   │   └── analytics.ts
│   │   │   ├── plugins/
│   │   │   │   ├── auth.ts       # session guard
│   │   │   │   ├── rateLimit.ts
│   │   │   │   ├── cors.ts
│   │   │   │   └── i18n.ts
│   │   │   ├── services/
│   │   │   │   ├── vapi.ts       # voice engine
│   │   │   │   ├── click.ts      # to'lovlar
│   │   │   │   ├── payme.ts
│   │   │   │   ├── amocrm.ts
│   │   │   │   ├── telegram.ts
│   │   │   │   └── stt-tts.ts    # o'zb. nutq
│   │   │   ├── db/               # drizzle client
│   │   │   └── index.ts          # app.listen
│   │   └── package.json
│   ├── dashboard/                # Vite + React (kabinet)
│   │   ├── src/
│   │   │   ├── pages/
│   │   │   │   ├── Dashboard.tsx
│   │   │   │   ├── Agents.tsx
│   │   │   │   ├── IvrBuilder.tsx
│   │   │   │   ├── Calls.tsx
│   │   │   │   ├── Billing.tsx
│   │   │   │   ├── Integrations.tsx
│   │   │   │   └── Settings.tsx
│   │   │   ├── components/
│   │   │   │   ├── ui/           # shadcn
│   │   │   │   └── ivr-builder/  # React Flow
│   │   │   ├── lib/eden.ts       # Eden Treaty client
│   │   │   └── i18n/             # uz/ru/en
│   │   └── package.json
│   └── landing/                  # Astro SSG (marketing + SEO)
│       └── src/pages/
├── packages/
│   ├── db/                       # Drizzle schema + migratsiyalar
│   │   ├── schema/
│   │   │   ├── users.ts
│   │   │   ├── workspaces.ts
│   │   │   ├── agents.ts
│   │   │   ├── ivr_flows.ts
│   │   │   ├── calls.ts
│   │   │   ├── subscriptions.ts
│   │   │   └── integrations.ts
│   │   └── migrations/
│   └── shared/                   # umumiy tiplar api↔front
├── i18n/                         # uz.json, ru.json, en.json
├── public/
├── docs/
├── package.json                  # workspaces
└── bunfig.toml
```

---

## 5. Ma'lumotlar modeli (asosiy jadvallar)

```sql
users(id, email, phone, name, role, locale, created_at)
workspaces(id, name, owner_id, plan, minutes_balance, created_at)
workspace_members(workspace_id, user_id, role)        -- owner/admin/agent/viewer
agents(id, workspace_id, name, language, voice_id,
       system_prompt, temperature, tools_json, created_at)
ivr_flows(id, workspace_id, agent_id, nodes_json, edges_json, version)
calls(id, workspace_id, agent_id, direction, phone,
      status, duration, recording_url, transcript, summary_json,
      sentiment, started_at)
subscriptions(id, workspace_id, plan, status, minutes_quota, period_end)
payments(id, subscription_id, provider, amount, currency, status, external_id)
integrations(id, workspace_id, type, credentials_encrypted, config_json)
audit_logs(id, workspace_id, actor_id, action, payload, created_at)
```

**Xavfsizlik:** parollar argon2, `credentials_encrypted` (AES-256-GCM), qo'ng'iroq yozuvlari maxsus storage'da signed URL bilan, RLS-mantiq service qatlamida (workspace izolyatsiyasi).

---

## 6. API-mashrutlar (Elysia)

```
POST   /auth/register            POST   /auth/login
POST   /auth/logout              GET    /auth/session
GET    /workspaces               POST   /workspaces
GET    /agents                   POST   /agents
PUT    /agents/:id               DELETE /agents/:id
POST   /agents/:id/test          (playground: matn/ovoz)
GET    /ivr                      POST   /ivr
PUT    /ivr/:id                  GET    /ivr/:id
GET    /calls                    GET    /calls/:id
GET    /calls/:id/recording
GET    /analytics/overview
GET    /billing/plans            POST   /billing/subscribe
POST   /billing/click/callback   POST   /billing/payme/callback
GET    /integrations             POST   /integrations/:type
POST   /webhooks/vapi            POST   /webhooks/amocrm
WS     /realtime                 (qo'ng'iroqlar live-holati)
```

---

## 7. Haftalar bo'yicha reja (batafsil)

### 1-hafta — Foundation + Marketing-sayt
**Vazifalar:**
- `bun init`, workspaces monorepo (apps/api, apps/dashboard, apps/landing).
- Elysia: bazaviy server, CORS, error handler, env config.
- Vite + React: kabinet shell'i, routing (TanStack Router), shadcn/ui setup.
- Astro: landing (hero, imkoniyatlar, tariflar, keys-lar, FAQ, CTA), SSG build.
- Tailwind + dizayn-tizimi (tokenlar, tipografika, palitra, qorong'i mavzu).
- i18next uz/ru/en — **o'zbek tili ona tilisi tekshiruvi** (avtomatik tarjima emas).
- Drizzle + Postgres: ulanish, birinchi migratsiyalar (users, workspaces).
- SEO: sitemap, robots, OG-rasmlar, favicon, hreflang.
- Deploy: Elysia → Fly.io/VPS; Astro-statika → CDN.

**Natija:** landing 3 tilda online, SEO top, bazaviy API jonli.

### 2-hafta — Auth + Billing + Kabinet
**Vazifalar:**
- Lucia Auth: register/login/logout, sessiyalar, email/telefon/Google, magic link, 2FA.
- Multi-tenant: workspace izolyatsiyasi, rollar (owner/admin/agent/viewer), takliflar.
- Billing: tariflar, daqiqalar, kvotalar. Endpointlar + **Click + Payme** (UZ), Stripe (en) integratsiyasi.
- Dashboard layout: sidebar, nav, badge'lar, locale/mavzu almashtirgich.
- Sahifalar: dashboard, billing, jamoa, sozlamalar.
- Eden Treaty front↔api ulash.

**Natija:** foydalanuvchi ro'yxatdan o'tadi, Click/Payme orqali to'laydi, kabinetni ko'radi.

### 3-hafta — AI-agentlar konstruktori + IVR
**Vazifalar:**
- Agentlar CRUD: ism, til, ovoz, system-prompt, temperatura, vositalar.
- **Drag-n-drop IVR konstruktor** (React Flow): tugunlar — salomlashish, menyu (DTMF/ovoz), shart, operatorga o'tkazish, API-chaqiruv, ma'lumot yig'ish, yakunlash.
- Playground: agentni matn va ovoz bilan browserda sinash (Vapi test endpoint orqali).
- Ssenariylarni versiyalash, qoralamalar.

**Natija:** foydalanuvchi agent + IVR-ssenariy yaratadi, qo'ng'iroqsiz sinaydi.

### 4-hafta — Voice pipeline + Telephony
**Vazifalar:**
- **Vapi/Retell** integratsiyasi: agent konfigidan assistant yaratish, raqam bog'lash.
- **+998** raqamlarni ulash (mahalliy SIP-provayder).
- Kiruvchi/chiquvchi qo'ng'iroqlar.
- **O'zbek ovozi**: tanlov/qo'shimcha o'rgatilgan TTS, o'zb. nutq uchun STT.
- Qo'ng'iroq yozuvi → maxsus storage (signed URL).
- Transkripsiya + LLM-xulosa (Claude/GPT AI Gateway orqali).
- Vapi webhook'lari → qo'ng'iroq, metrika, xulosani DB ga saqlash.
- WS `/realtime` — dashboard'da qo'ng'iroqning live-holati.

**Natija:** o'zb./rus./ingl. da end-to-end qo'ng'iroq, yozuv, transkript, xulosa kabinetda.

### 5-hafta — Integratsiyalar + Analitika + Xavfsizlik + Reliz
**Vazifalar:**
- Integratsiyalar: **Telegram-bot** (qabul/javob), amoCRM, Bitriks24 (webhook/API).
- Analitika: qo'ng'iroqlar tarixi, konversiya, sentiment, o'rtacha davomiyligi, yuklanish, grafiklar.
- **Xavfsizlik:** rate limiting, audit-loglar, yozuvlar va kreditlarni shifrlash (AES-256-GCM), 2FA, CSP/HSTS, signed URL, webhook- imzolarni tekshirish (Click/Payme).
- **ZRU-547 aware:** shaxsiy ma'lumotlarni lokalizatsiya hujjati, UZ-serverga migratsiya rejasi, shaxsiy ma'lumotlarni qayta ishlash roziligi.
- QA: e2e (Playwright), perf (Lighthouse > 90), i18n-testlar, ovoz uchun yuklamali test.
- Production-deploy, domen, SSL, monitoring (Sentry), DB backup.
- Demo-video, hujjatlar, birinchi mijoz uchun onboarding.

**Natija:** MVP production'da, birinchi to'lovchi mijozlarga tayyor.

---

## 8. Zowy ustidan funksional ustunlik cheek-listi

- [x] SSR/SSG (Astro) → tezroq, SEO yaxshiroq
- [x] Mahalliy uz/ru/en i18n
- [x] Click/Payme/Uzcard/Humo to'lovlar
- [x] O'zbek ovozi (STT/TTS)
- [x] Telegram-bot + integratsiyalar
- [x] Vizual IVR konstruktor (React Flow)
- [x] Agentni sinash uchun Playground
- [x] Real-time analitika + sentiment
- [x] Multi-tenant + rollar
- [x] ZRU-547 ready (UZ-hosting imkoniyati)
- [x] Avto-chaqiruv (bazani ommaviy terim)
- [x] Yozuv + transkript + LLM-xulosa
- [x] WS qo'ng'iroqlar live-holati
- [ ] Dilerlarga White-label (post-MVP)
- [ ] Agentlar uchun mobil ilova (post-MVP)

---

## 9. Samimiy cheklovlar (5 haftaga SIG'MAYDIGAN narsalar)

⚠️ **5 hafta = MVP, birinchi mijozlarga tayyor, lekin zowy ning barcha imkoniyatlari bilan to'liq parity emas.**
- O'z SIP-bridge (Vapi/Retell o'rniga) → +4–6 hafta. Tayyor engine olamiz.
- To'liq CRM to'plami (1S, HubSpot) → post-MVP.
- Mobil ilova → post-MVP.
- ZRU-547 to'liq compliance (UZ-server, sertifikatsiya) → post-MVP, yurist.
- Maxsus o'rgatilgan o'zb. TTS → +2–3 hafta; MVP = eng yaxshi tayyor modellar.

**"Bir oyda 100% yaxshiroq"** = UX/tezlik/i18n/lokalizatsiya/xavfsizlik bo'yicha real. Imkoniyatlar chuqurligi bo'yicha — MVP, keyin masshtablaymiz.

---

## 10. Xavflar va yumshatish

| Xavf | Yumshatish |
|------|-----------|
| 5 haftaga sig'maslik | Qattiq scope MVP; tayyor voice engine (Vapi/Retell) |
| O'zb. ovoz sifati past | MVP — eng yaxshi tayyor modellar; post-MVP qo'shimcha o'rgatish |
| Click/Payme uzoq ulanadi | 1-haftada merchant-akkauntlarni ishga tushirish |
| ZRU-547 compliance | Yurist parallel; MVP Fly.io da, UZ ga migratsiya post-MVP |
| Telephony UZ | 1-haftada SIP-provayderni ulash |
| Eden/tiplar dev'ni buzadi | Marshrutlarda kontrakt-testlar |
| Vapi limitlar/to'xtash | Retell ga fallback; retry + navbat |

---

## 11. Deploy va ops

- **API (Elysia):** Docker-obraz Bun → Fly.io / Railway / VPS. Healthcheck, autoscale.
- **Dashboard (Vite):** statika → CDN (Vercel/Cloudflare Pages).
- **Landing (Astro):** statika → CDN.
- **Postgres:** managed (Neon/Supabase) MVP → post-MVP UZ da self-host.
- **Redis:** Upstash (serverless) → post-MVP self-host.
- **Backup'lar:** har kuni + PITR.
- **CI/CD:** GitHub Actions → build/test/deploy. Preview-muhitlar.
- **Monitoring:** Sentry (xatolar), Better Stack (uptime), loglar (Loki/Logtail).

---

## 12. Muvaffaqiyat metrikalari

- Lighthouse: Performance > 90, SEO = 100.
- LCP < 1.5s, INP < 200ms.
- Ishlaydigan qo'ng'iroq end-to-end (uz/ru/en) yozuv + xulosa bilan.
- API p95 < 200ms (voice webhook'lardan tashqari).
- ≥ 1 to'lovchi pilot mijoz bir oyda.
- Testlar: auth, billing, agent yaratish, qo'ng'iroq bo'yicha e2e.

---

## 13. Standart qarorlar (javob bermasangiz — shulardan start olaman)

| Parametr | Standart qiymat |
|----------|----------------------|
| Landing | Astro SSG (A varianti) |
| Kabinet | React + Vite |
| Voice engine | Vapi |
| Auth | Lucia |
| MVP hosting | Fly.io / VPS |
| UZ hosting (ZRU-547) | post-MVP |
| O'zb. ovoz | tayyor modellar, post-MVP qo'shimcha o'rgatish |

---

## 14. Sendan nima kerak (start blokerlari)

1. **zowy kabinet** — kirgandan keyin skrin/video (aks holda klon analogiya bo'yicha).
2. Voice engine: Vapi/Retell ok?
3. SIP/+998 raqamlar bormi? Provayder?
4. Merchant Click/Payme bormi?
5. Jamoa: yolg'iz / 2–3 kishi?
6. Hosting: hozir Fly.io/VPS, keyin UZ ok?
7. Brend: ism, domen, ranglar, logo?
8. O'zb. ovoz: MVP da tayyor modellar ok?

**Javob ber — 1-haftani start olaman.**
