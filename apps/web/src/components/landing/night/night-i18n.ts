/**
 * Словари лендинга «Одна ночь»: русский текст → перевод.
 *
 * Вынесены из night-runtime в отдельный модуль, потому что теперь применяются
 * ДВАЖДЫ и в разных средах. Раньше перевод жил только в браузере: сервер
 * отдавал /uz и /en побайтово тем же русским HTML, а подменял текст клиентский
 * скрипт после загрузки. Поисковик, превью ссылки в Telegram и человек на
 * медленном интернете видели русскую страницу с lang="uz" — то есть узбекской
 * версии лендинга в поиске фактически не существовало, ровно у продукта,
 * который продаёт «узбекский как родной».
 *
 * Ключ — это ТРИМНУТЫЙ русский текст узла (так же ищет и рантайм).
 */
export const I18N: Record<string, Record<string, string>> = {
  uz: {
    "— скоро": "— tez orada",
    "Язык интерфейса": "Interfeys tili",
    // Подписи для программ чтения с экрана и поисковиков: alt и aria-label
    // оставались русскими на /uz и /en, потому что браузерный переводчик
    // работает только с текстовыми узлами.
    Меню: "Menyu",
    "Основная навигация": "Asosiy navigatsiya",
    "Период оплаты": "Toʻlov davri",
    "Продавец в магазине тканей на рынке Чорсу": "Chorsu bozoridagi mato doʻkoni sotuvchisi",
    "Владелица цветочной студии отвечает клиенту в мессенджере":
      "Gul studiyasi egasi messenjerda mijozga javob bermoqda",
    "Prompt Studio": "Prompt Studio",
    "База знаний": "Bilimlar bazasi",
    Каналы: "Kanallar",
    "Ташкент. Рабочий день закончился…": "Toshkent. Ish kuni tugadi…",
    Войти: "Kirish",
    "Панель управления": "Boshqaruv paneli",
    Демо: "Demo",
    Отрасли: "Sohalar",
    Цены: "Narxlar",
    "Начать бесплатно": "Bepul boshlash",
    "Ташкент. Магазины закрылись час назад": "Toshkent. Doʻkonlar bir soat oldin yopildi",
    "Посмотреть, как отвечает": "Qanday javob berishini koʻrish",
    "Задайте агенту свой вопрос": "Agentga oʻz savolingizni bering",
    "Узбекский —": "Oʻzbek tili —",
    "Запуск за": "Ishga tushirish —",
    "15 минут": "15 daqiqa",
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
    "В защищённом облаке в Европе. Чтобы агент отвечал, текст сообщения уходит ИИ-провайдеру (Google, OpenAI) — только текст диалога, без ваших логинов и платёжных данных. Размещение на серверах в Узбекистане, как требует закон «О персональных данных» (ЗРУ-547), доступно на Enterprise по договору.":
      "Yevropadagi himoyalangan bulutda. Agent javob berishi uchun xabar matni AI-provayderga (Google, OpenAI) yuboriladi — faqat suhbat matni, loginlaringiz va toʻlov maʼlumotlaringizsiz. «Shaxsiy maʼlumotlar toʻgʻrisida»gi qonun (ZRU-547) talab qilganidek Oʻzbekistondagi serverlarda joylashtirish Enterprise tarifida shartnoma boʻyicha mavjud.",
    "Можно платить через Click и Payme?": "Click va Payme orqali toʻlash mumkinmi?",
    "Да, Click и Payme. Приём оплат сейчас в подключении — до его завершения тариф активируем вручную, напишите нам.":
      "Ha, Click va Payme. Toʻlovlarni qabul qilish hozir ulanmoqda — tugagunicha tarifni qoʻlda faollashtiramiz, bizga yozing.",
    "Работает как Telegram-бот?": "Telegram-bot sifatida ishlaydimi?",
    "Да. Сегодня работают Telegram и чат на сайте. Instagram и WhatsApp подключим, как только Meta одобрит доступ.":
      "Ha. Bugun Telegram va saytdagi chat ishlaydi. Instagram va WhatsApp — Meta ruxsat bergan zahoti.",
    "Что в бесплатном тарифе?": "Bepul tarifda nima bor?",
    "Один агент, 500 сообщений в месяц, Telegram-бот и чат на сайте — бесплатно, без ограничения по времени.":
      "Bitta agent, oyiga 500 ta xabar, Telegram-bot va saytdagi chat — bepul, vaqt cheklovisiz.",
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
    Блог: "Blog",
    Документы: "Hujjatlar",
    "Публичная оферта": "Ommaviy oferta",
    "Политика конфиденциальности": "Maxfiylik siyosati",
    "Условия использования": "Foydalanish shartlari",
    "Удаление данных": "Maʼlumotlarni oʻchirish",
    "Пример разговора": "Suhbat namunasi",
    "онлайн · отвечает за секунду": "onlayn · bir soniyada javob beradi",
    "Здравствуйте! Нет, по воскресеньям выходной. Работаем с понедельника по субботу, 9:00–18:00.":
      "Assalomu alaykum! Yakshanba — dam olish kuni. Dushanbadan shanbagacha 9:00 dan 18:00 gacha ishlaymiz.",
    "А доставка по Ташкенту сколько?": "Toshkent boʻylab yetkazib berish qancha?",
    "25 000 сум, 1–2 дня. От 500 000 сум — бесплатно.":
      "25 000 soʻm, 1–2 kun. 500 000 soʻmdan boshlab — bepul.",
    "Отвечает по загруженному прайсу, а не по скрипту":
      "Skript boʻyicha emas, yuklangan narxlar roʻyxati boʻyicha javob beradi",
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
    "— скоро": "— coming soon",
    "Язык интерфейса": "Interface language",
    // Подписи для программ чтения с экрана и поисковиков: alt и aria-label
    // оставались русскими на /uz и /en, потому что браузерный переводчик
    // работает только с текстовыми узлами.
    Меню: "Menu",
    "Основная навигация": "Main navigation",
    "Период оплаты": "Billing period",
    "Продавец в магазине тканей на рынке Чорсу": "A fabric shop owner at Chorsu bazaar",
    "Владелица цветочной студии отвечает клиенту в мессенджере":
      "A flower studio owner replying to a customer in a messenger",
    "Prompt Studio": "Prompt Studio",
    "База знаний": "Knowledge base",
    Каналы: "Channels",
    "Ташкент. Рабочий день закончился…": "Tashkent. The workday is over…",
    Войти: "Log in",
    "Панель управления": "Dashboard",
    Демо: "Demo",
    Отрасли: "Industries",
    Цены: "Pricing",
    "Начать бесплатно": "Start free",
    "Ташкент. Магазины закрылись час назад": "Tashkent. The shops closed an hour ago",
    "Посмотреть, как отвечает": "See how it answers",
    "Задайте агенту свой вопрос": "Ask the agent your own question",
    "Узбекский —": "Uzbek —",
    "Запуск за": "Live in",
    "15 минут": "15 minutes",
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
    "Доставка до Чиланзара — 1–2 дня, 25 000 сум.": "Delivery to Chilanzar — 1–2 days, 25,000 UZS.",
    "Пятница, 20 июля": "Friday, 20 July",
    "Агент Replyra на смене — отвечаю за вас": "The Replyra agent is on shift — answering for you",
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
    "Начните бесплатно. Платите, когда понадобится больше.": "Start free. Pay when you need more.",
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
    "В защищённом облаке в Европе. Чтобы агент отвечал, текст сообщения уходит ИИ-провайдеру (Google, OpenAI) — только текст диалога, без ваших логинов и платёжных данных. Размещение на серверах в Узбекистане, как требует закон «О персональных данных» (ЗРУ-547), доступно на Enterprise по договору.":
      "In a secure cloud in Europe. For the agent to answer, the message text goes to an AI provider (Google, OpenAI) — the conversation text only, never your logins or payment details. Hosting on servers in Uzbekistan, as the personal data law (ZRU-547) requires, is available on Enterprise by contract.",
    "Можно платить через Click и Payme?": "Can I pay with Click and Payme?",
    "Да, Click и Payme. Приём оплат сейчас в подключении — до его завершения тариф активируем вручную, напишите нам.":
      "Yes — Click and Payme. Payment acceptance is being connected; until it is live we activate your plan manually, just message us.",
    "Работает как Telegram-бот?": "Does it work as a Telegram bot?",
    "Да. Сегодня работают Telegram и чат на сайте. Instagram и WhatsApp подключим, как только Meta одобрит доступ.":
      "Yes. Telegram and the website chat work today. Instagram and WhatsApp will follow once Meta approves access.",
    "Что в бесплатном тарифе?": "What’s in the free plan?",
    "Один агент, 500 сообщений в месяц, Telegram-бот и чат на сайте — бесплатно, без ограничения по времени.":
      "One agent, 500 messages a month, a Telegram bot and website chat — free, with no time limit.",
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
    Блог: "Blog",
    Документы: "Legal",
    "Публичная оферта": "Public offer",
    "Политика конфиденциальности": "Privacy policy",
    "Условия использования": "Terms of use",
    "Удаление данных": "Data deletion",
    "Пример разговора": "Sample conversation",
    "онлайн · отвечает за секунду": "online · answers in a second",
    "Здравствуйте! Нет, по воскресеньям выходной. Работаем с понедельника по субботу, 9:00–18:00.":
      "Hello! Sunday is our day off. We are open Monday to Saturday, 9:00–18:00.",
    "А доставка по Ташкенту сколько?": "How much is delivery in Tashkent?",
    "25 000 сум, 1–2 дня. От 500 000 сум — бесплатно.":
      "25,000 UZS, 1–2 days. Free on orders over 500,000 UZS.",
    "Отвечает по загруженному прайсу, а не по скрипту":
      "Answers from the uploaded price list, not from a script",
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

export const I18N_HTML: Record<string, Record<string, string>> = {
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

/**
 * Перевести готовую HTML-строку лендинга до отдачи с сервера.
 *
 * Идёт по тем же единицам, что и рантайм в браузере: текстовый прогон между
 * тегами = текстовый узел. Внутрь script/style не заходит, атрибуты трогает
 * только те, которые видит человек — alt и aria-label (они оставались
 * русскими на /uz и /en при любом раскладе, потому что браузерный переводчик
 * работает лишь с текстовыми узлами).
 *
 * Пробелы вокруг текста сохраняются: вёрстка местами на них опирается.
 */
export function localizeHtml(html: string, locale: string, extra?: Record<string, string>): string {
  const dict = { ...(I18N[locale] ?? {}), ...(extra ?? {}) }
  if (locale === "ru" || Object.keys(dict).length === 0) return html

  const lookup = (raw: string): string | null => {
    // &nbsp; и NBSP в разметке — тот же пробел, что в словаре. Без этой
    // нормализации две реплики демо-диалога оставались русскими: ключ
    // не совпадал ни на байт.
    const trimmed = raw.replace(/&nbsp;/g, "\u00a0").trim()
    const key = trimmed.replace(/\u00a0/g, " ")
    if (!key) return null
    const hit = dict[key]
    if (!hit) return null
    const normalised = raw.replace(/&nbsp;/g, "\u00a0")
    const at = normalised.indexOf(trimmed)
    return normalised.slice(0, at) + hit + normalised.slice(at + trimmed.length)
  }

  // Блоки, внутрь которых лезть нельзя: там код, а не текст для человека.
  const guards: string[] = []
  let out = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, (m) => {
    guards.push(m)
    return `<!--G${guards.length - 1}-->`
  })

  // Текстовые прогоны между тегами.
  out = out.replace(/>([^<>]+)</g, (whole, text: string) => {
    const translated = lookup(text)
    return translated === null ? whole : `>${translated}<`
  })

  // Видимые атрибуты.
  out = out.replace(/\b(alt|aria-label)="([^"]+)"/g, (whole, attr: string, value: string) => {
    const translated = lookup(value)
    return translated === null ? whole : `${attr}="${translated}"`
  })

  // data-i18n-блоки хранят готовую разметку целиком.
  const rich = I18N_HTML[locale]
  if (rich) {
    out = out.replace(
      /(<([a-z0-9]+)\b[^>]*\bdata-i18n="([a-zA-Z0-9_-]+)"[^>]*>)([\s\S]*?)(<\/\2>)/g,
      (whole, open: string, _tag: string, key: string, _inner: string, close: string) =>
        rich[key] ? `${open}${rich[key]}${close}` : whole,
    )
  }

  return out.replace(/<!--G(\d+)-->/g, (_m, i: string) => guards[Number(i)])
}
