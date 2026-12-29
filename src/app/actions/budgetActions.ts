"use server";

// Bütçe modülü. Yetki veritabanında (RLS: yalnızca finans kaptanı); created_by varsayılandan dolar.

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { parseTRYToCents, todayIso } from "@/lib/money";
import { CASH_SOURCE_LABELS, FOUNDATION_STATUS_LABELS, NOTE_KIND_LABELS, PAYMENT_METHOD_LABELS } from "@/lib/budget";
import type { CashSource, FinanceNoteKind, FoundationStatus, PaymentMethod } from "@/lib/supabase/database.types";

export interface BudgetFormState {
  error?: string;
  ok?: boolean;
}

const NO_ROWS = "Kayıt bulunamadı veya bu işlem için yetkiniz yok.";

class InputError extends Error {}

type DbError = { message: string };
type DbResult = { data: unknown[] | null; error: DbError | null };

function toMessage(error: DbError): string {
  if (/row-level security|permission denied/i.test(error.message)) return "Bu işlem için yetkiniz yok.";
  if (/violates .* constraint|invalid input|value too long/i.test(error.message)) {
    return "Girilen değerler kabul edilmedi. Alanları kontrol edip yeniden deneyin.";
  }
  return error.message;
}

/** Girdi hatalarını ve sıfır satır dönen (RLS) işlemleri tek biçimde sonuçlandırır. */
async function run(work: (supabase: Awaited<ReturnType<typeof createClient>>) => PromiseLike<DbResult>): Promise<BudgetFormState> {
  try {
    const { data, error } = await work(await createClient());
    if (error) return { error: toMessage(error) };
    if (!data?.length) return { error: NO_ROWS };
  } catch (e) {
    if (e instanceof InputError) return { error: e.message };
    throw e;
  }
  revalidatePath("/budget", "layout");
  return { ok: true };
}

function text(form: FormData, key: string, label: string, max: number, min = 0): string {
  const value = String(form.get(key) ?? "").trim();
  if (value.length < min) throw new InputError(`${label} en az ${min} karakter olmalıdır.`);
  if (value.length > max) throw new InputError(`${label} en fazla ${max} karakter olabilir.`);
  return value;
}

function money(form: FormData, key: string, label: string): number {
  const cents = parseTRYToCents(String(form.get(key) ?? ""));
  if (cents === null || cents <= 0) throw new InputError(`${label} için sıfırdan büyük bir tutar girin (örnek: 1.250,50).`);
  return cents;
}

function day(form: FormData, key: string): string {
  const value = String(form.get(key) ?? "") || todayIso();
  const time = Date.parse(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== value) {
    throw new InputError("Geçerli bir tarih girin.");
  }
  return value;
}

function choice<T extends string>(form: FormData, key: string, options: Record<T, string>, label: string): T {
  const value = String(form.get(key) ?? "");
  if (!Object.hasOwn(options, value)) throw new InputError(`${label} seçin.`);
  return value as T;
}

const recordId = (form: FormData) => String(form.get("id") ?? "");
const DIRECTIONS = { in: "Gelen", out: "Giden" } as const;
const DEBT_DIRECTIONS = { payable: "Borç", receivable: "Alacak" } as const;

export async function updateBudgetSettings(_prev: BudgetFormState, form: FormData): Promise<BudgetFormState> {
  return run((db) =>
    db
      .from("budget_settings")
      .update({ season_name: text(form, "season_name", "Sezon adı", 100, 2), total_limit_cents: money(form, "total_limit", "Sezon tavanı") })
      .eq("id", 1)
      .select("id"),
  );
}

export async function saveCashEntry(_prev: BudgetFormState, form: FormData): Promise<BudgetFormState> {
  return run((db) => {
    const direction = choice(form, "direction", DIRECTIONS, "Yön");
    const row = {
      direction,
      amount_cents: money(form, "amount", "Tutar"),
      occurred_on: day(form, "occurred_on"),
      source: choice<CashSource>(form, "source", CASH_SOURCE_LABELS, "Kaynak"),
      party: text(form, "party", direction === "in" ? "Kim getirdi" : "Kim harcadı", 150, 2),
      description: text(form, "description", "Açıklama", 500),
    };
    const id = recordId(form);
    return id ? db.from("cash_entries").update(row).eq("id", id).select("id") : db.from("cash_entries").insert(row).select("id");
  });
}

