import type { Metadata } from "next";
import { Space_Grotesk, Inter, JetBrains_Mono, Manrope } from "next/font/google";
import "./globals.css";
import ThemeProvider from "@/components/layout/ThemeProvider";

const display = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const body = Inter({
  subsets: ["latin"],
  variable: "--font-body",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

const landing = Manrope({
  subsets: ["latin", "cyrillic"],
  variable: "--font-landing",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Replyra.AI — Sun'iy intellekt chatbot platformasi",
    template: "%s · Replyra.AI",
  },
  description:
    "Korxonangiz uchun AI agentlarni yaratish, boshqarish va Telegram, WhatsApp va saytga ulash. O'zbekiston bozori uchun yaratilgan.",
  metadataBase: new URL("https://linza.uz"),
  openGraph: {
    title: "Replyra.AI — Sun'iy intellekt chatbot platformasi",
    description:
      "Korxonangiz uchun AI agentlarni yaratish va ulash. O'zbekiston uchun yaratilgan.",
    type: "website",
    locale: "uz_UZ",
    siteName: "Replyra.AI",
  },
  robots: { index: true, follow: true },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="uz" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
      </head>
      <body
        className={`${display.variable} ${body.variable} ${mono.variable} ${landing.variable}`}
      >
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
