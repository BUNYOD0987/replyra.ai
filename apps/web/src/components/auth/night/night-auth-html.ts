import { CONTACTS } from "@/lib/contacts"
import { localizeAuthHtml } from "./night-auth-i18n"

/* Разметка страницы входа «Одна ночь» — строкой, как ночной лендинг.
 * Сгенерировано из docs/concepts/login-night. В biome ignore. */

const HTML = "<canvas id=\"sky\" aria-hidden=\"true\"></canvas>\n<div class=\"vignette\" aria-hidden=\"true\"></div>\n\n<div class=\"page\">\n  <section class=\"night\" aria-label=\"Replyra\">\n    <div class=\"photo\" aria-hidden=\"true\"></div>\n    <div class=\"scrim\" aria-hidden=\"true\"></div>\n    <p class=\"date\" id=\"date\">Пятница, 20 июля</p>\n    <div class=\"clock\" id=\"clock\" aria-hidden=\"true\">00<i>:</i>00</div>\n    <p class=\"status\"><b aria-hidden=\"true\"></b><span data-i18n>Агент на смене прямо сейчас</span></p>\n    <span class=\"channels\"><i aria-hidden=\"true\"></i><span id=\"channel\">Telegram</span></span>\n    <p class=\"foot\" data-i18n>Replyra отвечает вашим клиентам, пока вы входите в аккаунт</p>\n  </section>\n\n  <main class=\"pane\">\n    <div class=\"card\">\n      <h1 id=\"title\" data-i18n>С возвращением</h1>\n      <p class=\"sub\" id=\"subtitle\" data-i18n>Войдите, чтобы продолжить в Replyra.AI</p>\n      <form class=\"form\" id=\"form\" method=\"post\" novalidate>\n        <label class=\"field\" id=\"nameField\" hidden>\n          <span class=\"label\" data-i18n>Имя</span>\n          <input type=\"text\" name=\"name\" autocomplete=\"name\" spellcheck=\"false\" placeholder=\"Дильноза Каримова\" />\n        </label>\n        <label class=\"field\">\n          <span class=\"label\" data-i18n>Email</span>\n          <input type=\"email\" name=\"email\" inputmode=\"email\" autocomplete=\"email\" spellcheck=\"false\" autocapitalize=\"off\" placeholder=\"вы@компания.uz\" />\n        </label>\n        <label class=\"field\">\n          <span class=\"label\"><span data-i18n>Пароль</span><small class=\"hint\" id=\"pwHint\" hidden data-i18n>Минимум 8 символов</small></span>\n          <span class=\"pw\">\n            <input type=\"password\" name=\"password\" autocomplete=\"current-password\" enterkeyhint=\"go\" placeholder=\"••••••••\" />\n            <button type=\"button\" class=\"eye\" id=\"eye\" aria-label=\"Показать пароль\" aria-pressed=\"false\">\n              <svg class=\"on\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z\" /><circle cx=\"12\" cy=\"12\" r=\"3\" /></svg>\n              <svg class=\"off\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M4 4l16 16\" /><path d=\"M9.9 5.7A9.9 9.9 0 0 1 12 5.5c6.2 0 10 6.5 10 6.5a17 17 0 0 1-3.3 4M6.6 7.9A17 17 0 0 0 2 12s3.8 6.5 10 6.5c1.3 0 2.5-.2 3.5-.6\" /><path d=\"M9.9 9.9a3 3 0 0 0 4.2 4.2\" /></svg>\n            </button>\n          </span>\n          <span class=\"caps\" id=\"caps\" hidden data-i18n>Включён Caps Lock</span>\n        </label>\n        <p class=\"forgot\" id=\"forgot\"><a href=\"{{HELP}}\" target=\"_blank\" rel=\"noopener\" data-i18n>Забыли пароль? Напишите нам — восстановим доступ</a></p>\n        <p class=\"msg err\" id=\"error\" role=\"alert\" hidden></p>\n        <p class=\"msg note\" id=\"note\" role=\"status\" hidden></p>\n        <button class=\"submit\" type=\"submit\" id=\"submit\"><span id=\"submitLabel\" data-i18n>Войти</span><i class=\"arr\" aria-hidden=\"true\">→</i></button>\n        <p class=\"alt\"><span id=\"altText\" data-i18n>Нет аккаунта?</span> <button type=\"button\" class=\"link\" id=\"altLink\" data-i18n>Зарегистрироваться</button></p>\n        <p class=\"agree\" id=\"agree\" hidden><span data-i18n>Продолжая, вы соглашаетесь с</span> <a href=\"{{TERMS}}\" data-i18n>публичной офертой</a> <span data-i18n>и</span> <a href=\"{{PRIVACY}}\" data-i18n>политикой конфиденциальности</a></p>\n      </form>\n    </div>\n  </main>\n\n  <div class=\"topbar\">\n    <a class=\"logo\" href=\"{{HOME}}\">replyra<em>.</em>ai</a>\n    <div class=\"lang\" id=\"lang\" role=\"group\" aria-label=\"Язык интерфейса\"></div>\n  </div>\n</div>"

