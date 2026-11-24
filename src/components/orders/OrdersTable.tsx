"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { Check, ExternalLink, FileText, PackageCheck, Pencil, Plus, ShoppingCart, Trash2, X } from "lucide-react";
import {
  approveOrder,
  cancelOrder,
  markDelivered,
  markOrdered,
  rejectOrder,
  type ActionResult,
} from "@/app/actions/orderActions";
import { Modal } from "@/components/ui/Modal";
import { OrderForm } from "@/components/orders/OrderForm";
import { AiOrderDialog } from "@/components/orders/AiOrderDialog";
import { formatDate, formatTRY } from "@/lib/money";
import { ORDER_STATUS_LABELS, TEAM_LABELS, canApproveOrders, canCreateOrder } from "@/lib/roles";
import type { Order, OrderStatus, UserRole } from "@/lib/supabase/database.types";

interface OrdersTableProps {
  orders: Order[];
  /** RLS'in görmeye izin verdiği kullanıcıların id → ad eşlemesi. */
  names: Record<string, string>;
  currentUserId: string;
  role: UserRole;
}

type Filter = "all" | OrderStatus;
type Dialog =
  | { kind: "create" }
  | { kind: "ai" }
  | { kind: "edit"; order: Order }
  | { kind: "approve"; order: Order }
  | { kind: "ordered"; order: Order }
  | { kind: "reject"; order: Order }
  | { kind: "cancel"; order: Order };

const FILTERS: Filter[] = ["all", "pending", "approved", "ordered", "delivered", "rejected"];

const STATUS_STYLES: Record<OrderStatus, string> = {
  pending: "border-amber-200 bg-amber-50 text-amber-800",
  approved: "border-sky-200 bg-sky-50 text-sky-800",
  ordered: "border-blue-200 bg-blue-50 text-blue-800",
  delivered: "border-emerald-200 bg-emerald-50 text-emerald-800",
  rejected: "border-red-200 bg-red-50 text-red-700",
};

const inputClass =
  "w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm focus:border-zinc-500 focus:outline-none";
const iconBtn =
  "inline-flex items-center gap-1 rounded-md border border-zinc-300 px-2 py-1 text-xs text-zinc-700 hover:bg-zinc-50 disabled:opacity-50";

