import type { Widget } from "@replyra/db/schema"

/**
 * Список «Разрешённых доменов» виджета: разбор, проверка и решение о доступе.
 *
 * Отдельный модуль без клиента базы — чтобы одну и ту же проверку делили
 * рантайм виджета (кто может с ним говорить) и сохранение в кабинете (что
 * вообще можно записать в поле), и чтобы её можно было гонять тестами без
 * живой базы. Две разные проверки уже однажды разошлись: кабинет считал
 * «мой магазин пекарня» заполненным списком, а сервер — пустым.
 */

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/
// Метка домена после punycode: буквы, цифры, дефис не по краям. Подчёркивание
// в DNS встречается (поддомены сервисов), браузеры такие хосты открывают.
const LABEL = /^(?!-)[a-z0-9_-]{1,63}(?<!-)$/
// Зона — буквы (uz, com) или IDN-зона в punycode (уз → xn--g1ax).
const TLD = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/

/**
 * Приводит запись владельца к хосту: «example.uz», «https://example.uz/»,
 * «http://example.uz/catalog» → «example.uz». null — если это не адрес сайта.
 *
 * Поле в кабинете свободное, а сравнение шло строгим равенством строк.
 * Владелец писал домен так, как привык, — и виджет молча переставал отвечать
 * на его же сайте с ответом 403, который посетитель никогда не увидит.
 *
 * Одного `new URL()` для проверки мало: он превращает «пекарня» в хост
 * xn--80ajpngj0i, а «123» — в IP 0.0.0.123. Поэтому хост дополнительно обязан
 * выглядеть как домен с зоной, localhost или IP, введённый буквально.
 */
function toHost(raw: string): string | null {
  const v = raw.trim().replace(/\/+$/, "")
  if (!v) return null
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`)
  } catch {
    return null
  }
  // «user:pass@example.uz» — не домен, а ссылка с паролем; в origin браузера
  // таких частей не бывает.
  if (url.username || url.password) return null
  const hostname = url.hostname.toLowerCase()
  if (hostname !== "localhost") {
    if (IPV4.test(hostname)) {
      // Парсер сам достраивает IP из чисел («123» → 0.0.0.123,
      // «0x7f.0.0.1» → 127.0.0.1). IP принимаем, только если его так и ввели.
      if (!v.toLowerCase().includes(hostname)) return null
    } else {
      const labels = hostname.split(".")
      if (labels.length < 2 || !labels.every((l) => LABEL.test(l))) return null
      if (!TLD.test(labels[labels.length - 1])) return null
    }
  }
  // Сравниваем по ХОСТУ, а не по origin: список владельца — это «мои домены»,
  // а не «мои протоколы». Он вписывает example.uz или http://example.uz/catalog
  // по привычке, браузер присылает https://example.uz — и при сравнении по
  // origin виджет замолкал. www-вариант того же домена схлопываем сюда же.
  const host = url.host.toLowerCase()
  return host.startsWith("www.") ? host.slice(4) : host
}

export type ParsedOrigins = {
  /** Непустые записи через запятую — ровно как их ввёл владелец. */
  entries: string[]
  /** Хосты, с которыми сверяется origin браузера. */
  hosts: string[]
  /** Записи, в которых не удалось узнать адрес сайта. */
  invalid: string[]
}

export function parseAllowedOrigins(raw: string): ParsedOrigins {
  const entries = raw
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean)
  const hosts: string[] = []
  const invalid: string[] = []
  for (const entry of entries) {
    const host = toHost(entry)
    if (host) hosts.push(host)
    else invalid.push(entry)
  }
  return { entries, hosts, invalid }
}

/**
 * Можно ли этому браузеру говорить с виджетом?
 *
 * Пустой список — «любой сайт»: так и задумано, пока владелец вставляет
 * сниппет, и кабинет об этом предупреждает. Непустой — сверяется строгим
 * равенством хостов: подстрочное сравнение пропустило бы
 * shop.uz.attacker.com.
 *
 * Непустой список, в котором нет ни одного домена, — закрыт для всех (fail
 * closed). Раньше непонятные записи молча выбрасывались, список становился
 * «пустым», и «мой магазин пекарня» в поле открывало виджет всему интернету:
 * предупреждение в кабинете при этом пропадало, ведь поле не пустое.
 */
/** Хост нашего сайта — на нём размещена страница чата. */
function ownSiteHost(): string | null {
  return toHost(process.env.WEB_URL ?? "")
}

export function originAllowed(
  widget: Pick<Widget, "allowedOrigins">,
  origin: string | null,
): boolean {
  const { entries, hosts } = parseAllowedOrigins(widget.allowedOrigins)
  if (entries.length === 0) return true
  const actual = origin ? toHost(origin) : null
  // Страница чата /c/<ключ> живёт на нашем же сайте (WEB_URL): QR-табличка
  // ведёт туда. Список владельца — про ЧУЖИЕ сайты, куда он вставил виджет, и
  // закрывать им собственную страницу чата незачем.
  if (actual !== null && actual === ownSiteHost()) return true
  if (hosts.length === 0) return false
  return actual !== null && hosts.includes(actual)
}
