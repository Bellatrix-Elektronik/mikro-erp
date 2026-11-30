"use server";

// Standart parça kütüphanesi Server Action'ları. Yetki denetimi veritabanındadır
// (parts_* RLS politikaları: ekleme/güncelleme yalnızca Kaptan / Koordinatör ve Finans).
// Her çağrı kullanıcının kendi oturumuyla yapılır (CLAUDE.md §4.3).

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { parseTRYToCents } from "@/lib/money";
import type { TeamType } from "@/lib/supabase/database.types";

export interface PartFormState {
  error?: string;
  ok?: boolean;
}

export interface CatalogActionResult {
  ok: boolean;
  error?: string;
}

const TEAMS: readonly TeamType[] = ["electronics", "mechanics"];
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
  if (!TEAMS.includes(department)) return { error: "Departman seçiniz." };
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

/**
 * Katalogdaki standart parçadan sipariş talebi oluşturur. Fiyat ve bağlantı istemciden değil,
 * RLS ile okunan katalog kaydından alınır. Departman: mühendis için trigger kendi takımını atar;
 * Kaptan / Koordinatör için parçanın departmanı kullanılır.
 */
export async function orderFromPart(partId: string, quantity: number): Promise<CatalogActionResult> {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100000) {
    return { ok: false, error: "Adet 1 ile 100.000 arasında bir tam sayı olmalıdır." };
  }

  const supabase = await createClient();
  const { data: part, error: partError } = await supabase
    .from("parts")
    .select("code, name, department, unit_price_cents, item_url")
    .eq("id", partId)
    .maybeSingle();
  if (partError) return { ok: false, error: toMessage(partError) };
  if (!part) return { ok: false, error: "Parça bulunamadı veya bu parçayı görme yetkiniz yok." };

  const total = part.unit_price_cents * quantity;
  if (!Number.isSafeInteger(total)) return { ok: false, error: "Toplam tutar çok büyük." };

  const { error } = await supabase.from("orders").insert({
    item_name: `${part.code} — ${part.name}`.slice(0, 255),
    item_url: part.item_url,
    quantity,
    total_price_cents: total,
    team: part.department,
    part_id: partId,
  });
  if (error) return { ok: false, error: toMessage(error) };

  revalidatePath("/", "layout"); // Siparişler, Beni Bekleyenler ve menü sayacı birlikte yenilenir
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
 * İkisi de RLS ile süzülür: mühendis yalnızca kendi departmanının parçalarını ve siparişlerini görür.
 */
export async function getPartHistory(partId: string): Promise<PartHistoryResult> {
  const supabase = await createClient();
  const [historyRes, ordersRes] = await Promise.all([
    supabase
      .from("part_price_history")
      .select("unit_price_cents, supplier, changed_at")
      .eq("part_id", partId)
      .order("changed_at", { ascending: false })
      .limit(50),
    supabase
      .from("orders")
      .select("id, status, quantity, total_price_cents, created_at, finance_approved_at, ordered_at")
      .eq("part_id", partId)
      .in("status", ["approved", "ordered", "delivered"])
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  if (historyRes.error) return { ok: false, error: toMessage(historyRes.error) };
  if (ordersRes.error) return { ok: false, error: toMessage(ordersRes.error) };

  return {
    ok: true,
    reference: historyRes.data.map((h) => ({ at: h.changed_at, unit_price_cents: h.unit_price_cents, supplier: h.supplier })),
    purchases: ordersRes.data.map((o) => ({
      id: o.id,
      // Gerçek fiyat satın almada kesinleşir; henüz alınmadıysa onay tarihi gösterilir.
      at: o.ordered_at ?? o.finance_approved_at ?? o.created_at,
      status: o.status as PartPurchase["status"],
      quantity: o.quantity,
      unit_price_cents: Math.round(o.total_price_cents / o.quantity),
    })),
  };
}
