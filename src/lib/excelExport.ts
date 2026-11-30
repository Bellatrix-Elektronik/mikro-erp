// Excel (.xlsx) dışa aktarma için sayfa tanımı ve hücre dönüştürücü.
// Tanım yalnızca düz veri taşır (sunucu bileşeninden istemci düğmesine prop olarak geçebilsin diye);
// dosya tarayıcıda, düğmeye basılınca üretilir.

import type { Cell, Row, Sheet } from "write-excel-file/browser";

/** text: düz metin, date: ISO tarih metni, money: kuruş (BIGINT), int: tam sayı */
export type ExcelColumnKind = "text" | "date" | "money" | "int";

export interface ExcelColumn {
  header: string;
  kind: ExcelColumnKind;
  /** Karakter cinsinden sütun genişliği */
  width?: number;
}

export type ExcelValue = string | number | null;

export interface ExcelSheetSpec {
  name: string;
  columns: ExcelColumn[];
  rows: ExcelValue[][];
  /** Tablonun altına kalın "Toplam" satırı: para sütunlarının toplamı */
  totalRow?: boolean;
}

const MONEY_FORMAT = '#,##0.00 "₺"';
const DATE_FORMAT = "dd.mm.yyyy";

function toCell(value: ExcelValue, kind: ExcelColumnKind): Cell {
  if (value === null || value === "") return null;
  switch (kind) {
    case "money":
      // Kuruş → TL; Excel'de sayı olarak kalır, toplanabilir.
      return { value: Number(value) / 100, type: Number, format: MONEY_FORMAT };
    case "int":
      return { value: Number(value), type: Number };
    case "date": {
      const d = new Date(String(value));
      if (Number.isNaN(d.getTime())) return String(value);
      // Excel saat dilimi bilmez ve yazıcı UTC bileşenlerini kullanır; ekrandaki yerel günü korumak için
      // yerel takvim gününü UTC gece yarısı olarak yazarız (Türkiye'de 00:00-03:00 arası önceki güne kaymasın).
      const day = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
      return { value: day, type: Date, format: DATE_FORMAT };
    }
    default:
      return { value: String(value), type: String };
  }
}

export function buildSheet(spec: ExcelSheetSpec): Sheet<Blob> {
  const header: Row = spec.columns.map((c) => ({
    value: c.header,
    fontWeight: "bold",
    backgroundColor: "#E6E9F5",
    bottomBorderStyle: "thin",
    align: c.kind === "money" || c.kind === "int" ? "right" : "left",
  }));

  const data: Row[] = [header, ...spec.rows.map((r) => spec.columns.map((c, i) => toCell(r[i] ?? null, c.kind)))];

  if (spec.totalRow && spec.rows.length > 0) {
    data.push(
      spec.columns.map((c, i): Cell => {
        if (i === 0) return { value: "Toplam", fontWeight: "bold", topBorderStyle: "thin" };
        if (c.kind !== "money") return { value: "", topBorderStyle: "thin" };
        const sum = spec.rows.reduce((acc, r) => acc + (Number(r[i]) || 0), 0);
        return { value: sum / 100, type: Number, format: MONEY_FORMAT, fontWeight: "bold", topBorderStyle: "thin" };
      }),
    );
  }

  return {
    data,
    // Excel sayfa adı en fazla 31 karakter olabilir ve : \ / ? * [ ] içeremez.
    sheet: spec.name.replace(/[:\\/?*[\]]/g, " ").slice(0, 31),
    columns: spec.columns.map((c) => ({ width: c.width ?? (c.kind === "text" ? 24 : 14) })),
    stickyRowsCount: 1,
  };
}

/** Dosya adı için güvenli parça: "2026-2027 Sezonu" → "2026-2027-sezonu" */
export function fileSlug(text: string): string {
  return text
    .toLocaleLowerCase("tr-TR")
    .replace(/ç/g, "c")
    .replace(/ğ/g, "g")
    .replace(/ı/g, "i")
    .replace(/ö/g, "o")
    .replace(/ş/g, "s")
    .replace(/ü/g, "u")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Bugünün tarihi, dosya adı için: 2026-11-30 */
export function todayStamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
