/**
 * Пускать ли наружу схему API.
 *
 * Плагин @elysiajs/openapi поднимает две вещи: страницу документации на
 * /openapi и саму спеку на /openapi/json. Спека — это полный список маршрутов
 * с формами запросов, включая /admin/*, /billing/* и интеграции с CRM, то есть
 * готовая карта для того, кто ищет, за что дёрнуть. В деве без неё неудобно,
 * в проде она не нужна никому, кроме нас, а мы читаем её локально.
 */
export function shouldExposeApiDocs(nodeEnv: string | undefined): boolean {
  return nodeEnv !== "production"
}
