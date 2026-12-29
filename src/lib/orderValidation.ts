// Sipariş formu ve save_order girdisi doğrulaması (saf mantık; tarayıcı ve Server Action aynı kuralı kullanır).
// Sınırlar schema.sql'deki public.save_order ve sütun tipleriyle aynı olmalıdır.

import { parseTRYToCents, todayIso } from "./money";
import type { OrderPriority, SaveOrderHeader, SaveOrderItem } from "./supabase/database.types";

export const MAX_ITEMS = 200;
export const MAX_HEADING = 100;
export const MAX_CODE = 64;
export const MAX_NAME = 255;
export const MAX_URL = 2000;
export const MAX_QUANTITY = 100_000;
export const MAX_TITLE = 255;
export const MAX_JUSTIFICATION = 1000;

const PRIORITIES: readonly OrderPriority[] = ["normal", "high", "urgent"];
const URL_RE = /^https?:\/\/[^\s/$.?#].[^\s]*$/i;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);
export const isItemUrl = (v: string) => v.length <= MAX_URL && URL_RE.test(v);

/** Kalem düzenleyicideki bir satır; sayılar yazıldığı gibi metin olarak tutulur. */
export interface ItemDraft {
  heading: string;
  product_code: string;
  name: string;
  item_url: string;
  quantity: string;
  unit_price: string;
  part_id: string | null;
}
export type ItemField = "heading" | "product_code" | "name" | "item_url" | "quantity" | "unit_price";
export type ItemErrors = Partial<Record<ItemField, string>>;

/** Hiçbir şey yazılmamış satır gönderilmez. */
export function isBlankItem(d: ItemDraft): boolean {
  const q = d.quantity.trim();
  return !d.product_code.trim() && !d.name.trim() && !d.item_url.trim() && !d.unit_price.trim() && (q === "" || q === "1");
}

function fieldErrors(i: SaveOrderItem): ItemErrors {
  const e: ItemErrors = {};
  if (i.product_code.length > MAX_CODE) e.product_code = `ürün kodu en fazla ${MAX_CODE} karakter olabilir`;
  if (i.name.length < 2 || i.name.length > MAX_NAME) e.name = `ürün adı 2-${MAX_NAME} karakter olmalıdır`;
  if (i.item_url && !isItemUrl(i.item_url)) e.item_url = "bağlantı http:// veya https:// ile başlamalıdır";
  if (!Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > MAX_QUANTITY) e.quantity = "adet 1-100.000 arasında tam sayı olmalıdır";
  if (i.unit_price_cents !== null && (!Number.isSafeInteger(i.unit_price_cents) || i.unit_price_cents <= 0)) {
    e.unit_price = "birim fiyat sıfırdan büyük bir tutar olmalıdır (örnek: 1.250,50) veya boş bırakılmalıdır";
  }
  if (i.heading && i.heading.length > MAX_HEADING) e.heading = `başlık en fazla ${MAX_HEADING} karakter olabilir`;
  return e;
}

export function checkItemDraft(d: ItemDraft): { item: SaveOrderItem; errors: ItemErrors } {
  const price = d.unit_price.trim();
  const quantity = d.quantity.trim();
  const item: SaveOrderItem = {
    heading: d.heading.trim() || null,
    product_code: d.product_code.trim(),
    name: d.name.trim(),
    item_url: d.item_url.trim(),
    quantity: /^\d+$/.test(quantity) ? Number(quantity) : NaN,
    // Okunamayan fiyat NaN kalır ve hata olarak işaretlenir.
    unit_price_cents: price ? (parseTRYToCents(price) ?? NaN) : null,
    part_id: d.part_id,
  };
  return { item, errors: fieldErrors(item) };
}

/** Yazılan satırlardan canlı toplam. */
export function draftTotals(drafts: ItemDraft[]) {
  let totalCents = 0;
  let unpriced = 0;
  let count = 0;
  let unlinked = 0;
  for (const d of drafts) {
    if (isBlankItem(d)) continue;
    count += 1;
    if (!d.item_url.trim()) unlinked += 1;
    const cents = parseTRYToCents(d.unit_price);
    const qty = Number(d.quantity.trim());
    if (cents === null || cents <= 0) unpriced += 1;
    else if (Number.isInteger(qty) && qty > 0) totalCents += cents * qty;
  }
  return { count, unpriced, unlinked, totalCents };
}

/** Boş bırakılan sipariş başlığı için veritabanının üreteceği başlık. */
export function autoTitle(names: string[]): string {
  const first = names[0]?.trim() ?? "";
  return (names.length > 1 ? `${first} ve ${names.length - 1} kalem daha` : first).slice(0, MAX_TITLE);
}

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export function validateHeader(
  input: unknown,
  { isNew, now }: { isNew: boolean; now?: number },
): { header?: SaveOrderHeader; error?: string } {
  const h = (input ?? {}) as Record<string, unknown>;
  const title = text(h.title);
  const justification = text(h.justification);
  const neededBy = text(h.needed_by);
  const priority = (text(h.priority) || "normal") as OrderPriority;

  if (title && (title.length < 2 || title.length > MAX_TITLE)) return { error: `Sipariş başlığı 2-${MAX_TITLE} karakter olmalıdır.` };
  if (justification.length > MAX_JUSTIFICATION) return { error: `Gerekçe en fazla ${MAX_JUSTIFICATION} karakter olabilir.` };
  if (neededBy) {
    const time = /^\d{4}-\d{2}-\d{2}$/.test(neededBy) ? Date.parse(neededBy) : NaN;
    // Date.parse "02-30" gibi günleri kaydırır; geri yazınca aynı kalmalı.
    if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== neededBy) return { error: "Geçerli bir ihtiyaç tarihi seçin." };
    if (isNew && neededBy < todayIso(now)) return { error: "İhtiyaç tarihi geçmiş bir gün olamaz." };
  }
  if (!PRIORITIES.includes(priority)) return { error: "Geçersiz öncelik." };

  return { header: { title: title || null, justification: justification || null, needed_by: neededBy || null, priority } };
}

