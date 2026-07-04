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
    default: "Linza — AI chatbot platform",
    template: "%s · Linza",
  },
  description:
    "Build, test, and launch AI agents for your business. Built for the Uzbekistan market.",
  metadataBase: new URL("https://linza.uz"),
  openGraph: {
    title: "Linza — AI chatbot platform",
    description:
      "Build, test, and launch AI agents for your business. Built for Uzbekistan.",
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
