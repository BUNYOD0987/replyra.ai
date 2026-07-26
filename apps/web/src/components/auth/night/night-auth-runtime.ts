/* Оркестровка страницы входа «Одна ночь» — порт из
 * docs/concepts/login-night/source.html. Отличия от концепта: отправка формы
 * зовёт настоящую авторизацию (колбэк opts.submit), стартовый язык и режим
 * приходят из маршрута, всё снимается в dispose. Стиль исходника сохранён. */

/* eslint-disable */
// @ts-nocheck — портированный JS концепта, типизация переписала бы его без пользы.
export type NightAuthOpts = {
  locale: string
  mode: "login" | "signup"
  submit: (mode: "login" | "signup", data: { name: string; email: string; password: string }) => Promise<string | null>
  onModeChange?: (mode: "login" | "signup") => void
  /** Смена языка — навигация в ту же страницу под новой локалью. Без неё
   *  переключатель переводит текст на месте, и адрес со ссылками разъезжаются. */
  onLocale?: (locale: string) => void
}

export function initNightAuth(root: HTMLElement, opts: NightAuthOpts): () => void {
  var disposed = false
  var timers: any[] = []
  var winHandlers: Array<[string, any]> = []
  function winOn(ev, fn, o?) { window.addEventListener(ev, fn, o); winHandlers.push([ev, fn]) }
  function dispose() {
    disposed = true
    timers.forEach(function (t) { clearInterval(t) })
    winHandlers.forEach(function (h) { window.removeEventListener(h[0], h[1]) })
  }
  // React StrictMode в dev монтирует эффект дважды: пересоздаём узлы, чтобы
  // сбросить слушатели предыдущей инициализации (иначе клики срабатывают по два раза).
  root.innerHTML = root.innerHTML
  // Всегда живой документ: ids страницы уникальны, а поиск в root ловил
  // отвязанную копию узлов после HMR/StrictMode и правил невидимый клон.
  var document_getElementById = function (id) { return document.getElementById(id) }

  var reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- словарь: ключ — русская строка ---------- */
  var I18N = {
    uz: {
      "С возвращением": "Xush kelibsiz",
      "Войдите, чтобы продолжить в Replyra.AI": "Replyra.AI'ga kirishingiz bilan davom eting",
      "Создайте аккаунт": "Hisob yarating",
      "Соберите первого ИИ-агента за 15 минут": "Birinchi AI agentingizni 15 daqiqada quring",
      "Имя": "Ism",
      "Пароль": "Parol",
      "Войти": "Kirish",
      "Зарегистрироваться": "Ro‘yxatdan o‘tish",
      "Нет аккаунта?": "Hisobingiz yo‘qmi?",
      "Уже есть аккаунт?": "Hisobingiz bormi?",
      "Минимум 8 символов": "Kamida 8 ta belgi",
      "Забыли пароль? Напишите нам — восстановим доступ": "Parolni unutdingizmi? Bizga yozing — kirishni tiklaymiz",
      "Продолжая, вы соглашаетесь с": "Davom etib, siz",
      "публичной офертой": "ommaviy oferta",
      "и": "va",
      "политикой конфиденциальности": "maxfiylik siyosatiga rozilik bildirasiz",
      "Агент на смене прямо сейчас": "Agent hozir navbatchilikda",
      "Replyra отвечает вашим клиентам, пока вы входите в аккаунт": "Siz kirayotganingizda Replyra mijozlaringizga javob beradi",
      "Неверные данные. Проверьте и попробуйте снова.": "Ma’lumotlar noto‘g‘ri. Tekshirib qayta urinib ko‘ring.",
      "Неверный email или пароль.": "Email yoki parol noto‘g‘ri.",
      "Слишком много попыток. Подождите минуту и попробуйте снова.": "Juda ko‘p urinish. Bir daqiqa kuting va qayta urinib ko‘ring.",
      "Этот email уже зарегистрирован.": "Bu email allaqachon ro‘yxatdan o‘tgan.",
      "Нет соединения. Проверьте интернет и попробуйте снова.": "Aloqa yo‘q. Internetni tekshirib, qayta urinib ko‘ring.",
      "Произошла ошибка. Попробуйте снова.": "Xatolik yuz berdi. Qaytadan urinib ko‘ring.",
      "Это макет: форма ничего не отправляет.": "Bu maket: forma hech narsa yubormaydi.",
      "Показать пароль": "Parolni ko‘rsatish",
      "Скрыть пароль": "Parolni yashirish",
      "Включён Caps Lock": "Caps Lock yoqilgan",
      "вы@компания.uz": "siz@kompaniya.uz",
      "Дильноза Каримова": "Dilnoza Karimova",
      "Виджет сайта": "Sayt vidjeti",
      "Язык интерфейса": "Interfeys tili"
    },
    en: {
      "С возвращением": "Welcome back",
      "Войдите, чтобы продолжить в Replyra.AI": "Sign in to continue to Replyra.AI",
      "Создайте аккаунт": "Create your account",
      "Соберите первого ИИ-агента за 15 минут": "Build your first AI agent in 15 minutes",
      "Имя": "Name",
      "Пароль": "Password",
      "Войти": "Sign in",
      "Зарегистрироваться": "Sign up",
      "Нет аккаунта?": "Don’t have an account?",
      "Уже есть аккаунт?": "Already have an account?",
      "Минимум 8 символов": "At least 8 characters",
      "Забыли пароль? Напишите нам — восстановим доступ": "Forgot your password? Message us and we will restore access",
      "Продолжая, вы соглашаетесь с": "By continuing, you agree to the",
      "публичной офертой": "public offer",
      "и": "and",
      "политикой конфиденциальности": "privacy policy",
      "Агент на смене прямо сейчас": "The agent is on shift right now",
      "Replyra отвечает вашим клиентам, пока вы входите в аккаунт": "Replyra answers your customers while you sign in",
      "Неверные данные. Проверьте и попробуйте снова.": "Invalid details. Check and try again.",
      "Неверный email или пароль.": "Wrong email or password.",
      "Слишком много попыток. Подождите минуту и попробуйте снова.": "Too many attempts. Wait a minute and try again.",
      "Этот email уже зарегистрирован.": "This email is already registered.",
      "Нет соединения. Проверьте интернет и попробуйте снова.": "No connection. Check your internet and try again.",
      "Произошла ошибка. Попробуйте снова.": "An error occurred. Please try again.",
      "Это макет: форма ничего не отправляет.": "This is a mockup: the form sends nothing.",
      "Показать пароль": "Show password",
      "Скрыть пароль": "Hide password",
      "Включён Caps Lock": "Caps Lock is on",
      "вы@компания.uz": "you@company.uz",
      "Дильноза Каримова": "Dilnoza Karimova",
      "Виджет сайта": "Website widget",
      "Язык интерфейса": "Interface language"
    }
  };
  var LANG = "ru";
  var initialLang = (opts && opts.locale) || "ru";
  function t(ru) { var d = I18N[LANG]; return (d && d[ru]) || ru; }

  var $ = document_getElementById;
  var form = $("form"), errBox = $("error"), noteBox = $("note");
  var emailInput = form.elements.email, passInput = form.elements.password, nameInput = form.elements.name;
  var mode = (opts && opts.mode) || "login";

  /* ---------- даты ---------- */
  var MONTHS = {
    ru: ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"],
    uz: ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"],
    en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
  };
  var DAYS = {
    ru: ["Воскресенье", "Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота"],
    uz: ["Yakshanba", "Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba"],
    en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
  };
  function formatDate() {
    var d = new Date(), day = DAYS[LANG][d.getDay()], month = MONTHS[LANG][d.getMonth()], n = d.getDate();
    return LANG === "uz" ? day + ", " + n + "-" + month : day + ", " + n + " " + month;
  }

  /* ---------- перевод ---------- */
  function localize() {
    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      if (!el.__ru) el.__ru = el.textContent.trim();
      el.textContent = t(el.__ru);
    });
    document.querySelectorAll("input[placeholder]").forEach(function (el) {
      if (!el.__ru) el.__ru = el.getAttribute("placeholder");
      el.setAttribute("placeholder", t(el.__ru));
    });
    $("eye").setAttribute("aria-label", t($("eye").classList.contains("shown") ? "Скрыть пароль" : "Показать пароль"));
    $("lang").setAttribute("aria-label", t("Язык интерфейса"));
    $("date").textContent = formatDate();
    $("channel").textContent = t(CHANNELS[ci]);
    if (!errBox.hidden) errBox.textContent = t(errBox.__ru || "Неверные данные. Проверьте и попробуйте снова.");
    if (!noteBox.hidden) noteBox.textContent = t("Это макет: форма ничего не отправляет.");
  }

  /* ---------- переключатель языка ---------- */
  var LANGS = ["uz", "ru", "en"];
  // Контейнер очищаем перед сборкой: init может отработать по той же разметке
  // повторно (React переиспользует узел, когда строка innerHTML не изменилась),
  // и тогда кнопки языка удваивались. Живым оставался только последний
  // комплект — нажатие на видимый первый молча ничего не делало.
  $("lang").textContent = "";
  LANGS.forEach(function (l) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "lang-btn" + (l === LANG ? " on" : "");
    b.textContent = l.toUpperCase();
    b.setAttribute("data-lang", l);
    if (l !== "ru") b.setAttribute("lang", l);
    b.addEventListener("click", function () {
      var next = l === LANG ? LANGS[(LANGS.indexOf(LANG) + 1) % LANGS.length] : l;
      // Переход, а не перевод на месте. Локаль живёт не только в подписях:
      // при переводе на месте адрес, заголовок вкладки и ссылки оставались
      // прежними — выбрав English, человек видел английскую форму, узбекский
      // заголовок вкладки, а «публичная оферта» и логотип уводили обратно в /uz.
      // Подправить их из скрипта нельзя: Next перехватывает history и
      // перерисовывает разметку из исходной строки, затирая правки (тот же
      // эффект описан у переключателя вход/регистрация). Навигация делает
      // сервер, адрес, заголовок и ссылки согласованными по построению.
      if (opts && typeof opts.onLocale === "function") opts.onLocale(next);
      else setLang(next);
    });
    $("lang").appendChild(b);
  });
  function setLang(l) {
    LANG = l;
    document.documentElement.lang = l;
    document.querySelectorAll(".lang-btn").forEach(function (b) {
      var on = b.getAttribute("data-lang") === l;
      b.classList.toggle("on", on);
      if (on) b.setAttribute("aria-pressed", "true"); else b.removeAttribute("aria-pressed");
    });
    localize();
    setMode(mode, false);
  }
  document.documentElement.lang = "ru";

  /* ---------- вход ⇄ регистрация ---------- */
  function setMode(next, animate) {
    mode = next;
    var signup = mode === "signup";
    $("title").__ru = signup ? "Создайте аккаунт" : "С возвращением";
    $("subtitle").__ru = signup ? "Соберите первого ИИ-агента за 15 минут" : "Войдите, чтобы продолжить в Replyra.AI";
    $("submitLabel").__ru = signup ? "Зарегистрироваться" : "Войти";
    $("altText").__ru = signup ? "Уже есть аккаунт?" : "Нет аккаунта?";
    $("altLink").__ru = signup ? "Войти" : "Зарегистрироваться";
    [$("title"), $("subtitle"), $("submitLabel"), $("altText"), $("altLink")].forEach(function (el) {
      el.textContent = t(el.__ru);
    });
    $("nameField").hidden = !signup;
    $("pwHint").hidden = !signup;
    $("agree").hidden = !signup;
    $("forgot").hidden = signup;
    passInput.setAttribute("autocomplete", signup ? "new-password" : "current-password");
    clearMessages();
    if (animate && !reduced) {
      var card = document.querySelector(".card");
      card.classList.remove("swap");
      void card.offsetWidth;
      card.classList.add("swap");
    }
  }
  function clearMessages() {
    errBox.hidden = true;
    errBox.textContent = "";
    noteBox.hidden = true;
    noteBox.textContent = "";
    document.querySelectorAll(".field").forEach(function (f) { f.classList.remove("bad"); });
  }
  $("altLink").addEventListener("click", function () {
    setMode(mode === "login" ? "signup" : "login", true);
    if (opts.onModeChange) opts.onModeChange(mode);
    (mode === "signup" ? nameInput : emailInput).focus();
  });

  if (mode !== "login") setMode(mode, false);

  /* ---------- пароль: показать/скрыть и Caps Lock ---------- */
  $("eye").addEventListener("click", function () {
    var shown = passInput.type === "text";
    passInput.type = shown ? "password" : "text";
    this.classList.toggle("shown", !shown);
    this.setAttribute("aria-pressed", String(!shown));
    this.setAttribute("aria-label", t(!shown ? "Скрыть пароль" : "Показать пароль"));
    passInput.focus();
  });
  function capsCheck(e) {
    if (typeof e.getModifierState !== "function") return;
    $("caps").hidden = !e.getModifierState("CapsLock");
  }
  passInput.addEventListener("keyup", capsCheck);
  passInput.addEventListener("keydown", capsCheck);
  passInput.addEventListener("blur", function () { $("caps").hidden = true; });

  /* ---------- сообщения об ошибках входа (ключ — код причины из NightAuth) ---------- */
  var ERRMSG = {
    invalid_credentials: "Неверный email или пароль.",
    rate_limit: "Слишком много попыток. Подождите минуту и попробуйте снова.",
    email_taken: "Этот email уже зарегистрирован.",
    network: "Нет соединения. Проверьте интернет и попробуйте снова.",
    generic: "Произошла ошибка. Попробуйте снова.",
  };

  /* ---------- отправка ---------- */
  form.addEventListener("input", clearMessages);
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    clearMessages();
    var okEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailInput.value.trim());
    var okPass = mode === "signup" ? passInput.value.length >= 8 : passInput.value.length > 0;
    var okName = mode === "signup" ? nameInput.value.trim().length > 1 : true;
    if (!okEmail || !okPass || !okName) {
      if (!okName) nameInput.closest(".field").classList.add("bad");
      if (!okEmail) emailInput.closest(".field").classList.add("bad");
      if (!okPass) passInput.closest(".field").classList.add("bad");
      errBox.__ru = "Неверные данные. Проверьте и попробуйте снова.";
      errBox.textContent = t(errBox.__ru);
      errBox.hidden = false;
      (!okName ? nameInput : !okEmail ? emailInput : passInput).focus();
      return;
    }
    var btn = $("submit"), label = btn.innerHTML;
    btn.setAttribute("aria-busy", "true");
    btn.disabled = true;
    btn.innerHTML = '<span class="spin" aria-hidden="true"></span>';
    // Прод: настоящая авторизация через better-auth (колбэк из NightAuth).
    opts.submit(mode, {
      name: nameInput.value.trim(),
      email: emailInput.value.trim(),
      password: passInput.value,
    }).then(function (err) {
      if (disposed) return;
      btn.disabled = false;
      btn.removeAttribute("aria-busy");
      btn.innerHTML = label;
      if (err) {
        errBox.__ru = ERRMSG[err] || ERRMSG.generic;
        errBox.textContent = t(errBox.__ru);
        errBox.hidden = false;
      }
      // успех — NightAuth сам уводит в кабинет
    });
  });

  /* ---------- живые часы и дата ---------- */
  function tick() {
    var d = new Date();
    $("clock").innerHTML = String(d.getHours()).padStart(2, "0") + "<i>:</i>" + String(d.getMinutes()).padStart(2, "0");
  }
  tick();
  $("date").textContent = formatDate();
  timers.push(setInterval(tick, 10000));

  /* ---------- каналы по кругу ---------- */
  // Только каналы, которые действительно отвечают клиенту сегодня. Крутить
  // здесь Instagram и WhatsApp — обещать то, чего нет: Meta App не создан.
  var CHANNELS = ["Telegram", "Виджет сайта"];
  var ci = 0;
  if (!reduced) {
    timers.push(setInterval(function () {
      var el = $("channel");
      el.classList.add("fade");
      setTimeout(function () {
        ci = (ci + 1) % CHANNELS.length;
        el.textContent = t(CHANNELS[ci]);
        el.classList.remove("fade");
      }, 240);
    }, 3600));
  }

  /* ---------- ночное небо ---------- */
  var sky = $("sky"), ctx = sky.getContext("2d");
  var W, H, dpr = 1, stars = [], meteors = [];
  function resize() {
    dpr = Math.min(2, devicePixelRatio || 1);
    W = sky.width = innerWidth * dpr;
    H = sky.height = innerHeight * dpr;
  }
  resize();
  var lastW = innerWidth;
  winOn("resize", function () {
    if (innerWidth === lastW) return;
    lastW = innerWidth;
    resize();
    if (reduced) draw(0);
  });
  for (var i = 0; i < 110; i++) stars.push({ x: Math.random(), y: Math.random(), r: 0.5 + Math.random() * 1.3, tw: Math.random() * 6.28 });
  function draw(time) {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#080d17");
    g.addColorStop(1, "#101a2e");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    for (var s = 0; s < stars.length; s++) {
      var st = stars[s];
      ctx.globalAlpha = (reduced ? 0.75 : 0.55 + 0.45 * Math.sin(time / 900 + st.tw)) * 0.85;
      ctx.fillStyle = "#cdd9f2";
      ctx.beginPath();
      ctx.arc(st.x * W, st.y * H, st.r * dpr, 0, 6.28);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    var mr = 13 * dpr, mx = W * 0.84, my = H * 0.12;
    var mg = ctx.createRadialGradient(mx - mr * 0.35, my - mr * 0.35, mr * 0.15, mx, my, mr);
    mg.addColorStop(0, "#f6f9ff");
    mg.addColorStop(0.72, "#dde5f6");
    mg.addColorStop(1, "#aebbd6");
    ctx.save();
    ctx.globalAlpha = 0.66;
    ctx.shadowColor = "rgba(206, 222, 255, 0.5)";
    ctx.shadowBlur = 20 * dpr;
    ctx.fillStyle = mg;
    ctx.beginPath(); ctx.arc(mx, my, mr, 0, 6.28); ctx.fill();
    ctx.restore();
    if (reduced) return;
    if (Math.random() < 0.0035 && meteors.length < 2) {
      meteors.push({ x: Math.random() * W * 0.7 + W * 0.2, y: Math.random() * H * 0.35, vx: (3 + Math.random() * 3) * dpr, vy: (1.6 + Math.random() * 1.4) * dpr, life: 1 });
    }
    for (var m = meteors.length - 1; m >= 0; m--) {
      var mt = meteors[m];
      mt.x += mt.vx * 4; mt.y += mt.vy * 4; mt.life -= 0.022;
      if (mt.life <= 0) { meteors.splice(m, 1); continue; }
      var grd = ctx.createLinearGradient(mt.x, mt.y, mt.x - mt.vx * 16, mt.y - mt.vy * 16);
      grd.addColorStop(0, "rgba(233, 238, 248," + 0.7 * mt.life + ")");
      grd.addColorStop(1, "rgba(233, 238, 248, 0)");
      ctx.strokeStyle = grd;
      ctx.lineWidth = 1.5 * dpr;
      ctx.beginPath();
      ctx.moveTo(mt.x, mt.y);
      ctx.lineTo(mt.x - mt.vx * 16, mt.y - mt.vy * 16);
      ctx.stroke();
    }
  }
  if (reduced) draw(0);
  else (function frame(time) { if (disposed) return; requestAnimationFrame(frame); draw(time); })(0);

  /* ---------- язык из сессии и фокус на десктопе ---------- */
  // Язык берём из адреса (его отдал сервер). Хранилище сессии здесь только
  // разъезжалось с URL: страница /uz показывалась по-английски.
  if (initialLang !== "ru") setLang(initialLang);
  if (matchMedia("(min-width: 900px)").matches && matchMedia("(pointer: fine)").matches) {
    setTimeout(function () { emailInput.focus({ preventScroll: true }); }, reduced ? 0 : 800);
  }

  return dispose
}
