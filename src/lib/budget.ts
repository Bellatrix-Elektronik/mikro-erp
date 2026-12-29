// Bütçe modülünün saf hesapları. Tutarlar kuruş cinsinden tam sayıdır.
// Gün değerleri "YYYY-MM-DD" metnidir; DATE sütunları saat dilimine çevrilmez.

import { todayIso } from "./money";
import type {
  CashEntry,
  CashSource,
  Debt,
  FinanceNoteKind,
  FoundationEntry,
  FoundationStatus,
  Order,
  PaymentMethod,
  TeamType,
} from "./supabase/database.types";

export const CASH_SOURCE_LABELS: Record<CashSource, string> = {
  sponsor: "Sponsor",
  university: "Üniversite",
  foundation: "Vakıf",
  member: "Üye",
  other: "Diğer",
};
export const NOTE_KIND_LABELS: Record<FinanceNoteKind, string> = { support: "Ani destek", foundation: "Vakıf", general: "Genel" };
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = { transfer: "Havale/EFT", card: "Kart", cash: "Nakit" };
export const FOUNDATION_STATUS_LABELS: Record<FoundationStatus, string> = { draft: "Hazırlanıyor", submitted: "Gönderildi", paid: "Ödendi" };

export const isPurchased = (o: Pick<Order, "status">) => o.status === "ordered" || o.status === "delivered";
/** Sezon tavanına sayılan siparişler; veritabanındaki assert_budget_available ile aynı tanım. */
export const isCommitted = (o: Pick<Order, "status">) => o.status === "approved" || isPurchased(o);

/** Satın alma günü (İstanbul). */
export function purchaseDay(o: Pick<Order, "ordered_at" | "created_at">): string {
  return todayIso(Date.parse(o.ordered_at ?? o.created_at));
}

