import { JetBrains_Mono } from "next/font/google"

// Моно — только для времени в примере диалога. display optional и без
// предзагрузки: цифры не стоят того, чтобы задерживать форму входа.
const mono = JetBrains_Mono({
  subsets: ["latin", "cyrillic"],
  variable: "--font-mono",
  display: "optional",
  preload: false,
})

/** Вход и регистрация: экран самодостаточен (своя шапка и язык), layout лишь даёт шрифт. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <div className={mono.variable}>{children}</div>
}
