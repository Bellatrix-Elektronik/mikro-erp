import "server-only";

// Bütçe sayfalarının okumaları. RLS finans kaptanı dışındakilere boş döner.

import { createClient } from "@/lib/supabase/server";

function unwrap<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error) throw new Error(`Bütçe verileri yüklenemedi: ${error.message}`);
  return data;
}

export async function getCashEntries() {
  const db = await createClient();
  return unwrap(await db.from("cash_entries").select("*").order("occurred_on", { ascending: false })) ?? [];
}
export async function getNotes() {
  const db = await createClient();
  return unwrap(await db.from("finance_notes").select("*").order("noted_on", { ascending: false }).order("created_at", { ascending: false })) ?? [];
}
export async function getDebts() {
  const db = await createClient();
  return unwrap(await db.from("debts").select("*").order("created_at", { ascending: false })) ?? [];
}
export async function getFoundationEntries() {
  const db = await createClient();
  return unwrap(await db.from("foundation_entries").select("*")) ?? [];
}
export async function getBudgetSettings() {
  const db = await createClient();
  return unwrap(await db.from("budget_settings").select("*").eq("id", 1).maybeSingle());
}