/** "2026-12-05" → "05.12.2026" */
export function formatDay(day: string | null): string {
  return day ? day.split("-").reverse().join(".") : "—";
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

const sum = <T>(rows: T[], pick: (row: T) => number) => rows.reduce((total, r) => total + pick(r), 0);

export const debtRemaining = (d: Pick<Debt, "amount_cents" | "paid_cents">) => d.amount_cents - d.paid_cents;
export const isOverdue = (d: Pick<Debt, "amount_cents" | "paid_cents" | "due_on">, today: string) =>
  d.due_on !== null && d.due_on < today && debtRemaining(d) > 0;

export function summarize(entries: CashEntry[], orders: Order[], debts: Debt[], limitCents: number) {
  const purchased = orders.filter(isPurchased);
  const committedOrders = orders.filter(isCommitted);
  const totalIn = sum(entries, (e) => (e.direction === "in" ? e.amount_cents : 0));
  const manualOut = sum(entries, (e) => (e.direction === "out" ? e.amount_cents : 0));
  const orderOut = sum(purchased, (o) => o.total_price_cents ?? 0);
  const committed = sum(committedOrders, (o) => o.total_price_cents ?? 0);
  const openOf = (direction: Debt["direction"]) => sum(debts, (d) => (d.direction === direction ? debtRemaining(d) : 0));

  return {
    totalIn,
    manualOut,
    orderOut,
    totalOut: manualOut + orderOut,
    balance: totalIn - manualOut - orderOut,
    committed,
    remaining: limitCents - committed,
    openPayable: openOf("payable"),
    openReceivable: openOf("receivable"),
    // Satın almada gerçek tutar girildiği için yalnızca tutarı boş kalan eski kayıtlar eksiktir.
    unpricedPurchased: purchased.filter((o) => o.total_price_cents === null).length,
    unpricedCommitted: committedOrders.filter((o) => o.total_price_cents === null || (!isPurchased(o) && o.unpriced_count > 0)).length,
  };
}

export interface LedgerRow {
  key: string;
  kind: "manual" | "order";
  day: string;
  /** Aynı gün içindeki sıra için zaman damgası */
  stamp: string;
  direction: "in" | "out";
  /** null: tutarı girilmemiş eski sipariş */
  amountCents: number | null;
  balanceCents: number;
  party: string;
  description: string;
  source: CashSource | null;
  entry: CashEntry | null;
  orderId: string | null;
  docStage: Order["doc_stage"] | null;
}

/** Elle girilen kayıtlar ve satın alınmış siparişler tek defterde; en yeni en üstte, bakiye eskiden yeniye yürür. */
export function buildLedger(entries: CashEntry[], orders: Order[], names: Record<string, string>): LedgerRow[] {
  const rows: Omit<LedgerRow, "balanceCents">[] = [
    ...entries.map((e) => ({
      key: e.id,
      kind: "manual" as const,
      day: e.occurred_on,
      stamp: e.created_at,
      direction: e.direction,
      amountCents: e.amount_cents,
      party: e.party,
      description: e.description,
      source: e.source,
      entry: e,
      orderId: null,
      docStage: null,
    })),
    ...orders.filter(isPurchased).map((o) => ({
      key: o.id,
      kind: "order" as const,
      day: purchaseDay(o),
      stamp: o.ordered_at ?? o.created_at,
      direction: "out" as const,
      amountCents: o.total_price_cents,
      party: names[o.requested_by] ?? "—",
      description: o.item_name,
      source: null,
      entry: null,
      orderId: o.id,
      docStage: o.doc_stage,
    })),
  ];
  rows.sort((a, b) => a.day.localeCompare(b.day) || Date.parse(a.stamp) - Date.parse(b.stamp));

  let balance = 0;
  return rows
    .map((r) => {
      balance += (r.direction === "in" ? 1 : -1) * (r.amountCents ?? 0);
      return { ...r, balanceCents: balance };
    })
    .reverse();
}

/** month: "YYYY-MM" veya "" (tümü). Bakiye süzmeden etkilenmez. */
export function filterLedger(rows: LedgerRow[], direction: "all" | "in" | "out", month: string): LedgerRow[] {
  return rows.filter((r) => (direction === "all" || r.direction === direction) && (!month || r.day.startsWith(month)));
}

export interface MonthBucket {
  /** "YYYY-MM" */
  key: string;
  inCents: number;
  outCents: number;
}

function nextMonth(key: string): string {
  const y = Number(key.slice(0, 4));
  const m = Number(key.slice(5, 7));
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

/** İlk hareketten son harekete (en az bugünün ayına) kadar her ay, hareketsiz aylar dahil. */
export function monthlyBuckets(rows: LedgerRow[], today: string): MonthBucket[] {
  if (rows.length === 0) return [];
  let first = today.slice(0, 7);
  let last = first;
  for (const { day } of rows) {
    const key = day.slice(0, 7);
    if (key < first) first = key;
    if (key > last) last = key;
  }
  const buckets = new Map<string, MonthBucket>();
  for (let k = first; k <= last; k = nextMonth(k)) buckets.set(k, { key: k, inCents: 0, outCents: 0 });
  for (const r of rows) {
    const b = buckets.get(r.day.slice(0, 7))!;
    if (r.direction === "in") b.inCents += r.amountCents ?? 0;
    else b.outCents += r.amountCents ?? 0;
  }
  return [...buckets.values()];
}

const MONTH_LABEL = new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric", timeZone: "UTC" });
export const monthLabel = (key: string) => MONTH_LABEL.format(new Date(`${key}-01T00:00:00Z`));

export interface Group {
  key: string;
  label: string;
  detail: string;
  cents: number;
  count: number;
  /** Tutarı bilinmeyen kayıt sayısı */
  unpriced: number;
}

function group<T>(rows: T[], keyOf: (r: T) => [key: string, label: string, detail: string], cents: (r: T) => number | null): Group[] {
  const map = new Map<string, Group>();
  for (const r of rows) {
    const [key, label, detail] = keyOf(r);
    const g = map.get(key) ?? { key, label, detail, cents: 0, count: 0, unpriced: 0 };
    const value = cents(r);
    g.cents += value ?? 0;
    g.count += 1;
    if (value === null) g.unpriced += 1;
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => b.cents - a.cents || a.label.localeCompare(b.label, "tr"));
}

// Aynı kişi farklı büyük/küçük harfle yazılmış olabilir.
const partyKey = (party: string) => party.trim().replace(/\s+/g, " ").toLocaleLowerCase("tr-TR");

export function groupIncome(entries: CashEntry[]): Group[] {
  return group(
    entries.filter((e) => e.direction === "in"),
    (e) => [`${partyKey(e.party)}|${e.source}`, e.party.trim(), CASH_SOURCE_LABELS[e.source]],
    (e) => e.amount_cents,
  );
}

export function groupManualSpend(entries: CashEntry[]): Group[] {
  return group(
    entries.filter((e) => e.direction === "out"),
    (e) => [partyKey(e.party), e.party.trim(), ""],
    (e) => e.amount_cents,
  );
}

export function groupOrderSpend(orders: Order[], names: Record<string, string>, teamLabels: Record<TeamType, string>): Group[] {
  return group(
    orders.filter(isPurchased),
    (o) => [`${o.team}|${o.requested_by}`, names[o.requested_by] ?? "—", teamLabels[o.team]],
    (o) => o.total_price_cents,
  ).sort((a, b) => a.detail.localeCompare(b.detail, "tr") || b.cents - a.cents);
}

export interface DocumentRow {
  id: string;
  title: string;
  team: TeamType;
  day: string;
  docStage: Order["doc_stage"];
  complete: boolean;
  /** Satın almadan bu yana geçen gün */
  days: number;
  responsible: string | null;
  amountCents: number | null;
}

/** Eksikler önce (en eski en üstte), ardından tamamlananlar (en yeni en üstte). */
export function documentRows(orders: Order[], names: Record<string, string>, today: string): DocumentRow[] {
  return orders
    .filter(isPurchased)
    .map((o) => {
      const day = purchaseDay(o);
      return {
        id: o.id,
        title: o.item_name,
        team: o.team,
        day,
        docStage: o.doc_stage,
        complete: o.doc_stage === "receipt_uploaded",
        days: Math.max(0, daysBetween(day, today)),
        responsible: o.assigned_to ? (names[o.assigned_to] ?? "—") : null,
        amountCents: o.total_price_cents,
      };
    })
    .sort((a, b) => Number(a.complete) - Number(b.complete) || (a.complete ? b.day.localeCompare(a.day) : a.day.localeCompare(b.day)));
}

/** Sıra numarası tarih sırasıdır (aynı günde giriş sırası). */
export function sortFoundation(entries: FoundationEntry[]): (FoundationEntry & { seq: number })[] {
  return [...entries]
    .sort((a, b) => a.entry_date.localeCompare(b.entry_date) || Date.parse(a.created_at) - Date.parse(b.created_at))
    .map((e, i) => ({ ...e, seq: i + 1 }));
}

export function foundationTotals(entries: FoundationEntry[]) {
  const totals: Record<FoundationStatus, { count: number; cents: number }> = {
    draft: { count: 0, cents: 0 },
    submitted: { count: 0, cents: 0 },
    paid: { count: 0, cents: 0 },
  };
  let cents = 0;
  for (const e of entries) {
    totals[e.status].count += 1;
    totals[e.status].cents += e.amount_cents;
    cents += e.amount_cents;
  }
  return { byStatus: totals, count: entries.length, cents };
}

/** Vakıf tablosuna henüz eklenmemiş satın alınmış siparişler, en yeni önce. */
export function ordersNotInFoundation(orders: Order[], entries: Pick<FoundationEntry, "order_id">[]): Order[] {
  const used = new Set(entries.map((e) => e.order_id));
  return orders
    .filter((o) => isPurchased(o) && !used.has(o.id))
    .sort((a, b) => Date.parse(b.ordered_at ?? b.created_at) - Date.parse(a.ordered_at ?? a.created_at));
}

/** Yüzdeyi bir ondalıkla döner; payda sıfırsa 0. */
export function percent(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;
}
