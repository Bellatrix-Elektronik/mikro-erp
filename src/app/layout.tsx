import "./globals.css";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { IBM_Plex_Sans, Jost } from "next/font/google";
import { cn } from "@/lib/utils";

// Gövde: IBM Plex Sans (mühendislik belgesi okunurluğu, tabular rakamlar).
const plex = IBM_Plex_Sans({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600"],
  variable: "--font-sans",
});

// Başlık: Jost, Apollo dönemi görevlerinde kullanılan Futura'nın geometrik çizgisinden.
const jost = Jost({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600"],
  variable: "--font-display",
});

export const metadata: Metadata = {
  title: "Mikro-ERP",
  description: "Takım içi malzeme talep, onay ve bütçe yönetimi",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="tr" className={cn("font-sans", plex.variable, jost.variable)}>
      {/* Grammarly gibi eklentiler body'ye öznitelik ekliyor; hydration uyarısını bastırır. */}
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
