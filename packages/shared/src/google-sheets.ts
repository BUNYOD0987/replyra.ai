/**
 * Google Таблица по ссылке.
 *
 * Малый бизнес держит прайс и остатки в Google Таблице и правит их там же.
 * Чтобы агент отвечал по живым ценам, владелец открывает таблице доступ «Все,
 * у кого есть ссылка» и вставляет ссылку в кабинет — без входа в Google и без
 * ключей. Мы выгружаем нужный лист как CSV и время от времени перечитываем.
 *
 * Отдельный модуль без node-зависимостей: ссылку проверяют и API, и воркер.
 */

const HOST = "docs.google.com"
/** Буквы, цифры, «-» и «_» — как у настоящих id; всё остальное в адрес не идёт. */
const ID = "[A-Za-z0-9_-]+"

/**
 * Ссылка на таблицу → адрес выгрузки её листа в CSV. null — это не ссылка на
 * Google Таблицу.
 *
 * Адрес собирается заново из id и номера листа, а не правкой исходной строки:
 * так в запрос, который уйдёт с нашего сервера, не попадает ничего, что
 * пришло от пользователя, кроме этих двух значений.
 */
export function googleSheetCsvUrl(link: string): string | null {
  let url: URL
  try {
    url = new URL(link.trim())
  } catch {
    return null
  }
  if (url.protocol !== "https:" || url.hostname !== HOST) return null

  // Лист: #gid=… из адресной строки важнее ?gid=… — он показывает, на какой
  // вкладке человек стоял, когда копировал ссылку.
  const gid =
    /(?:^|[#&])gid=(\d+)/.exec(url.hash)?.[1] ??
    /^\d+$/.exec(url.searchParams.get("gid") ?? "")?.[0]

  // «Файл → Поделиться → Опубликовать в интернете»: у публикации свой id.
  const published = new RegExp(`^/spreadsheets/d/e/(${ID})(?:/|$)`).exec(url.pathname)
  if (published) {
    const base = `https://${HOST}/spreadsheets/d/e/${published[1]}/pub?output=csv`
    return gid ? `${base}&gid=${gid}` : base
  }

  const doc = new RegExp(`^/spreadsheets/d/(${ID})(?:/|$)`).exec(url.pathname)
  if (!doc) return null
  return `https://${HOST}/spreadsheets/d/${doc[1]}/export?format=csv&gid=${gid ?? "0"}`
}

/** Это ссылка на Google Таблицу? */
export function isGoogleSheetLink(link: string): boolean {
  return googleSheetCsvUrl(link) !== null
}
