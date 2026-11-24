"use server";

// Sezonluk bütçe ayarı. Yetki (yalnızca Kaptan / Koordinatör ve Finans) budget_update_policy ile,
// limitin taahhüt edilen harcamanın altına düşürülememesi trg_budget_settings_guard ile veritabanında zorlanır.

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { parseTRYToCents } from "@/lib/money";

export interface BudgetFormState {
  error?: string;
  ok?: boolean;
}

function readString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function updateBudgetSettings(_prev: BudgetFormState, formData: FormData): Promise<BudgetFormState> {
  const seasonName = readString(formData, "season_name");
  const limitCents = parseTRYToCents(readString(formData, "total_limit"));

  if (seasonName.length < 2 || seasonName.length > 100) {
    return { error: "Sezon adı 2-100 karakter arasında olmalıdır." };
  }
  if (limitCents === null || limitCents <= 0) {
    return { error: "Geçerli bir bütçe limiti giriniz (örnek: 1.000.000)." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("budget_settings")
    .update({ season_name: seasonName, total_limit_cents: limitCents })
    .eq("id", 1)
    .select("id");

  if (error) {
    if (/row-level security|permission denied/i.test(error.message)) return { error: "Bu işlem için yetkiniz yok." };
    if (error.code === "23514") {
      return { error: "Bütçe limiti, onaylanmış ve satın alınmış harcamaların toplamının altına düşürülemez." };
    }
    return { error: error.message };
  }
  if (!data?.length) return { error: "Bütçe ayarı bulunamadı veya bu işlem için yetkiniz yok." };

  revalidatePath("/budget");
  return { ok: true };
}
