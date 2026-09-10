"use client"

/**
 * Last resort: a crash in the root layout itself, where the locale provider
 * and every component below it are gone. Nothing here may depend on
 * translations or app CSS, because neither is guaranteed to have loaded — so
 * the copy is deliberately hardcoded and trilingual rather than localised.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <html lang="ru">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
          background: "#f5f6f3",
          color: "#121613",
          padding: "24px",
          textAlign: "center",
        }}
      >
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 800, margin: "0 0 8px" }}>Что-то пошло не так</h1>
          <p style={{ fontSize: 14, opacity: 0.7, margin: "0 0 4px" }}>Nimadir noto'g'ri ketdi</p>
          <p style={{ fontSize: 14, opacity: 0.7, margin: "0 0 20px" }}>Something went wrong</p>
          <button
            type="button"
            onClick={reset}
            style={{
              border: 0,
              borderRadius: 999,
              height: 48,
              padding: "0 24px",
              background: "#121613",
              color: "#f5f6f3",
              fontSize: 15,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Обновить · Yangilash · Retry
          </button>
          {error.digest && (
            <p style={{ marginTop: 16, fontSize: 11, opacity: 0.5, fontFamily: "monospace" }}>
              {error.digest}
            </p>
          )}
        </div>
      </body>
    </html>
  )
}
