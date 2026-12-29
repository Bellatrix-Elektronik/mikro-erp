// Sipariş durum, öncelik, ihtiyaç tarihi, tutar ve belge göstergeleri. Liste, ayrıntı ve "Beni bekleyenler" ortak kullanır.

import { CalendarClock } from "lucide-react";
import { ToneBadge } from "@/components/ui/page";
import { formatDate, formatTRY } from "@/lib/money";
import { neededByState } from "@/lib/neededBy";
import { DOC_STAGE_MISSING, ORDER_PRIORITY_LABELS, ORDER_STATUS_LABELS, ORDER_STATUS_TONES } from "@/lib/roles";
import type { Order, OrderPriority, OrderStatus } from "@/lib/supabase/database.types";

export function StatusBadge({ status }: { status: OrderStatus }) {
  return <ToneBadge tone={ORDER_STATUS_TONES[status]}>{ORDER_STATUS_LABELS[status]}</ToneBadge>;
}

/** Normal öncelikte hiçbir şey çizmez. */
export function PriorityBadge({ priority }: { priority: OrderPriority }) {
  if (priority === "normal") return null;
  return <ToneBadge tone={priority === "urgent" ? "bad" : "warn"}>{ORDER_PRIORITY_LABELS[priority]}</ToneBadge>;
}

/** Süreç sürerken tarih geçtiyse kırmızı, yaklaştıysa sarı. */
export function NeededBy({
  order,
  now,
  showLabel = true,
}: {
  order: Pick<Order, "needed_by" | "status">;
  now?: number;
  /** Yanında zaten "İhtiyaç tarihi" etiketi varsa false verilir. */
  showLabel?: boolean;
}) {
  if (!order.needed_by) return null;
  const { tone, suffix } = neededByState(order.needed_by, order.status, now);
  const color = tone === "overdue" ? "text-bad" : tone === "soon" ? "text-warn" : "text-muted-foreground";

  return (
    <span className={`inline-flex items-center gap-1 text-xs whitespace-nowrap ${color}`}>
      <CalendarClock className="size-3.5" strokeWidth={1.75} aria-hidden />
      {showLabel && "İhtiyaç "}
      {formatDate(order.needed_by)}
      {suffix}
    </span>
  );
}

export function OrderAmount({ order }: { order: Pick<Order, "total_price_cents" | "unpriced_count" | "status"> }) {
  if (order.total_price_cents === null) return <span className="text-muted-foreground">Fiyat yok</span>;
  // Satın almada gerçek toplam yazıldığı için sonrasında tutar eksik sayılmaz.
  const incomplete = order.unpriced_count > 0 && order.status !== "ordered" && order.status !== "delivered";
  return (
    <span className="inline-flex flex-col items-end">
      <span className="tabular-nums whitespace-nowrap">{formatTRY(order.total_price_cents)}</span>
      {incomplete && <span className="text-xs whitespace-nowrap text-warn">{order.unpriced_count} kalem fiyatsız</span>}
    </span>
  );
}

export function DocStageBadge({ order }: { order: Pick<Order, "status" | "doc_stage"> }) {
  if (order.status !== "ordered" && order.status !== "delivered") return null;
  const missing = DOC_STAGE_MISSING[order.doc_stage];
  return <ToneBadge tone={missing ? "warn" : "ok"}>{missing ?? "Belgeler tamam"}</ToneBadge>;
}
