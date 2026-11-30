// "Beni Bekleyenler": siparişleri rol ve kullanıcıya göre iş kuyruklarına ayırır.
// Sayfa ve kenar menü sayacı aynı fonksiyonu kullanır; böylece sayaç ile liste hiç ayrışmaz.
// Satırlar zaten RLS ile süzülmüş gelir (mühendis yalnızca kendi takımını görür).

import { PRIORITY_RANK, canApproveOrders } from "./roles";
import type { Order, UserRole } from "./supabase/database.types";

export type InboxRow = Pick<
  Order,
  "id" | "status" | "requested_by" | "created_at" | "finance_approved_at" | "ordered_at" | "rejected_at" | "priority"
>;

export type InboxQueueId = "approve" | "purchase" | "receive" | "myPending" | "myRejected";

export interface InboxQueue<T extends InboxRow> {
  id: InboxQueueId;
  /** Kullanıcının işlem yapması gereken kuyruk mu (sayaca girer), yoksa bilgi amaçlı mı */
  actionable: boolean;
  /** Bekleme süresinin hesaplandığı zaman damgası */
  since: (o: T) => string;
  orders: T[];
}

/** Reddedilen talepler bu kadar gün "son kararlar" kuyruğunda görünür. */
export const REJECTED_WINDOW_DAYS = 14;
const DAY_MS = 86_400_000;

const byOldest = <T extends InboxRow>(since: (o: T) => string) => (a: T, b: T) => since(a).localeCompare(since(b));
/** İşlem kuyruklarında önce acil/yüksek öncelik, aynı öncelikte en uzun bekleyen. */
const byPriorityThenOldest =
  <T extends InboxRow>(since: (o: T) => string) =>
  (a: T, b: T) =>
    PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || since(a).localeCompare(since(b));

function queue<T extends InboxRow>(
  id: InboxQueueId,
  actionable: boolean,
  since: (o: T) => string,
  orders: T[],
): InboxQueue<T> {
  const order = actionable ? byPriorityThenOldest(since) : byOldest(since);
  return { id, actionable, since, orders: [...orders].sort(order) };
}

export function buildInbox<T extends InboxRow>(orders: T[], role: UserRole, userId: string, now: number): InboxQueue<T>[] {
  const created = (o: T) => o.created_at;

  if (canApproveOrders(role)) {
    return [
      queue("approve", true, created, orders.filter((o) => o.status === "pending")),
      queue("purchase", true, (o) => o.finance_approved_at ?? o.created_at, orders.filter((o) => o.status === "approved")),
      queue("receive", true, (o) => o.ordered_at ?? o.created_at, orders.filter((o) => o.status === "ordered")),
    ];
  }

  const mine = orders.filter((o) => o.requested_by === userId);
  const cutoff = now - REJECTED_WINDOW_DAYS * DAY_MS;
  return [
    queue("receive", true, (o) => o.ordered_at ?? o.created_at, mine.filter((o) => o.status === "ordered")),
    queue("myPending", false, created, mine.filter((o) => o.status === "pending")),
    queue(
      "myRejected",
      false,
      (o) => o.rejected_at ?? o.created_at,
      mine.filter((o) => o.status === "rejected" && o.rejected_at !== null && Date.parse(o.rejected_at) >= cutoff),
    ),
  ];
}

/** Kenar menüdeki sayaç: yalnızca kullanıcının işlem yapması gereken siparişler. */
export function inboxActionCount(orders: InboxRow[], role: UserRole, userId: string, now: number): number {
  return buildInbox(orders, role, userId, now)
    .filter((q) => q.actionable)
    .reduce((n, q) => n + q.orders.length, 0);
}

/** "bugün", "1 gündür", "12 gündür" */
export function waitingLabel(iso: string, now: number): string {
  const days = Math.floor((now - Date.parse(iso)) / DAY_MS);
  return days <= 0 ? "bugün" : `${days} gündür`;
}
