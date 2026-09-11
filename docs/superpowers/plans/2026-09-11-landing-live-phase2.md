# Главная «Живой Мессенджер», фаза 2 — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** остальные секции главной показывают продукт в действии: живая строка вопроса, отрасли с мини-диалогами, шаги с настоящими мини-экранами кабинета, финал-слайд с часами Ташкента, подвал с огромным именем; тарифы без пустой полосы.

**Architecture:** те же принципы, что в фазе 1: разметка серверная, анимации — CSS по задержкам (`landing-motion`) внутри `LiveChat` (перезапуск при появлении); маленькие клиентские листья только там, где нужно состояние (строка вопроса, активный шаг, часы). Страница всегда тёмная (`f59896f`) — «ночной финал» делается не сменой темы, а вторым свечением Greenflare и крупной типографикой.

**Tech Stack:** Next.js 16 (RSC), Tailwind v4, next-intl, bun:test.

**Spec:** `docs/superpowers/specs/2026-09-11-landing-live-messenger-design.md` (секции 2, 4, 5, 7, 8, 9, 10).

## Global Constraints

- Прирост веса главной ≤ 60 КБ от 337 КБ (сейчас 345); framer-motion не тянуть.
- Только `opacity`/`transform`/`filter` в анимациях; `prefers-reduced-motion: reduce` → статичное финальное состояние.
- Цвета — токены; правила, перебивающие утилиты, — в `@layer utilities`.
- Никаких выдуманных цифр как фактов о продукте; примеры диалогов помечены в коде как примеры.
- Тексты — ru/uz/en (узб. ʻ U+02BB, ʼ U+02BC); клиентским компонентам строки — пропсами с сервера.
- Bento: ровно столько плиток, сколько отраслей (4); одна семья раскладки на секцию.
- Одна семья CTA: «Начать бесплатно» (signup) везде, «Написать нам в Telegram» — только в финале.

---

### Task 1: живая строка вопроса (AskBar)

**Files:**
- Create: `apps/web/src/components/landing/messenger/AskBar.tsx` (клиент)
- Modify: `apps/web/src/components/landing/messenger/DemoPicker.tsx` (рендерит AskBar, передаёт `questions` и `ask`)
- Modify: `apps/web/messages/{ru,uz,en}.json` — `home.askBar.aria`

**Interfaces:**
- `<AskBar questions={Question[]} onAsk={(q) => void} hidden={boolean} label={string} />` — рендерится ВНУТРИ DemoPicker (общее состояние, без событий и порталов); `position: fixed` работает, т.к. у предков нет transform/filter.
- `hidden` = демо в поле зрения (у DemoPicker уже есть IntersectionObserver) — строка внизу была бы дублем вопросов.

- [ ] **Step 1: словари** — `home.askBar.aria`: «Спросить агента Barakat» / «Barakat agentidan soʻrash» / «Ask the Barakat agent».
- [ ] **Step 2: AskBar** — `hidden md:flex` (на телефоне внизу липкая «Начать бесплатно»), `fixed bottom-6 left-1/2 -translate-x-1/2 z-40`, пилюля `h-14 rounded-full border bg-card/90 backdrop-blur` шириной ~520 px: слева зелёная точка «онлайн», по центру текущий вопрос словами (`streamWords` + `.lc-word` внутри `div.live-chat[data-play]` с `key={index}` — перезапуск CSS-анимации), мигающий каретка-спан после последнего слова (`.lc-caret`), справа круглая чёрная кнопка со стрелкой вверх (как у Architect). Индекс вопроса меняется `setInterval` каждые 5 с только при `matchMedia("(prefers-reduced-motion: no-preference)")`; при `hidden` интервал стоит. Клик по пилюле или кнопке → `onAsk(questions[index])` и `document.getElementById("demo")?.scrollIntoView({ behavior: "smooth", block: "start" })`. Появление/скрытие — `transition-[opacity,translate]` + `data-hidden`. Также скрывать, когда виден `<footer>` (IntersectionObserver на `document.querySelector("footer")`).
- [ ] **Step 3: DemoPicker** — хранить `inView` из уже существующего IO (сейчас он `disconnect()` после первого срабатывания — оставить второй наблюдатель без порога для `inView`); рендерить `<AskBar … hidden={inView}/>` в конце корневого div, только если `questions.length > 0`.
- [ ] **Step 4:** проверка: `bunx turbo check-types --filter=@replyra/web`, lint, паритет; снимок 1440 после прокрутки на 900 px — строка видна, при прокрутке к `#demo` — скрыта; клик по строке задаёт вопрос. **Commit** `feat(landing): живая строка вопроса внизу экрана`

