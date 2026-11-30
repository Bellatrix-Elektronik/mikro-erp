"use server";

// Sipariş yaşam döngüsü Server Action'ları. Asıl yetki ve iş kuralı denetimi veritabanındadır
// (RLS + trg_orders_sanitize_insert + trg_orders_state_machine); buradaki kontroller yalnızca
// kullanıcıya anlaşılır hata vermek içindir. Her çağrı kullanıcının kendi oturumuyla yapılır (CLAUDE.md §4.3).

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { parseTRYToCents } from "@/lib/money";
import { parseOrderForm } from "@/lib/orderValidation";
import { loadRequesterNames } from "@/lib/requesterNames";
import type { OrderEventKind, TeamType } from "@/lib/supabase/database.types";

export interface OrderFormState {
  error?: string;
  ok?: boolean;
}

export interface ActionResult {
  ok: boolean;
  error?: string;
}

const TEAMS: readonly TeamType[] = ["electronics", "mechanics"];
const NO_ROWS_ERROR = "Sipariş bulunamadı veya bu işlem için yetkiniz yok.";

function readString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

/** PostgreSQL / PostgREST hatasını kullanıcıya gösterilecek Türkçe metne çevirir. */
function toMessage(error: { code?: string; message: string }): string {
  if (/row-level security|permission denied/i.test(error.message)) {
    return "Bu işlem için yetkiniz yok.";
  }
  // Trigger'lardaki RAISE EXCEPTION mesajları zaten Türkçe ve kullanıcıya yöneliktir.
  return error.message;
}

export async function createOrder(_prev: OrderFormState, formData: FormData): Promise<OrderFormState> {
  const parsed = parseOrderForm(formData);
  if (!parsed.data) return { error: parsed.error };

  // Mühendis için departmanı trigger atar; Kaptan / Koordinatör formda seçer.
  const teamValue = readString(formData, "team");
  const team = TEAMS.includes(teamValue as TeamType) ? (teamValue as TeamType) : undefined;

  const supabase = await createClient();
  const { error } = await supabase.from("orders").insert({ ...parsed.data, team });
  if (error) return { error: toMessage(error) };

  revalidatePath("/", "layout"); // Siparişler, Beni Bekleyenler ve menü sayacı birlikte yenilenir
  return { ok: true };
}

export async function updatePendingOrder(
  orderId: string,
  _prev: OrderFormState,
  formData: FormData
): Promise<OrderFormState> {
  const parsed = parseOrderForm(formData);
  if (!parsed.data) return { error: parsed.error };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("orders")
    .update(parsed.data)
    .eq("id", orderId)
    .eq("status", "pending")
    .select("id");
  if (error) return { error: toMessage(error) };
  if (!data?.length) return { error: NO_ROWS_ERROR };

  revalidatePath("/", "layout"); // Siparişler, Beni Bekleyenler ve menü sayacı birlikte yenilenir
  return { ok: true };
}

export async function cancelOrder(orderId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("orders")
    .delete()
    .eq("id", orderId)
    .eq("status", "pending")
    .select("id");
  if (error) return { ok: false, error: toMessage(error) };
  if (!data?.length) return { ok: false, error: NO_ROWS_ERROR };

  revalidatePath("/", "layout"); // Siparişler, Beni Bekleyenler ve menü sayacı birlikte yenilenir
  return { ok: true };
}

/**
 * pending → approved veya approved → ordered geçişi.
 * invoiceTotal boş bırakılırsa mevcut tutar korunur; doluysa gerçek fatura tutarı yazılır.
 */
