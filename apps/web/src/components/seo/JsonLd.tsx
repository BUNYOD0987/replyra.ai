import { headers } from "next/headers"

export default async function JsonLd({ data }: { data: object | object[] }) {
  // <-экранирование защищает от </script>-брейкаута
  const json = JSON.stringify(data).replace(/</g, "\\u003c")
  // Nonce из proxy.ts. Браузеры применяют script-src ко ВСЕМ тегам <script>,
  // включая невыполняемые типы вроде application/ld+json: без nonce разметка
  // для поисковика молча выпадала бы из страницы.
  const nonce = (await headers()).get("x-nonce") ?? undefined
  // JSON-LD structured data must go in a <script> tag with raw JSON; React's
  // children API escapes it into visible text. This is the standard pattern.
  return (
    <script
      type="application/ld+json"
      nonce={nonce}
      // Браузер стирает nonce из DOM после применения CSP, и React считает это
      // расхождением гидратации. См. тот же комментарий в [locale]/layout.tsx.
      suppressHydrationWarning
      // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD requires raw script injection
      dangerouslySetInnerHTML={{ __html: json }}
    />
  )
}