---

### Task 2: отрасли — bento с мини-диалогами

**Files:**
- Create: `apps/web/src/components/landing/messenger/IndustryTiles.tsx` (сервер)
- Modify: `MessengerLanding.tsx` (секция `#industries`)
- Modify: словари — `home.industries.dialog.*`, `home.industries.files.*`, `home.industries.yoursReady`

**Design:** сетка `lg:grid-cols-12`: ряд 1 — shop `col-span-7`, food `col-span-5`; ряд 2 — clinic `col-span-5`, yours `col-span-7` (ритм 7+5 / 5+7, ровно 4 плитки). В каждой плитке: заголовок, описание, внизу «сценка» в `LiveChat`: две реплики `ChatBubble size="sm"` (клиент → агент) с `.lc-rise` по задержкам `heroTimeline` (без «думает», короче: `pace = { start: 200, afterCustomer: 500, think: 400, afterAgent: 400 }`). Плитка «Ваша отрасль» — не диалог, а три чипа файлов (`Прайс.xlsx`, `Условия.docx`, `Каталог.pdf`, бейдж расширения как в SourceFragment) с галочкой, появляющиеся по очереди, и пузырь агента «Готов отвечать по вашим документам». Разнообразие фона: food — `bg-online-soft/40` в тёмной теме читается как мягкий зелёный, yours — пунктирная рамка `border-dashed`. Примеры диалогов (пометить `// примеры, не данные продукта`):

| | клиент | агент |
|---|---|---|
| shop | «42 размер есть?» | «Да, есть, 3 пары. Доставка по Ташкенту — завтра.» |
| food | «Кухня ещё работает?» | «Заказы принимаем до 23:30. Юнусабад — 30–40 минут.» |
| clinic | «Можно записаться на завтра?» | «Да, свободно 10:30 и 15:00. Какое время удобнее?» |

uz/en — перевести; узб. орфография с ʻ/ʼ.

- [ ] **Step 1:** словари (3 локали, паритет). **Step 2:** `IndustryTiles` + замена сетки в `MessengerLanding`; телефон — `grid-cols-1`, планшет — `sm:grid-cols-2`. **Step 3:** проверка снимками 1440/390, `bun run lint`, типы. **Commit** `feat(landing): отрасли — плитки с мини-диалогами`

---

### Task 3: три шага с мини-экранами

**Files:**
- Create: `apps/web/src/components/landing/messenger/StepScreens.tsx` (сервер: три мини-экрана)
- Create: `apps/web/src/components/landing/messenger/StepsRail.tsx` (клиент: активный шаг)
- Modify: `MessengerLanding.tsx` (секция шагов), словари `home.steps.screen.*`

**Design (Originkit «Steps to Start»):** `lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]`. Слева `sticky top-28`: заголовок и список из трёх шагов (номер моно, название, описание); активный шаг — полный цвет, остальные `text-muted-foreground`. Справа три мини-экрана (карточки 20 px, настоящие примитивы кабинета: поле как `Input`, `Button`, чипы), каждый в `LiveChat`:
1. «Создайте агента»: поле «Название» с печатающимся «Barakat Market» (`.lc-word` по буквам? — нет, по словам достаточно), пилюли языков UZ · RU · EN (UZ активна), кнопка «Создать агента».
2. «Загрузите знания»: три строки файлов (`Прайс.xlsx`, `Условия.docx`, `Каталог.pdf`) — у каждой статус «Читаю…» (`shimmer-text`, `.lc-think`) → «Готов» зелёным (`.lc-after`), по очереди.
3. «Подключите канал»: карточка Telegram `@barakat_bot` с переключателем «подключён» (зелёный) и пузырь клиента «Salom!» → ответ агента.
`StepsRail`: IntersectionObserver по `[data-step]` экранам (`threshold: 0.6`), ставит `data-active="n"` на секцию; CSS `.steps[data-active="1"] [data-rail="1"]` → `text-foreground`; без JS все шаги полного цвета.
Телефон: пары «текст шага → его экран» (`[grid-template-areas]`).

