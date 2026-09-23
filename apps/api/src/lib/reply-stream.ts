/**
 * Читает поток ответа модели: текст отдаёт по кусочкам, ошибку — возвращает.
 *
 * Берём fullStream, а не textStream: в AI SDK 7 textStream при сбое модели НЕ
 * бросает — цикл тихо кончается пустым текстом (и отказ шлюза на старте, и
 * ошибка посреди ответа). Виджет полагался на try/catch вокруг textStream, и
 * catch не срабатывал никогда: посетитель получал пустой ответ, а мониторинг —
 * ноль событий. Ошибка приходит отдельной частью потока, её и ловим.
 */
export async function readReplyStream(
  fullStream: AsyncIterable<{ type: string; text?: string; error?: unknown }>,
  onText: (text: string) => void,
): Promise<{ full: string; failure: unknown }> {
  let full = ""
  let failure: unknown = null
  try {
    for await (const part of fullStream) {
      if (part.type === "text-delta" && part.text) {
        full += part.text
        onText(part.text)
      } else if (part.type === "error") {
        failure = part.error ?? new Error("stream error")
      }
    }
  } catch (error) {
    failure = error
  }
  return { full, failure }
}
