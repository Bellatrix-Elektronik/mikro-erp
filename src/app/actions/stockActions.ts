"use server";

// Stok Server Action'ları. Yetki veritabanındadır (save_stock_item ve move_stock yalnızca kendi ekibinin stoğunu değiştirir).

import { revalidatePath } from "next/cache";
import { isUuid } from "@/lib/orderValidation";
import { MAX_STOCK } from "@/lib/stock";
import { createClient } from "@/lib/supabase/server";

export interface StockResult {
  ok: boolean;
  error?: string;
  id?: string;
}

const fail = (error: string): StockResult => ({ ok: false, error });
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const isCount = (v: unknown, min: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= MAX_STOCK;
const toMessage = (message: string) => (/row-level security|permission denied/i.test(message) ? "Bu işlem için yetkiniz yok." : message);

function refresh(id: string) {
  revalidatePath("/stock");
  revalidatePath(`/stock/${id}`);
}

/** id null: yeni kayıt (quantity başlangıç miktarı); doluysa miktar değişmez. */
export async function saveStockItem(
  id: string | null,
  input: { name: string; code: string; location: string; min_quantity: number | null; quantity?: number },
): Promise<StockResult> {
  if (id !== null && !isUuid(id)) return fail("Geçersiz kayıt.");
  const name = text(input?.name);
  const code = text(input?.code);
  const location = text(input?.location);
  const min = input?.min_quantity ?? null;
  const quantity = id === null ? (input?.quantity ?? 0) : 0;
  if (name.length < 2 || name.length > 255) return fail("Parça adı 2-255 karakter olmalıdır.");
  if (code.length > 64) return fail("Kod en fazla 64 karakter olabilir.");
  if (location.length > 100) return fail("Yer en fazla 100 karakter olabilir.");
  if (min !== null && !isCount(min, 1)) return fail("Alt sınır en az 1 olan bir tam sayı olmalıdır.");
  if (!isCount(quantity, 0)) return fail("Miktar 0-1.000.000 arasında bir tam sayı olmalıdır.");

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_stock_item", {
    p_id: id,
    p_name: name,
    p_code: code || null,
    p_location: location,
    p_min_quantity: min,
    p_quantity: quantity,
  });
  if (error) return fail(toMessage(error.message));
  refresh(data);
  return { ok: true, id: data };
}

export async function moveStock(itemId: string, delta: number, note: string): Promise<StockResult> {
  if (!isUuid(itemId)) return fail("Geçersiz kayıt.");
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > MAX_STOCK) return fail("Geçerli bir miktar girin.");
  const clean = text(note);
  if (clean.length > 300) return fail("Not en fazla 300 karakter olabilir.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("move_stock", { p_item_id: itemId, p_delta: delta, p_note: clean });
  if (error) return fail(toMessage(error.message));
  refresh(itemId);
  return { ok: true, id: itemId };
}