- [ ] Словари: `home.steps.screen.name` «Название», `.value` «Barakat Market», `.create` «Создать агента», `.reading` «Читаю…», `.ready` «Готов», `.connected` «подключён», `.files.{price,terms,catalog}` (те же, что в Task 2 — вынести в `home.files.*` и использовать в обоих).
- [ ] Реализация, проверка снимками (десктоп: прокрутка на середину секции — активен шаг 2), lint/типы. **Commit** `feat(landing): шаги с мини-экранами кабинета`

---

### Task 4: тарифы и FAQ

**Files:** `PricingSection.tsx`, `MessengerLanding.tsx` (FAQ)

- [ ] Бейдж «Lite» — в строку с названием тарифа (`flex items-center gap-2`), у остальных без пустой полосы 26 px.
- [ ] Цены — Onest `tabular-nums font-extrabold text-[32px] tracking-tight` вместо `font-mono`.
- [ ] Блок Enterprise на тёмной странице: `bg-primary` = белый прямоугольник — заменить на `bg-card border` с золотым знаком (`text-brand`), кнопка `variant="default"`.
- [ ] FAQ: «+» → «×» уже есть; добавить `transition-[grid-template-rows]`? — нет (details не анимируется без JS), оставить.
- [ ] Снимки, lint/типы. **Commit** `feat(landing): тарифы без пустой полосы, цены в Onest`

---

### Task 5: финал-слайд и подвал

**Files:**
- Create: `apps/web/src/components/landing/messenger/TashkentClock.tsx` (клиент, ~30 строк)
- Modify: `MessengerLanding.tsx` (финал), `SiteFooter.tsx` (огромное имя, 2 колонки на телефоне), `globals.css` (`.landing-flare-end`), словари `home.final.now`, `home.cursor.top`

**Design:** финал — во всю ширину, `min-h-[70vh]`, второе свечение Greenflare снизу-слева (`.landing-flare` с `scale-y-[-1]`-подобным зеркалом: отдельный класс `.landing-flare-end` с градиентами у 28%/60%), заголовок `text-[56px] lg:text-[112px] leading-[0.92] tracking-[-0.04em]` в два тона: «Идите спать.» приглушённо, «Агент на смене.» — в полный цвет; строка `● 21:47 · Сейчас в Ташкенте` — живые часы (`Intl.DateTimeFormat(locale, { timeZone: "Asia/Tashkent", hour: "2-digit", minute: "2-digit" })`, обновление раз в минуту; сервер рендерит `--:--` с `suppressHydrationWarning`… нет: сервер рендерит пустой `<span>` фиксированной ширины, клиент заполняет). Под ним `final.sub` и две кнопки (SlideArrow на первой).
Подвал (footer.design): над колонками ссылок — `<button aria-label="Наверх" data-cursor="Наверх">` с текстом `replyra` (`text-[26vw] lg:text-[17vw] leading-[0.78] font-extrabold tracking-[-0.06em] text-foreground/[0.07]`), контейнер `overflow-hidden h-[0.62em]` (обрезано снизу), клик → `scrollTo({ top: 0, behavior: "smooth" })` — это клиентский обработчик: вынести в `BackToTop.tsx` (клиент, 15 строк). Колонки ссылок на телефоне `grid-cols-2`.

- [ ] Словари: `home.final.now` «Сейчас в Ташкенте» / «Hozir Toshkentda» / «Right now in Tashkent»; `home.cursor.top` «Наверх» / «Yuqoriga» / «Back to top».
- [ ] Реализация, снимки 1440/390 (финал целиком в кадре, подвал), lint/типы. **Commit** `feat(landing): финал с часами Ташкента и подвал с огромным именем`

---

### Task 6: проверка и выкатка

- [ ] `bun run test` (весь набор), `bun run lint`, `bunx turbo check-types`, паритет локалей.
- [ ] Прогон в браузере: 1440 и 390; `reducedMotion: reduce`; консоль без ошибок; страница не скроллится вбок на 390 (`document.documentElement.scrollWidth <= 390`); строка вопроса не перекрывает кнопки финала на 1440×900 (скрыта у подвала).
- [ ] `git push origin main` (только веб; API не менялся) → дождаться сборки Vercel → вес `node weight.mjs` ≤ 397 КБ, шрифт моно, снимки прода.
- [ ] STATUS.md: фаза 2 на проде; память.