export async function deleteCashEntry(id: string): Promise<BudgetFormState> {
  return run((db) => db.from("cash_entries").delete().eq("id", id).select("id"));
}

export async function saveNote(_prev: BudgetFormState, form: FormData): Promise<BudgetFormState> {
  return run((db) => {
    const row = {
      kind: choice<FinanceNoteKind>(form, "kind", NOTE_KIND_LABELS, "Tür"),
      title: text(form, "title", "Başlık", 150, 2),
      body: text(form, "body", "Not", 4000),
      amount_cents: String(form.get("amount") ?? "").trim() ? money(form, "amount", "Tutar") : null,
      noted_on: day(form, "noted_on"),
    };
    const id = recordId(form);
    return id ? db.from("finance_notes").update(row).eq("id", id).select("id") : db.from("finance_notes").insert(row).select("id");
  });
}

export async function deleteNote(id: string): Promise<BudgetFormState> {
  return run((db) => db.from("finance_notes").delete().eq("id", id).select("id"));
}

export async function saveDebt(_prev: BudgetFormState, form: FormData): Promise<BudgetFormState> {
  return run((db) => {
    const amount = money(form, "amount", "Tutar");
    const paidText = String(form.get("paid") ?? "").trim();
    const paid = paidText ? parseTRYToCents(paidText) : 0;
    if (paid === null || paid > amount) throw new InputError("Ödenen tutar 0 ile toplam tutar arasında olmalıdır.");
    const row = {
      direction: choice(form, "direction", DEBT_DIRECTIONS, "Tür"),
      party: text(form, "party", "Kişi veya kurum", 150, 2),
      amount_cents: amount,
      paid_cents: paid,
      due_on: String(form.get("due_on") ?? "") ? day(form, "due_on") : null,
      description: text(form, "description", "Açıklama", 500),
    };
    const id = recordId(form);
    return id ? db.from("debts").update(row).eq("id", id).select("id") : db.from("debts").insert(row).select("id");
  });
}

export async function addDebtPayment(_prev: BudgetFormState, form: FormData): Promise<BudgetFormState> {
  const id = recordId(form);
  const supabase = await createClient();
  const { data: debt, error } = await supabase.from("debts").select("amount_cents, paid_cents").eq("id", id).maybeSingle();
  if (error) return { error: toMessage(error) };
  if (!debt) return { error: NO_ROWS };

  return run((db) => {
    const payment = money(form, "payment", "Ödeme");
    if (payment > debt.amount_cents - debt.paid_cents) throw new InputError("Ödeme kalan tutarı aşamaz.");
    // Eşzamanlı iki ödemede ikincisi satır bulamaz; tutar iki kez yazılmaz.
    return db
      .from("debts")
      .update({ paid_cents: debt.paid_cents + payment })
      .eq("id", id)
      .eq("paid_cents", debt.paid_cents)
      .select("id");
  });
}

export async function deleteDebt(id: string): Promise<BudgetFormState> {
  return run((db) => db.from("debts").delete().eq("id", id).select("id"));
}

export async function saveFoundationEntry(_prev: BudgetFormState, form: FormData): Promise<BudgetFormState> {
  return run((db) => {
    const row = {
      entry_date: day(form, "entry_date"),
      document_no: text(form, "document_no", "Belge no", 64),
      supplier: text(form, "supplier", "Firma", 150, 2),
      description: text(form, "description", "Açıklama", 500),
      amount_cents: money(form, "amount", "Tutar"),
      payment_method: choice<PaymentMethod>(form, "payment_method", PAYMENT_METHOD_LABELS, "Ödeme şekli"),
      status: choice<FoundationStatus>(form, "status", FOUNDATION_STATUS_LABELS, "Durum"),
      order_id: String(form.get("order_id") ?? "") || null,
    };
    const id = recordId(form);
    return id ? db.from("foundation_entries").update(row).eq("id", id).select("id") : db.from("foundation_entries").insert(row).select("id");
  });
}

export async function setFoundationStatus(id: string, status: FoundationStatus): Promise<BudgetFormState> {
  if (!Object.hasOwn(FOUNDATION_STATUS_LABELS, status)) return { error: "Geçersiz durum." };
  return run((db) => db.from("foundation_entries").update({ status }).eq("id", id).select("id"));
}

export async function deleteFoundationEntry(id: string): Promise<BudgetFormState> {
  return run((db) => db.from("foundation_entries").delete().eq("id", id).select("id"));
}
