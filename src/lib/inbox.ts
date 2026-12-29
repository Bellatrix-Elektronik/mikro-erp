// "Beni bekleyenler": siparişleri rol ve kullanıcıya göre iş kuyruklarına ayırır.
// Sayfa ve kenar menü sayacı aynı fonksiyonu kullanır; böylece sayaç ile liste hiç ayrışmaz.
// Satırlar zaten RLS ile süzülmüş gelir. Kuyruklar ayrıktır: bir sipariş en çok bir kuyrukta görünür.

import { PRIORITY_RANK } from "./roles";
import type { Viewer } from "./orderPermissions";
import type { Order } from "./supabase/database.types";

export type InboxRow = Pick<
  Order,
  | "id"
  | "status"
  | "doc_stage"
  | "team"
  | "requested_by"
  | "assigned_to"
  | "priority"
  | "created_at"
  | "updated_at"
  | "finance_approved_at"
  | "ordered_at"
  | "rejected_at"
>;

export type InboxQueueId =
  | "revision"
  | "approve"
  | "unassigned"
  | "purchase"
  | "documents"
  | "receive"
  | "myPending"
  | "teamInFinance"
  | "othersWork"
  | "myRejected";

export interface InboxQueue<T extends InboxRow> {
  id: InboxQueueId;
  /** Kullanıcının işlem yapması gereken kuyruk mu (sayaca girer), yoksa bilgi amaçlı mı */
  actionable: boolean;
  /** Bekleme süresinin hesaplandığı zaman damgası */
  since: (o: T) => string;
  orders: T[];
}

/** Reddedilen talepler bu kadar gün listede kalır. */
export const REJECTED_WINDOW_DAYS = 14;
const DAY_MS = 86_400_000;

const purchased = (o: InboxRow) => o.status === "ordered" || o.status === "delivered";
const docsMissing = (o: InboxRow) => purchased(o) && o.doc_stage !== "receipt_uploaded";
const inProgress = (o: InboxRow) => o.status === "approved" || o.status === "ordered" || docsMissing(o);

const created = (o: InboxRow) => o.created_at;
const approvedAt = (o: InboxRow) => o.finance_approved_at ?? o.created_at;
const orderedAt = (o: InboxRow) => o.ordered_at ?? o.created_at;
const updatedAt = (o: InboxRow) => o.updated_at;
const rejectedAt = (o: InboxRow) => o.rejected_at ?? o.updated_at;
const stageStart = (o: InboxRow) => o.ordered_at ?? o.finance_approved_at ?? o.created_at;

/** Yalnızca dolu kuyrukları döner; önce öncelik, sonra bekleme süresi. */
export function buildInbox<T extends InboxRow>(orders: T[], viewer: Viewer, now: number): InboxQueue<T>[] {
  const queues: InboxQueue<T>[] = [];
  const add = (id: InboxQueueId, actionable: boolean, since: (o: T) => string, match: (o: T) => boolean) => {
    const rows = orders
      .filter(match)
      .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || Date.parse(since(a)) - Date.parse(since(b)));
    if (rows.length > 0) queues.push({ id, actionable, since, orders: rows });
  };

  const own = (o: T) => o.requested_by === viewer.id;
  const assignedToMe = (o: T) => o.assigned_to === viewer.id;
  const recentlyRejected = (o: T) =>
    o.status === "rejected" && o.rejected_at !== null && Date.parse(o.rejected_at) >= now - REJECTED_WINDOW_DAYS * DAY_MS;

  switch (viewer.role) {
    case "engineer":
      add("revision", true, updatedAt, (o) => own(o) && o.status === "revision");
      add("receive", true, orderedAt, (o) => own(o) && o.status === "ordered");
      add("myPending", false, created, (o) => own(o) && o.status === "pending");
      add("myRejected", false, rejectedAt, (o) => own(o) && recentlyRejected(o));
      break;
    case "executive": {
      const team = (o: T) => o.team === viewer.team;
      add("approve", true, created, (o) => team(o) && o.status === "pending");
      add("receive", true, orderedAt, (o) => own(o) && o.status === "ordered");
      add("teamInFinance", false, stageStart, (o) => team(o) && inProgress(o) && !(own(o) && o.status === "ordered"));
      break;
    }
    case "finance_captain":
      add("unassigned", true, approvedAt, (o) => o.status === "approved" && !o.assigned_to);
      add("purchase", true, approvedAt, (o) => o.status === "approved" && assignedToMe(o));
      add("documents", true, orderedAt, (o) => docsMissing(o) && (!o.assigned_to || assignedToMe(o)));
      add("othersWork", false, stageStart, (o) => inProgress(o) && !!o.assigned_to && !assignedToMe(o));
      break;
    case "finance":
      add("purchase", true, approvedAt, (o) => o.status === "approved" && assignedToMe(o));
      add("documents", true, orderedAt, (o) => docsMissing(o) && assignedToMe(o));
      break;
  }
  return queues;
}

/** Kenar menüdeki sayaç: yalnızca kullanıcının işlem yapması gereken siparişler, her biri bir kez. */
export function inboxActionCount(orders: InboxRow[], viewer: Viewer, now: number): number {
  const ids = buildInbox(orders, viewer, now)
    .filter((q) => q.actionable)
    .flatMap((q) => q.orders.map((o) => o.id));
  return new Set(ids).size;
}

/** "bugün", "1 gündür", "12 gündür" */
export function waitingLabel(iso: string, now: number): string {
  const days = Math.floor((now - Date.parse(iso)) / DAY_MS);
  return days <= 0 ? "bugün" : `${days} gündür`;
}
