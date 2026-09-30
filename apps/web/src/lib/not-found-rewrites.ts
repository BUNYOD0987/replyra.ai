import { getPosts } from "./blog"

/**
 * Правила `rewrites()` для next.config.ts: адреса, которых нет, уводятся на
 * путь, которому нет и маршрута, — и Next рисует app/not-found.tsx на сервере:
 * с `<html lang>`, заголовком «404 · Replyra.AI» и текстом прямо в HTML.
 *
 * Зачем. notFound(), брошенный при рендере, Next отдаёт пустым документом
 * `<html id="__next_error__">`: страницы у нас динамические (nonce для CSP), и
 * 404 появлялась только после загрузки JS, а вкладка показывала заголовок
 * главной. Без JS или на медленной сети человек видел белый экран. Так
 * делать советует и документация Next: несуществующее отсекать до рендера.
 *
 * Хвост `/404` в назначении — просто путь, которому точно нет маршрута.
 */
export function notFoundRewrites(locales: readonly string[]) {
  return [
    // Выдуманная статья блога: /ru/blog/net-takoy. Набор статей берётся при
    // загрузке конфига — тот же, что у generateStaticParams страницы статьи:
    // новая статья и так приходит только со сборкой. notFound() в странице
    // остаётся запасным.
    ...locales.map((locale) => {
      const known = getPosts(locale).map((p) => p.slug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      return {
        // Всё, что не статья этой локали. Группы — только незахватывающие:
        // path-to-regexp захватывающие в шаблоне параметра не принимает. И он
        // сравнивает без учёта регистра: /Skolko-Stoit-Chat-Bot сюда не
        // попадёт — его переводит на строчные сама страница статьи.
        source: `/${locale}/blog/:slug((?!(?:${known.join("|")})$)[^/]+)`,
        destination: `/${locale}/blog/:slug/404`,
      }
    }),
    // Файл в корне, которого нет: /wp-login.php, /apple-touch-icon-precomposed.png.
    // Такой путь совпадает с [locale] (главной), и 404 бросал уже
    // [locale]/layout.tsx — тот же пустой документ. Настоящие файлы (robots.txt,
    // sitemap.xml, favicon.ico, sw.js…) отдаются раньше: rewrites без
    // beforeFiles Next проверяет после файлов.
    { source: "/:file([^/]*\\.[^/]*)", destination: "/:file/404" },
  ]
}
