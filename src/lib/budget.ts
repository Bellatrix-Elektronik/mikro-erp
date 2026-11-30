// Bütçe özet hesapları. Tutarlar kuruş cinsinden tam sayıdır (CLAUDE.md §4.2).
// "Taahhüt" = approved + ordered + delivered; bu toplam veritabanındaki bütçe tavanı
// kontrolüyle (assert_budget_available) aynı tanımı kullanır.

import type { Order, OrderStatus, TeamType } from "./supabase/database.types";

export const COMMITTED_STATUSES: readonly OrderStatus[] = ["approved", "ordered", "delivered"];

export interface TeamSummary {
  committed: number;
  pending: number;
  count: number;
}

export interface MonthBucket {
  /** "2026-11" biçiminde anahtar */
  key: string;
  label: string;
  committed: number;
  /** Departman kırılımı (kuruş) */
  byTeam: Record<TeamType, number>;
}

export interface BudgetSummary {
  committed: number;
  pending: number;
  byStatus: Record<OrderStatus, { count: number; cents: number }>;
  byTeam: Record<TeamType, TeamSummary>;
  months: MonthBucket[];
  committedOrders: Order[];
}

const MONTH_KEY = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone: "Europe/Istanbul" });
const MONTH_LABEL = new Intl.DateTimeFormat("tr-TR", { month: "short", year: "numeric", timeZone: "Europe/Istanbul" });

function monthKey(iso: string): string {
  // en-CA → "2026-11"
  return MONTH_KEY.format(new Date(iso)).slice(0, 7);
}

export function summarizeBudget(orders: Order[]): BudgetSummary {
  const byStatus: BudgetSummary["byStatus"] = {
    pending: { count: 0, cents: 0 },
    approved: { count: 0, cents: 0 },
    ordered: { count: 0, cents: 0 },
    delivered: { count: 0, cents: 0 },
    rejected: { count: 0, cents: 0 },
  };
  const byTeam: BudgetSummary["byTeam"] = {
    electronics: { committed: 0, pending: 0, count: 0 },
    mechanics: { committed: 0, pending: 0, count: 0 },
  };
  const monthMap = new Map<string, MonthBucket>();
  const committedOrders: Order[] = [];
  let committed = 0;
  let pending = 0;

  for (const o of orders) {
    byStatus[o.status].count += 1;
    byStatus[o.status].cents += o.total_price_cents;

    if (COMMITTED_STATUSES.includes(o.status)) {
      committed += o.total_price_cents;
      byTeam[o.team].committed += o.total_price_cents;
      byTeam[o.team].count += 1;
      committedOrders.push(o);

      // Harcama, onay anına göre aya yazılır; onay zamanı yoksa oluşturma tarihi kullanılır.
      const at = o.finance_approved_at ?? o.created_at;
      const key = monthKey(at);
      const bucket = monthMap.get(key) ?? {
        key,
        label: MONTH_LABEL.format(new Date(at)),
        committed: 0,
        byTeam: { electronics: 0, mechanics: 0 },
      };
      bucket.committed += o.total_price_cents;
      bucket.byTeam[o.team] += o.total_price_cents;
      monthMap.set(key, bucket);
    } else if (o.status === "pending") {
      pending += o.total_price_cents;
      byTeam[o.team].pending += o.total_price_cents;
    }
  }

  const months = [...monthMap.values()].sort((a, b) => a.key.localeCompare(b.key));
  committedOrders.sort((a, b) =>
    (a.finance_approved_at ?? a.created_at).localeCompare(b.finance_approved_at ?? b.created_at)
  );

  return { committed, pending, byStatus, byTeam, months, committedOrders };
}

/** Yüzdeyi bir ondalıkla döner; payda sıfırsa 0. */
export function percent(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;
}
