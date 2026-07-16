export default function JsonLd({ data }: { data: object | object[] }) {
  // <-экранирование защищает от </script>-брейкаута
  const json = JSON.stringify(data).replace(/</g, "\\u003c")
  // JSON-LD structured data must go in a <script> tag with raw JSON; React's
  // children API escapes it into visible text. This is the standard pattern.
  // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD requires raw script injection
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />
}
