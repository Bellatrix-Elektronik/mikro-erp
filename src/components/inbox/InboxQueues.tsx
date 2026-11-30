"use client";

import { useCallback, useState, useTransition } from "react";
import Link from "next/link";
import { Check, ExternalLink, History, PackageCheck, ShoppingCart, X } from "lucide-react";
import { approveOrder, markDelivered, markOrdered, rejectOrder, type ActionResult } from "@/app/actions/orderActions";
import { InvoiceDialog, RejectDialog } from "@/components/orders/OrdersTable";
import { NeededBy, PriorityBadge } from "@/components/orders/OrderMeta";
import { OrderActivityDialog } from "@/components/orders/OrderActivityDialog";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-field";
import { formatDate, formatTRY } from "@/lib/money";
import { REJECTED_WINDOW_DAYS, waitingLabel, type InboxQueueId } from "@/lib/inbox";
import { TEAM_LABELS, canApproveOrders } from "@/lib/roles";
import type { Order, UserRole } from "@/lib/supabase/database.types";

export interface InboxOrder extends Order {
  /** Bekleme süresinin başladığı an (kuyruğa göre oluşturma, onay, satın alma veya ret zamanı) */
  since: string;
}

export interface InboxQueueData {
  id: InboxQueueId;
  actionable: boolean;
  orders: InboxOrder[];
}

interface Props {
  queues: InboxQueueData[];
  names: Record<string, string>;
  currentUserId: string;
  role: UserRole;
  /** Sunucudaki "şimdi"; bekleme süreleri sunucu ve tarayıcıda aynı hesaplansın diye */
  now: number;
}

type Dialog = { kind: "approve" | "ordered" | "reject" | "activity"; order: Order };

const QUEUE_TEXT: Record<InboxQueueId, { title: string; hint: string; empty: string }> = {
  approve: {
    title: "Onayınızı bekleyen talepler",
    hint: "Onaylanan tutar sezon bütçesinden ayrılır.",
    empty: "Onay bekleyen talep yok.",
  },
  purchase: {
    title: "Satın alınacaklar",
    hint: "Sipariş verildiğinde Satın Alındı olarak işaretleyin.",
    empty: "Satın alınmayı bekleyen sipariş yok.",
  },
  receive: {
    title: "Teslim bekleyenler",
    hint: "Parça geldiğinde Teslim Alındı olarak işaretleyin.",
    empty: "Yolda olan sipariş yok.",
  },
  myPending: {
    title: "Onay bekleyen talepleriniz",
    hint: "Onaylanana kadar Siparişler sayfasından düzenleyebilir veya iptal edebilirsiniz.",
    empty: "Onay bekleyen talebiniz yok.",
  },
  myRejected: {
    title: "Reddedilen talepleriniz",
    hint: `Son ${REJECTED_WINDOW_DAYS} gün içinde reddedilenler, gerekçesiyle.`,
    empty: `Son ${REJECTED_WINDOW_DAYS} günde reddedilen talebiniz yok.`,
  },
};

