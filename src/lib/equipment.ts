// Ödünç ekipmanın saf hesapları. Gün değerleri "YYYY-MM-DD" metnidir; "bugün" İstanbul'a göredir (todayIso).

import { daysBetween, formatDay } from "./budget";
import type { Equipment, EquipmentLoan } from "./supabase/database.types";

export const DEFAULT_LOAN_DAYS = 7;
export const MAX_LOAN_DAYS = 180;
export const HISTORY_LIMIT = 20;

export const EQUIPMENT_FILTER_LABELS = { all: "Tüm ekipman", available: "Müsait", out: "Dışarıda", overdue: "Gecikmiş" } as const;
export type EquipmentFilter = keyof typeof EQUIPMENT_FILTER_LABELS;

export interface EquipmentRow {
  item: Equipment;
  /** Açık (iade edilmemiş) ödünç */
  loan: EquipmentLoan | null;
}

export function addDays(day: string, days: number): string {
  return new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
}

export function isValidDay(value: string): boolean {
  const time = Date.parse(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

/** İade tarihi geçerliyse null, değilse kullanıcıya gösterilecek hata. */
export function dueDayError(due: string, today: string): string | null {
  if (!isValidDay(due)) return "Geçerli bir iade tarihi girin.";
  if (due < today || due > addDays(today, MAX_LOAN_DAYS)) return `İade tarihi bugün ile ${MAX_LOAN_DAYS} gün sonrası arasında olmalıdır.`;
  return null;
}

/** İade günü geçtiyse kaç gün geciktiği; iade günü bugünse 0. */
export const daysLate = (due: string, today: string) => Math.max(0, daysBetween(due, today));

export function loanStatusText(loan: EquipmentLoan, holder: string): string {
  return `${holder} kişisinde, ${formatDay(loan.due_on)} iade`;
}

export function toRows(items: Equipment[], openLoans: EquipmentLoan[]): EquipmentRow[] {
  const byItem = new Map(openLoans.filter((l) => l.returned_at === null).map((l) => [l.equipment_id, l]));
  return items.map((item) => ({ item, loan: byItem.get(item.id) ?? null }));
}

export function filterRows(
  rows: EquipmentRow[],
  { query, filter, today, names }: { query: string; filter: EquipmentFilter; today: string; names: Record<string, string> },
): EquipmentRow[] {
  const fold = (s: string) => s.toLocaleLowerCase("tr-TR");
  const needle = fold(query.trim());
  return rows.filter(({ item, loan }) => {
    if (filter === "available" && loan) return false;
    if (filter === "out" && !loan) return false;
    if (filter === "overdue" && !(loan && daysLate(loan.due_on, today) > 0)) return false;
    return !needle || fold([item.name, item.location, item.note, loan ? (names[loan.borrower_id] ?? "") : ""].join(" ")).includes(needle);
  });
}

/** Kişinin iadesi bugün olan veya geciken ödünçleri, en eski tarih önce. */
export function dueLoans<T extends Pick<EquipmentLoan, "borrower_id" | "due_on" | "returned_at">>(loans: T[], userId: string, today: string): T[] {
  return loans
    .filter((l) => l.borrower_id === userId && l.returned_at === null && l.due_on <= today)
    .sort((a, b) => a.due_on.localeCompare(b.due_on));
}
