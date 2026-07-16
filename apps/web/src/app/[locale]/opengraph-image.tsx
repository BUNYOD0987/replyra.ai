import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { getTranslations } from "next-intl/server";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Replyra.AI";

export default async function OgImage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  const manrope = await readFile(
    path.join(process.cwd(), "src/lib/og/Manrope-ExtraBold.ttf"),
  );

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#FDFCFA",
          color: "#181512",
          padding: 80,
          fontFamily: "Manrope",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 44, fontWeight: 800 }}>
          <div style={{ width: 22, height: 22, borderRadius: 999, background: "#FF9E5E" }} />
          Replyra.AI
        </div>
        <div
          style={{
            fontSize: 76,
            fontWeight: 800,
            letterSpacing: "-0.03em",
            lineHeight: 1.08,
            maxWidth: 980,
          }}
        >
          {t("ogTagline")}
        </div>
        <div style={{ fontSize: 28, color: "#6E675E" }}>replyra.ai</div>
      </div>
    ),
    {
      ...size,
      fonts: [{ name: "Manrope", data: manrope, weight: 800, style: "normal" }],
    },
  );
}
