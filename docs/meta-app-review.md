# Заявка в Meta App Review — материалы

> Составлено 2026-07-29. Тексты для проверяющего — на английском (их читает
> ревьюер Meta), пояснения владельцу — на русском.
>
> **Порядок обязателен:** Business Verification → Tech Provider → App Review.
> Верификация требует собственный домен (Meta отвергает `*.vercel.app` как
> «общий хостинг») и юрлицо. Пока их нет, подавать заявку бессмысленно.

## Перед подачей: заполнить в консоли приложения

| Поле в настройках приложения | Значение |
|---|---|
| Privacy Policy URL | `https://replyra.ai/en/privacy` |
| Terms of Service URL | `https://replyra.ai/en/terms` |
| User Data Deletion | `https://replyra.ai/en/data-deletion` |
| Категория | Business / Messaging |
| Redirect URI (Instagram) | `https://api.replyra.ai/instagram/oauth/callback` |
| Redirect URI (WhatsApp) | `https://api.replyra.ai/whatsapp/oauth/callback` |
| Webhook (Instagram) | `https://api.replyra.ai/instagram/webhook`, поля `messages`, `messaging_postbacks` |
| Webhook (WhatsApp) | `https://api.replyra.ai/whatsapp/webhook`, поле `messages` |

До покупки домена везде подставляется `https://replyra-app.vercel.app` и
`.../backend/...` вместо `api.` — но подавать заявку с этими адресами нельзя.

## Запрашиваемые разрешения и что писать в обосновании

Ревьюер оценивает одно: **зачем это разрешение нужно именно вашему продукту и
что сломается без него.** Общие слова про «улучшение пользовательского опыта»
— типовая причина отказа. Ниже тексты, готовые к вставке.

### instagram_manage_messages

> Replyra is a customer-support platform for small businesses in Uzbekistan.
> A business owner connects their own Instagram professional account and
> configures an AI agent trained on their own documents — price lists, delivery
> terms, FAQ.
>
> We use `instagram_manage_messages` to read direct messages sent by customers
> to the connected business account and to send the agent's reply back in the
> same conversation. Without it the product cannot function on Instagram at
> all: there is no way to receive the customer's question or deliver an answer.
>
> We do not message anyone who has not written first, we do not send bulk or
> promotional messages, and we do not access messages of any account other than
> the one the business owner explicitly connected.

### instagram_basic

> Used to read the connected professional account's id and username so the
> business owner can confirm in our dashboard which account is connected, and
> so incoming conversations are attributed to the right account. We do not read
> media, followers or insights.

### pages_show_list

> The Instagram professional account is reached through the Facebook Page it is
> linked to. We use this permission solely to show the owner the list of their
> own Pages during connection, so they can pick the right one. No data about
> Pages is stored beyond the id of the one they selected.

### pages_messaging

> Instagram Direct messages for professional accounts are delivered through the
> linked Page's messaging webhook. This permission is required to subscribe our
> app to that webhook and to deliver replies. It is used only for the account
> the owner connected.

### whatsapp_business_messaging

> Used to receive messages customers send to the business's own WhatsApp
> Business number and to send the AI agent's replies within the customer-initiated
> conversation window. This is the entire WhatsApp functionality of the product.

### whatsapp_business_management

> Used during connection only: to read the business's WhatsApp Business Account
> and phone number id, and to register the webhook so incoming messages reach
> us. We do not create or manage message templates and do not initiate
> conversations.

## Сценарий скринкаста

Meta требует видео, где **разрешение используется в реальном продукте**.
Записывать экран со звуком или с субтитрами на английском, 2–4 минуты, без
монтажных склеек внутри ключевых шагов — ревьюер должен видеть непрерывный путь.

1. **Кто мы** (15 сек). Открыт лендинг `replyra.ai`. Голосом: what the product
   is and who uses it.
2. **Вход владельца** (15 сек). Логин в кабинет, показать, что это его рабочее
   пространство: его агент, его база знаний.
3. **Подключение Instagram** (40 сек). «Интеграции» → «Подключить Instagram» →
   диалог Facebook Login → выбор своей страницы → возврат в кабинет, аккаунт
   отображается как подключённый. **Это ключевой кадр** — здесь видно, что
   разрешение запрашивается у владельца аккаунта и им же выдаётся.
4. **Живой диалог** (60 сек). С другого телефона (аккаунт покупателя) написать
   в Direct вопрос, на который есть ответ в базе знаний, например «Сколько
   стоит доставка?». Показать в кадре оба экрана: приходит ответ агента.
5. **Тот же диалог в кабинете** (20 сек). Раздел «Диалоги»: та же переписка,
   владелец нажимает «Ответить сам» и пишет вручную — показать, что человек
   в любой момент забирает разговор.
6. **Отключение и удаление** (30 сек). Удалить подключение в «Интеграциях»,
   затем открыть `/en/data-deletion` и показать, что там описано. Ревьюер
   специально смотрит, можно ли отозвать доступ.

## Тестовый доступ для ревьюера

Meta проверяет с **своего** аккаунта, поэтому нужны:

- Тестовый аккаунт в Replyra: почта, пароль, готовый агент и загруженная база
  знаний (иначе агент ответит «не знаю» и ревьюер решит, что продукт не
  работает). Завести отдельный, не свой рабочий.
- Инструкция на английском в поле «Instructions for reviewer» — по шагам, как
  в сценарии выше.
- Instagram-аккаунт ревьюера добавить в «Роли в приложении» → тестировщики,
  либо приложить свой демонстрационный бизнес-аккаунт.

Текст инструкции:

> 1. Sign in at https://replyra.ai/en/login with the credentials provided below.
> 2. Open "Integrations". The Instagram card shows a connected professional
>    account (@ACCOUNT).
> 3. From any Instagram account, send a direct message to @ACCOUNT asking
>    "How much is delivery?".
> 4. The AI agent replies within a few seconds using the knowledge base
>    uploaded by the business owner.
> 5. Open "Conversations" in the dashboard to see the same thread. Press
>    "Reply manually" to take the conversation over from the agent.
> 6. Data deletion instructions: https://replyra.ai/en/data-deletion

## Частые причины отказа — чего избежать

- **Скринкаст без реального сообщения.** Показ интерфейса без живого диалога
  отклоняют почти всегда.
- **Обоснование в общих словах.** Нужно «без этого разрешения продукт не
  получает сообщение клиента», а не «для лучшего опыта».
- **Незаполненные URL** политики, оферты и удаления данных.
- **Домен на общем хостинге** — причина отказа именно на этапе верификации
  компании, до ревью.
- **Обещание рассылок.** В любом тексте подчёркивать: отвечаем только тем, кто
  написал первым.

## Что уже готово в коде

- OAuth-флоу для обоих каналов, включая поддержку «Входа через Facebook для
  компаний» (`META_LOGIN_CONFIG_ID` — пусто, работает классический флоу).
- Приём вебхуков с проверкой подписи `X-Hub-Signature-256` и рукопожатием
  `hub.verify_token`.
- Подписка приложения на страницу с полями `messages`, `messaging_postbacks`.
- Очереди входящих и исходящих, ответ агента по базе знаний, передача
  оператору, создание лида в CRM.
- Страница удаления данных на трёх языках + удаление аккаунта из кабинета.

Интерфейс подключения скрыт за `NEXT_PUBLIC_META_CHANNELS_READY=true` — включить
на Vercel, когда аккаунт ревьюера добавлен в тестировщики.