/** Server Action girdisi: istemciden gelen her alan yeniden denetlenir. */
export function validateSaveOrder(
  header: unknown,
  items: unknown,
  options: { isNew: boolean; now?: number },
): { data: { header: SaveOrderHeader; items: SaveOrderItem[] }; error?: undefined } | { data?: undefined; error: string } {
  const head = validateHeader(header, options);
  if (!head.header) return { error: head.error ?? "Sipariş bilgileri geçersiz." };
  if (!Array.isArray(items) || items.length === 0) return { error: "Siparişe en az bir kalem ekleyin." };
  if (items.length > MAX_ITEMS) return { error: `Bir siparişte en fazla ${MAX_ITEMS} kalem olabilir.` };

  const clean: SaveOrderItem[] = [];
  let total = 0;
  for (const [index, raw] of items.entries()) {
    const i = (raw ?? {}) as Record<string, unknown>;
    const price = i.unit_price_cents;
    const item: SaveOrderItem = {
      heading: text(i.heading) || null,
      product_code: text(i.product_code),
      name: text(i.name),
      item_url: text(i.item_url),
      quantity: typeof i.quantity === "number" ? i.quantity : NaN,
      unit_price_cents: price === null || price === undefined ? null : typeof price === "number" ? price : NaN,
      part_id: isUuid(i.part_id) ? i.part_id : null,
    };
    const first = Object.values(fieldErrors(item))[0];
    if (first) return { error: `${index + 1}. satır: ${first}.` };
    total += (item.unit_price_cents ?? 0) * item.quantity;
    clean.push(item);
  }
  if (!Number.isSafeInteger(total)) return { error: "Toplam tutar çok büyük." };
  return { data: { header: head.header, items: clean } };
}
