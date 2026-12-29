import "./globals.css";
import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { THEME_SCRIPT } from "@/lib/theme";

// Yazı tipi depodan sunulur: derleme internete ihtiyaç duymaz, sayfa Google'a istek atmaz.
const plex = localFont({
  src: [{ path: "../assets/fonts/ibm-plex-sans-latin-wght-normal.woff2", weight: "100 700" }],
  variable: "--font-plex",
  display: "swap",
});
const plexExt = localFont({
  src: [{ path: "../assets/fonts/ibm-plex-sans-latin-ext-wght-normal.woff2", weight: "100 700" }],
  variable: "--font-plex-ext",
  display: "swap",
  declarations: [{ prop: "unicode-range", value: "U+0100-024F, U+1E00-1EFF, U+20A0-20C0" }],
});

export const metadata: Metadata = {
  title: { default: "Bellatrix Panel", template: "%s | Bellatrix Panel" },
  description: "Bellatrix takımının satın alım, belge ve bütçe paneli",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="tr" className={`${plex.variable} ${plexExt.variable}`} suppressHydrationWarning>
      <head>
        {/* İlk boyamadan önce temayı uygular; açık/koyu geçişinde yanıp sönmeyi önler. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
