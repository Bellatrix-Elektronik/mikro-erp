"use server";

// Standart parça kütüphanesi Server Action'ları. Yetki denetimi veritabanındadır
// (parts_* RLS politikaları: ekleme/güncelleme yalnızca kaptan ve finans).
// Her çağrı kullanıcının kendi oturumuyla yapılır (CLAUDE.md §4.3).

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { parseTRYToCents } from "@/lib/money";
import { TEAMS } from "@/lib/roles";
import type { TeamType } from "@/lib/supabase/database.types";

export interface PartFormState {
  error?: string;
  ok?: boolean;
}

const URL_RE = /^https?:\/\/[^\s/$.?#].[^\s]*$/i;

function readString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function toMessage(error: { code?: string; message: string }): string {
  if (/row-level security|permission denied/i.test(error.message)) {
    return "Bu işlem için yetkiniz yok.";
  }
  if (error.code === "23505") {
    return "Bu parça kodu kütüphanede zaten kayıtlı.";
  }
  return error.message;
}

interface PartInput {
  code: string;
  name: string;
  department: TeamType;
  category: string;
  unit_price_cents: number;
  supplier: string | null;
  item_url: string | null;
  stock_status: string;
  description: string | null;
}

function parsePartForm(formData: FormData): { data?: PartInput; error?: string } {
  const code = readString(formData, "code").toUpperCase();
  const name = readString(formData, "name");
  const department = readString(formData, "department") as TeamType;
  const category = readString(formData, "category");
  const unitCents = parseTRYToCents(readString(formData, "unit_price"));
  const supplier = readString(formData, "supplier");
  const itemUrl = readString(formData, "item_url");
  const stockStatus = readString(formData, "stock_status") || "Onaylı Standart";
  const description = readString(formData, "description");

  if (code.length < 2 || code.length > 64) return { error: "Parça kodu 2-64 karakter arasında olmalıdır." };
  if (name.length < 2 || name.length > 255) return { error: "Parça adı 2-255 karakter arasında olmalıdır." };
  if (!TEAMS.includes(department)) return { error: "Ekip seçin." };
  if (category.length < 2 || category.length > 100) return { error: "Kategori 2-100 karakter arasında olmalıdır." };
  if (unitCents === null || unitCents <= 0) return { error: "Geçerli bir birim fiyat giriniz (örnek: 1.250,00)." };
  if (supplier.length > 150) return { error: "Tedarikçi adı en fazla 150 karakter olabilir." };
  if (itemUrl && !URL_RE.test(itemUrl)) return { error: "Bağlantı http:// veya https:// ile başlamalıdır." };
  if (stockStatus.length > 50) return { error: "Stok durumu en fazla 50 karakter olabilir." };

  return {
    data: {
      code,
      name,
      department,
      category,
      unit_price_cents: unitCents,
      supplier: supplier || null,
      item_url: itemUrl || null,
      stock_status: stockStatus,
      description: description || null,
    },
  };
}

export async function createPart(_prev: PartFormState, formData: FormData): Promise<PartFormState> {
  const parsed = parsePartForm(formData);
  if (!parsed.data) return { error: parsed.error };

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return { error: "Oturumunuz sona ermiş. Lütfen yeniden giriş yapın." };

  const { error } = await supabase.from("parts").insert({ ...parsed.data, created_by: userId });
  if (error) return { error: toMessage(error) };

  revalidatePath("/catalog");
  return { ok: true };
}

export async function updatePart(partId: string, _prev: PartFormState, formData: FormData): Promise<PartFormState> {
  const parsed = parsePartForm(formData);
  if (!parsed.data) return { error: parsed.error };

  const supabase = await createClient();
  const { data, error } = await supabase.from("parts").update(parsed.data).eq("id", partId).select("id");
  if (error) return { error: toMessage(error) };
  if (!data?.length) return { error: "Parça bulunamadı veya bu işlem için yetkiniz yok." };

  revalidatePath("/catalog");
  return { ok: true };
}

export interface PartPricePoint {
  at: string;
  unit_price_cents: number;
  supplier: string | null;
}

export interface PartPurchase {
  id: string;
  at: string;
  status: "approved" | "ordered" | "delivered";
  quantity: number;
  unit_price_cents: number;
}

export interface PartHistoryResult {
  ok: boolean;
  error?: string;
  reference?: PartPricePoint[];
  purchases?: PartPurchase[];
}

/**
 * Parçanın referans fiyat geçmişi ve bu parçaya bağlı onaylanmış siparişlerdeki gerçek birim fiyatlar.
 * İkisi de RLS ile süzülür: herkes yalnızca görebildiği siparişlerin fiyatını görür.
 */
export async function getPartHistory(partId: string): Promise<PartHistoryResult> {
  const supabase = await createClient();
  const [historyRes, itemsRes] = await Promise.all([
    supabase
      .from("part_price_history")
      .select("unit_price_cents, supplier, changed_at")
      .eq("part_id", partId)
      .order("changed_at", { ascending: false })
      .limit(50),
    supabase.from("order_items").select("order_id, quantity, unit_price_cents").eq("part_id", partId).limit(200),
  ]);
  if (historyRes.error) return { ok: false, error: toMessage(historyRes.error) };
  if (itemsRes.error) return { ok: false, error: toMessage(itemsRes.error) };

  const reference = historyRes.data.map((h) => ({ at: h.changed_at, unit_price_cents: h.unit_price_cents, supplier: h.supplier }));
  if (itemsRes.data.length === 0) return { ok: true, reference, purchases: [] };

  const { data: orders, error } = await supabase
    .from("orders")
    .select("id, status, item_count, quantity, total_price_cents, created_at, finance_approved_at, ordered_at")
    .in("id", [...new Set(itemsRes.data.map((i) => i.order_id))])
    .in("status", ["approved", "ordered", "delivered"])
    .order("created_at", { ascending: false });
  if (error) return { ok: false, error: toMessage(error) };

  const purchases: PartPurchase[] = [];
  for (const o of orders) {
    const item = itemsRes.data.find((i) => i.order_id === o.id);
    if (!item) continue;
    // Tek kalemli siparişte gerçek ödenen tutar bilinir; çok kalemlide kalemin talep fiyatı kullanılır.
    const unit = o.item_count === 1 && o.total_price_cents !== null ? Math.round(o.total_price_cents / o.quantity) : item.unit_price_cents;
    if (unit === null) continue;
    purchases.push({
      id: o.id,
      at: o.ordered_at ?? o.finance_approved_at ?? o.created_at,
      status: o.status as PartPurchase["status"],
      quantity: item.quantity,
      unit_price_cents: unit,
    });
  }
  return { ok: true, reference, purchases };
}
