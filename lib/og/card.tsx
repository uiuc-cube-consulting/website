// Generated share images (Open Graph / Twitter cards) for the public site.
// Each page's opengraph-image.tsx passes its own copy from lib/content.ts; this
// renders it on the brand colors in Archivo, the site's typeface.
//
// Satori (behind ImageResponse) needs static font files, not the variable font
// next/font serves, so two Archivo weights are vendored in ./fonts (SIL OFL,
// license alongside).

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { SITE } from "@/lib/content";

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_CONTENT_TYPE = "image/png";

// From app/globals.css.
const BG_DARK = "#15110b";
const FG_ON_DARK = "#f4ecd9";
const GOLD = "#dfae3e";

export type CardCopy = {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  /** A highlighted pill, e.g. "Applications open". */
  badge?: string;
};

/**
 * Shorten copy so it never spills off the card: at the last full sentence if
 * that keeps most of it, otherwise at a word boundary with an ellipsis.
 */
export function fitText(s: string, max: number): string {
  if (s.length <= max) return s;
  const sentenceEnd = Math.max(...[". ", "! ", "? "].map((p) => s.lastIndexOf(p, max - 1)));
  if (sentenceEnd > max * 0.5) return s.slice(0, sentenceEnd + 1);
  const cut = s.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.–—-]+$/, "")}…`;
}

async function assets() {
  const root = process.cwd();
  const [regular, heavy, logo] = await Promise.all([
    readFile(join(root, "lib/og/fonts/archivo-latin-500-normal.woff")),
    readFile(join(root, "lib/og/fonts/archivo-latin-800-normal.woff")),
    readFile(join(root, "public/cube-logo.png")),
  ]);
  return { regular, heavy, logo: `data:image/png;base64,${logo.toString("base64")}` };
}

export async function renderCard(copy: CardCopy): Promise<ImageResponse> {
  const { regular, heavy, logo } = await assets();

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: `radial-gradient(circle at 100% 0%, rgba(223,174,62,0.22), rgba(223,174,62,0) 55%), ${BG_DARK}`,
          color: FG_ON_DARK,
          fontFamily: "Archivo",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- Satori renders <img>, not next/image */}
          <img src={logo} width={72} height={72} alt="" />
          <div style={{ display: "flex", flexDirection: "column", fontWeight: 800, fontSize: 26, letterSpacing: 1.5, lineHeight: 1.05 }}>
            <span>CUBE</span>
            <span>CONSULTING</span>
          </div>
          {copy.badge && (
            <div
              style={{
                marginLeft: "auto",
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "10px 22px",
                borderRadius: 999,
                background: GOLD,
                color: BG_DARK,
                fontSize: 24,
                fontWeight: 800,
                letterSpacing: 2,
                textTransform: "uppercase",
              }}
            >
              {copy.badge}
            </div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          {copy.eyebrow && (
            <div style={{ fontSize: 26, fontWeight: 800, color: GOLD, letterSpacing: 5, textTransform: "uppercase" }}>
              {fitText(copy.eyebrow, 60)}
            </div>
          )}
          <div style={{ marginTop: 18, fontSize: 92, fontWeight: 800, lineHeight: 1.02, letterSpacing: -1.5 }}>
            {fitText(copy.title, 48)}
          </div>
          {copy.subtitle && (
            <div style={{ marginTop: 26, fontSize: 30, fontWeight: 500, lineHeight: 1.35, color: "rgba(244,236,217,0.72)", maxWidth: 980 }}>
              {fitText(copy.subtitle, 150)}
            </div>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 24, fontWeight: 500, color: "rgba(244,236,217,0.6)" }}>
          <div style={{ width: 56, height: 4, background: GOLD, borderRadius: 2 }} />
          <span>cubeconsulting.org</span>
          <span style={{ marginLeft: "auto" }}>{SITE.longName}</span>
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      fonts: [
        { name: "Archivo", data: regular, weight: 500, style: "normal" },
        { name: "Archivo", data: heavy, weight: 800, style: "normal" },
      ],
    }
  );
}