/** Русские подписи формы для каждого режима — те же, что расставляет setMode. */
const MODE_TEXT = {
  login: {
    title: "С возвращением",
    subtitle: "Войдите, чтобы продолжить в Replyra.AI",
    submit: "Войти",
    altText: "Нет аккаунта?",
    altLink: "Зарегистрироваться",
  },
  signup: {
    title: "Создайте аккаунт",
    subtitle: "Соберите первого ИИ-агента за 15 минут",
    submit: "Зарегистрироваться",
    altText: "Уже есть аккаунт?",
    altLink: "Войти",
  },
} as const

export function nightAuthHtml(locale: string, mode: "login" | "signup" = "login"): string {
  // Ссылки на оферту и политику обязаны быть кликабельны прямо здесь. Строка
  // «вы соглашаетесь с условиями использования» была обычным текстом, а футера
  // на странице входа нет — человек соглашался с документами, которые не мог
  // открыть. Для платного сервиса в Узбекистане оферта и есть основание сделки.
  //
  // Каждый кусок несёт свой data-i18n: переводчик подменяет textContent
  // поэлементно, поэтому ссылка внутри переведённого абзаца выжила бы не всегда.
  const m = MODE_TEXT[mode]
  const signup = mode === "signup"
  // Режим проставляется на СЕРВЕРЕ, а не только скриптом. Раньше /signup во
  // всех локалях приезжал формой ВХОДА («С возвращением», кнопка «Войти», поле
  // «Имя» скрыто) и превращался в регистрацию лишь после загрузки JS: до этого
  // человек видел не ту форму, а поисковик индексировал страницу регистрации
  // как страницу входа.
  return localizeAuthHtml(
    HTML.replaceAll("{{HOME}}", `/${locale}`)
    .replace(
      '<h1 id="title" data-i18n>С возвращением</h1>',
      `<h1 id="title" data-i18n>${m.title}</h1>`,
    )
    .replace(
      '<p class="sub" id="subtitle" data-i18n>Войдите, чтобы продолжить в Replyra.AI</p>',
      `<p class="sub" id="subtitle" data-i18n>${m.subtitle}</p>`,
    )
    .replace(
      '<span id="submitLabel" data-i18n>Войти</span>',
      `<span id="submitLabel" data-i18n>${m.submit}</span>`,
    )
    .replace(
      '<span id="altText" data-i18n>Нет аккаунта?</span>',
      `<span id="altText" data-i18n>${m.altText}</span>`,
    )
    .replace(
      '<button type="button" class="link" id="altLink" data-i18n>Зарегистрироваться</button>',
      `<button type="button" class="link" id="altLink" data-i18n>${m.altLink}</button>`,
    )
    .replace(
      '<label class="field" id="nameField" hidden>',
      signup ? '<label class="field" id="nameField">' : '<label class="field" id="nameField" hidden>',
    )
    .replace(
      '<small class="hint" id="pwHint" hidden data-i18n>',
      signup
        ? '<small class="hint" id="pwHint" data-i18n>'
        : '<small class="hint" id="pwHint" hidden data-i18n>',
    )
    .replace(
      '<p class="agree" id="agree" hidden>',
      signup ? '<p class="agree" id="agree">' : '<p class="agree" id="agree" hidden>',
    )
    .replace(
      '<p class="forgot" id="forgot">',
      signup ? '<p class="forgot" id="forgot" hidden>' : '<p class="forgot" id="forgot">',
    )
    // Сброса пароля по почте в продукте нет: ни SMTP, ни провайдера рассылки,
    // а домен для адреса отправителя ещё не зарегистрирован. Но человек,
    // забывший пароль, оставался в полном тупике — на форме не было даже
    // упоминания, что делать. Живой канал поддержки лучше несуществующей
    // кнопки: он хотя бы возвращает доступ.
    .replaceAll("{{HELP}}", `https://t.me/${CONTACTS.telegram}`)
    .replaceAll("{{TERMS}}", `/${locale}/terms`)
    .replaceAll("{{PRIVACY}}", `/${locale}/privacy`),
    locale,
  )
}
