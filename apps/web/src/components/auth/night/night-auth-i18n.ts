/**
 * Словари формы входа и регистрации: русский текст → перевод.
 *
 * Вынесены из рантайма, потому что применяются дважды. Раньше перевод жил
 * только в браузере: /uz/login и /en/signup приезжали с сервера русскими и
 * становились узбекскими или английскими лишь после загрузки скрипта. Человек
 * на медленном интернете видел не свой язык на самой первой странице продукта,
 * а поисковик индексировал русскую версию под адресом /uz.
 *
 * Ключ — тримнутый русский текст узла (так же ищет и рантайм).
 */
export const AUTH_I18N: Record<string, Record<string, string>> = {
  uz: {
    "С возвращением": "Xush kelibsiz",
    "Войдите, чтобы продолжить в Replyra.AI": "Replyra.AI'ga kirishingiz bilan davom eting",
    "Создайте аккаунт": "Hisob yarating",
    "Соберите первого ИИ-агента за 15 минут": "Birinchi AI agentingizni 15 daqiqada quring",
    Имя: "Ism",
    Пароль: "Parol",
    Войти: "Kirish",
    Зарегистрироваться: "Ro‘yxatdan o‘tish",
    "Нет аккаунта?": "Hisobingiz yo‘qmi?",
    "Уже есть аккаунт?": "Hisobingiz bormi?",
    "Минимум 8 символов": "Kamida 8 ta belgi",
    "Забыли пароль? Напишите нам — восстановим доступ":
      "Parolni unutdingizmi? Bizga yozing — kirishni tiklaymiz",
    "Продолжая, вы соглашаетесь с": "Davom etib, siz",
    "публичной офертой": "ommaviy oferta",
    и: "va",
    "политикой конфиденциальности": "maxfiylik siyosatiga rozilik bildirasiz",
    "Агент на смене прямо сейчас": "Agent hozir navbatchilikda",
    "Replyra отвечает вашим клиентам, пока вы входите в аккаунт":
      "Siz kirayotganingizda Replyra mijozlaringizga javob beradi",
    "Неверные данные. Проверьте и попробуйте снова.":
      "Ma’lumotlar noto‘g‘ri. Tekshirib qayta urinib ko‘ring.",
    "Неверный email или пароль.": "Email yoki parol noto‘g‘ri.",
    "Слишком много неудачных попыток. Вход в этот аккаунт временно закрыт — попробуйте через 15 минут.":
      "Juda koʻp muvaffaqiyatsiz urinish. Bu hisobga kirish vaqtincha yopildi — 15 daqiqadan soʻng urinib koʻring.",

    "Этот email уже зарегистрирован.": "Bu email allaqachon ro‘yxatdan o‘tgan.",
    "Нет соединения. Проверьте интернет и попробуйте снова.":
      "Aloqa yo‘q. Internetni tekshirib, qayta urinib ko‘ring.",
    "Произошла ошибка. Попробуйте снова.": "Xatolik yuz berdi. Qaytadan urinib ko‘ring.",
    "Аккаунт заблокирован.": "Hisob bloklangan.",
    "Это макет: форма ничего не отправляет.": "Bu maket: forma hech narsa yubormaydi.",
    "Показать пароль": "Parolni ko‘rsatish",
    "Скрыть пароль": "Parolni yashirish",
    "Включён Caps Lock": "Caps Lock yoqilgan",
    "вы@компания.uz": "siz@kompaniya.uz",
    "Дильноза Каримова": "Dilnoza Karimova",
    "Виджет сайта": "Sayt vidjeti",
    "Язык интерфейса": "Interfeys tili",
  },
  en: {
    "С возвращением": "Welcome back",
    "Войдите, чтобы продолжить в Replyra.AI": "Sign in to continue to Replyra.AI",
    "Создайте аккаунт": "Create your account",
    "Соберите первого ИИ-агента за 15 минут": "Build your first AI agent in 15 minutes",
    Имя: "Name",
    Пароль: "Password",
    Войти: "Sign in",
    Зарегистрироваться: "Sign up",
    "Нет аккаунта?": "Don’t have an account?",
    "Уже есть аккаунт?": "Already have an account?",
    "Минимум 8 символов": "At least 8 characters",
    "Забыли пароль? Напишите нам — восстановим доступ":
      "Forgot your password? Message us and we will restore access",
    "Продолжая, вы соглашаетесь с": "By continuing, you agree to the",
    "публичной офертой": "public offer",
    и: "and",
    "политикой конфиденциальности": "privacy policy",
    "Агент на смене прямо сейчас": "The agent is on shift right now",
    "Replyra отвечает вашим клиентам, пока вы входите в аккаунт":
      "Replyra answers your customers while you sign in",
    "Неверные данные. Проверьте и попробуйте снова.": "Invalid details. Check and try again.",
    "Неверный email или пароль.": "Wrong email or password.",
    "Слишком много неудачных попыток. Вход в этот аккаунт временно закрыт — попробуйте через 15 минут.":
      "Too many failed attempts. Sign-in for this account is locked for 15 minutes.",

    "Этот email уже зарегистрирован.": "This email is already registered.",
    "Нет соединения. Проверьте интернет и попробуйте снова.":
      "No connection. Check your internet and try again.",
    "Произошла ошибка. Попробуйте снова.": "An error occurred. Please try again.",
    "Аккаунт заблокирован.": "This account is banned.",
    "Это макет: форма ничего не отправляет.": "This is a mockup: the form sends nothing.",
    "Показать пароль": "Show password",
    "Скрыть пароль": "Hide password",
    "Включён Caps Lock": "Caps Lock is on",
    "вы@компания.uz": "you@company.uz",
    "Дильноза Каримова": "Dilnoza Karimova",
    "Виджет сайта": "Website widget",
    "Язык интерфейса": "Interface language",
  },
}

/**
 * Перевести разметку формы до отдачи с сервера.
 *
 * Единица та же, что и у рантайма: текстовый прогон между тегами. Плюс
 * placeholder и aria-label — их браузерный переводчик подменяет отдельно, а в
 * серверном HTML они оставались русскими.
 */
export function localizeAuthHtml(html: string, locale: string): string {
  const dict = AUTH_I18N[locale]
  if (!dict || locale === "ru") return html

  const swap = (raw: string): string | null => {
    const trimmed = raw.trim()
    if (!trimmed) return null
    const hit = dict[trimmed]
    if (!hit) return null
    const at = raw.indexOf(trimmed)
    return raw.slice(0, at) + hit + raw.slice(at + trimmed.length)
  }

  const guards: string[] = []
  let out = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, (m) => {
    guards.push(m)
    return `<!--G${guards.length - 1}-->`
  })
  out = out.replace(/>([^<>]+)</g, (whole, text: string) => {
    const t = swap(text)
    return t === null ? whole : `>${t}<`
  })
  out = out.replace(
    /\b(placeholder|aria-label)="([^"]+)"/g,
    (whole, attr: string, value: string) => {
      const t = swap(value)
      return t === null ? whole : `${attr}="${t}"`
    },
  )
  return out.replace(/<!--G(\d+)-->/g, (_m, i: string) => guards[Number(i)])
}
