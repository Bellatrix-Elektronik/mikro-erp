"use server";

// Sponsor listesi. Yetki veritabanında (RLS: kaptanlar ve finans kaptanı). Para tutarı tutulmaz.

import { revalidatePath } from "next/cache";
import { isValidDay } from "@/lib/equipment";
import { SPONSOR_STATUS_LABELS } from "@/lib/sponsors";
import { createClient } from "@/lib/supabase/server";
import type { SponsorStatus } from "@/lib/supabase/database.types";

export interface SponsorFormState {
  error?: string;
  ok?: boolean;
}

const NO_ROWS = "Kayıt bulunamadı veya bu işlem için yetkiniz yok.";

function toMessage(error: { message: string }): string {
  if (/row-level security|permission denied/i.test(error.message)) return "Bu işlem için yetkiniz yok.";
  if (/violates .* constraint|invalid input|value too long/i.test(error.message)) {
    return "Girilen değerler kabul edilmedi. Alanları kontrol edip yeniden deneyin.";
  }
  return error.message;
}

function done(result: { data: unknown[] | null; error: { message: string } | null }): SponsorFormState {
  if (result.error) return { error: toMessage(result.error) };
  if (!result.data?.length) return { error: NO_ROWS };
  revalidatePath("/sponsors");
  revalidatePath("/inbox");
  return { ok: true };
}

const TEXT_FIELDS = [
  ["name", "Ad", 150],
  ["contact", "İletişim", 300],
  ["promise", "Verilen sözler", 1000],
  ["next_step", "Sıradaki adım", 300],
  ["note", "Not", 4000],
] as const;

const isStatus = (value: string): value is SponsorStatus => Object.hasOwn(SPONSOR_STATUS_LABELS, value);

export async function saveSponsor(_prev: SponsorFormState, form: FormData): Promise<SponsorFormState> {
  const field = (key: string) => String(form.get(key) ?? "").trim();
  for (const [key, label, max] of TEXT_FIELDS) {
    if (field(key).length > max) return { error: `${label} en fazla ${max} karakter olabilir.` };
  }
  if (field("name").length < 2) return { error: "Ad en az 2 karakter olmalıdır." };
  const status = field("status");
  if (!isStatus(status)) return { error: "Durum seçin." };
  const nextOn = field("next_on");
  if (nextOn && !isValidDay(nextOn)) return { error: "Geçerli bir tarih girin." };

  const row = {
    name: field("name"),
    contact: field("contact"),
    status,
    owner_id: field("owner_id") || null,
    promise: field("promise"),
    next_step: field("next_step"),
    next_on: nextOn || null,
    thanked: form.get("thanked") === "on",
    logo_placed: form.get("logo_placed") === "on",
    note: field("note"),
  };

  const supabase = await createClient();
  const id = field("id");
  return done(
    id
      ? await supabase.from("sponsors").update({ ...row, updated_at: new Date().toISOString() }).eq("id", id).select("id")
      : await supabase.from("sponsors").insert(row).select("id"),
  );
}

export async function setSponsorStatus(id: string, status: SponsorStatus): Promise<SponsorFormState> {
  if (!isStatus(status)) return { error: "Geçersiz durum." };
  const supabase = await createClient();
  return done(await supabase.from("sponsors").update({ status, updated_at: new Date().toISOString() }).eq("id", id).select("id"));
}

export async function deleteSponsor(id: string): Promise<SponsorFormState> {
  const supabase = await createClient();
  return done(await supabase.from("sponsors").delete().eq("id", id).select("id"));
}
