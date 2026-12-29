"use server";

// Sipariş yaşam döngüsü. Asıl yetki ve durum kuralları veritabanındadır (RLS, trg_orders_state_machine, save_order);
// buradaki denetimler anlaşılır hata vermek içindir. Her çağrı kullanıcının kendi oturumuyla yapılır.

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { parseTRYToCents } from "@/lib/money";
import { isUuid, validateSaveOrder } from "@/lib/orderValidation";
import type { Database, OrderStatus, SaveOrderHeader, SaveOrderItem } from "@/lib/supabase/database.types";

export interface ActionResult {
  ok: boolean;
  error?: string;
}

const NO_ROWS_ERROR = "Sipariş bulunamadı veya bu işlem için yetkiniz yok.";

/** Trigger ve RPC mesajları zaten Türkçedir; yalnızca yetki hataları çevrilir. */
function fail(error: { message: string }): ActionResult {
  return { ok: false, error: /row-level security|permission denied/i.test(error.message) ? "Bu işlem için yetkiniz yok." : error.message };
}

function done(): ActionResult {
  revalidatePath("/", "layout"); // liste, ayrıntı, "Beni bekleyenler" ve menü sayacı birlikte yenilenir
  return { ok: true };
}

/** Beklenen durumda olmayan sipariş güncellenmez; aksi halde aynı duruma ikinci geçiş sessizce "başarılı" görünür. */
async function updateOrder(
  id: string,
  from: OrderStatus[],
  values: Database["public"]["Tables"]["orders"]["Update"],
): Promise<ActionResult> {
  if (!isUuid(id)) return { ok: false, error: NO_ROWS_ERROR };
  const supabase = await createClient();
  const { data, error } = await supabase.from("orders").update(values).eq("id", id).in("status", from).select("id");
  if (error) return fail(error);
  if (!data?.length) return { ok: false, error: NO_ROWS_ERROR };
  return done();
}

function readNote(value: unknown): string | null {
  const note = typeof value === "string" ? value.trim() : "";
  return note.length >= 5 && note.length <= 1000 ? note : null;
}

export async function saveOrder(
  orderId: string | null,
  header: SaveOrderHeader,
  items: SaveOrderItem[],
): Promise<ActionResult & { id?: string }> {
  if (orderId !== null && !isUuid(orderId)) return { ok: false, error: NO_ROWS_ERROR };
  const { data: input, error: invalid } = validateSaveOrder(header, items, { isNew: orderId === null });
  if (!input) return { ok: false, error: invalid };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_order", { p_order_id: orderId, p_order: input.header, p_items: input.items });
  if (error) return fail(error);
  return { ...done(), id: data };
}

export async function approveOrder(id: string): Promise<ActionResult> {
  return updateOrder(id, ["pending"], { status: "approved" });
}

export async function requestRevision(id: string, note: string): Promise<ActionResult> {
  const text = readNote(note);
  if (!text) return { ok: false, error: "Düzeltme notu 5-1000 karakter olmalıdır." };
  return updateOrder(id, ["pending"], { status: "revision", revision_note: text });
}

export async function rejectOrder(id: string, reason: string): Promise<ActionResult> {
  const text = readNote(reason);
  if (!text) return { ok: false, error: "Ret gerekçesi 5-1000 karakter olmalıdır." };
  return updateOrder(id, ["pending", "approved"], { status: "rejected", reject_reason: text });
}

export async function cancelOrder(id: string): Promise<ActionResult> {
  return updateOrder(id, ["pending", "revision"], { status: "cancelled" });
}

export async function assignOrder(id: string, userId: string | null): Promise<ActionResult> {
  if (userId !== null && !isUuid(userId)) return { ok: false, error: "Geçerli bir finans üyesi seçin." };
  return updateOrder(id, ["approved", "ordered", "delivered"], { assigned_to: userId });
}

export async function markPurchased(id: string, total: string): Promise<ActionResult> {
  const cents = typeof total === "string" && total.length <= 30 ? parseTRYToCents(total) : null;
  if (cents === null || cents <= 0) return { ok: false, error: "Gerçek toplam tutarı yazın (örnek: 12.500,00)." };
  return updateOrder(id, ["approved"], { status: "ordered", total_price_cents: cents });
}

export async function markDelivered(id: string): Promise<ActionResult> {
  return updateOrder(id, ["ordered"], { status: "delivered" });
}

export async function addOrderComment(id: string, body: string): Promise<ActionResult> {
  const text = typeof body === "string" ? body.trim() : "";
  if (!isUuid(id)) return { ok: false, error: NO_ROWS_ERROR };
  if (!text) return { ok: false, error: "Yorum boş olamaz." };
  if (text.length > 1000) return { ok: false, error: "Yorum en fazla 1000 karakter olabilir." };

  const supabase = await createClient();
  const { error } = await supabase.from("order_events").insert({ order_id: id, body: text });
  if (error) return fail(error);
  return done();
}
