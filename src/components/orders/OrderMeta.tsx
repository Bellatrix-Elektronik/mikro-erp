// Talep bağlamı (öncelik, ihtiyaç tarihi): Siparişler tablosu, Beni Bekleyenler ve onay penceresi birlikte kullanır.

import { CalendarClock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatDate, todayIso } from "@/lib/money";
import { ORDER_PRIORITY_LABELS } from "@/lib/roles";
import type { Order, OrderPriority } from "@/lib/supabase/database.types";

const PRIORITY_STYLES: Record<Exclude<OrderPriority, "normal">, string> = {
  high: "border-orange-300/40 bg-orange-300/10 text-orange-200",
  urgent: "border-red-400/50 bg-red-400/15 text-red-200",
};

const DAY_MS = 86_400_000;
/** İhtiyaç tarihine bu kadar gün veya daha az kalmışsa uyarı rengiyle gösterilir. */
const SOON_DAYS = 3;

/** Normal öncelikte hiçbir şey çizmez; tabloyu sade tutar. */
export function PriorityBadge({ priority }: { priority: OrderPriority }) {
  if (priority === "normal") return null;
  return (
    <Badge variant="outline" className={PRIORITY_STYLES[priority]}>
      {ORDER_PRIORITY_LABELS[priority]}
    </Badge>
  );
}

/** "İhtiyaç 05.12.2026"; süreç sürerken tarih geçtiyse kırmızı, yaklaştıysa sarı. */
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
  const open = order.status === "pending" || order.status === "approved" || order.status === "ordered";
  const daysLeft = Math.round((Date.parse(order.needed_by) - Date.parse(todayIso(now))) / DAY_MS);
  const tone = !open
    ? "text-muted-foreground"
    : daysLeft < 0
      ? "text-red-300"
      : daysLeft <= SOON_DAYS
        ? "text-yellow-200"
        : "text-muted-foreground";
  const suffix = open && daysLeft < 0 ? ", gecikti" : open && daysLeft === 0 ? ", bugün" : "";

  return (
    <span className={`inline-flex items-center gap-1 text-xs ${tone}`}>
      <CalendarClock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
      {showLabel && "İhtiyaç "}
      {formatDate(order.needed_by)}
      {suffix}
    </span>
  );
}