export function OrdersTable({ orders, names, currentUserId, role }: OrdersTableProps) {
  const [filter, setFilter] = useState<Filter>("all");
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const isApprover = canApproveOrders(role);
  const isCreator = canCreateOrder(role);
  const close = useCallback(() => {
    setDialog(null);
    setError(null);
  }, []);
  const open = (d: Dialog) => {
    setError(null);
    setDialog(d);
  };

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: orders.length, pending: 0, approved: 0, ordered: 0, delivered: 0, rejected: 0 };
    for (const o of orders) c[o.status] += 1;
    return c;
  }, [orders]);

  const visible = filter === "all" ? orders : orders.filter((o) => o.status === filter);

  function run(task: () => Promise<ActionResult>) {
    setError(null);
    startTransition(async () => {
      const result = await task();
      if (result.ok) setDialog(null);
      else setError(result.error ?? "İşlem tamamlanamadı.");
    });
  }

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">Siparişler</h1>
          <p className="text-sm text-zinc-500">{orders.length} kayıt</p>
        </div>
        {isCreator && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => open({ kind: "ai" })}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-700 hover:bg-zinc-50"
            >
              <FileText className="h-4 w-4" strokeWidth={1.75} />
              Metinden Talep
            </button>
            <button
              type="button"
              onClick={() => open({ kind: "create" })}
              className="inline-flex items-center gap-1.5 rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800"
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} />
              Yeni Talep
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-1 border-b border-zinc-200">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`-mb-px border-b-2 px-3 py-1.5 text-sm ${
              filter === f ? "border-zinc-900 font-medium text-zinc-900" : "border-transparent text-zinc-500 hover:text-zinc-800"
            }`}
          >
            {f === "all" ? "Tümü" : ORDER_STATUS_LABELS[f]}
            <span className="ml-1.5 text-xs text-zinc-400">{counts[f]}</span>
          </button>
        ))}
      </div>

      {error && !dialog && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white">
        <table className="w-full text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 text-left text-xs font-medium text-zinc-500">
            <tr>
              <th className="px-3 py-2">Tarih</th>
              <th className="px-3 py-2">Ürün</th>
              <th className="px-3 py-2">Departman</th>
              <th className="px-3 py-2">Talep Eden</th>
              <th className="px-3 py-2 text-right">Adet</th>
              <th className="px-3 py-2 text-right">Tutar</th>
              <th className="px-3 py-2">Durum</th>
              <th className="px-3 py-2 text-right">İşlemler</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {visible.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-10 text-center text-zinc-500">
                  {orders.length === 0
                    ? isCreator
                      ? "Henüz sipariş yok. Sağ üstteki \"Yeni Talep\" ile ilk talebi oluşturabilirsiniz."
                      : "Henüz sipariş yok."
                    : "Bu durumda sipariş yok."}
                </td>
              </tr>
            )}
            {visible.map((o) => {
              const isOwner = o.requested_by === currentUserId;
              return (
                <tr key={o.id} className="align-top hover:bg-zinc-50/60">
                  <td className="whitespace-nowrap px-3 py-2 text-zinc-600">{formatDate(o.created_at)}</td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-medium">{o.item_name}</span>
                      {o.item_url && (
                        <a href={o.item_url} target="_blank" rel="noopener noreferrer" title="Ürün bağlantısı" className="text-zinc-400 hover:text-zinc-700">
                          <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </a>
                      )}
                    </div>
                    {o.status === "rejected" && o.reject_reason && (
                      <div className="mt-0.5 text-xs text-red-700">Gerekçe: {o.reject_reason}</div>
                    )}
                  </td>
                  <td className="px-3 py-2 text-zinc-600">{TEAM_LABELS[o.team]}</td>
                  <td className="px-3 py-2 text-zinc-600">{isOwner ? "Siz" : (names[o.requested_by] ?? "—")}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{o.quantity}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{formatTRY(o.total_price_cents)}</td>
                  <td className="px-3 py-2">
                    <span className={`inline-block rounded border px-1.5 py-0.5 text-xs ${STATUS_STYLES[o.status]}`}>
                      {ORDER_STATUS_LABELS[o.status]}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-1">
                      {o.status === "pending" && isOwner && (
                        <>
                          <button type="button" className={iconBtn} onClick={() => open({ kind: "edit", order: o })}>
                            <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} /> Düzenle
                          </button>
                          <button type="button" className={iconBtn} onClick={() => open({ kind: "cancel", order: o })}>
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} /> İptal
                          </button>
                        </>
                      )}
                      {o.status === "pending" && isApprover && !isOwner && (
                        <button type="button" className={iconBtn} onClick={() => open({ kind: "approve", order: o })}>
                          <Check className="h-3.5 w-3.5" strokeWidth={1.75} /> Onayla
                        </button>
                      )}
                      {o.status === "approved" && isApprover && (
                        <button type="button" className={iconBtn} onClick={() => open({ kind: "ordered", order: o })}>
                          <ShoppingCart className="h-3.5 w-3.5" strokeWidth={1.75} /> Satın Alındı
                        </button>
                      )}
                      {(o.status === "pending" || o.status === "approved") && isApprover && (
                        <button type="button" className={iconBtn} onClick={() => open({ kind: "reject", order: o })}>
                          <X className="h-3.5 w-3.5" strokeWidth={1.75} /> Reddet
                        </button>
                      )}
                      {o.status === "ordered" && (isApprover || isOwner) && (
                        <button
                          type="button"
                          className={iconBtn}
                          disabled={pending}
                          onClick={() => run(() => markDelivered(o.id))}
                        >
                          <PackageCheck className="h-3.5 w-3.5" strokeWidth={1.75} /> Teslim Alındı
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {dialog?.kind === "create" && (
        <Modal title="Yeni Sipariş Talebi" onClose={close}>
          <OrderForm chooseTeam={role === "executive"} onDone={close} />
        </Modal>
      )}

      {dialog?.kind === "ai" && <AiOrderDialog chooseTeam={role === "executive"} onClose={close} />}

      {dialog?.kind === "edit" && (
        <Modal title="Talebi Düzenle" onClose={close}>
          <OrderForm order={dialog.order} chooseTeam={false} onDone={close} />
        </Modal>
      )}

      {(dialog?.kind === "approve" || dialog?.kind === "ordered") && (
        <InvoiceDialog
          order={dialog.order}
          mode={dialog.kind}
          // 4-Göz: siparişi açan kişi tutarı revize edemez (trigger da engeller).
          canEditPrice={dialog.order.requested_by !== currentUserId}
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

      {dialog?.kind === "cancel" && (
        <Modal title="Talebi İptal Et" onClose={close}>
          <p className="text-sm text-zinc-700">
            <span className="font-medium">{dialog.order.item_name}</span> talebi kalıcı olarak silinecek. Bu işlem geri alınamaz.
          </p>
          {error && <p role="alert" className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={close} className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-50">
              Vazgeç
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => cancelOrder(dialog.order.id))}
              className="rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
            >
              Talebi Sil
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}

function InvoiceDialog({
  order,
  mode,
  canEditPrice,
  error,
  pending,
  onClose,
  onSubmit,
}: {
  order: Order;
  mode: "approve" | "ordered";
  canEditPrice: boolean;
  error: string | null;
  pending: boolean;
  onClose: () => void;
  onSubmit: (invoiceTotal: string) => void;
}) {
  const [invoice, setInvoice] = useState("");
  const title = mode === "approve" ? "Siparişi Onayla" : "Satın Alındı Olarak İşaretle";

  return (
    <Modal title={title} onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(canEditPrice ? invoice : "");
        }}
      >
        <dl className="grid grid-cols-2 gap-y-1 text-sm">
          <dt className="text-zinc-500">Ürün</dt>
          <dd className="font-medium">{order.item_name}</dd>
          <dt className="text-zinc-500">Adet</dt>
          <dd>{order.quantity}</dd>
          <dt className="text-zinc-500">Mevcut tutar</dt>
          <dd className="tabular-nums">{formatTRY(order.total_price_cents)}</dd>
        </dl>

        {canEditPrice ? (
          <label className="block space-y-1">
            <span className="text-xs font-medium text-zinc-700">Gerçek fatura tutarı (opsiyonel, TL)</span>
            <input
              inputMode="decimal"
              placeholder="Boş bırakılırsa mevcut tutar korunur"
              value={invoice}
              onChange={(e) => setInvoice(e.target.value)}
              className={inputClass}
            />
            <span className="block text-xs text-zinc-500">Kargo, KDV veya iskonto farkı varsa toplam tutarı yazın.</span>
          </label>
        ) : (
          <p className="text-xs text-zinc-500">Kendi açtığınız siparişin tutarını değiştiremezsiniz.</p>
        )}

        {error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-50">
            Vazgeç
          </button>
          <button
            type="submit"
            disabled={pending}
            className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            {mode === "approve" ? "Onayla" : "Satın Alındı"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function RejectDialog({
  order,
  error,
  pending,
  onClose,
  onSubmit,
}: {
  order: Order;
  error: string | null;
  pending: boolean;
  onClose: () => void;
  onSubmit: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");

  return (
    <Modal title="Siparişi Reddet" onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(reason);
        }}
      >
        <p className="text-sm text-zinc-700">
          <span className="font-medium">{order.item_name}</span> siparişi reddedilecek.
        </p>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-zinc-700">Ret gerekçesi (en az 5 karakter)</span>
          <textarea
            required
            minLength={5}
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className={inputClass}
          />
        </label>
        {error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-50">
            Vazgeç
          </button>
          <button
            type="submit"
            disabled={pending || reason.trim().length < 5}
            className="rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
          >
            Reddet
          </button>
        </div>
      </form>
    </Modal>
  );
}
