// Siparişin zaman çizelgesi: kim, ne zaman, ne yaptı. Yorumlar aynı akıştadır.

import {
  Check,
  CircleDot,
  CreditCard,
  FileCheck,
  FileText,
  MessageSquare,
  PackageCheck,
  Pencil,
  ReceiptText,
  RotateCcw,
  Send,
  ShoppingCart,
  UserCheck,
  X,
  type LucideIcon,
} from "lucide-react";
import { formatTRY } from "@/lib/money";
import { describeEvent, formatDateTime, formatDateTimeSeconds, type OrderEvent, type PeopleNames } from "@/lib/orderEvents";
import type { OrderEventKind } from "@/lib/supabase/database.types";

const ICONS: Record<OrderEventKind, LucideIcon> = {
  created: CircleDot,
  updated: Pencil,
  revision_requested: RotateCcw,
  resubmitted: Send,
  approved: Check,
  assigned: UserCheck,
  ordered: ShoppingCart,
  delivered: PackageCheck,
  rejected: X,
  cancelled: X,
  price_changed: ReceiptText,
  invoice_received: FileCheck,
  invoice_uploaded: FileText,
  receipt_uploaded: CreditCard,
  comment: MessageSquare,
};

const money = (cents: number | null) => (cents === null ? "Fiyat yok" : formatTRY(cents));

export function OrderTimeline({ events, names }: { events: OrderEvent[]; names: PeopleNames }) {
  if (events.length === 0) return <p className="text-muted-foreground">Henüz kayıt yok.</p>;
  return (
    <ol>
      {events.map((e) => {
        const Icon = ICONS[e.kind];
        const priceChanged = e.from_cents !== e.to_cents && e.from_cents !== null;
        return (
          <li key={e.id} className="flex gap-3 pb-3 last:pb-0">
            <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="break-words">{describeEvent(e, names)}</p>
              <time className="text-xs text-muted-foreground tabular-nums" dateTime={e.created_at} title={formatDateTimeSeconds(e.created_at)}>
                {formatDateTime(e.created_at)}
              </time>
              {priceChanged && (
                <p className="text-xs text-muted-foreground tabular-nums">
                  Tutar: {money(e.from_cents)} → {money(e.to_cents)}
                </p>
              )}
              {e.body && <p className="mt-1 rounded-md bg-muted px-3 py-2 break-words whitespace-pre-line">{e.body}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
