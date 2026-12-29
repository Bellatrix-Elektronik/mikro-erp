// Stok için saf yardımcılar: arama, azalan kalem, talep adedi, kalem-stok eşleşmesi ve BOM'da stoktan düşme.

import type { ParsedItem } from "./orderListParser";
import { TEAM_LABELS } from "./roles";
import type { StockItem, TeamType } from "./supabase/database.types";

/** Talep formunun ihtiyaç duyduğu sütunlar. */
export type StockEntry = Pick<StockItem, "id" | "team" | "name" | "code" | "part_id" | "location" | "quantity">;
export const STOCK_ENTRY_COLUMNS = "id, team, name, code, part_id, location, quantity";

export const MAX_STOCK = 1_000_000;

export const isLowStock = (i: Pick<StockItem, "quantity" | "min_quantity">) => i.min_quantity !== null && i.quantity <= i.min_quantity;

/** "Talep aç" için önerilen adet: alt sınırın iki katına tamamlar. */
export function requestQuantity(quantity: number, min: number | null): number {
  return min === null ? 1 : Math.min(100_000, Math.max(1, min * 2 - quantity));
}

const foldName = (v: string) => v.trim().replace(/\s+/g, " ").toLocaleLowerCase("tr-TR");
/** Kodda büyük/küçük harf, boşluk ve tire fark etmez. */
export const foldCode = (v: string | null) => (v ?? "").toLowerCase().replace(/[\s-]+/g, "");

export function matchesStockQuery(item: Pick<StockItem, "name" | "code" | "location">, query: string): boolean {
  const q = query.trim().toLocaleLowerCase("tr-TR");
  return !q || [item.name, item.code ?? "", item.location].some((v) => v.toLocaleLowerCase("tr-TR").includes(q));
}

export interface StockLine {
  part_id?: string | null;
  product_code: string;
  name: string;
}

export interface StockIndex {
  part: Map<string, StockEntry[]>;
  code: Map<string, StockEntry[]>;
  name: Map<string, StockEntry[]>;
}

/** Yalnızca eldeki (miktarı sıfırdan büyük) kayıtlar dizine girer. */
export function indexStock(stock: StockEntry[]): StockIndex {
  const index: StockIndex = { part: new Map(), code: new Map(), name: new Map() };
  const add = (map: Map<string, StockEntry[]>, key: string, item: StockEntry) => {
    if (!key) return;
    const list = map.get(key);
    if (list) list.push(item);
    else map.set(key, [item]);
  };
  for (const item of stock) {
    if (item.quantity <= 0) continue;
    add(index.part, item.part_id ?? "", item);
    add(index.code, foldCode(item.code), item);
    add(index.name, foldName(item.name), item);
  }
  return index;
}

/** Sıra: katalog parçası, kod, ad. Kodları farklı olan iki kayıt adları aynı diye eşleşmez. */
export function matchStock(line: StockLine, index: StockIndex): StockEntry[] {
  const code = foldCode(line.product_code);
  const found = new Set<StockEntry>([
    ...((line.part_id && index.part.get(line.part_id)) || []),
    ...((code && index.code.get(code)) || []),
    ...(index.name.get(foldName(line.name)) ?? []).filter((i) => !code || !foldCode(i.code) || foldCode(i.code) === code),
  ]);
  return [...found];
}

export function stockHint(matches: StockEntry[]): string {
  return matches
    .map((m) => `Stokta ${m.quantity} adet var (${[TEAM_LABELS[m.team], m.location].filter(Boolean).join(", ")})`)
    .join(". ");
}

export interface StockDeduction {
  items: ParsedItem[];
  /** Tamamı stokta olduğu için eklenmeyen kalem sayısı */
  covered: number;
  /** Yalnızca eksik adedi yazılan kalem sayısı */
  reduced: number;
}

/** Ekibin stoğundakileri listeden düşer; aynı stok adedi iki satır için sayılmaz. */
export function deductStock(items: ParsedItem[], stock: StockEntry[], team: TeamType): StockDeduction {
  const index = indexStock(stock.filter((s) => s.team === team));
  const left = new Map<string, number>();
  const result: StockDeduction = { items: [], covered: 0, reduced: 0 };
  for (const item of items) {
    const wanted = /^\d+$/.test(item.quantity) ? Number(item.quantity) : 0;
    let missing = wanted;
    for (const match of matchStock(item, index)) {
      const available = left.get(match.id) ?? match.quantity;
      const used = Math.min(available, missing);
      left.set(match.id, available - used);
      missing -= used;
    }
    if (missing === wanted) result.items.push(item);
    else if (missing === 0) result.covered += 1;
    else {
      result.reduced += 1;
      result.items.push({ ...item, quantity: String(missing) });
    }
  }
  return result;
}
