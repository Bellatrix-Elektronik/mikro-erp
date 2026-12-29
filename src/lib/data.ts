import "server-only";

// Sayfaların ortak okumaları. React cache() ile istek başına bir kez çalışır: layout sayacı ve sayfa aynı sorguyu paylaşır.
// Sayfalar bunları requireApprovedProfile() ile Promise.all içinde paralel çağırmalıdır (ardışık await = ekstra gidiş dönüş).
// Satırlar RLS ile kullanıcının yetkisine göre süzülmüş gelir.

import { cache } from "react";
import { createClient } from "./supabase/server";
import type { Order, UserProfile } from "./supabase/database.types";

export const getOrders = cache(async (): Promise<Order[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("orders").select("*").order("created_at", { ascending: false });
  if (error) throw new Error(`Siparişler yüklenemedi: ${error.message}`);
  return data;
});

/** Görülebilen siparişlerde adı geçen kişiler: id -> ad soyad */
export const getPeopleNames = cache(async (): Promise<Record<string, string>> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("order_requester_names");
  if (error) throw new Error(`Kişi adları yüklenemedi: ${error.message}`);
  return Object.fromEntries(data.map((p) => [p.id, p.full_name]));
});

export type FinanceMember = Pick<UserProfile, "id" | "full_name" | "role">;

/** İş atanabilecek finans üyeleri. RLS nedeniyle yalnızca finans kaptanında anlamlıdır; diğer rollerde çağırmayın. */
export const getFinanceMembers = cache(async (): Promise<FinanceMember[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("users")
    .select("id, full_name, role")
    .eq("is_approved", true)
    .in("role", ["finance", "finance_captain"])
    .order("full_name");
  if (error) throw new Error(`Finans üyeleri yüklenemedi: ${error.message}`);
  return data;
});

/** Takımdaki herkesin adı: id -> ad soyad (stok hareketi ve ödünç listesi için). */
export const getMemberNames = cache(async (): Promise<Record<string, string>> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("member_names");
  if (error) throw new Error(`Üye adları yüklenemedi: ${error.message}`);
  return Object.fromEntries(data.map((p) => [p.id, p.full_name]));
});