async function advanceWithInvoice(
  orderId: string,
  from: "pending" | "approved",
  to: "approved" | "ordered",
  invoiceTotal: string
): Promise<ActionResult> {
  const update: { status: "approved" | "ordered"; total_price_cents?: number } = { status: to };

  if (invoiceTotal.trim()) {
    const cents = parseTRYToCents(invoiceTotal);
    if (cents === null) return { ok: false, error: "Geçerli bir fatura tutarı giriniz (örnek: 12.500,00)." };
    update.total_price_cents = cents;
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("orders")
    .update(update)
    .eq("id", orderId)
    .eq("status", from)
    .select("id");
  if (error) return { ok: false, error: toMessage(error) };
  if (!data?.length) return { ok: false, error: NO_ROWS_ERROR };

  revalidatePath("/", "layout"); // Siparişler, Beni Bekleyenler ve menü sayacı birlikte yenilenir
  return { ok: true };
}

export async function approveOrder(orderId: string, invoiceTotal: string): Promise<ActionResult> {
  return advanceWithInvoice(orderId, "pending", "approved", invoiceTotal);
}

export async function markOrdered(orderId: string, invoiceTotal: string): Promise<ActionResult> {
  return advanceWithInvoice(orderId, "approved", "ordered", invoiceTotal);
}

export async function markDelivered(orderId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("orders")
    .update({ status: "delivered" })
    .eq("id", orderId)
    .eq("status", "ordered")
    .select("id");
  if (error) return { ok: false, error: toMessage(error) };
  if (!data?.length) return { ok: false, error: NO_ROWS_ERROR };

  revalidatePath("/", "layout"); // Siparişler, Beni Bekleyenler ve menü sayacı birlikte yenilenir
  return { ok: true };
}

export async function rejectOrder(orderId: string, reason: string): Promise<ActionResult> {
  const trimmed = reason.trim();
  if (trimmed.length < 5) {
    return { ok: false, error: "Ret gerekçesi en az 5 karakter olmalıdır." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("orders")
    .update({ status: "rejected", reject_reason: trimmed })
    .eq("id", orderId)
    .in("status", ["pending", "approved"])
    .select("id");
  if (error) return { ok: false, error: toMessage(error) };
  if (!data?.length) return { ok: false, error: NO_ROWS_ERROR };

  revalidatePath("/", "layout"); // Siparişler, Beni Bekleyenler ve menü sayacı birlikte yenilenir
  return { ok: true };
}

export interface OrderActivityItem {
  id: number;
  kind: OrderEventKind;
  body: string | null;
  from_cents: number | null;
  to_cents: number | null;
  created_at: string;
  /** "Siz", kişinin adı veya kayıtta kişi yoksa null */
  actor: string | null;
}

export interface OrderActivityResult {
  ok: boolean;
  error?: string;
  items?: OrderActivityItem[];
}

/** Siparişin etkinlik geçmişi ve yorumları, eskiden yeniye. RLS: yalnızca görülebilen siparişler. */
export async function getOrderActivity(orderId: string): Promise<OrderActivityResult> {
  const supabase = await createClient();
  const [{ data: claims }, eventsRes, names] = await Promise.all([
    supabase.auth.getClaims(),
    supabase
      .from("order_events")
      .select("id, kind, body, from_cents, to_cents, created_at, actor_id")
      .eq("order_id", orderId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
    loadRequesterNames(supabase),
  ]);
  if (eventsRes.error) return { ok: false, error: toMessage(eventsRes.error) };

  const me = claims?.claims?.sub;
  return {
    ok: true,
    items: eventsRes.data.map(({ actor_id, ...e }) => ({
      ...e,
      actor: !actor_id ? null : actor_id === me ? "Siz" : (names[actor_id] ?? "—"),
    })),
  };
}

export async function addOrderComment(orderId: string, body: string): Promise<ActionResult> {
  const trimmed = body.trim();
  if (!trimmed) return { ok: false, error: "Yorum boş olamaz." };
  if (trimmed.length > 1000) return { ok: false, error: "Yorum en fazla 1000 karakter olabilir." };

  const supabase = await createClient();
  const { error } = await supabase.from("order_events").insert({ order_id: orderId, body: trimmed });
  if (error) return { ok: false, error: toMessage(error) };
  return { ok: true };
}
