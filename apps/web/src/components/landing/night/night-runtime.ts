/* Оркестровка концепта «Одна ночь» — портирована из
 * docs/concepts/landing-night/source.html почти без изменений: логика была
 * отлажена в артефакте, здесь добавлены только корневой элемент вместо body,
 * инициализация языка из локали маршрута и корректный dispose для React.
 * Правила: не «улучшать» анимации здесь — источник истины остаётся концепт. */

/* eslint-disable */
// @ts-nocheck — портированный JS концепта: отлажен в артефакте, типизация
// переписала бы его без пользы и с риском сломать поведение.
export function initNight(
  root: HTMLElement,
  initialLang: string,
  opts?: { apiUrl?: string; extraI18n?: { uz: Record<string, string>; en: Record<string, string> } },
): () => void {
  var disposed = false
  var disposers: Array<() => void> = []
  function winOn(ev: string, fn: any, opts?: any) {
    window.addEventListener(ev, fn, opts)
    disposers.push(() => {
      window.removeEventListener(ev, fn, opts)
    })
  }
  function obsTrack(obs: IntersectionObserver) {
    disposers.push(() => {
      obs.disconnect()
    })
    return obs
  }
  function dispose() {
    disposed = true
    disposers.forEach((d) => {
      d()
    })
  }

  // StrictMode-защита: пересоздать узлы, сбросив слушатели прошлой инициализации.
  root.innerHTML = root.innerHTML

  /* Фоновые fixed-слои концепта (небо, виньетка, зерно, фонарик, тосты,
   * прогресс) в оригинале — прямые дети body. Здесь разметка вставлена внутрь
   * div .night-root, а div создаёт свой контекст наложения, из-за чего canvas
   * #sky на z-index:-2 оказывался запертым под контентом — звёзды и луну не
   * было видно. Переносим эти слои в body, повторяя структуру концепта 1:1;
   * dispose возвращает их обратно, чтобы React корректно размонтировал корень. */
  var bgLayers = ["#sky", ".vignette", "#grain", "#lantern", ".toasts", "#nprog"]
    .map(function (s) {
      return root.querySelector(s)
    })
    .filter(Boolean)
  bgLayers.forEach(function (el) {
    document.body.appendChild(el)
  })
  disposers.push(function () {
    bgLayers.forEach(function (el) {
      if (el && el.parentNode === document.body) root.insertBefore(el, root.firstChild)
    })
  })

  var reduced = matchMedia("(prefers-reduced-motion: reduce)").matches
  var fine = matchMedia("(pointer: fine)").matches

  var I18N = {
    uz: {
      "Ташкент. Рабочий день закончился…": "Toshkent. Ish kuni tugadi…",
      Войти: "Kirish",
      "Панель управления": "Boshqaruv paneli",
      Демо: "Demo",
      Отрасли: "Sohalar",
      Цены: "Narxlar",
      "Начать бесплатно": "Bepul boshlash",
      "Ташкент. Магазины закрылись час назад": "Toshkent. Doʻkonlar bir soat oldin yopildi",
      "Посмотреть, как отвечает": "Qanday javob berishini koʻrish",
      "Узбекский —": "Oʻzbek tili —",
      "как родной": "ona tilidek",
      Оплата: "Toʻlov",
      "Отмена в любой момент": "Istalgan vaqtda bekor qilish",
      "Листайте вниз — проживите одну ночь вместе с агентом":
        "Pastga suring — agent bilan bitta tunni birga oʻtkazing",
      "Отвечает на вопросы покупателей: цены, график работы, доставка":
        "Xaridorlarning savollariga javob beradi: narxlar, ish vaqti, yetkazib berish",
      "Не спит, не устаёт и не уходит в отпуск — работает каждую ночь":
        "Uxlamaydi, charchamaydi va taʼtilga chiqmaydi — har kecha ishlaydi",
      "Говорит на узбекском, русском и английском — как живой продавец":
        "Oʻzbek, rus va ingliz tillarida gapiradi — xuddi tirik sotuvchidek",
      "Виджет сайта": "Sayt vidjeti",
      Русский: "Ruscha",
      "Replyra отвечает за вас — пока конкуренты пишут «ответим вам завтра».":
        "Replyra siz uchun javob beradi — raqobatchilar esa «ertaga javob beramiz» deb yozmoqda.",
      "Пропустить ночь · к ценам →": "Tunni oʻtkazib yuborish · narxlarga →",
      "Некогда листать? Сразу к ценам →": "Varaqlashga vaqt yoʻqmi? Toʻgʻri narxlarga →",
      "Ответов за эту ночь:": "Shu kechadagi javoblar:",
      "Агент Replyra": "Replyra agenti",
      "онлайн · отвечает за секунды": "onlayn · soniyalarda javob beradi",
      "Клиент · 21:47": "Mijoz · 21:47",
      "Клиент · 23:15": "Mijoz · 23:15",
      "Клиент · 02:34": "Mijoz · 02:34",
      "Клиент · 06:12": "Mijoz · 06:12",
      "ещё 3 диалога": "yana 3 ta suhbat",
      "ещё 4 диалога": "yana 4 ta suhbat",
      "Сколько идёт доставка до Чиланзара? И от какой суммы?":
        "Chilonzorga yetkazib berish qancha vaqt oladi? Va qaysi summadan?",
      "Доставка до Чиланзара — 1–2 дня, 25 000 сум.":
        "Chilonzorga yetkazib berish — 1–2 kun, 25 000 soʻm.",
      "Пятница, 20 июля": "Juma, 20-iyul",
      "Агент Replyra на смене — отвечаю за вас":
        "Replyra agenti navbatchilikda — siz uchun javob beryapman",
      "новое сообщение": "yangi xabar",
      Сообщение: "Xabar",
      "Живой пример": "Jonli misol",
      "Так проходит разговор с покупателем": "Xaridor bilan suhbat mana shunday kechadi",
      "Агент магазина тканей «Barakat» знает прайс, график и правила возврата. Клиент начинает по-узбекски и переходит на русский — агент не сбивается.":
        "«Barakat» mato doʻkonining agenti narxlarni, ish vaqtini va qaytarish qoidalarini biladi. Mijoz oʻzbekcha boshlab, ruschaga oʻtadi — agent adashmaydi.",
      "онлайн · отвечает мгновенно": "onlayn · bir zumda javob beradi",
      "Ваш агент будет отвечать по вашему прайсу, графику и правилам — вы решаете, что он знает.":
        "Sizning agentingiz sizning narxlaringiz, ish vaqtingiz va qoidalaringiz boʻyicha javob beradi — u nimani bilishini siz hal qilasiz.",
      "Один агент. Тысячи разговоров в вашей отрасли": "Bitta agent. Sohangizdagi minglab suhbat",
      "Replyra берёт рутину на себя в ритейле, доставке и услугах, а людям оставляет главное.":
        "Replyra chakana savdo, yetkazib berish va xizmatlar sohasidagi maydagapchilikni oʻz zimmasiga oladi, odamlarga esa eng muhimini qoldiradi.",
      РИТЕЙЛ: "CHAKANA SAVDO",
      "Магазины и e-commerce": "Doʻkonlar va e-commerce",
      "Статусы заказов, наличие, возвраты. Без очереди из сообщений.":
        "Buyurtma holati, mavjudligi, qaytarish. Xabarlar navbatisiz.",
      "Агент отвечает": "Agent javob beradi",
      ДОСТАВКА: "YETKAZIB BERISH",
      "Еда и курьерские службы": "Ovqat va kuryerlik xizmatlari",
      "Статус заказа, зона и сроки доставки, условия — из вашей базы знаний.":
        "Buyurtma holati, yetkazib berish hududi va muddati, shartlar — sizning bilimlar bazangizdan.",
      "Доставка по Ташкенту — 1–2 дня, 25 000 сум.":
        "Toshkent boʻylab yetkazib berish — 1–2 kun, 25 000 soʻm.",
      УСЛУГИ: "XIZMATLAR",
      "Клиники, салоны, образование": "Klinikalar, saloralar, taʼlim",
      "График, цены, адрес и условия записи — агент отвечает, вы записываете.":
        "Ish vaqti, narxlar, manzil va yozilish shartlari — agent javob beradi, siz yozib qoʻyasiz.",
      "ЛЮБАЯ НИША": "ISTALGAN SOHA",
      "Ваша отрасль": "Sizning sohangiz",
      "Агент учится на вашей базе знаний — прайс, FAQ, каталог. Отвечает так, как отвечаете вы.":
        "Agent sizning bilimlar bazangizda oʻrganadi — narxlar, FAQ, katalog. Siz qanday javob bersangiz, shunday javob beradi.",
      "Как это работает у людей": "Bu odamlarda qanday ishlaydi",
      "Бизнес спит — Replyra работает": "Biznes uxlaydi — Replyra ishlaydi",
      "Сценарий · ритейл": "Ssenariy · chakana savdo",
      "Магазин тканей на Чорсу. Владельцу за шестьдесят, с компьютером он не дружит — агента настроил сын за один вечер. Ночью покупатели спрашивают про размеры и цены и получают ответ, а утром владельца ждут готовые заявки.":
        "Chorsudagi mato doʻkoni. Egasi oltmishdan oshgan, kompyuter bilan ishi yoʻq — agentni oʻgʻli bir kechada sozlab berdi. Kechasi xaridorlar oʻlcham va narx soʻraydi va javob oladi, ertalab esa egasini tayyor arizalar kutadi.",
      "Что берёт на себя агент:": "Agent nimani oʻz zimmasiga oladi:",
      "размеры, наличие, часы работы, адрес": "oʻlchamlar, mavjudligi, ish vaqti, manzil",
      "Сценарий · услуги": "Ssenariy · xizmatlar",
      "Цветочная студия в Юнусабаде. Раньше владелица отвечала в директе до двух ночи. Теперь агент отвечает мгновенно и сам собирает детали заказа, а человек подключается только к сложным букетам.":
        "Yunusoboddagi gul studiyasi. Ilgari egasi direktda tungi ikkigacha javob berardi. Endi agent bir zumda javob beradi va buyurtma tafsilotlarini oʻzi yigʻadi, odam esa faqat murakkab guldastalarga qoʻshiladi.",
      "первый ответ, состав заказа, доставка": "birinchi javob, buyurtma tarkibi, yetkazib berish",
      "Это сценарии использования, а не отзывы: место для реальных историй клиентов появится здесь после первых внедрений.":
        "Bular foydalanish ssenariylari, sharhlar emas: mijozlarning haqiqiy hikoyalari uchun joy birinchi joriy etishlardan keyin paydo boʻladi.",
      "агент на связи ночью, в выходные и праздники":
        "agent kechasi, dam olish va bayram kunlari ham aloqada",
      "4 сек": "4 soniya",
      "в среднем до первого ответа клиенту в любое время суток":
        "kunning istalgan vaqtida mijozga birinchi javobgacha oʻrtacha",
      "3 языка": "3 til",
      "узбекский, русский и английский из коробки":
        "oʻzbek, rus va ingliz tillari — qutidan chiqqanidek",
      "Три шага до работающего агента": "Ishlaydigan agentgacha uch qadam",
      "От регистрации до первого ответа клиенту быстрее, чем сварить плов.":
        "Roʻyxatdan oʻtishdan mijozga birinchi javobgacha — palov pishirgandan tezroq.",
      "Загрузите знания": "Bilimlarni yuklang",
      "Прайс, FAQ, каталог файлом или ссылкой. Агент выучит всё за минуты.":
        "Narxlar, FAQ, katalog — fayl yoki havola bilan. Agent hammasini bir necha daqiqada oʻrganadi.",
      "Настройте характер": "Xarakterini sozlang",
      "Тон, языки, правила эскалации на оператора. Без единой строки кода.":
        "Ohang, tillar, operatorga uzatish qoidalari. Bitta ham kod satrisiz.",
      "Подключите каналы": "Kanallarni ulang",
      "Telegram и чат на сайте — за пару минут. Instagram и WhatsApp подключим, когда Meta одобрит доступ.":
        "Telegram va saytdagi chat — bir necha daqiqada. Instagram va WhatsApp'ni Meta ruxsat bergach ulaymiz.",
      "Тарифы от нуля до Enterprise": "Noldan Enterprise’gacha tariflar",
      "Начните бесплатно. Платите, когда понадобится больше.":
        "Bepul boshlang. Koʻproq kerak boʻlganda toʻlaysiz.",
      "Попробуйте первого бота": "Birinchi botni sinab koʻring",
      "0 сум": "0 soʻm",
      "/мес": "/oyiga",
      "1 ИИ-помощник": "1 ta AI-yordamchi",
      "500 сообщений/мес": "500 ta xabar/oyiga",
      "1 канал": "1 ta kanal",
      "Базовая аналитика": "Bazaviy analitika",
      Выбрать: "Tanlash",
      "Для малого бизнеса": "Kichik biznes uchun",
      "790 000 сум": "790 000 soʻm",
      "8 ИИ-помощников": "8 ta AI-yordamchi",
      "5 000 сообщений/мес": "5 000 ta xabar/oyiga",
      "3 канала": "3 ta kanal",
      "Аналитика и отчёты": "Analitika va hisobotlar",
      "Оплата Click/Payme": "Click/Payme orqali toʻlov",
      Популярный: "Ommabop",
      "Для растущих компаний": "Oʻsayotgan kompaniyalar uchun",
      "2 490 000 сум": "2 490 000 soʻm",
      "20 ИИ-помощников": "20 ta AI-yordamchi",
      "15 000 сообщений/мес": "15 000 ta xabar/oyiga",
      "Все каналы": "Barcha kanallar",
      "Умная база знаний: прайс, каталог, документы":
        "Aqlli bilimlar bazasi: narxlar, katalog, hujjatlar",
      "Конструктор сценариев — без кода": "Ssenariylar konstruktori — kodsiz",
      "Встроенная CRM: клиенты и заявки": "Ichki CRM: mijozlar va arizalar",
      "Приоритетная поддержка": "Ustuvor qoʻllab-quvvatlash",
      "Для крупных организаций": "Yirik tashkilotlar uchun",
      Обсудим: "Kelishamiz",
      "ИИ-помощники без лимита": "Cheklovsiz AI-yordamchilar",
      "Индивидуальные лимиты": "Individual limitlar",
      "Серверы в Узбекистане (ЗРУ-547)": "Oʻzbekistondagi serverlar (OʻRQ-547)",
      "Под вашим брендом (white-label)": "Sizning brendingiz ostida (white-label)",
      "Внедрение под ключ": "Kalit topshirish tarzida joriy etish",
      "Поддержка 24/7": "24/7 qoʻllab-quvvatlash",
      "Обсудить проект": "Loyihani muhokama qilish",
      "Сообщение — это один ответ агента вашему клиенту. Лимит закончился — агент вежливо передаст диалог вам.":
        "Xabar — bu agentning mijozingizga bitta javobi. Limit tugasa, agent suhbatni odob bilan sizga uzatadi.",
      Вопросы: "Savollar",
      "Частые вопросы": "Koʻp beriladigan savollar",
      "Нужно ли знать код?": "Kod bilish kerakmi?",
      "Нет. Агент собирается в визуальном конструкторе — как из кубиков, без единой строки кода.":
        "Yoʻq. Agent vizual konstruktorda yigʻiladi — xuddi kubiklardan, bitta ham kod satrisiz.",
      "Как поддерживается узбекский?": "Oʻzbek tili qanday qoʻllab-quvvatlanadi?",
      "Как родной. Интерфейс, примеры и ответы ИИ — на естественном узбекском, латиницей.":
        "Ona tilidek. Interfeys, misollar va AI javoblari — tabiiy oʻzbek tilida, lotin yozuvida.",
      "Где хранятся мои данные?": "Maʼlumotlarim qayerda saqlanadi?",
      "В защищённом облаке в Европе, доступ — только у вас. Размещение на серверах в Узбекистане, как требует закон «О персональных данных» (ЗРУ-547), доступно на Enterprise по договору.":
        "Yevropadagi himoyalangan bulutda, kirish faqat sizda. «Shaxsga doir maʼlumotlar toʻgʻrisida»gi qonun (OʻRQ-547) talab qilganidek Oʻzbekistondagi serverlarda joylashtirish — Enterprise tarifida shartnoma asosida.",
      "Можно платить через Click и Payme?": "Click va Payme orqali toʻlash mumkinmi?",
      "Да, Click и Payme. Приём оплат сейчас в подключении — до его завершения тариф активируем вручную, напишите нам.":
        "Ha, Click va Payme. Toʻlovlarni qabul qilish hozir ulanmoqda — tugagunicha tarifni qoʻlda faollashtiramiz, bizga yozing.",
      "Работает как Telegram-бот?": "Telegram-bot sifatida ishlaydimi?",
      "Да. Сегодня работают Telegram и чат на сайте. Instagram и WhatsApp подключим, как только Meta одобрит доступ.":
        "Ha. Bugun Telegram va saytdagi chat ishlaydi. Instagram va WhatsApp — Meta ruxsat bergan zahoti.",
      "Что в бесплатном тарифе?": "Bepul tarifda nima bor?",
      "Один агент, 500 сообщений в месяц и один канал — бесплатно, без ограничения по времени.":
        "Bitta agent, oyiga 500 ta xabar va bitta kanal — bepul, vaqt cheklovisiz.",
      "Идите спать. Агент на смене.": "Boring, uxlang. Agent navbatchilikda.",
      "Запуск за 15 минут. Карта не нужна, отмена в любой момент.":
        "15 daqiqada ishga tushadi. Karta kerak emas, istalgan vaqtda bekor qilasiz.",
      "Пока вы спали": "Siz uxlaganingizda",
      "Ответов клиентам": "Mijozlarga javoblar",
      "Новых заявок на утро": "Ertalabga yangi arizalar",
      "Потерянных клиентов": "Yoʻqotilgan mijozlar",
      "Написать нам в Telegram": "Telegramda yozing",
      "Платформа искусственного интеллекта для Узбекистана. Отвечаем клиентам, пока вы спите.":
        "Oʻzbekiston uchun sunʼiy intellekt platformasi. Siz uxlaganingizda mijozlarga javob beramiz.",
      Продукт: "Mahsulot",
      Компания: "Kompaniya",
      "О нас": "Biz haqimizda",
      Контакты: "Aloqa",
      Документы: "Hujjatlar",
      "Публичная оферта": "Ommaviy oferta",
      "Политика конфиденциальности": "Maxfiylik siyosati",
      "Условия использования": "Foydalanish shartlari",
      "© 2026 Replyra · Все права защищены": "© 2026 Replyra · Barcha huquqlar himoyalangan",
      "Replyra · Ташкент ·": "Replyra · Toshkent ·",
      "Сделано в Ташкенте": "Toshkentda qilingan",
      Вечер: "Kechqurun",
      "Вы уже дома. Клиент только вспомнил про заказ.":
        "Siz uydasiz. Mijoz esa endi buyurtmani esladi.",
      "Replyra отвечает вашим клиентам в Telegram и в чате на сайте — на узбекском, русском и английском. Круглосуточно, по вашему прайсу и правилам.":
        "Replyra mijozlaringizga Telegram'da va saytdagi chatda javob beradi — oʻzbek, rus va ingliz tillarida. Kechayu kunduz, sizning narxlaringiz va qoidalaringiz boʻyicha.",
    },
    en: {
      "Ташкент. Рабочий день закончился…": "Tashkent. The workday is over…",
      Войти: "Log in",
      "Панель управления": "Dashboard",
      Демо: "Demo",
      Отрасли: "Industries",
      Цены: "Pricing",
      "Начать бесплатно": "Start free",
      "Ташкент. Магазины закрылись час назад": "Tashkent. The shops closed an hour ago",
      "Посмотреть, как отвечает": "See how it answers",
      "Узбекский —": "Uzbek —",
      "как родной": "like a native",
      Оплата: "Payment",
      "Отмена в любой момент": "Cancel anytime",
      "Листайте вниз — проживите одну ночь вместе с агентом":
        "Scroll down — live through one night with the agent",
      "Отвечает на вопросы покупателей: цены, график работы, доставка":
        "Answers customer questions: prices, opening hours, delivery",
      "Не спит, не устаёт и не уходит в отпуск — работает каждую ночь":
        "Never sleeps, never tires, never takes leave — it works every night",
      "Говорит на узбекском, русском и английском — как живой продавец":
        "Speaks Uzbek, Russian and English — like a real salesperson",
      "Виджет сайта": "Website widget",
      Русский: "Russian",
      "Replyra отвечает за вас — пока конкуренты пишут «ответим вам завтра».":
        "Replyra answers for you — while competitors write “we’ll get back to you tomorrow.”",
      "Пропустить ночь · к ценам →": "Skip the night · to pricing →",
      "Некогда листать? Сразу к ценам →": "No time to scroll? Straight to pricing →",
      "Ответов за эту ночь:": "Replies tonight:",
      "Агент Replyra": "Replyra agent",
      "онлайн · отвечает за секунды": "online · replies in seconds",
      "Клиент · 21:47": "Customer · 21:47",
      "Клиент · 23:15": "Customer · 23:15",
      "Клиент · 02:34": "Customer · 02:34",
      "Клиент · 06:12": "Customer · 06:12",
      "ещё 3 диалога": "3 more chats",
      "ещё 4 диалога": "4 more chats",
      "Сколько идёт доставка до Чиланзара? И от какой суммы?":
        "How long is delivery to Chilanzar? And from what order value?",
      "Доставка до Чиланзара — 1–2 дня, 25 000 сум.":
        "Delivery to Chilanzar — 1–2 days, 25,000 UZS.",
      "Пятница, 20 июля": "Friday, 20 July",
      "Агент Replyra на смене — отвечаю за вас":
        "The Replyra agent is on shift — answering for you",
      "новое сообщение": "new message",
      Сообщение: "Message",
      "Живой пример": "Live example",
      "Так проходит разговор с покупателем": "This is how a conversation with a customer goes",
      "Агент магазина тканей «Barakat» знает прайс, график и правила возврата. Клиент начинает по-узбекски и переходит на русский — агент не сбивается.":
        "The agent of the “Barakat” fabric shop knows the price list, the hours and the return policy. The customer starts in Uzbek and switches to Russian — the agent keeps up.",
      "онлайн · отвечает мгновенно": "online · replies instantly",
      "Ваш агент будет отвечать по вашему прайсу, графику и правилам — вы решаете, что он знает.":
        "Your agent answers from your price list, your hours and your rules — you decide what it knows.",
      "Один агент. Тысячи разговоров в вашей отрасли":
        "One agent. Thousands of conversations in your industry",
      "Replyra берёт рутину на себя в ритейле, доставке и услугах, а людям оставляет главное.":
        "Replyra takes the routine in retail, delivery and services, and leaves people the part that matters.",
      РИТЕЙЛ: "RETAIL",
      "Магазины и e-commerce": "Shops and e-commerce",
      "Статусы заказов, наличие, возвраты. Без очереди из сообщений.":
        "Order status, availability, returns. No queue of messages.",
      "Агент отвечает": "The agent replies",
      ДОСТАВКА: "DELIVERY",
      "Еда и курьерские службы": "Food and courier services",
      "Статус заказа, зона и сроки доставки, условия — из вашей базы знаний.":
        "Order status, delivery zone and time, conditions — from your knowledge base.",
      "Доставка по Ташкенту — 1–2 дня, 25 000 сум.":
        "Delivery across Tashkent — 1–2 days, 25,000 UZS.",
      УСЛУГИ: "SERVICES",
      "Клиники, салоны, образование": "Clinics, salons, education",
      "График, цены, адрес и условия записи — агент отвечает, вы записываете.":
        "Hours, prices, address and booking terms — the agent answers, you book.",
      "ЛЮБАЯ НИША": "ANY NICHE",
      "Ваша отрасль": "Your industry",
      "Агент учится на вашей базе знаний — прайс, FAQ, каталог. Отвечает так, как отвечаете вы.":
        "The agent learns from your knowledge base — price list, FAQ, catalogue. It answers the way you do.",
      "Как это работает у людей": "How it works for real people",
      "Бизнес спит — Replyra работает": "The business sleeps — Replyra works",
      "Сценарий · ритейл": "Scenario · retail",
      "Магазин тканей на Чорсу. Владельцу за шестьдесят, с компьютером он не дружит — агента настроил сын за один вечер. Ночью покупатели спрашивают про размеры и цены и получают ответ, а утром владельца ждут готовые заявки.":
        "A fabric shop at Chorsu. The owner is past sixty and no friend of computers — his son set the agent up in one evening. At night customers ask about sizes and prices and get an answer; in the morning the owner finds ready orders.",
      "Что берёт на себя агент:": "What the agent handles:",
      "размеры, наличие, часы работы, адрес": "sizes, availability, hours, address",
      "Сценарий · услуги": "Scenario · services",
      "Цветочная студия в Юнусабаде. Раньше владелица отвечала в директе до двух ночи. Теперь агент отвечает мгновенно и сам собирает детали заказа, а человек подключается только к сложным букетам.":
        "A flower studio in Yunusabad. The owner used to answer DMs until two in the morning. Now the agent replies instantly and collects the order details itself; a human steps in only for complex bouquets.",
      "первый ответ, состав заказа, доставка": "first reply, order details, delivery",
      "Это сценарии использования, а не отзывы: место для реальных историй клиентов появится здесь после первых внедрений.":
        "These are use cases, not testimonials: real customer stories will appear here after the first rollouts.",
      "агент на связи ночью, в выходные и праздники":
        "the agent is available at night, on weekends and holidays",
      "4 сек": "4 sec",
      "в среднем до первого ответа клиенту в любое время суток":
        "average time to the first reply, any hour of the day",
      "3 языка": "3 languages",
      "узбекский, русский и английский из коробки": "Uzbek, Russian and English out of the box",
      "Три шага до работающего агента": "Three steps to a working agent",
      "От регистрации до первого ответа клиенту быстрее, чем сварить плов.":
        "From sign-up to the first customer reply — faster than cooking plov.",
      "Загрузите знания": "Upload your knowledge",
      "Прайс, FAQ, каталог файлом или ссылкой. Агент выучит всё за минуты.":
        "Price list, FAQ, catalogue — as a file or a link. The agent learns it in minutes.",
      "Настройте характер": "Set its character",
      "Тон, языки, правила эскалации на оператора. Без единой строки кода.":
        "Tone, languages, escalation rules to a human. Without a line of code.",
      "Подключите каналы": "Connect the channels",
      "Telegram и чат на сайте — за пару минут. Instagram и WhatsApp подключим, когда Meta одобрит доступ.":
        "Telegram and the chat on your site — in a couple of minutes. Instagram and WhatsApp once Meta approves access.",
      "Тарифы от нуля до Enterprise": "Plans from zero to Enterprise",
      "Начните бесплатно. Платите, когда понадобится больше.":
        "Start free. Pay when you need more.",
      "Попробуйте первого бота": "Try your first bot",
      "0 сум": "0 UZS",
      "/мес": "/mo",
      "1 ИИ-помощник": "1 AI assistant",
      "500 сообщений/мес": "500 messages/mo",
      "1 канал": "1 channel",
      "Базовая аналитика": "Basic analytics",
      Выбрать: "Choose",
      "Для малого бизнеса": "For small business",
      "790 000 сум": "790,000 UZS",
      "8 ИИ-помощников": "8 AI assistants",
      "5 000 сообщений/мес": "5,000 messages/mo",
      "3 канала": "3 channels",
      "Аналитика и отчёты": "Analytics and reports",
      "Оплата Click/Payme": "Click/Payme payments",
      Популярный: "Popular",
      "Для растущих компаний": "For growing companies",
      "2 490 000 сум": "2,490,000 UZS",
      "20 ИИ-помощников": "20 AI assistants",
      "15 000 сообщений/мес": "15,000 messages/mo",
      "Все каналы": "All channels",
      "Умная база знаний: прайс, каталог, документы":
        "Smart knowledge base: prices, catalogue, documents",
      "Конструктор сценариев — без кода": "Scenario builder — no code",
      "Встроенная CRM: клиенты и заявки": "Built-in CRM: customers and leads",
      "Приоритетная поддержка": "Priority support",
      "Для крупных организаций": "For large organisations",
      Обсудим: "Let’s talk",
      "ИИ-помощники без лимита": "Unlimited AI assistants",
      "Индивидуальные лимиты": "Custom limits",
      "Серверы в Узбекистане (ЗРУ-547)": "Servers in Uzbekistan (law ZRU-547)",
      "Под вашим брендом (white-label)": "Under your brand (white-label)",
      "Внедрение под ключ": "Turnkey rollout",
      "Поддержка 24/7": "24/7 support",
      "Обсудить проект": "Discuss your project",
      "Сообщение — это один ответ агента вашему клиенту. Лимит закончился — агент вежливо передаст диалог вам.":
        "A message is one agent reply to your customer. When the limit runs out, the agent politely hands the chat to you.",
      Вопросы: "Questions",
      "Частые вопросы": "Frequently asked questions",
      "Нужно ли знать код?": "Do I need to know how to code?",
      "Нет. Агент собирается в визуальном конструкторе — как из кубиков, без единой строки кода.":
        "No. The agent is assembled in a visual builder — like building blocks, without a line of code.",
      "Как поддерживается узбекский?": "How well is Uzbek supported?",
      "Как родной. Интерфейс, примеры и ответы ИИ — на естественном узбекском, латиницей.":
        "Like a native language. The interface, the examples and the AI replies are in natural Uzbek, in Latin script.",
      "Где хранятся мои данные?": "Where is my data stored?",
      "В защищённом облаке в Европе, доступ — только у вас. Размещение на серверах в Узбекистане, как требует закон «О персональных данных» (ЗРУ-547), доступно на Enterprise по договору.":
        "In a secured cloud in Europe, accessible only to you. Hosting on servers in Uzbekistan, as the personal data law (ZRU-547) requires, is available on Enterprise by agreement.",
      "Можно платить через Click и Payme?": "Can I pay with Click and Payme?",
      "Да, Click и Payme. Приём оплат сейчас в подключении — до его завершения тариф активируем вручную, напишите нам.":
        "Yes — Click and Payme. Payment acceptance is being connected; until it is live we activate your plan manually, just message us.",
      "Работает как Telegram-бот?": "Does it work as a Telegram bot?",
      "Да. Сегодня работают Telegram и чат на сайте. Instagram и WhatsApp подключим, как только Meta одобрит доступ.":
        "Yes. Telegram and the website chat work today. Instagram and WhatsApp will follow once Meta approves access.",
      "Что в бесплатном тарифе?": "What’s in the free plan?",
      "Один агент, 500 сообщений в месяц и один канал — бесплатно, без ограничения по времени.":
        "One agent, 500 messages a month and one channel — free, with no time limit.",
      "Идите спать. Агент на смене.": "Go to sleep. The agent is on shift.",
      "Запуск за 15 минут. Карта не нужна, отмена в любой момент.":
        "Live in 15 minutes. No card needed, cancel anytime.",
      "Пока вы спали": "While you slept",
      "Ответов клиентам": "Replies to customers",
      "Новых заявок на утро": "New leads by morning",
      "Потерянных клиентов": "Customers lost",
      "Написать нам в Telegram": "Message us on Telegram",
      "Платформа искусственного интеллекта для Узбекистана. Отвечаем клиентам, пока вы спите.":
        "An artificial intelligence platform for Uzbekistan. We answer your customers while you sleep.",
      Продукт: "Product",
      Компания: "Company",
      "О нас": "About us",
      Контакты: "Contact",
      Документы: "Legal",
      "Публичная оферта": "Public offer",
      "Политика конфиденциальности": "Privacy policy",
      "Условия использования": "Terms of use",
      "© 2026 Replyra · Все права защищены": "© 2026 Replyra · All rights reserved",
      "Replyra · Ташкент ·": "Replyra · Tashkent ·",
      "Сделано в Ташкенте": "Made in Tashkent",
      Вечер: "Evening",
      "Вы уже дома. Клиент только вспомнил про заказ.":
        "You’re already home. The customer has just remembered the order.",
      "Replyra отвечает вашим клиентам в Telegram и в чате на сайте — на узбекском, русском и английском. Круглосуточно, по вашему прайсу и правилам.":
        "Replyra answers your customers on Telegram and in the chat on your site — in Uzbek, Russian and English. Around the clock, by your price list and your rules.",
    },
  }
  var I18N_HTML = {
    uz: {
      h1: 'Doʻkoningiz yopiq.<br />Agentingiz — <span class="gold">yoʻq.</span>',
      lead: "Replyra — bu yordamchi (biz uni agent deymiz), u xaridorlaringizga telefonda <b>oʻzi javob beradi</b>. Siz ishingiz bilan bandsiz — u savollarga javob beradi. Kunduzi ham, kechasi ham.",
      statement:
        'Xabarlarning yarmi biznes <span class="gold-w">allaqachon yopilganda</span> keladi.',
    },
    en: {
      h1: 'Your shop is closed.<br />Your agent <span class="gold">isn’t.</span>',
      lead: "Replyra is an assistant — we call it an agent — that <b>answers your customers itself</b>, right in their messenger. You get on with the business; it handles the questions. Day and night.",
      statement:
        'Half of all messages arrive when the business is <span class="gold-w">already closed.</span>',
    },
  }
  var L = {
    ru: {
      phases: ["Вечер", "Глубокая ночь", "Скоро рассвет", "Утро"],
      allCh: "Все каналы",
      sec: " сек",
      captions: [
        "Вы уже дома. Клиент только вспомнил про заказ.",
        "Витрина спит. Вопросы — нет.",
        "Глубокая ночь. Ответ — за секунды, как днём.",
        "Скоро утро. Кто-то уже записывается на приём.",
        "Магазин открывается. Заявки уже ждут.",
      ],
      toasts: [
        "<b>Новая заявка</b> · Виджет сайта",
        "02:34 · клиент из Чиланзара получил ответ за <b>4 секунды</b>",
        "<b>Запись на 9:00</b> — пока вы спали",
      ],
      demo: [
        ["user", "uz", "Assalomu alaykum! Bu koʻylakdan bormi?"],
        ["agent", "uz", "Va alaykum assalom! Ha, bor. Qaysi oʻlcham kerak?"],
        ["user", "", "XL. Сколько стоит?"],
        ["agent", "", "XL есть. 320 000 сум. Доставка по Ташкенту — 25 000 сум, 1–2 дня."],
        ["user", "", "А если размер не подойдёт?"],
        [
          "agent",
          "",
          "Вернём в течение 10 дней с чеком — деньги тем же способом, которым вы платили.",
        ],
        ["user", "", "Хорошо, оформляйте на Чиланзар"],
        [
          "agent",
          "",
          "Записал: платье XL, доставка на Чиланзар — 345 000 сум. Утром менеджер подтвердит время, заявка уже у него.",
        ],
      ],
    },
    uz: {
      phases: ["Kechqurun", "Tun yarmi", "Tong yaqin", "Ertalab"],
      allCh: "Barcha kanallar",
      sec: " soniya",
      captions: [
        "Siz uydasiz. Mijoz esa endi buyurtmani esladi.",
        "Vitrina uxlaydi. Savollar — yoʻq.",
        "Tun yarmi. Javob — kunduzgidek, soniyalarda.",
        "Tong yaqin. Kimdir allaqachon qabulga yozilyapti.",
        "Doʻkon ochilyapti. Arizalar allaqachon kutmoqda.",
      ],
      toasts: [
        "<b>Yangi ariza</b> · Sayt vidjeti",
        "02:34 · Chilonzordagi mijoz <b>4 soniyada</b> javob oldi",
        "<b>9:00 ga yozildi</b> — siz uxlaganingizda",
      ],
      demo: [
        ["user", "uz", "Assalomu alaykum! Bu koʻylakdan bormi?"],
        ["agent", "uz", "Va alaykum assalom! Ha, bor. Qaysi oʻlcham kerak?"],
        ["user", "", "XL. Сколько стоит?"],
        ["agent", "", "XL есть. 320 000 сум. Доставка по Ташкенту — 25 000 сум, 1–2 дня."],
        ["user", "", "А если размер не подойдёт?"],
        [
          "agent",
          "",
          "Вернём в течение 10 дней с чеком — деньги тем же способом, которым вы платили.",
        ],
        ["user", "", "Хорошо, оформляйте на Чиланзар"],
        [
          "agent",
          "",
          "Записал: платье XL, доставка на Чиланзар — 345 000 сум. Утром менеджер подтвердит время, заявка уже у него.",
        ],
      ],
    },
    en: {
      phases: ["Evening", "Deep night", "Before dawn", "Morning"],
      allCh: "All channels",
      sec: " sec",
      captions: [
        "You’re already home. The customer has just remembered the order.",
        "The shop window sleeps. The questions don’t.",
        "Deep night. An answer in seconds, same as at noon.",
        "Morning is close. Someone is already booking an appointment.",
        "The shop opens. The leads are already waiting.",
      ],
      toasts: [
        "<b>New lead</b> · Website widget",
        "02:34 · a customer in Chilanzar got an answer in <b>4 seconds</b>",
        "<b>Booked for 9:00</b> — while you slept",
      ],
      demo: [
        ["user", "uz", "Assalomu alaykum! Bu koʻylakdan bormi?"],
        ["agent", "uz", "Va alaykum assalom! Ha, bor. Qaysi oʻlcham kerak?"],
        ["user", "", "XL. How much is it?"],
        ["agent", "", "XL is in stock. 320,000 UZS. Delivery in Tashkent — 25,000 UZS, 1–2 days."],
        ["user", "", "And if the size doesn’t fit?"],
        [
          "agent",
          "",
          "You can return it within 10 days with the receipt — refunded the same way you paid.",
        ],
        ["user", "", "Alright, ship it to Chilanzar"],
        [
          "agent",
          "",
          "Noted: dress XL, delivery to Chilanzar — 345,000 UZS. A manager will confirm the time in the morning, the order is already with them.",
        ],
      ],
    },
  }
  if (opts && opts.extraI18n) {
    I18N.uz = Object.assign({}, I18N.uz, opts.extraI18n.uz)
    I18N.en = Object.assign({}, I18N.en, opts.extraI18n.en)
  }
  var LANG = "ru"

  /* ---- переключение языка: тексты страницы + строки сценария ---- */
  var i18nNodes = []
  ;(() => {
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (nd) => {
        var pa = nd.parentNode
        if (!pa || pa.nodeName === "SCRIPT" || pa.nodeName === "STYLE")
          return NodeFilter.FILTER_REJECT
        if (pa.closest && pa.closest("[data-i18n]")) return NodeFilter.FILTER_REJECT
        return nd.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT
      },
    })
    while (w.nextNode()) {
      var nd = w.currentNode
      nd.__ru = nd.nodeValue
      i18nNodes.push(nd)
    }
    root.querySelectorAll("[data-i18n]").forEach((el) => {
      el.__ru = el.innerHTML
    })
  })()
  var langBtns = Array.prototype.slice.call(root.querySelectorAll(".lang-btn"))
  var LANG_ORDER = ["uz", "ru", "en"]
  var LANG_LABEL = { ru: "Язык интерфейса", uz: "Interfeys tili", en: "Interface language" }
  function applyLang(l, initial) {
    LANG = l
    document.documentElement.lang = l
    var dict = I18N[l] || null
    i18nNodes.forEach((nd) => {
      var src = nd.__ru,
        key = src.trim(),
        val = dict ? dict[key.replace(/\u00a0/g, " ")] : null
      if (!val) {
        if (nd.nodeValue !== src) nd.nodeValue = src
        return
      }
      nd.nodeValue = src.slice(0, src.indexOf(key)) + val + src.slice(src.indexOf(key) + key.length)
    })
    root.querySelectorAll("[data-i18n]").forEach((el) => {
      var k = el.getAttribute("data-i18n")
      el.innerHTML = l === "ru" || !I18N_HTML[l] || !I18N_HTML[l][k] ? el.__ru : I18N_HTML[l][k]
    })
    langBtns.forEach((b) => {
      var on = b.getAttribute("data-lang") === l
      b.classList.toggle("is-on", on)
      if (on) b.setAttribute("aria-pressed", "true")
      else b.removeAttribute("aria-pressed")
    })
    var box = document.getElementById("lang")
    if (box) {
      box.setAttribute("aria-label", LANG_LABEL[l] || LANG_LABEL.ru)
      // data-on двигает золотой бегунок сегмент-переключателя (см. .lang::before)
      box.setAttribute("data-on", l)
    }
    try {
      sessionStorage.rplLang = l
    } catch (e) {}
    if (!initial) onLangSwitched()
  }
  var onLangSwitched = () => {}
  langBtns.forEach((b) => {
    b.addEventListener("click", () => {
      var l = b.getAttribute("data-lang")
      // на узком экране виден только активный язык — нажатие ведёт по кругу
      if (l === LANG) l = LANG_ORDER[(LANG_ORDER.indexOf(LANG) + 1) % LANG_ORDER.length]
      applyLang(l)
    })
  })
  document.documentElement.lang = "ru"
  var startLang = initialLang
  try {
    if (sessionStorage.rplLang) startLang = sessionStorage.rplLang
  } catch (e) {}
  if (startLang && startLang !== "ru") applyLang(startLang, true)

  /* ---- Переключатель периода оплаты (тарифы) ----
   * Цена .price[data-uzs] пересчитывается под выбранный период и текущий язык.
   * Скидки соответствуют BILLING_PERIODS (@replyra/shared). Перерисовка — по
   * клику периода И при смене языка (через onLangSwitched). */
  var PLAN_MONTHS = 1
  var PP_DISC = { 1: 0, 3: 10, 12: 20 }
  var PP_CUR = { ru: "сум", uz: "soʻm", en: "UZS" }
  var PP_PER = { ru: "/мес", uz: "/oyiga", en: "/mo" }
  var PP_NUMLOC = { ru: "ru-RU", uz: "ru-RU", en: "en-US" }
  var ppPriceEls = Array.prototype.slice.call(root.querySelectorAll(".price[data-uzs]"))
  var ppBtns = Array.prototype.slice.call(root.querySelectorAll("#planPeriods .pp-btn"))
  function ppMoney(uzs, lang) {
    return uzs.toLocaleString(PP_NUMLOC[lang] || "ru-RU").replace(/ /g, " ")
  }
  function renderPlanPrices() {
    var m = PLAN_MONTHS
    var disc = PP_DISC[m] || 0
    var lang = LANG
    var cur = PP_CUR[lang] || PP_CUR.ru
    var per = PP_PER[lang] || PP_PER.ru
    ppPriceEls.forEach(function (el) {
      var base = Number(el.getAttribute("data-uzs")) || 0
      if (!base) return
      var total = Math.round(base * m * (1 - disc / 100))
      if (m === 1) {
        el.innerHTML = ppMoney(total, lang) + " " + cur + "<small>" + per + "</small>"
      } else {
        var perMonth = Math.round(total / m)
        el.innerHTML =
          ppMoney(total, lang) +
          " " +
          cur +
          "<small class='pp-eq'>≈ " +
          ppMoney(perMonth, lang) +
          " " +
          cur +
          per +
          "</small>"
      }
    })
  }
  ppBtns.forEach(function (b) {
    b.addEventListener("click", function () {
      PLAN_MONTHS = Number(b.getAttribute("data-months")) || 1
      ppBtns.forEach(function (x) {
        var on = x === b
        x.classList.toggle("is-on", on)
        if (on) x.setAttribute("aria-pressed", "true")
        else x.removeAttribute("aria-pressed")
      })
      renderPlanPrices()
    })
  })
  renderPlanPrices() // первичная отрисовка; перерисовку при смене языка делает onLangSwitched (ниже)

  /* ---- «Войти» → «Панель управления», когда сессия уже живая ----
   * Кука HttpOnly, из JS её не видно — спрашиваем get-session у API (в проде
   * это same-origin через /backend-прокси, куки уходят сами). API молчит или
   * сессии нет — кнопка остаётся «Войти», ничего не мигает и не ломается. */
  // .menu-login — тот же «Войти» внутри бургер-меню на узких экранах.
  var loginLinks = Array.prototype.slice.call(root.querySelectorAll(".nav-login, .menu-login"))
  if (loginLinks.length) {
    fetch(((opts && opts.apiUrl) || "") + "/api/auth/get-session", { credentials: "include" })
      .then(function (r) {
        return r.ok ? r.json() : null
      })
      .then(function (s) {
        if (disposed || !s || !s.user) return
        loginLinks.forEach(function (navLogin) {
          var nd = navLogin.firstChild
          if (nd && nd.nodeType === 3) {
            // __ru — «исходник» узла для словаря applyLang: меняем его, и
            // переключатель языков переводит уже новую надпись.
            nd.__ru = "Панель управления"
            nd.nodeValue = nd.__ru
          }
          navLogin.setAttribute(
            "href",
            (navLogin.getAttribute("href") || "").replace(/\/login$/, "/app/dashboard"),
          )
        })
        if (LANG !== "ru") applyLang(LANG, true)
      })
      .catch(function () {})
  }

  /* ---- пословная разметка на месте: текст живёт в HTML, спаны — прогрессивное улучшение ---- */
  function wrapWords(root, cls, onSpan) {
    function walk(node, inherited) {
      if (node.nodeType === 3) {
        var frag = document.createDocumentFragment()
        node.textContent.split(/(\s+)/).forEach((part) => {
          if (!part) return
          if (/^\s+$/.test(part)) {
            frag.appendChild(document.createTextNode(part))
            return
          }
          var s = document.createElement("span")
          s.className = cls + (inherited ? " gold" : "")
          s.textContent = part
          onSpan(s)
          frag.appendChild(s)
        })
        node.parentNode.replaceChild(frag, node)
      } else if (node.nodeType === 1 && node.tagName !== "BR") {
        var gold =
          inherited ||
          (node.classList && (node.classList.contains("gold") || node.classList.contains("gold-w")))
        Array.prototype.slice.call(node.childNodes).forEach((ch) => {
          walk(ch, gold)
        })
      }
    }
    Array.prototype.slice.call(root.childNodes).forEach((ch) => {
      walk(ch, false)
    })
  }
  var h1 = document.getElementById("h1")
  var wi = 0
  wrapWords(h1, "w", (s) => {
    s.style.animationDelay = 0.88 + wi * 0.07 + "s"
    wi++
  })
  var stText = document.getElementById("statementText")
  var stWords = []
  wrapWords(stText, "sw", (s) => {
    stWords.push(s)
  })

  /* ---- небо ---- */
  var sky = document.getElementById("sky")
  var ctx = sky.getContext("2d")
  var W,
    H,
    dpr = 1,
    stars = [],
    meteors = []
  function resize() {
    dpr = Math.min(2, devicePixelRatio || 1)
    W = sky.width = innerWidth * dpr
    H = sky.height = innerHeight * dpr
  }
  resize()
  winOn("resize", () => {
    resize()
    if (reduced) drawSky(0.15, 0)
  })
  for (var i = 0; i < 140; i++)
    stars.push({
      x: Math.random(),
      y: Math.random(),
      r: 0.5 + Math.random() * 1.4,
      tw: Math.random() * 6.28,
      sp: 0.15 + Math.random() * 0.55,
    })
  var KEYS = [
    [
      [11, 18, 32],
      [22, 35, 61],
    ],
    [
      [6, 10, 19],
      [13, 21, 38],
    ],
    [
      [10, 17, 32],
      [42, 46, 84],
    ],
    [
      [30, 46, 84],
      [199, 124, 64],
    ],
  ]
  function lerp(a, b, t) {
    return a + (b - a) * t
  }
  function mix(c1, c2, t) {
    return (
      "rgb(" +
      Math.round(lerp(c1[0], c2[0], t)) +
      "," +
      Math.round(lerp(c1[1], c2[1], t)) +
      "," +
      Math.round(lerp(c1[2], c2[2], t)) +
      ")"
    )
  }
  var skyLastT = 0
  function drawSky(p, time) {
    p = Math.max(0, Math.min(1, p))
    var dt = skyLastT ? Math.min(3, (time - skyLastT) / 16.7) : 1
    skyLastT = time
    // ночь держится почти всю страницу, тёплый рассвет включается на последних экранах
    var pk = Math.pow(p, 2.6)
    var seg = Math.min(2.9999, pk * 3),
      ki = Math.floor(seg),
      t = seg - ki
    var g = ctx.createLinearGradient(0, 0, 0, H)
    g.addColorStop(0, mix(KEYS[ki][0], KEYS[ki + 1][0], t))
    g.addColorStop(1, mix(KEYS[ki][1], KEYS[ki + 1][1], t))
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)

    var starAlpha = Math.max(0, 1 - Math.max(0, pk - 0.62) / 0.3)
    if (starAlpha > 0.01) {
      for (var s = 0; s < stars.length; s++) {
        var st = stars[s]
        var tw = reduced ? 0.75 : 0.55 + 0.45 * Math.sin(time / 900 + st.tw)
        var y = (st.y * H - Math.max(0, scrollY) * dpr * st.sp * 0.12) % H
        if (y < 0) y += H
        ctx.globalAlpha = starAlpha * tw * 0.9
        ctx.fillStyle = "#cdd9f2"
        ctx.beginPath()
        ctx.arc(st.x * W, y, st.r * dpr, 0, 6.28)
        ctx.fill()
      }
      ctx.globalAlpha = 1
    }

    // луна идёт пологой дугой в самой верхней полосе неба — под шапкой и над контентом секций
    var narrow = W / dpr < 760
    var mx = (narrow ? 0.6 + pk * 0.3 : 0.16 + pk * 0.68) * W
    var my = (0.125 - Math.sin(pk * Math.PI) * 0.042) * H
    var mr = (narrow ? 12 : 15) * dpr
    var moonA = Math.max(0, 1 - Math.max(0, pk - 0.5) / 0.32) * 0.72
    if (moonA > 0.01) {
      ctx.save()
      ctx.globalAlpha = moonA
      var mg = ctx.createRadialGradient(mx - mr * 0.35, my - mr * 0.35, mr * 0.15, mx, my, mr)
      mg.addColorStop(0, "#f6f9ff")
      mg.addColorStop(0.72, "#dde5f6")
      mg.addColorStop(1, "#aebbd6")
      ctx.shadowColor = "rgba(206, 222, 255, 0.5)"
      ctx.shadowBlur = 22 * dpr
      ctx.fillStyle = mg
      ctx.beginPath()
      ctx.arc(mx, my, mr, 0, 6.28)
      ctx.fill()
      ctx.restore()
    }

    // рассветное зарево снизу
    var glow = Math.max(0, (pk - 0.72) / 0.28)
    if (glow > 0) {
      var gg = ctx.createRadialGradient(W * 0.5, H * 1.15, 0, W * 0.5, H * 1.15, H * 0.9)
      gg.addColorStop(0, "rgba(246, 160, 80," + 0.5 * glow + ")")
      gg.addColorStop(1, "rgba(246, 160, 80, 0)")
      ctx.fillStyle = gg
      ctx.fillRect(0, 0, W, H)
    }

    // метеоры
    if (!reduced && starAlpha > 0.2 && Math.random() < 0.006 * dt && meteors.length < 2) {
      meteors.push({
        x: Math.random() * W * 0.8 + W * 0.1,
        y: Math.random() * H * 0.3,
        vx: (3 + Math.random() * 3) * dpr,
        vy: (1.6 + Math.random() * 1.4) * dpr,
        life: 1,
      })
    }
    for (var mI = meteors.length - 1; mI >= 0; mI--) {
      var mt = meteors[mI]
      mt.x += mt.vx * 4 * dt
      mt.y += mt.vy * 4 * dt
      mt.life -= 0.025 * dt
      if (mt.life <= 0) {
        meteors.splice(mI, 1)
        continue
      }
      var grd = ctx.createLinearGradient(mt.x, mt.y, mt.x - mt.vx * 16, mt.y - mt.vy * 16)
      grd.addColorStop(0, "rgba(233, 238, 248," + 0.8 * mt.life * starAlpha + ")")
      grd.addColorStop(1, "rgba(233, 238, 248, 0)")
      ctx.strokeStyle = grd
      ctx.lineWidth = 1.6 * dpr
      ctx.beginPath()
      ctx.moveTo(mt.x, mt.y)
      ctx.lineTo(mt.x - mt.vx * 16, mt.y - mt.vy * 16)
      ctx.stroke()
    }
  }

  /* светлячки над городом (видны у героя) */
  var flySprite = document.createElement("canvas")
  ;(() => {
    flySprite.width = flySprite.height = 64
    var fctx = flySprite.getContext("2d")
    var fg = fctx.createRadialGradient(32, 32, 2, 32, 32, 30)
    fg.addColorStop(0, "rgba(255, 216, 148, 1)")
    fg.addColorStop(0.35, "rgba(246, 183, 92, 0.55)")
    fg.addColorStop(1, "rgba(246, 183, 92, 0)")
    fctx.fillStyle = fg
    fctx.fillRect(0, 0, 64, 64)
  })()
  var flies = []
  for (var fi = 0; fi < 12; fi++)
    flies.push({
      x: Math.random(),
      y: 0.3 + Math.random() * 0.55,
      ph: Math.random() * 6.28,
      sp: 0.4 + Math.random() * 0.8,
    })
  function drawFlies(time, hp) {
    var vis = 1 - Math.min(1, hp * 1.7)
    if (vis <= 0.02) return
    for (var i2 = 0; i2 < flies.length; i2++) {
      var f = flies[i2]
      var fx = (f.x + Math.sin((time / 4200) * f.sp + f.ph) * 0.045) * W
      var fy = (f.y + Math.cos((time / 5100) * f.sp + f.ph * 1.7) * 0.05) * H
      var tw = 0.3 + 0.7 * Math.abs(Math.sin((time / 950) * f.sp + f.ph))
      var sz = (10 + tw * 12) * dpr
      ctx.globalAlpha = vis * tw * 0.8
      ctx.drawImage(flySprite, fx - sz / 2, fy - sz / 2, sz, sz)
    }
    ctx.globalAlpha = 1
  }

  var pointerMoved = false,
    lastMoveT = 0

  /* созвездия: звёзды рядом с курсором соединяются */
  function drawConstellations(time) {
    if (!fine || !pointerMoved) return
    // линии живут только рядом с курсором и гаснут, когда мышь замерла
    var idle = Math.max(0, 1 - Math.max(0, time - lastMoveT - 900) / 700)
    if (idle <= 0.02) return
    var pAll = Math.min(1, Math.max(0, scrollY) / Math.max(1, docH))
    var sA = Math.max(0, 1 - Math.max(0, Math.pow(pAll, 2.6) - 0.62) / 0.3) * idle
    if (sA <= 0.05) return
    var R = 120 * dpr
    var cx = lx * dpr,
      cy = ly * dpr
    var near = []
    for (var s = 0; s < stars.length && near.length < 6; s++) {
      var st = stars[s]
      var sy = (st.y * H - Math.max(0, scrollY) * dpr * st.sp * 0.12) % H
      if (sy < 0) sy += H
      var sx = st.x * W
      var dx = sx - cx,
        dy = sy - cy
      var d = Math.sqrt(dx * dx + dy * dy)
      if (d < R) near.push([sx, sy, d])
    }
    ctx.lineWidth = 0.8 * dpr
    for (var a = 0; a < near.length; a++) {
      for (var b = a + 1; b < near.length; b++) {
        var al = (1 - Math.max(near[a][2], near[b][2]) / R) * 0.16 * sA
        if (al <= 0.02) continue
        ctx.strokeStyle = "rgba(205, 217, 242," + al.toFixed(3) + ")"
        ctx.beginPath()
        ctx.moveTo(near[a][0], near[a][1])
        ctx.lineTo(near[b][0], near[b][1])
        ctx.stroke()
      }
    }
  }

  /* ---- зерно плёнки ---- */
  var gr = document.createElement("canvas")
  gr.width = gr.height = 128
  var gctx = gr.getContext("2d")
  var gdata = gctx.createImageData(128, 128)
  for (var gi = 0; gi < gdata.data.length; gi += 4) {
    var v = 100 + Math.random() * 155
    gdata.data[gi] = gdata.data[gi + 1] = gdata.data[gi + 2] = v
    gdata.data[gi + 3] = 255
  }
  gctx.putImageData(gdata, 0, 0)
  document.getElementById("grain").style.background = "url(" + gr.toDataURL() + ")"

  /* ---- FAQ-аккордеон (работает и при reduced motion) ---- */
  root.classList.add("faq-js")
  var qas = Array.prototype.slice.call(root.querySelectorAll(".qa"))
  qas.forEach((qa) => {
    var q = qa.querySelector(".qa-q")
    q.addEventListener("click", () => {
      var wasOpen = qa.classList.contains("open")
      qas.forEach((o) => {
        o.classList.remove("open")
        o.querySelector(".qa-q").setAttribute("aria-expanded", "false")
      })
      if (!wasOpen) {
        qa.classList.add("open")
        q.setAttribute("aria-expanded", "true")
      }
    })
  })
  if (qas[0]) {
    qas[0].classList.add("open")
    qas[0].querySelector(".qa-q").setAttribute("aria-expanded", "true")
  }

  /* ---- звук ночи (по желанию, выключен по умолчанию) ---- */
  var audioCtx = null,
    soundOn = false
  function popSound() {}
  function tickSound() {}

  /* ---- живое демо: диалог покупателя и агента играет сам ---- */
  var demoChat = document.getElementById("demoChat")
  var demoRun = 0
  function demoScroll() {
    if (demoChat.scrollTo)
      demoChat.scrollTo({ top: demoChat.scrollHeight, behavior: reduced ? "auto" : "smooth" })
    else demoChat.scrollTop = demoChat.scrollHeight
  }
  function demoBubble(cls, lang) {
    var d = document.createElement("div")
    d.className = "dm " + cls
    if (lang) d.setAttribute("lang", lang)
    demoChat.appendChild(d)
    return d
  }
  function demoAgent(step, next, run) {
    var typing = demoBubble("dm-agent dm-typing", null)
    typing.innerHTML =
      '<span class="dm-label">Replyra</span><span class="dots"><i></i><i></i><i></i></span>'
    demoScroll()
    setTimeout(
      () => {
        if (run !== demoRun) return
        typing.remove()
        var b = demoBubble("dm-agent", step.lang)
        b.innerHTML =
          '<span class="dm-label">Replyra</span><span class="dm-txt"></span><span class="dm-caret"></span>'
        var txt = b.querySelector(".dm-txt"),
          caret = b.querySelector(".dm-caret")
        function done() {
          caret.remove()
          setTimeout(() => {
            if (run === demoRun) next()
          }, 950)
        }
        if (reduced) {
          txt.textContent = step.text
          done()
          return
        }
        var i = 0
        ;(function tick() {
          txt.textContent = step.text.slice(0, ++i)
          demoChat.scrollTop = demoChat.scrollHeight
          if (run !== demoRun) return
          if (i < step.text.length) setTimeout(tick, 13 + Math.random() * 22)
          else done()
        })()
      },
      reduced ? 60 : 780,
    )
  }
  function demoPlay(i, run) {
    if (run === undefined) run = demoRun
    if (run !== demoRun) return
    var script = L[LANG].demo
    if (i >= script.length) return
    var row = script[i]
    var step = { who: row[0], lang: row[1] || null, text: row[2] }
    var next = () => {
      demoPlay(i + 1, run)
    }
    if (step.who === "user") {
      var b = demoBubble("dm-user", step.lang)
      b.textContent = step.text
      demoScroll()
      setTimeout(
        () => {
          if (run === demoRun) next()
        },
        reduced ? 60 : 620,
      )
    } else demoAgent(step, next, run)
  }
  /* Спросили живого агента — сценарный диалог больше не имеет права
     перебивать. Наблюдатель за видимостью срабатывает с задержкой в 500 мс, и
     если посетитель дотянулся до чипа раньше (клавиатурой, ссылкой #demo,
     быстрым скроллом), отложенный старт затирал НАСТОЯЩИЙ ответ подставным
     диалогом — ровно то место, ради которого лендинг и написан. */
  var liveAsked = false
  function startDemo() {
    if (!demoChat || liveAsked) return
    demoRun++
    demoChat.innerHTML = ""
    demoPlay(0, demoRun)
  }
  var demoBox = document.querySelector(".demo-box")
  if (demoBox) {
    var demoIo = obsTrack(
      new IntersectionObserver(
        (entries) => {
          entries.forEach((e) => {
            if (!e.isIntersecting) return
            demoIo.disconnect()
            setTimeout(startDemo, reduced ? 0 : 500)
          })
        },
        { threshold: 0.25 },
      ),
    )
    demoIo.observe(demoBox)
  }

  /* ── Живое демо (прод-дополнение к концепту): чипы с реальными вопросами.
   * Клик шлёт вопрос в /demo/ask — публичный эндпоинт с белым списком и
   * лимитами — и печатает НАСТОЯЩИЙ ответ агента по демо-базе знаний.
   * API недоступен — чипы не появятся, сценарный диалог остаётся как был. ── */
  var API_URL = (opts && opts.apiUrl) || ""
  var demoAsk = document.getElementById("demoAsk")
  var demoChips = document.getElementById("demoAskChips")
  function askLive(q, chip) {
    if (chip.classList.contains("busy")) return
    liveAsked = true
    demoRun++
    var run = demoRun
    demoChat.innerHTML = ""
    chip.classList.add("busy")
    var u = demoBubble("dm-user", null)
    u.textContent = q.text
    demoScroll()
    var typing = demoBubble("dm-agent dm-typing", null)
    typing.innerHTML = '<span class="dm-label">Replyra</span><span class="dots"><i></i><i></i><i></i></span>'
    demoScroll()
    fetch(API_URL + "/demo/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ q: q.id }),
    })
      .then(function (r) { return r.json() })
      .then(function (d) {
        if (run !== demoRun || disposed) return
        typing.remove()
        chip.classList.remove("busy")
        if (!d || !d.text) { liveAsked = false; startDemo(); return }
        var b = demoBubble("dm-agent", null)
        b.innerHTML = '<span class="dm-label">Replyra</span><span class="dm-txt"></span><span class="dm-caret"></span>'
        var txt = b.querySelector(".dm-txt"), caret = b.querySelector(".dm-caret")
        if (reduced) { txt.textContent = d.text; caret.remove(); return }
        var i = 0
        ;(function tick() {
          if (run !== demoRun || disposed) return
          txt.textContent = d.text.slice(0, ++i)
          demoChat.scrollTop = demoChat.scrollHeight
          if (i < d.text.length) setTimeout(tick, 12 + Math.random() * 18)
          else caret.remove()
        })()
      })
      .catch(function () {
        if (run !== demoRun || disposed) return
        typing.remove()
        chip.classList.remove("busy")
        // Живой ответ не состоялся — возвращаем сценарий, иначе в окне
        // остались бы вопрос посетителя и пустота под ним.
        liveAsked = false
        startDemo()
      })
  }
  if (API_URL && demoAsk && demoChips && demoChat) {
    fetch(API_URL + "/demo/questions")
      .then(function (r) { if (!r.ok) throw 0; return r.json() })
      .then(function (d) {
        if (disposed || !d || !d.questions || !d.questions.length) return
        // `enabled` — серверный признак «демо-база засеяна» (DEMO_WORKSPACE_ID).
        // Список вопросов приходит ВСЕГДА, он статический, поэтому проверки
        // d.questions.length было мало: на проде без засеянной базы чипы
        // показывались, обещали «агент ответит по-настоящему», а /demo/ask
        // отдавал 503 — пользователь видел точки и подставной скриптовый
        // диалог вместо ответа. Нет базы — не зовём.
        if (!d.enabled) return
        d.questions.forEach(function (q) {
          var b = document.createElement("button")
          b.type = "button"
          b.className = "demo-chip"
          b.textContent = q.text
          b.addEventListener("click", function () { askLive(q, b) })
          demoChips.appendChild(b)
        })
        demoAsk.hidden = false
      })
      .catch(function () {})
  }

  var docH = 1,
    galMaxX = 0
  function measure() {
    if (root.classList.contains("js")) {
      var trackEl = document.getElementById("track")
      var galEl = document.getElementById("gallery")
      galMaxX = Math.max(0, trackEl.scrollWidth - innerWidth)
      galEl.style.height = innerHeight + galMaxX + "px"
    }
    docH = document.documentElement.scrollHeight - innerHeight
  }
  measure()
  var lastW = innerWidth
  winOn("resize", () => {
    if (innerWidth === lastW) return // на телефоне прячется адресная строка — высота меняется, вёрстка нет
    lastW = innerWidth
    measure()
  })
  winOn("orientationchange", measure)
  winOn("load", measure)

  // шапка темнеет при скролле и без анимаций
  var navEl = document.getElementById("nav")
  winOn(
    "scroll",
    () => {
      navEl.classList.toggle("scrolled", scrollY > 40)
    },
    { passive: true },
  )

  /* ---- бургер: до 900px ссылки шапки живут в выпадающем меню ----
   * До него «Цены» и «FAQ» с телефона были достижимы только через подвал.
   * Врезка ДО раннего выхода reduced-motion — меню нужно и без анимаций. */
  var burgerBtn = document.getElementById("navBurger")
  var navLinksEl = document.getElementById("navLinks")
  if (burgerBtn && navLinksEl) {
    var BURGER_LABEL = { ru: "Меню", uz: "Menyu", en: "Menu" }
    var closeNavMenu = function () {
      navEl.classList.remove("menu-open")
      burgerBtn.setAttribute("aria-expanded", "false")
    }
    burgerBtn.addEventListener("click", function () {
      var open = !navEl.classList.contains("menu-open")
      navEl.classList.toggle("menu-open", open)
      burgerBtn.setAttribute("aria-expanded", open ? "true" : "false")
      burgerBtn.setAttribute("aria-label", BURGER_LABEL[LANG] || BURGER_LABEL.ru)
    })
    // тап по ссылке закрывает меню (якорная прокрутка остаётся нативной)
    navLinksEl.addEventListener("click", function (e) {
      if (e.target && e.target.closest && e.target.closest("a")) closeNavMenu()
    })
    winOn("keydown", function (e) {
      if (e.key === "Escape") closeNavMenu()
    })
    disposers.push(closeNavMenu)
  }

  // повторный визит в этой сессии — без занавеса
  try {
    if (sessionStorage.rplSeen) {
      var cEl = root.querySelector(".curtain")
      if (cEl) cEl.remove()
    }
    sessionStorage.rplSeen = "1"
  } catch (e2) {}

  if (reduced) {
    drawSky(0.15, 0)
    return dispose
  }
  root.classList.add("js")
  measure()

  /* ---- элементы ---- */
  var nav = document.getElementById("nav")
  var navClock = document.getElementById("navClock")
  var heroPin = document.getElementById("heroPin")
  var heroImg = document.getElementById("heroImg")
  var heroContent = document.getElementById("heroContent")
  var statement = document.getElementById("statement")
  var shift = document.getElementById("shift")
  var bigClock = document.getElementById("bigClock")
  var clockCaption = document.getElementById("clockCaption")
  var channelPill = document.getElementById("channelPill")
  var nightCount = document.getElementById("nightCount")
  var chatList = document.getElementById("chatList")
  var msgs = Array.prototype.slice.call(chatList.querySelectorAll(".m"))
  var seps = Array.prototype.slice.call(chatList.querySelectorAll(".m-sep"))
  var phone = document.getElementById("phone")
  var gallery = document.getElementById("gallery")
  var track = document.getElementById("track")
  var galleryBar = document.getElementById("galleryBar")
  var dawnImg = document.getElementById("dawnImg")
  var railFill = document.getElementById("railFill")
  var rail = document.getElementById("rail")
  var lantern = document.getElementById("lantern")
  var sbTime = document.getElementById("sbTime")
  var sbBatPct = document.getElementById("sbBatPct")
  var sbBatFill = document.getElementById("sbBatFill")
  var lsTime = document.getElementById("lsTime")
  var pbanner = document.getElementById("pbanner")
  var pbIcon = document.getElementById("pbIcon")
  var pbTitle = document.getElementById("pbTitle")
  var reflect = document.getElementById("reflect")
  var phaseWord = document.getElementById("phaseWord")
  var skipNight = document.getElementById("skipNight")
  var E = { s: 0.86, rx: 14, o: 0.35 }
  var kickT = -1,
    lastYv = scrollY
  var nprog = document.getElementById("nprog")

  /* таймлайн ночи на рейле */
  var RAIL_TIMES = [
    ["21:47", 0.05],
    ["23:15", 0.24],
    ["02:34", 0.47],
    ["06:12", 0.7],
    ["08:59", 0.97],
  ]
  RAIL_TIMES.forEach((t) => {
    var tick = document.createElement("span")
    tick.className = "rail-tick"
    tick.style.left = t[1] * 100 + "%"
    tick.textContent = t[0]
    tick.setAttribute("data-at", t[1])
    var dot = document.createElement("span")
    dot.className = "rail-dot"
    dot.style.left = t[1] * 100 + "%"
    dot.setAttribute("data-at", t[1])
    rail.appendChild(tick)
    rail.querySelector(".nl-track").appendChild(dot)
  })
  var railDots = Array.prototype.slice.call(rail.querySelectorAll(".rail-dot, .rail-tick"))

  function prog(el) {
    var r = el.getBoundingClientRect()
    var total = el.offsetHeight - innerHeight
    return Math.min(1, Math.max(0, -r.top / Math.max(1, total)))
  }

  var capAt = [0, 0.18, 0.42, 0.66, 0.9]
  var pillAt = [
    // Ярлык канала в ночном нарративе. Instagram и WhatsApp отсюда убраны:
    // сцена выглядит как живая работа канала, а они ещё не подключены.
    [0, "Telegram"],
    [0.24, "Виджет сайта"],
    [0.47, "Telegram"],
    [0.8, null],
  ]
  // [время появления, typing-начало для агентских]
  var msgAt = [0.05, 0.115, 0.24, 0.305, 0.47, 0.535, 0.7, 0.765]
  var TYPING = 0.045

  /* тосты */
  var toastsBox = document.getElementById("toasts")
  var TOASTS = [
    [
      0.32,
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 3 5 13.5h5.5L11 21l8-10.5h-5.5L13 3z" /></svg>',
      null,
    ],
    [
      0.56,
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.6A8.2 8.2 0 0 1 9.4 4a8.6 8.6 0 1 0 10.6 10.6z" /></svg>',
      null,
    ],
    [
      0.79,
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2" /><path d="M12 2.6v2.2M12 19.2v2.2M4.3 12H2.1M21.9 12h-2.2M6.5 6.5 5 5M19 19l-1.5-1.5M17.5 6.5 19 5M5 19l1.5-1.5" /></svg>',
      null,
    ],
  ]
  var toastShown = [false, false, false]
  function showToast(i) {
    if (toastShown[i]) return
    var sr = shift.getBoundingClientRect()
    if (sr.bottom < 0 || sr.top > innerHeight) {
      toastShown[i] = true
      return
    }
    toastShown[i] = true
    var t = document.createElement("div")
    t.className = "toast"
    t.innerHTML =
      '<span class="ic">' + TOASTS[i][1] + "</span><span>" + L[LANG].toasts[i] + "</span>"
    toastsBox.appendChild(t)
    tickSound()
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        t.classList.add("show")
      })
    })
    setTimeout(() => {
      t.classList.remove("show")
      setTimeout(() => {
        t.remove()
      }, 500)
    }, 3400)
  }

  var lastAnchor = -1,
    litTimer = null,
    bannerTimer = null
  var BANNERS = [
    [0.038, "tg", "Telegram"],
    [0.226, "ig", "Instagram Direct"],
    [0.456, "wa", "WhatsApp"],
  ]
  var bannerShown = [false, false, false]
  function showBanner(i) {
    if (bannerShown[i]) return
    bannerShown[i] = true
    pbIcon.className = "b-ic " + BANNERS[i][1]
    pbIcon.textContent = BANNERS[i][1].toUpperCase()
    pbTitle.textContent = BANNERS[i][2]
    pbanner.classList.add("show")
    clearTimeout(bannerTimer)
    bannerTimer = setTimeout(() => {
      pbanner.classList.remove("show")
    }, 2100)
  }
  // кусочная шкала: часы «дежурят» на каждом диалоге, совпадая с таймстемпами чата
  var TL = [
    [0, 1307],
    [0.05, 1307],
    [0.115, 1307],
    [0.24, 1395],
    [0.305, 1395],
    [0.47, 1594],
    [0.535, 1594],
    [0.7, 1812],
    [0.765, 1812],
    [0.97, 1979],
    [1.001, 1979],
  ]
  var lastShiftP = -1
  function updateShift(p) {
    if (p === lastShiftP) return
    lastShiftP = p
    var mins = 1979
    for (var ti = 0; ti < TL.length - 1; ti++) {
      if (p <= TL[ti + 1][0]) {
        var tk = (p - TL[ti][0]) / (TL[ti + 1][0] - TL[ti][0])
        mins = Math.floor(TL[ti][1] + tk * (TL[ti + 1][1] - TL[ti][1]))
        break
      }
    }
    var absMins = mins
    mins = mins % (24 * 60)
    var tstr =
      String(Math.floor(mins / 60)).padStart(2, "0") + ":" + String(mins % 60).padStart(2, "0")
    bigClock.textContent = tstr
    sbTime.textContent = tstr
    lsTime.textContent = tstr
    var bat = Math.max(19, Math.round(100 - p * 81))
    sbBatPct.textContent = bat + "%"
    sbBatFill.style.width = bat + "%"
    sbBatFill.classList.toggle("low", bat <= 30)

    // телефон просыпается перед первым сообщением
    phone.classList.toggle("awake", p >= 0.04)
    var e = Math.min(1, p / 0.05)
    E.s = 0.86 + 0.14 * e
    E.rx = 14 * (1 - e)
    E.o = 0.35 + 0.65 * e

    BANNERS.forEach((b, bi) => {
      if (p >= b[0]) showBanner(bi)
    })
    if (skipNight) skipNight.classList.toggle("on", p > 0.12 && p < 0.96)

    // фаза читается по часам сцены, а не по прогрессу прокрутки: 23:00 / 04:30 / 06:30
    phaseWord.textContent =
      L[LANG].phases[absMins < 1380 ? 0 : absMins < 1710 ? 1 : absMins < 1830 ? 2 : 3]
    for (var i = capAt.length - 1; i >= 0; i--)
      if (p >= capAt[i]) {
        clockCaption.textContent = L[LANG].captions[i]
        break
      }
    for (i = pillAt.length - 1; i >= 0; i--)
      if (p >= pillAt[i][0]) {
        channelPill.textContent = pillAt[i][1] || L[LANG].allCh
        break
      }

    seps.forEach((sp) => {
      sp.classList.toggle("on", p >= Number.parseFloat(sp.getAttribute("data-at")))
    })

    var n = 0,
      anchor = -1
    msgs.forEach((m, j) => {
      var isAgent = m.classList.contains("m-agent")
      var on = p >= msgAt[j]
      if (isAgent) {
        var typing = !on && p >= msgAt[j] - TYPING
        m.classList.toggle("typing", typing)
        if (on || typing) anchor = j
        if (on) n++
      } else if (on) anchor = Math.max(anchor, j)
      m.classList.toggle("on", on)
    })
    nightCount.textContent = String([0, 1, 5, 10, 14][n] || 0)

    var dueToast = -1
    for (var tj = 0; tj < TOASTS.length; tj++)
      if (p >= TOASTS[tj][0] && !toastShown[tj]) dueToast = tj
    if (dueToast >= 0) {
      for (tj = 0; tj < dueToast; tj++) if (p >= TOASTS[tj][0]) toastShown[tj] = true
      showToast(dueToast)
    }

    if (anchor !== lastAnchor) {
      var isNew = anchor > lastAnchor
      lastAnchor = anchor
      if (anchor >= 0) {
        if (isNew) {
          // отдача корпуса + вспышка подсветки при новом сообщении
          kickT = performance.now()
          popSound()
          phone.classList.add("lit")
          clearTimeout(litTimer)
          litTimer = setTimeout(() => {
            phone.classList.remove("lit")
          }, 700)
        }
        var last = msgs[anchor]
        var bottom = last.offsetTop + last.offsetHeight
        var visible = chatList.parentElement.clientHeight
        chatList.style.transform = "translateY(" + Math.min(0, visible - bottom - 8) + "px)"
      } else chatList.style.transform = "none"
    }

    railFill.style.width = p * 100 + "%"
    railDots.forEach((d) => {
      d.classList.toggle("hit", p >= Number.parseFloat(d.getAttribute("data-at")))
    })
  }

  /* курсор: фонарик + наклон телефона + магнитные кнопки */
  var mx = innerWidth / 2,
    my = innerHeight / 2,
    lx = mx,
    ly = my
  if (fine) {
    winOn(
      "mousemove",
      (e) => {
        mx = e.clientX
        my = e.clientY
        lantern.style.opacity = "1"
        pointerMoved = true
        lastMoveT = performance.now()
      },
      { passive: true },
    )
    // объёмный наклон карточек тарифов и историй
    root.querySelectorAll(".plan, .scard").forEach((card) => {
      card.classList.add("tilt3d")
      card.addEventListener("mousemove", (e) => {
        var r = card.getBoundingClientRect()
        var px = (e.clientX - r.left) / r.width - 0.5
        var py = (e.clientY - r.top) / r.height - 0.5
        card.style.transition = "transform 0.14s ease-out"
        card.style.transform =
          "translateY(-6px) rotateX(" +
          (-py * 6).toFixed(2) +
          "deg) rotateY(" +
          (px * 8).toFixed(2) +
          "deg)"
      })
      card.addEventListener("mouseleave", () => {
        card.style.transition = ""
        card.style.transform = ""
      })
    })
    root.querySelectorAll(".btn-mag").forEach((b) => {
      var press = ""
      function apply(e) {
        var r = b.getBoundingClientRect()
        var dx = e.clientX - (r.left + r.width / 2),
          dy = e.clientY - (r.top + r.height / 2)
        b.style.transform = "translate(" + dx * 0.07 + "px," + dy * 0.12 + "px)" + press
      }
      b.addEventListener("mousemove", apply)
      b.addEventListener("mousedown", (e) => {
        press = " scale(0.97)"
        apply(e)
      })
      b.addEventListener("mouseup", (e) => {
        press = ""
        apply(e)
      })
      b.addEventListener("mouseleave", () => {
        press = ""
        b.style.transform = ""
      })
    })
  }

  /* ---- сглаженные значения ---- */
  var S = {
    heroScale: 1.14,
    heroY: 0,
    contentY: 0,
    contentO: 1,
    trackX: 0,
    tiltX: 0,
    tiltY: 0,
    velT: 0,
  }
  function smooth(key, target, k) {
    S[key] += (target - S[key]) * k
    return S[key]
  }

  var lastStWord = -1
  function frame(time) {
    if (disposed) return
    requestAnimationFrame(frame)
    var y = scrollY

    var hp = prog(heroPin)
    drawSky(Math.min(1, y / docH), time)
    drawFlies(time, hp)
    drawConstellations(time)
    nprog.style.width = Math.min(100, (y / docH) * 100) + "%"

    if (fine) {
      lx += (mx - lx) * 0.09
      ly += (my - ly) * 0.09
      lantern.style.transform = "translate(" + lx + "px," + ly + "px)"
    }
    heroImg.style.transform =
      "scale(" +
      smooth("heroScale", 1.14 - 0.14 * hp, 0.12) +
      ") translateY(" +
      smooth("heroY", hp * 4, 0.12) +
      "%)"
    heroContent.style.opacity = String(smooth("contentO", 1 - Math.max(0, (hp - 0.45) / 0.4), 0.15))
    heroContent.style.transform = "translateY(" + smooth("contentY", -hp * 60, 0.12) + "px)"

    // karaoke
    var sp = prog(statement)
    var lit = Math.floor(Math.min(0.999, sp * 1.08) * (stWords.length + 1))
    if (lit !== lastStWord) {
      lastStWord = lit
      stWords.forEach((w, i) => {
        w.classList.toggle("lit", i < lit)
      })
    }

    // ночная смена; часы в шапке зеркалят большие
    updateShift(prog(shift))
    if (navClock && navClock.textContent !== bigClock.textContent)
      navClock.textContent = bigClock.textContent

    // телефон: въезд в сцену + наклон за курсором + инерция скролла + отдача
    var velTarget = Math.max(-6, Math.min(6, (y - lastYv) * 0.25))
    lastYv = y
    var vT = smooth("velT", velTarget, 0.1)
    var tX = 0,
      tY = 0
    if (fine) {
      tX = smooth("tiltX", (ly / innerHeight - 0.5) * -7, 0.08)
      tY = smooth("tiltY", (lx / innerWidth - 0.5) * 9, 0.08)
    }
    var kick = 0
    if (kickT > 0) {
      var kdt = (time - kickT) / 1000
      if (kdt < 0.8) kick = Math.exp(-kdt * 7) * Math.sin(kdt * 26)
      else kickT = -1
    }
    phone.style.transform =
      "rotateX(" +
      (tX + E.rx + vT + kick * 1.4) +
      "deg) rotateY(" +
      tY +
      "deg)" +
      " scale(" +
      (E.s + kick * 0.012) +
      ")"
    phone.style.opacity = String(E.o)
    reflect.style.transform =
      "translateX(" + (tY * 12 + vT * 6) + "px) translateY(" + tX * -8 + "px)"

    // горизонтальная лента + параллакс карточек
    var gp = prog(gallery)
    var maxX = galMaxX
    if (gp > 0.995) S.trackX = -maxX
    var tx = smooth("trackX", -gp * maxX, 0.2)
    track.style.transform = "translateX(" + tx + "px)"
    galleryBar.style.width = gp * 100 + "%"
    Array.prototype.forEach.call(track.children, (card) => {
      var r = card.getBoundingClientRect()
      var off = (r.left + r.width / 2 - innerWidth / 2) / innerWidth
      card.style.transform =
        "rotateY(" + off * -6 + "deg) scale(" + (1 - Math.min(0.06, Math.abs(off) * 0.12)) + ")"
    })

    // рассвет
    var dr = dawnImg.parentElement.getBoundingClientRect()
    if (dr.top < innerHeight && dr.bottom > 0) {
      var dp = Math.min(1, 1 - dr.top / innerHeight)
      dawnImg.style.transform = "scale(" + (1.1 - dp * 0.08) + ")"
      dawnImg.style.filter =
        "brightness(" + (0.55 + dp * 0.5) + ") saturate(" + (0.8 + dp * 0.25) + ")"
    }
  }
  requestAnimationFrame(frame)

  /* появления + счётчики */
  function countUp(el, kind) {
    if (kind !== "sec") return // считаем только то, что действительно число
    var t0 = null
    function step(ts) {
      if (!t0) t0 = ts
      var k = Math.min(1, (ts - t0) / 1100)
      el.textContent = Math.round((1 - Math.pow(1 - k, 3)) * 4) + L[LANG].sec
      if (k < 1) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }
  function sumUp(el) {
    var target = Number.parseInt(el.getAttribute("data-sum"), 10),
      t0 = null
    function step(ts) {
      if (!t0) t0 = ts
      var k = Math.min(1, (ts - t0) / 900)
      el.textContent = String(Math.round((1 - Math.pow(1 - k, 3)) * target))
      if (k < 1) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }
  var io = obsTrack(
    new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (!e.isIntersecting) return
          e.target.classList.add("in")
          var b = e.target.querySelector("[data-count]")
          if (b) countUp(b, b.getAttribute("data-count"))
          e.target.querySelectorAll("[data-sum]").forEach((el) => {
            el.textContent = "0"
            sumUp(el)
          })
          io.unobserve(e.target)
        })
      },
      { threshold: 0.15, rootMargin: "0px 0px -8% 0px" },
    ),
  )
  root.querySelectorAll(".reveal").forEach((el) => {
    io.observe(el)
  })

  /* смена языка: тезис пересобирается по словам, ночные подписи и демо — заново */
  onLangSwitched = () => {
    if (stText) {
      stText.innerHTML = LANG === "ru" || !I18N_HTML[LANG] ? stText.__ru : I18N_HTML[LANG].statement
      stWords = []
      wrapWords(stText, "sw", (sp) => {
        stWords.push(sp)
      })
      lastStWord = -1
    }
    lastShiftP = -1
    startDemo()
    renderPlanPrices() // цены тарифов — под новый язык (валюта/формат числа)
  }

  // Страница уже загружена к моменту init — обмерить после шрифтов.
  if (document.fonts && document.fonts.ready)
    document.fonts.ready.then(() => {
      if (!disposed) measure()
    })
  return dispose
}
