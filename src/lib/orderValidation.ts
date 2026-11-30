// Sipariş formu doğrulaması (saf mantık; "use server" dosyası yalnızca async fonksiyon dışa aktarabildiği için ayrı tutulur).

import { parseTRYToCents, todayIso } from "./money";
import type { OrderPriority } from "./supabase/database.types";

const PRIORITIES: readonly OrderPriority[] = ["normal", "high", "urgent"];
const URL_RE = /^https?:\/\/[^\s/$.?#].[^\s]*$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function readString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export interface OrderInput {
  item_name: string;
  item_url: string | null;
  quantity: number;
  total_price_cents: number;
  justification: string | null;
  needed_by: string | null;
  priority: OrderPriority;
}

export function parseOrderForm(formData: FormData): { data?: OrderInput; error?: string } {
  const itemName = readString(formData, "item_name");
  const itemUrl = readString(formData, "item_url");
  const quantity = Number(readString(formData, "quantity"));
  const unitCents = parseTRYToCents(readString(formData, "unit_price"));
  const justification = readString(formData, "justification");
  const neededBy = readString(formData, "needed_by");
  const priorityValue = readString(formData, "priority") || "normal";

  if (itemName.length < 2 || itemName.length > 255) {
    return { error: "Ürün adı 2-255 karakter arasında olmalıdır." };
  }
  if (itemUrl && !URL_RE.test(itemUrl)) {
    return { error: "Ürün bağlantısı http:// veya https:// ile başlamalıdır." };
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100000) {
    return { error: "Adet 1 ile 100.000 arasında bir tam sayı olmalıdır." };
  }
  if (unitCents === null || unitCents <= 0) {
    return { error: "Geçerli bir birim fiyat giriniz (örnek: 1.250,00)." };
  }

  if (justification.length > 1000) {
    return { error: "Gerekçe en fazla 1000 karakter olabilir." };
  }
  if (neededBy && (!DATE_RE.test(neededBy) || Number.isNaN(Date.parse(neededBy)))) {
    return { error: "Geçerli bir ihtiyaç tarihi seçiniz." };
  }
  if (neededBy && neededBy < todayIso()) {
    return { error: "İhtiyaç tarihi geçmiş bir gün olamaz." };
  }
  if (!PRIORITIES.includes(priorityValue as OrderPriority)) {
    return { error: "Geçersiz öncelik." };
  }

  const total = unitCents * quantity;
  if (!Number.isSafeInteger(total)) {
    return { error: "Toplam tutar çok büyük." };
  }

  return {
    data: {
      item_name: itemName,
      item_url: itemUrl || null,
      quantity,
      total_price_cents: total,
      justification: justification || null,
      needed_by: neededBy || null,
      priority: priorityValue as OrderPriority,
    },
  };
}
