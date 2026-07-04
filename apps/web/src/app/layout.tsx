import type { Metadata } from "next";
import { Space_Grotesk, Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import CursorGlow from "@/components/ui/CursorGlow";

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

export const metadata: Metadata = {
  title: {
    default: "Linza — Sun'iy intellekt chatbot platformasi",
    template: "%s · Linza",
  },
  description:
    "Korxonangiz uchun AI agentlarni yaratish, boshqarish va Telegram, WhatsApp va saytga ulash. O'zbekiston bozori uchun yaratilgan.",
  metadataBase: new URL("https://linza.uz"),
  openGraph: {
    title: "Linza — Sun'iy intellekt chatbot platformasi",
    description:
      "Korxonangiz uchun AI agentlarni yaratish va ulash. O'zbekiston uchun yaratilgan.",
    type: "website",
    locale: "uz_UZ",
    siteName: "Linza",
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
      <body className={`${display.variable} ${body.variable} ${mono.variable}`}>
        <CursorGlow />
        <div className="bg-aurora">{children}</div>
      </body>
    </html>
  );
}
