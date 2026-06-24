# MEGA-REJA: O'zbekiston bozori uchun AI ovozli agentlar platformasi (zowy.ai dan yaxshiroq)

> Kod nomi: **DAVR Voice** (ishchi)
> Muddat: **~5 hafta** (MVP, savdoga tayyor) → keyin to'liq production gacha 4–6 hafta
> Tillar: **UZ (lotin) / RU / EN**
> Maqsad: sayt + platforma **zowy.ai dan funksionalroq va tezroq**, UZ bozoriga moslangan.

---

## 0. Kontekst va nima uchun bu ishlaydi

**zowy.ai muammosi:**
- React SPA → zaif SEO, sekin birinchi render, kontent JS ichida.
- i18n: uz ko'pincha avtomatik tarjima, mahalliy emas.
- To'lovlar UZ ga moslanmagan (Click/Payme/Uzcard/Humo).
- Hosting UZ dan tashqarida → **ZRU-547** qonunini buzish xavfi (O'zR fuqarolarining shaxsiy ma'lumotlari lokalizatsiyasi).
- O'zbek nutqi (STT/TTS) — bozorning zaif nuqtasi.

**Bizning ustunligimiz (100% yaxshiroq):**
1. **Bun + Elysia + Astro (SSG)** → bir zumda yuklanish, SEO top, LCP < 1s. Elysia Node-freymvorklaridan tezroq; Eden Treaty = boilerplatesiz tip-xavfsiz API. Ularning SPA sini tezlik va DX bo'yicha ortda qoldiramiz.
2. **Mahalliy i18n** uz/ru/en — o'zbek tili first-class.
3. **Mahalliy to'lovlar**: Click, Payme, Uzcard, Humo.
4. **ZRU-547 ga moslik**: UZ da hosting imkoniyati (Datacenter UZ / Uzcloud) + shaxsiy ma'lumotlar shifrlash → B2B uchun killer-afzallik.
5. **O'zbek ovozi**: mahalliy STT/TTS (qo'shimcha o'rgatilgan modellar) — bozorda kam uchraydi.
6. **Telegram-first** integratsiyalar (Telegram = O'zR dagi №1 messenger).
7. **Zamonaviy UX**: drag-n-drop IVR konstruktor, real-time dashboard, analitika.

---

## 1. Texnologik stack

| Qatlam | Texnologiya | Nega |
|------|-----------|--------|
| Runtime | **Bun** | tez, native TS, ichki bundler/test/SQLite |
| Backend | **ElysiaJS** (Bun da) | tezlik, type-safe schema'lar, plaginlar, middleware |
| API client | **Eden Treaty** | end-to-end tip-xavfsiz chaqiruvlar (REST boilerplate yo'q) |
| Frontend | **React + Vite** (SPA) Bun da | tez, oddiy, HMR |
| UI | **Tailwind CSS + shadcn/ui** + Framer Motion | tez, chiroyli, shablon emas |
| i18n | **i18next + react-i18next** | uz/ru/en |
| SEO (landing) | **Astro** (SSG) Elysia yonida, statik sahifalarni beradi | SPA-kabinet + SEO-landing bir vaqtda |
| DB + Auth | **PostgreSQL + Drizzle ORM** (migratsiya, tiplar) + Lucia Auth (yoki Elysia session) | type-safe, UZ da self-host mumkin |
| Navbat/kesh | **Redis (ioredis)** / Upstash | rate limit, jobs, sessiyalar |
| Voice engine | **Vapi** yoki **Retell AI** (MVP) → keyin o'z pipeline | 3–4 haftani tejaydi |
| STT/TTS | Vapi/Retell built-in + o'zb. modellar (Piper/ElevenLabs/Whisper) | o'zbek nutqi |
| LLM | AI SDK / Vercel AI Gateway → Claude/GPT | fallback, observability |
| To'lovlar | **Click, Payme, Uzcard/Humo** + Stripe (en) | mahalliy + global |
| CRM | amoCRM, Bitriks24, 1S, HubSpot, Telegram | O'zR bozori |
| Monitoring | Sentry + Better Stack | xatolar, perf |
| Hosting | **Fly.io / Railway / VPS** (bitta Bun-protsess) → ZRU-547 uchun UZ-server | Elysia trivial self-host, Node kerak emas |

---

## 2. 5 haftaga realistik scope (MVP)

### 1-hafta — Foundation + Marketing-sayt
- **Bun + Elysia** (API), **Vite + React** (kabinet), **Astro** (landing SSG) init. Monorepo.
- Tailwind, shadcn/ui, i18next (uz/ru/en), Eden Treaty ulash.
- Dizayn-tizimi: tokenlar, tipografika, palitra, qorong'i mavzu.
- **Landing** (Astro SSG): hero, imkoniyatlar, tariflar, keys-lar, FAQ, CTA → bir zumda + SEO.
- Lokalizatsiya uz/ru/en (avtomatik tarjima emas — o'zbek tili ona tilisi tekshiruvi).
- PostgreSQL + Drizzle: schema, migratsiyalar.
- Analitika, sitemap, robots, OG-rasmlar, favicon.
- Deploy: Elysia Fly.io/VPS da, Astro-statika CDN/Vercel da.

### 2-hafta — Auth + Billing + Kabinet
- **Lucia Auth** (yoki Elysia session/JWT): email/telefon/Google, magic link, 2FA.
- Multi-tenant: workspace, rollar (owner/admin/agent/viewer).
- Billing: obunalar, daqiqalar, kvotalar. Elysia endpointlar + **Click + Payme** (UZ), Stripe (en).
- Kabinet layout (React/Vite): sidebar, navigatsiya, badge'lar, locale-almashtirgich.
- Sahifalar: dashboard, billing, jamoa, sozlamalar. Eden Treaty → API.

### 3-hafta — AI-agentlar konstruktori + IVR
- Agentlar CRUD: ism, ovoz, til, system-prompt, temperatura, vositalar.
- **Drag-n-drop IVR konstruktor** (React Flow): tugunlar (salomlashish, menyu, shart, operatorga o'tkazish, API-chaqiruv, ma'lumot yig'ish).
- Playground: agentni matn/ovoz bilan browserda sinash.
- Ssenariylarni versiyalash.

### 4-hafta — Voice pipeline + Telephony
- **Vapi/Retell** integratsiyasi: assistant yaratish, raqam bog'lash.
- +998 raqamlarni sotib/ulash (mahalliy SIP-provayder).
- Kiruvchi/chiquvchi qo'ng'iroqlar.
- **O'zbek ovozi**: tanlov/qo'shimcha o'rgatilgan TTS-modeli, o'zb. nutq uchun STT.
- Qo'ng'iroq yozuvi + transkripsiya + LLM-xulosa.
- Webhook'lar: qo'ng'iroq hodisalari → DB + analitika.

### 5-hafta — Integratsiyalar + Analitika + Xavfsizlik + Reliz
- Integratsiyalar: **Telegram-bot**, amoCRM, Bitriks24 (webhook/API).
- Dashboard: qo'ng'iroqlar tarixi, konversiya, sentiment, o'rtacha davomiyligi, yuklanish.
- **Xavfsizlik**: RLS, rate limiting, audit-loglar, yozuvlarni shifrlash, 2FA, CSP/HSTS.
- **ZRU-547 aware**: shaxsiy ma'lumotlarni lokalizatsiya hujjati, UZ-hosting imkoniyati.
- QA: e2e (Playwright), perf (Lighthouse > 90), i18n-testlar.
- Production-deploy, domen, SSL, monitoring.
- Demo-video, hujjatlar, onboarding.

---

## 3. Zowy ustidan funksional ustunlik (chek-list)

- [x] SSR/SSG → tezroq, SEO yaxshiroq
- [x] Mahalliy uz/ru/en i18n
- [x] Click/Payme/Uzcard/Humo to'lovlar
- [x] O'zbek ovozi (STT/TTS)
- [x] Telegram-bot + integratsiyalar
- [x] Vizual IVR konstruktor
- [x] Agentni sinash uchun Playground
- [x] Real-time analitika + sentiment
- [x] Multi-tenant + rollar
- [x] ZRU-547 ga moslik (UZ-hosting imkoniyati)
- [x] Avto-chaqiruv (bazani ommaviy terim)
- [x] Yozuv + transkript + xulosa
- [x] Dilerlar uchun White-label (post-MVP)
- [x] Agentlar uchun mobil ilova (post-MVP)

---

## 4. Samimiy cheklovlar (5 haftaga sig'maydigan narsalar)

⚠️ **5 hafta = MVP, birinchi mijozlarga tayyor, LEKIN zowy ning barcha imkoniyatlari bilan to'liq parity emas.**
- O'z SIP-bridge (Vapi/Retell o'rniga) → yana +4–6 hafta. Tayyor engine olamiz.
- To'liq CRM to'plami (1S, HubSpot) → post-MVP.
- Mobil ilova → post-MVP.
- ZRU-547 to'liq compliance (UZ-server, sertifikatsiya) → post-MVP, yurist bilan maslahat.
- Maxsus o'rgatilgan o'zb. TTS-modeli → +2–3 hafta; MVP = tayyor modellar.

**"Bir oyda 100% yaxshiroq"** = UX/tezlik/i18n/lokalizatsiya bo'yicha real. Imkoniyatlar chuqurligi bo'yicha — MVP, keyin masshtablaymiz.

---

## 5. Sendan nima kerak (blocking) start uchun

1. **zowy kabinetining skrin/videolari** kirgandan keyin — klon aniq bo'lishi uchun (aks holda analogiya bo'yicha).
2. **Voice engine**: Vapi/Retell (tez, $) yoki o'z pipeline (uzoq)? MVP uchun Vapi/Retell tavsiya qilaman.
3. **Telephony**: o'zb. SIP / +998 raqamlarga access bormi? Provayder kim?
4. **To'lovlar**: Click/Payme merchant-akkaunt bormi? (billing uchun kerak).
5. **Jamoa**: men yolg'iz / 2–3 kishi? (muddatlarga ta'sir qiladi).
6. **Hosting**: Vercel (tez) yoki darhol UZ-server (ZRU-547)?
7. **O'zbek ovozi**: tayyor modelni sotib olish / qo'shimcha o'rgatish / sifatli RU+UZ gibridi yetarlimi?
8. **Brend**: ism, domen, logo, ranglar?

---

## 6. Loyiha tuzilmasi (startdan keyin)

```
davr-voice/                   # Bun workspaces monorepo
├── apps/
│   ├── api/                  # Elysia backend (Bun)
│   │   └── src/
│   │       ├── routes/       # auth, billing, agents, ivr, calls, webhooks
│   │       ├── plugins/      # Elysia: auth, rate-limit, cors, i18n
│   │       ├── services/     # vapi/retell, click, payme, crm, stt/tts
│   │       └── index.ts      # app entry (app.listen)
│   ├── dashboard/            # Vite + React (kabinet, auth ortida)
│   │   └── src/
│   │       ├── pages/        # dashboard, agents, ivr-builder, calls, billing
│   │       ├── components/   # ui (shadcn) + ivr-builder (React Flow)
│   │       └── lib/eden.ts   # Eden Treaty client (tip-xavfsiz API)
│   └── landing/              # Astro SSG (marketing + SEO)
├── packages/
│   ├── db/                   # Drizzle schema + migratsiyalar (Postgres)
│   └── shared/               # umumiy tiplar api↔front
├── i18n/                     # uz.json, ru.json, en.json
├── public/
└── docs/
```

---

## 7. Xavflar va yumshatish

| Xavf | Yumshatish |
|------|-----------|
| 5 haftaga sig'maslik | Qattiq scope MVP, tayyor voice engine (Vapi/Retell) |
| O'zb. ovoz sifati past | MVP — eng yaxshi tayyor modellar; post-MVP qo'shimcha o'rgatish |
| Click/Payme uzoq ulanadi | 1-haftada merchant-akkaunt jarayonini boshlash |
| ZRU-547 compliance | Yurist bilan parallel maslahat; MVP Vercel da, UZ ga migratsiya post-MVP |
| Telephony UZ | SIP-provayderni darhol ulash, 1-hafta |

---

## 8. Muvaffaqiyat metrikalari (relizdan keyin)

- Lighthouse: Performance > 90, SEO = 100.
- LCP < 1.5s, FID < 100ms.
- Ishlaydigan qo'ng'iroq end-to-end (o'zb./rus./ingl.).
- ≥ 1 to'lovchi pilot mijoz bir oyda.
- Muhim yo'llarni test qoplamasi (auth, billing, qo'ng'iroq).
