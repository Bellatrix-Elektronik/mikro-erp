// "Beni bekleyenler" kuyrukları. Sunucu bileşeni; yalnızca satır işlemleri (OrderActions) tarayıcıda çalışır.

import Link from "next/link";
import { OrderActions } from "@/components/orders/OrderActions";
import { DocStageBadge, NeededBy, OrderAmount, PriorityBadge, StatusBadge } from "@/components/orders/OrderMeta";
import { Panel } from "@/components/ui/page";
import type { FinanceMember } from "@/lib/data";
import { formatDate } from "@/lib/money";
import { REJECTED_WINDOW_DAYS, waitingLabel, type InboxQueue, type InboxQueueId } from "@/lib/inbox";
import type { Viewer } from "@/lib/orderPermissions";
import { TEAM_LABELS, isFinanceRole } from "@/lib/roles";
import type { Order } from "@/lib/supabase/database.types";

const QUEUE_TEXT: Record<InboxQueueId, { title: string; hint?: string }> = {
  revision: { title: "Düzeltme bekleyen talepleriniz", hint: "Kaptanın notuna göre düzeltip yeniden gönderin." },
  approve: { title: "Onayınızı bekleyen ekip talepleri" },
  unassigned: { title: "Atanmamış siparişler", hint: "Bir finans üyesine atayın." },
  purchase: { title: "Satın alınacaklar" },
  documents: { title: "Belgesi eksik siparişler", hint: "Fatura ve dekont sipariş ayrıntısından yüklenir." },
  receive: { title: "Teslim alacaklarınız" },
  myPending: { title: "Kaptan onayındaki talepleriniz" },
  teamInFinance: { title: "Ekibinizin finanstaki siparişleri" },
  othersWork: { title: "Diğer üyelerde süren işler" },
  myRejected: { title: "Reddedilen talepleriniz", hint: `Son ${REJECTED_WINDOW_DAYS} gün.` },
};

export function InboxQueues({
  queues,
  names,
  viewer,
  financeMembers,
  now,
}: {
  queues: InboxQueue<Order>[];
  names: Record<string, string>;
  viewer: Viewer;
  financeMembers: FinanceMember[];
  now: number;
}) {
  const person = (id: string) => (id === viewer.id ? "Siz" : (names[id] ?? "—"));

  return (
    <div className="space-y-4">
      {queues.map((q) => {
        const { title, hint } = QUEUE_TEXT[q.id];
        return (
          <Panel
            key={q.id}
            title={
              <>
                {title} <span className="ml-1 font-normal text-muted-foreground tabular-nums">{q.orders.length}</span>
              </>
            }
            description={hint}
            flush
          >
            <ul className="divide-y">
              {q.orders.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
                  <div className="min-w-0 flex-1 basis-60">
                    <Link href={`/orders/${o.id}`} className="font-medium break-words hover:text-primary hover:underline">
                      {o.item_name}
                    </Link>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      <span>
                        {[
                          isFinanceRole(viewer.role) ? TEAM_LABELS[o.team] : null,
                          `${o.item_count} kalem`,
                          viewer.role === "engineer" ? null : person(o.requested_by),
                          q.id === "othersWork" && o.assigned_to ? `Sorumlu: ${person(o.assigned_to)}` : null,
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      </span>
                      <PriorityBadge priority={o.priority} />
                      {(q.id === "teamInFinance" || q.id === "othersWork") && <StatusBadge status={o.status} />}
                      <DocStageBadge order={o} />
                      <NeededBy order={o} now={now} />
                    </div>
                    {q.id === "revision" && o.revision_note && <p className="mt-1 text-xs break-words text-warn">Not: {o.revision_note}</p>}
                    {q.id === "myRejected" && o.reject_reason && <p className="mt-1 text-xs break-words text-bad">Gerekçe: {o.reject_reason}</p>}
                  </div>
                  <div className="text-right">
                    <OrderAmount order={o} />
                    <div className="text-xs text-muted-foreground">
                      {q.id === "myRejected" ? `${formatDate(q.since(o))} tarihinde` : waitingLabel(q.since(o), now)}
                    </div>
                  </div>
                  <OrderActions order={o} viewer={viewer} financeMembers={financeMembers} layout="row" />
                </li>
              ))}
            </ul>
          </Panel>
        );
      })}
    </div>
  );
}
