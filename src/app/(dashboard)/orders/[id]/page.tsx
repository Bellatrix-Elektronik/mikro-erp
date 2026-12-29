import { notFound } from "next/navigation";
import Link from "next/link";
import { FileDown } from "lucide-react";
import { OrderActions } from "@/components/orders/OrderActions";
import { CommentForm } from "@/components/orders/CommentForm";
import { OrderDocuments } from "@/components/orders/OrderDocuments";
import { OrderItemsTable } from "@/components/orders/OrderItemsTable";
import { DocStageBadge, NeededBy, OrderAmount, PriorityBadge, StatusBadge } from "@/components/orders/OrderMeta";
import { OrderProgress } from "@/components/orders/OrderProgress";
import { OrderTimeline } from "@/components/orders/OrderTimeline";
import { Button } from "@/components/ui/button";
import { Notice, PageHeader, Panel } from "@/components/ui/page";
import { requireApprovedProfile } from "@/lib/auth";
import { getFinanceMembers, getPeopleNames } from "@/lib/data";
import { isUuid } from "@/lib/orderDocuments";
import { buildProgress } from "@/lib/orderEvents";
import { orderPermissions, toViewer } from "@/lib/orderPermissions";
import { TEAM_LABELS } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const supabase = await createClient();
  const profilePromise = requireApprovedProfile();
  const [profile, financeMembers, orderRes, itemsRes, documentsRes, eventsRes, names] = await Promise.all([
    profilePromise,
    profilePromise.then((p) => (p.role === "finance_captain" ? getFinanceMembers() : [])),
    supabase.from("orders").select("*").eq("id", id).maybeSingle(),
    supabase.from("order_items").select("*").eq("order_id", id).order("position"),
    supabase.from("order_documents").select("*").eq("order_id", id).order("uploaded_at"),
    supabase.from("order_events").select("*").eq("order_id", id).order("created_at").order("id"),
    getPeopleNames(),
  ]);

  const failed = orderRes.error ?? itemsRes.error ?? documentsRes.error ?? eventsRes.error;
  if (failed) throw new Error(`Sipariş yüklenemedi: ${failed.message}`);
  const order = orderRes.data;
  if (!order) notFound();
  const items = itemsRes.data ?? [];
  const documents = documentsRes.data ?? [];
  const events = eventsRes.data ?? [];

  const viewer = toViewer(profile);
  const permissions = orderPermissions(order, viewer);
  const steps = buildProgress(order, events, names);
  const purchased = order.status === "ordered" || order.status === "delivered";
  const closed = order.status === "rejected" || order.status === "cancelled";

  const details: [string, React.ReactNode][] = [
    ["Talep eden", names[order.requested_by] ?? "Bilinmiyor"],
    ["Ekip", TEAM_LABELS[order.team]],
    ["Gerekçe", order.justification ? <span className="whitespace-pre-line">{order.justification}</span> : "Belirtilmedi"],
    ["İhtiyaç tarihi", order.needed_by ? <NeededBy order={order} /> : "Belirtilmedi"],
    ["Atanan kişi", order.assigned_to ? (names[order.assigned_to] ?? "Bilinmiyor") : "Atanmadı"],
  ];

  return (
    <>
      <PageHeader
        title={<span className="break-words">{order.item_name}</span>}
        description={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={order.status} />
            <PriorityBadge priority={order.priority} />
            <OrderAmount order={order} />
          </div>
        }
        actions={
          <>
            <OrderActions order={order} viewer={viewer} financeMembers={financeMembers} layout="page" />
            <Button asChild variant="outline">
              <a href={`/orders/${order.id}/process-pdf`} target="_blank" rel="noopener">
                <FileDown strokeWidth={1.75} />
                Süreç PDF&apos;i
              </a>
            </Button>
          </>
        }
      />

      <div className="grid gap-4">
        {order.status === "revision" && (
          <Notice
            tone="warn"
            actions={
              permissions.edit && (
                <Link href={`/orders/${order.id}/edit`} className="font-medium underline underline-offset-4">
                  Talebi düzelt
                </Link>
              )
            }
          >
            <span className="break-words whitespace-pre-line">Düzeltme notu: {order.revision_note}</span>
          </Notice>
        )}
        {order.status === "rejected" && order.reject_reason && (
          <Notice tone="bad">
            <span className="break-words whitespace-pre-line">Ret gerekçesi: {order.reject_reason}</span>
          </Notice>
        )}

        <Panel title="Süreç">
          <OrderProgress steps={steps} />
        </Panel>

        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="grid min-w-0 gap-4">
            <Panel title="Kalemler" description={`${items.length} kalem`} flush>
              <OrderItemsTable items={items} total={order.total_price_cents} status={order.status} />
            </Panel>
            <Panel title="Geçmiş ve yorumlar">
              <div className="grid gap-4">
                <OrderTimeline events={events} names={names} />
                <CommentForm orderId={order.id} />
              </div>
            </Panel>
          </div>

          <div className="grid min-w-0 gap-4">
            <Panel title="Belgeler" actions={purchased ? <DocStageBadge order={order} /> : undefined}>
              {purchased ? (
                <OrderDocuments
                  orderId={order.id}
                  steps={steps}
                  permissions={{
                    markInvoiceReceived: permissions.markInvoiceReceived,
                    uploadInvoice: permissions.uploadInvoice,
                    uploadReceipt: permissions.uploadReceipt,
                    openDocuments: permissions.openDocuments,
                  }}
                  documents={documents.map((d) => ({
                    id: d.id,
                    kind: d.kind,
                    fileName: d.file_name,
                    uploadedBy: names[d.uploaded_by] ?? null,
                    uploadedAt: d.uploaded_at,
                  }))}
                />
              ) : (
                <p className="text-muted-foreground">
                  {closed
                    ? "Bu talep kapandı; fatura veya dekont beklenmiyor."
                    : "Belge süreci satın almadan sonra başlar: fatura alındı, fatura yüklendi, dekont yüklendi."}
                </p>
              )}
            </Panel>
            <Panel title="Talep bilgileri">
              <dl className="grid gap-3">
                {details.map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="break-words">{value}</dd>
                  </div>
                ))}
              </dl>
            </Panel>
          </div>
        </div>
      </div>
    </>
  );
}