export function InboxQueues({ queues, names, currentUserId, role, now }: Props) {
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const isApprover = canApproveOrders(role);

  const close = useCallback(() => {
    setDialog(null);
    setError(null);
  }, []);
  const run = useCallback((task: () => Promise<ActionResult>) => {
    setError(null);
    startTransition(async () => {
      const result = await task();
      if (result.ok) setDialog(null);
      else setError(result.error ?? "İşlem tamamlanamadı.");
    });
  }, []);
  const openDialog = (kind: Dialog["kind"], order: Order) => {
    setError(null);
    setDialog({ kind, order });
  };

  const personName = (id: string) => (id === currentUserId ? "Siz" : (names[id] ?? "—"));

  return (
    <>
      {error && !dialog && <FormError message={error} />}

      <div className="space-y-5">
        {queues.map((q) => {
          const text = QUEUE_TEXT[q.id];
          const title = q.id === "receive" && !isApprover ? "Teslim alacaklarınız" : text.title;
          return (
            <section key={q.id} aria-labelledby={`queue-${q.id}`} className="rounded-lg border border-border bg-card">
              <header className="flex items-baseline justify-between gap-4 border-b border-border px-4 py-3">
                <div>
                  <h2 id={`queue-${q.id}`} className="flex items-baseline gap-2 text-base font-medium">
                    {title}
                    <span
                      className={`rounded-full px-2 py-px text-xs tabular-nums ${
                        q.actionable && q.orders.length > 0 ? "bg-signal text-primary-foreground" : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {q.orders.length}
                    </span>
                  </h2>
                  <p className="text-xs text-muted-foreground">{text.hint}</p>
                </div>
                {q.orders.length > 0 && (
                  <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                    {formatTRY(q.orders.reduce((n, o) => n + o.total_price_cents, 0))}
                  </span>
                )}
              </header>

              {q.orders.length === 0 ? (
                <p className="px-4 py-4 text-sm text-muted-foreground">{text.empty}</p>
              ) : (
                <ul className="divide-y divide-border">
                  {q.orders.map((o) => {
                    const isOwner = o.requested_by === currentUserId;
                    return (
                      <li key={o.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-medium">{o.item_name}</span>
                            <PriorityBadge priority={o.priority} />
                            {o.item_url && (
                              <a
                                href={o.item_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Ürün bağlantısı"
                                className="text-muted-foreground hover:text-foreground"
                              >
                                <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} />
                              </a>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {TEAM_LABELS[o.team]}, {o.quantity} adet, talep eden {personName(o.requested_by)}
                          </div>
                          <NeededBy order={o} now={now} />
                          {o.justification && q.id !== "myRejected" && (
                            <div className="mt-0.5 line-clamp-2 text-xs text-muted-foreground" title={o.justification}>
                              {o.justification}
                            </div>
                          )}
                          {q.id === "myRejected" && o.reject_reason && (
                            <div className="mt-0.5 text-xs text-red-300">Ret gerekçesi: {o.reject_reason}</div>
                          )}
                        </div>

                        <div className="w-32 text-right">
                          <div className="tabular-nums">{formatTRY(o.total_price_cents)}</div>
                          <div className="text-xs text-muted-foreground">
                            {q.id === "myRejected" ? `${formatDate(o.since)} reddedildi` : waitingLabel(o.since, now)}
                          </div>
                        </div>

                        <div className="flex w-full justify-end gap-1 sm:w-auto">
                          {q.id === "approve" && (
                            <Button variant="outline" size="xs" onClick={() => openDialog("approve", o)}>
                              <Check strokeWidth={1.75} /> Onayla
                            </Button>
                          )}
                          {q.id === "purchase" && (
                            <Button variant="outline" size="xs" onClick={() => openDialog("ordered", o)}>
                              <ShoppingCart strokeWidth={1.75} /> Satın Alındı
                            </Button>
                          )}
                          {/* Kendi siparişinde Reddet gösterilmez; geri çekmek için Siparişler'deki İptal kullanılır. */}
                          {(q.id === "approve" || q.id === "purchase") && !isOwner && (
                            <Button variant="outline" size="xs" onClick={() => openDialog("reject", o)}>
                              <X strokeWidth={1.75} /> Reddet
                            </Button>
                          )}
                          {q.id === "receive" && (isApprover || isOwner) && (
                            <Button variant="outline" size="xs" disabled={pending} onClick={() => run(() => markDelivered(o.id))}>
                              <PackageCheck strokeWidth={1.75} /> Teslim Alındı
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="xs"
                            title="Geçmiş ve yorumlar"
                            aria-label={`${o.item_name}: geçmiş ve yorumlar`}
                            onClick={() => openDialog("activity", o)}
                          >
                            <History strokeWidth={1.75} />
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      <p className="mt-5 text-sm text-muted-foreground">
        Tüm siparişler, arama ve Excel için{" "}
        <Link href="/orders" className="text-foreground underline underline-offset-2">
          Siparişler
        </Link>{" "}
        sayfasına gidin.
      </p>

      {dialog?.kind === "activity" && <OrderActivityDialog order={dialog.order} onClose={close} />}

      {(dialog?.kind === "approve" || dialog?.kind === "ordered") && (
        <InvoiceDialog
          order={dialog.order}
          mode={dialog.kind}
          error={error}
          pending={pending}
          onClose={close}
          onSubmit={(invoice) =>
            run(() => (dialog.kind === "approve" ? approveOrder(dialog.order.id, invoice) : markOrdered(dialog.order.id, invoice)))
          }
        />
      )}

      {dialog?.kind === "reject" && (
        <RejectDialog
          order={dialog.order}
          error={error}
          pending={pending}
          onClose={close}
          onSubmit={(reason) => run(() => rejectOrder(dialog.order.id, reason))}
        />
      )}
    </>
  );
}
