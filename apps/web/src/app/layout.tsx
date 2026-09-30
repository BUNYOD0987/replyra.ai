/**
 * Корневой layout — только пропускает дальше.
 *
 * Документ (`<html lang>`, шрифт, тема, переводы) собирает [locale]/layout.tsx:
 * язык известен только там. А этот файл нужен ради app/not-found.tsx: без
 * корневого layout Next оборачивал 404 в свой `<html>` без lang, и страница
 * «не найдено» оставалась без языка и без шрифта сайта. Теперь not-found сам
 * рисует документ целиком — с языком из адреса.
 */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return children
}
