"use server";

// Ödünç ekipman. Yetki veritabanında: liste yalnızca kaptana yazılır (RLS), ödünç ve iade RPC ile yapılır.

import { revalidatePath } from "next/cache";
import { HISTORY_LIMIT, dueDayError } from "@/lib/equipment";
import { todayIso } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import type { EquipmentLoan } from "@/lib/supabase/database.types";

export interface EquipmentFormState {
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

function done(): EquipmentFormState {
  revalidatePath("/equipment");
  revalidatePath("/inbox");
  return { ok: true };
}

const field = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

export async function saveEquipment(_prev: EquipmentFormState, form: FormData): Promise<EquipmentFormState> {
  const row = { name: field(form, "name"), location: field(form, "location"), note: field(form, "note") };
  if (row.name.length < 2 || row.name.length > 150) return { error: "Ad 2 ile 150 karakter arasında olmalıdır." };
  if (row.location.length > 100) return { error: "Yer en fazla 100 karakter olabilir." };
  if (row.note.length > 500) return { error: "Not en fazla 500 karakter olabilir." };

  const supabase = await createClient();
  const id = field(form, "id");
  const { data, error } = id
    ? await supabase.from("equipment").update(row).eq("id", id).select("id")
    : await supabase.from("equipment").insert(row).select("id");
  if (error) return { error: toMessage(error) };
  return data?.length ? done() : { error: NO_ROWS };
}

export async function setEquipmentActive(id: string, active: boolean): Promise<EquipmentFormState> {
  const supabase = await createClient();
  if (!active) {
    const { data: open, error } = await supabase.from("equipment_loans").select("id").eq("equipment_id", id).is("returned_at", null);
    if (error) return { error: toMessage(error) };
    if (open.length) return { error: "Ekipman şu anda birinde. Kullanımdan kaldırmadan önce iade alınmalı." };
  }
  const { data, error } = await supabase.from("equipment").update({ is_active: active === true }).eq("id", id).select("id");
  if (error) return { error: toMessage(error) };
  return data?.length ? done() : { error: NO_ROWS };
}

export async function borrowEquipment(_prev: EquipmentFormState, form: FormData): Promise<EquipmentFormState> {
  const due = field(form, "due_on");
  const note = field(form, "note");
  const dueError = dueDayError(due, todayIso());
  if (dueError) return { error: dueError };
  if (note.length > 300) return { error: "Not en fazla 300 karakter olabilir." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("borrow_equipment", { p_equipment_id: field(form, "id"), p_due_on: due, p_note: note });
  if (error) return { error: toMessage(error) };
  return done();
}

export async function returnEquipment(loanId: string): Promise<EquipmentFormState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("return_equipment", { p_loan_id: loanId });
  if (error) return { error: toMessage(error) };
  return done();
}

export async function getLoanHistory(equipmentId: string): Promise<{ loans?: EquipmentLoan[]; error?: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("equipment_loans")
    .select("*")
    .eq("equipment_id", equipmentId)
    .order("taken_at", { ascending: false })
    .limit(HISTORY_LIMIT);
  return error ? { error: toMessage(error) } : { loans: data };
}
