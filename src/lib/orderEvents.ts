// Sipariş geçmişinin metne çevrilmesi, süreç adımları ve kalem gruplama (saf mantık; ayrıntı sayfası ve süreç PDF'i kullanır).

import { DOC_STAGES } from "./roles";
import type { Database, DocStage, Order, OrderEventKind, OrderItem } from "./supabase/database.types";

export type OrderEvent = Database["public"]["Tables"]["order_events"]["Row"];
export type PeopleNames = Record<string, string>;

const DATE_TIME = new Intl.DateTimeFormat("tr-TR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Istanbul",
});
const DATE_TIME_SECONDS = new Intl.DateTimeFormat("tr-TR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "Europe/Istanbul",
});

export const formatDateTime = (iso: string) => DATE_TIME.format(new Date(iso));
export const formatDateTimeSeconds = (iso: string) => DATE_TIME_SECONDS.format(new Date(iso));

/** İki adım arasında geçen süre; en büyük iki birim gösterilir. */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const parts: [number, string][] = [
    [Math.floor(total / 86400), "gün"],
    [Math.floor(total / 3600) % 24, "sa"],
    [Math.floor(total / 60) % 60, "dk"],
    [total % 60, "sn"],
  ];
  const first = parts.findIndex(([n]) => n > 0);
  if (first < 0) return "0 sn";
  return parts
    .slice(first, first + 2)
    .filter(([n]) => n > 0)
    .map(([n, unit]) => `${n} ${unit}`)
    .join(" ");
}

/** Kısa adım adları (PDF adım tablosu). */
export const EVENT_LABELS: Record<OrderEventKind, string> = {
  created: "Talep açıldı",
  updated: "Talep düzenlendi",
  revision_requested: "Düzeltmeye gönderildi",
  resubmitted: "Yeniden gönderildi",
  approved: "Finansa iletildi",
  assigned: "İş atandı",
  ordered: "Satın alındı",
  delivered: "Teslim alındı",
  rejected: "Reddedildi",
  cancelled: "İptal edildi",
  price_changed: "Tutar güncellendi",
  invoice_received: "Fatura alındı",
  invoice_uploaded: "Fatura yüklendi",
  receipt_uploaded: "Dekont yüklendi",
  comment: "Yorum",
};

// [etken: "<kişi> ..."], [kişi bilinmiyorsa edilgen cümle]
const SENTENCES: Record<Exclude<OrderEventKind, "assigned">, [string, string]> = {
  created: ["talebi oluşturdu", "Talep oluşturuldu"],
  updated: ["talebi düzenledi", "Talep düzenlendi"],
  revision_requested: ["talebi düzeltme için geri gönderdi", "Talep düzeltme için geri gönderildi"],
  resubmitted: ["talebi düzeltip yeniden gönderdi", "Talep düzeltilip yeniden gönderildi"],
  approved: ["talebi finansa iletti", "Talep finansa iletildi"],
  ordered: ["siparişi satın alındı olarak işaretledi", "Sipariş satın alındı"],
  delivered: ["siparişi teslim aldı", "Sipariş teslim alındı"],
  rejected: ["talebi reddetti", "Talep reddedildi"],
  cancelled: ["talebi iptal etti", "Talep iptal edildi"],
  price_changed: ["tutarı güncelledi", "Tutar güncellendi"],
  invoice_received: ["faturanın alındığını işaretledi", "Fatura alındı"],
  invoice_uploaded: ["faturayı yükledi", "Fatura yüklendi"],
  receipt_uploaded: ["dekontu yükledi", "Dekont yüklendi"],
  comment: ["yorum yazdı", "Yorum eklendi"],
};

const nameOf = (id: string | null, names: PeopleNames) => (id ? (names[id] ?? null) : null);

export function describeEvent(event: Pick<OrderEvent, "kind" | "actor_id" | "target_id">, names: PeopleNames): string {
  const actor = nameOf(event.actor_id, names);
  if (event.kind === "assigned") {
    if (!event.target_id) return actor ? `${actor} iş atamasını kaldırdı` : "İş ataması kaldırıldı";
    const target = nameOf(event.target_id, names);
    const to = target ? `${target} adlı kişiye` : "bir finans üyesine";
    return actor ? `${actor} işi ${to} atadı` : `İş ${to} atandı`;
  }
  const [active, passive] = SENTENCES[event.kind];
  return actor ? `${actor} ${active}` : passive;
}

/**
 * done: tamamlandı, current: sırada, todo: henüz değil, skipped: yapılmadan geçildi,
 * warn: düzeltme bekliyor, bad: reddedildi, stopped: iptal edildi
 */
export type StepState = "done" | "current" | "todo" | "skipped" | "warn" | "bad" | "stopped";

export interface ProgressStep {
  key: "request" | "captain" | "assign" | "purchase" | "invoice_received" | "invoice_uploaded" | "receipt_uploaded" | "delivery";
  label: string;
  state: StepState;
  person: string | null;
  at: string | null;
  note: string | null;
}

type ProgressOrder = Pick<
  Order,
  | "status"
  | "doc_stage"
  | "requested_by"
  | "created_at"
  | "approved_by"
  | "finance_approved_at"
  | "assigned_to"
  | "assigned_at"
  | "ordered_at"
  | "delivered_at"
  | "rejected_at"
  | "cancelled_at"
>;

/** Süreç şeridi. Son öğe (teslim) belge sürecinden bağımsızdır. */
export function buildProgress(order: ProgressOrder, events: OrderEvent[], names: PeopleNames): ProgressStep[] {
  const last = (kind: OrderEventKind) => events.findLast((e) => e.kind === kind);
  const step = (
    key: ProgressStep["key"],
    label: string,
    done: boolean,
    personId: string | null | undefined,
    at: string | null | undefined,
  ): ProgressStep => ({
    key,
    label,
    state: done ? "done" : "todo",
    person: done ? nameOf(personId ?? null, names) : null,
    at: done ? (at ?? null) : null,
    note: null,
  });
  const docStep = (stage: Exclude<DocStage, "none">, label: string) =>
    step(stage, label, DOC_STAGES.indexOf(order.doc_stage) >= DOC_STAGES.indexOf(stage), last(stage)?.actor_id, last(stage)?.created_at);

  const purchased = order.status === "ordered" || order.status === "delivered";
  const main = [
    step("request", "Talep", true, order.requested_by, order.created_at),
    step("captain", "Kaptan", order.finance_approved_at !== null, order.approved_by, order.finance_approved_at),
    step("assign", "Finans ataması", order.assigned_to !== null, order.assigned_to, order.assigned_at),
    step("purchase", "Satın alma", order.ordered_at !== null, last("ordered")?.actor_id, order.ordered_at),
    docStep("invoice_received", "Fatura alındı"),
    docStep("invoice_uploaded", "Fatura yüklendi"),
    docStep("receipt_uploaded", "Dekont yüklendi"),
  ];
  const delivery = step("delivery", "Teslim", order.delivered_at !== null, last("delivered")?.actor_id, order.delivered_at);

  const assign = main[2]!;
  if (assign.state === "todo" && purchased) {
    assign.state = "skipped";
    assign.note = "Atama yapılmadı";
  }

  const next = main.find((s) => s.state === "todo");
  if (order.status === "rejected" || order.status === "cancelled") {
    const rejected = order.status === "rejected";
    if (next) {
      next.state = rejected ? "bad" : "stopped";
      next.note = rejected ? "Reddedildi" : "İptal edildi";
      next.person = nameOf(last(order.status)?.actor_id ?? null, names);
      next.at = rejected ? order.rejected_at : order.cancelled_at;
    }
  } else if (order.status === "revision") {
    const event = last("revision_requested");
    Object.assign(main[1]!, {
      state: "warn",
      note: "Düzeltme istendi",
      person: nameOf(event?.actor_id ?? null, names),
      at: event?.created_at ?? null,
    });
  } else if (next) {
    next.state = "current";
  }
  if (order.status === "ordered") delivery.state = "current";
  if (order.status === "rejected" || order.status === "cancelled") delivery.state = "skipped";

  return [...main, delivery];
}

export interface ItemGroup {
  /** Siparişte hiç başlık yoksa null */
  heading: string | null;
  items: OrderItem[];
  /** Fiyatı bilinen kalemlerin toplamı; hiçbiri bilinmiyorsa null */
  subtotal: number | null;
  unpriced: number;
}

export const lineTotal = (item: Pick<OrderItem, "quantity" | "unit_price_cents">) =>
  item.unit_price_cents === null ? null : item.quantity * item.unit_price_cents;

export function sumItems(items: OrderItem[]): number | null {
  const priced = items.map(lineTotal).filter((n): n is number => n !== null);
  return priced.length ? priced.reduce((a, b) => a + b, 0) : null;
}

/** Kalemleri başlığa göre, başlıkların ilk geçiş sırasıyla gruplar. */
export function groupItems(items: OrderItem[]): ItemGroup[] {
  const hasHeading = items.some((i) => i.heading);
  const groups = new Map<string, OrderItem[]>();
  for (const item of [...items].sort((a, b) => a.position - b.position)) {
    const key = item.heading ?? "";
    const list = groups.get(key);
    if (list) list.push(item);
    else groups.set(key, [item]);
  }
  return [...groups].map(([key, list]) => ({
    heading: hasHeading ? key || "Başlıksız" : null,
    items: list,
    subtotal: sumItems(list),
    unpriced: list.filter((i) => i.unit_price_cents === null).length,
  }));
}
