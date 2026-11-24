"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { Check, ExternalLink, FileText, PackageCheck, Pencil, Plus, Search, ShoppingCart, Trash2, X } from "lucide-react";
import {
  createColumnHelper,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type Column,
  type ColumnFiltersState,
  type SortingState,
} from "@tanstack/react-table";
import {
  approveOrder,
  cancelOrder,
  markDelivered,
  markOrdered,
  rejectOrder,
  type ActionResult,
} from "@/app/actions/orderActions";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormError, FormField } from "@/components/ui/form-field";
import { DataTable, SortableHeader } from "@/components/ui/data-table";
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

/** Arama kutusunun taradığı sütunlar. */
const SEARCHABLE = new Set(["item_name", "team", "requester"]);
const canGlobalFilter = (column: Column<Order>) => SEARCHABLE.has(column.id);
const getRowId = (o: Order) => o.id;
const DEFAULT_SORT: SortingState = [{ id: "created_at", desc: true }];

const helper = createColumnHelper<Order>();

export function OrdersTable({ orders, names, currentUserId, role }: OrdersTableProps) {
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [sorting, setSorting] = useState<SortingState>(DEFAULT_SORT);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [globalFilter, setGlobalFilter] = useState("");

  const isApprover = canApproveOrders(role);
  const isCreator = canCreateOrder(role);

  const close = useCallback(() => {
    setDialog(null);
    setError(null);
  }, []);
  const open = useCallback((d: Dialog) => {
    setError(null);
    setDialog(d);
  }, []);
  const run = useCallback((task: () => Promise<ActionResult>) => {
    setError(null);
    startTransition(async () => {
      const result = await task();
      if (result.ok) setDialog(null);
      else setError(result.error ?? "İşlem tamamlanamadı.");
    });
  }, []);

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: orders.length, pending: 0, approved: 0, ordered: 0, delivered: 0, rejected: 0 };
    for (const o of orders) c[o.status] += 1;
    return c;
  }, [orders]);

  const columns = useMemo(
    () =>
      [
        helper.accessor("created_at", {
          header: ({ column }) => <SortableHeader column={column}>Tarih</SortableHeader>,
          cell: ({ getValue }) => <span className="text-muted-foreground">{formatDate(getValue())}</span>,
          sortingFn:"basic",
        }),
        helper.accessor("item_name", {
          header: ({ column }) => <SortableHeader column={column}>Ürün</SortableHeader>,
          sortingFn:"text",
          meta: { className: "whitespace-normal" },
          cell: ({ row }) => {
            const o = row.original;
            return (
              <>
                <div className="flex items-center gap-1.5">
                  <span className="font-medium">{o.item_name}</span>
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
                {o.status === "rejected" && o.reject_reason && (
                  <div className="mt-0.5 text-xs text-red-700">Gerekçe: {o.reject_reason}</div>
                )}
              </>
            );
          },
        }),
        helper.accessor((o) => TEAM_LABELS[o.team], {
          id: "team",
          header: ({ column }) => <SortableHeader column={column}>Departman</SortableHeader>,
          cell: ({ getValue }) => <span className="text-muted-foreground">{getValue()}</span>,
          sortingFn:"text",
        }),
        helper.accessor((o) => (o.requested_by === currentUserId ? "Siz" : (names[o.requested_by] ?? "—")), {
          id: "requester",
          header: ({ column }) => <SortableHeader column={column}>Talep Eden</SortableHeader>,
          cell: ({ getValue }) => <span className="text-muted-foreground">{getValue()}</span>,
          sortingFn:"text",
        }),
        helper.accessor("quantity", {
          header: ({ column }) => <SortableHeader column={column}>Adet</SortableHeader>,
          cell: ({ getValue }) => getValue(),
          sortingFn:"basic",
          meta: { className: "text-right tabular-nums" },
        }),
        helper.accessor("total_price_cents", {
          header: ({ column }) => <SortableHeader column={column}>Tutar</SortableHeader>,
          cell: ({ getValue }) => formatTRY(getValue()),
          sortingFn:"basic",
          meta: { className: "text-right tabular-nums" },
        }),
        helper.accessor("status", {
          header: "Durum",
          enableSorting: false,
          filterFn: "equalsString",
          cell: ({ getValue }) => {
            const s = getValue();
            return (
              <Badge variant="outline" className={STATUS_STYLES[s]}>
                {ORDER_STATUS_LABELS[s]}
              </Badge>
            );
          },
        }),
        helper.display({
          id: "actions",
          header: "İşlemler",
          meta: { className: "text-right" },
          cell: ({ row }) => {
            const o = row.original;
            const isOwner = o.requested_by === currentUserId;
            return (
              <div className="flex justify-end gap-1">
                {o.status === "pending" && isOwner && (
                  <>
                    <Button variant="outline" size="xs" onClick={() => open({ kind: "edit", order: o })}>
                      <Pencil strokeWidth={1.75} /> Düzenle
                    </Button>
                    <Button variant="outline" size="xs" onClick={() => open({ kind: "cancel", order: o })}>
                      <Trash2 strokeWidth={1.75} /> İptal
                    </Button>
                  </>
                )}
                {o.status === "pending" && isApprover && (
                  <Button variant="outline" size="xs" onClick={() => open({ kind: "approve", order: o })}>
                    <Check strokeWidth={1.75} /> Onayla
                  </Button>
                )}
                {o.status === "approved" && isApprover && (
                  <Button variant="outline" size="xs" onClick={() => open({ kind: "ordered", order: o })}>
                    <ShoppingCart strokeWidth={1.75} /> Satın Alındı
                  </Button>
                )}
                {/* Kendi talebini geri çekmek için "İptal" yeterli; kendi siparişinde Reddet gösterilmez. */}
                {(o.status === "pending" || o.status === "approved") && isApprover && !isOwner && (
                  <Button variant="outline" size="xs" onClick={() => open({ kind: "reject", order: o })}>
                    <X strokeWidth={1.75} /> Reddet
                  </Button>
                )}
                {o.status === "ordered" && (isApprover || isOwner) && (
                  <Button variant="outline" size="xs" disabled={pending} onClick={() => run(() => markDelivered(o.id))}>
                    <PackageCheck strokeWidth={1.75} /> Teslim Alındı
                  </Button>
                )}
              </div>
            );
          },
        }),
      ],
    [names, currentUserId, isApprover, pending, open, run],
  );

  const table = useReactTable({
    columns,
    data: orders,
    getRowId,
    state: { sorting, columnFilters, globalFilter },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onGlobalFilterChange: setGlobalFilter,
    globalFilterFn: "includesString",
    getColumnCanGlobalFilter: canGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  const filter = (columnFilters.find((f) => f.id === "status")?.value as OrderStatus | undefined) ?? "all";
  const setStatusFilter = (f: Filter) => setColumnFilters(f === "all" ? [] : [{ id: "status", value: f }]);

  const emptyMessage =
    orders.length === 0
      ? isCreator
        ? "Henüz sipariş yok. Sağ üstteki \"Yeni Talep\" ile ilk talebi oluşturabilirsiniz."
        : "Henüz sipariş yok."
      : globalFilter
        ? "Aramayla eşleşen sipariş yok."
        : "Bu durumda sipariş yok.";

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">Siparişler</h1>
          <p className="text-sm text-muted-foreground">{orders.length} kayıt</p>
        </div>
        {isCreator && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => open({ kind: "ai" })}>
              <FileText strokeWidth={1.75} />
              Metinden Talep
            </Button>
            <Button onClick={() => open({ kind: "create" })}>
              <Plus strokeWidth={1.75} />
              Yeni Talep
            </Button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3 border-b">
        <div className="flex flex-wrap gap-1">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setStatusFilter(f)}
              aria-pressed={filter === f}
              className={`-mb-px border-b-2 px-3 py-1.5 text-sm ${
                filter === f ? "border-zinc-900 font-medium text-zinc-900" : "border-transparent text-zinc-500 hover:text-zinc-800"
              }`}
            >
              {f === "all" ? "Tümü" : ORDER_STATUS_LABELS[f]}
              <span className="ml-1.5 text-xs text-zinc-400">{counts[f]}</span>
            </button>
          ))}
        </div>
        <div className="relative mb-2 w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.75} />
          <Input
            type="search"
            value={globalFilter}
            onChange={(e) => setGlobalFilter(e.target.value)}
            placeholder="Ürün, departman veya kişi ara"
            aria-label="Siparişlerde ara"
            className="pl-8"
          />
        </div>
      </div>

      {error && !dialog && <FormError message={error} />}

      <DataTable table={table} emptyMessage={emptyMessage} />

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
          <p className="text-sm">
            <span className="font-medium">{dialog.order.item_name}</span> talebi kalıcı olarak silinecek. Bu işlem geri alınamaz.
          </p>
          <FormError message={error ?? undefined} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={close}>
              Vazgeç
            </Button>
            <Button variant="destructive" disabled={pending} onClick={() => run(() => cancelOrder(dialog.order.id))}>
              Talebi Sil
            </Button>
          </div>
        </Modal>
      )}
    </section>
  );
}

function InvoiceDialog({
  order,
  mode,
  error,
  pending,
  onClose,
  onSubmit,
}: {
  order: Order;
  mode: "approve" | "ordered";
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
          onSubmit(invoice);
        }}
      >
        <dl className="grid grid-cols-2 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Ürün</dt>
          <dd className="font-medium">{order.item_name}</dd>
          <dt className="text-muted-foreground">Adet</dt>
          <dd>{order.quantity}</dd>
          <dt className="text-muted-foreground">Mevcut tutar</dt>
          <dd className="tabular-nums">{formatTRY(order.total_price_cents)}</dd>
        </dl>

        <FormField label="Gerçek fatura tutarı (opsiyonel, TL)" htmlFor="invoice-total">
          <Input
            id="invoice-total"
            inputMode="decimal"
            placeholder="Boş bırakılırsa mevcut tutar korunur"
            value={invoice}
            onChange={(e) => setInvoice(e.target.value)}
          />
          <span className="block text-xs text-muted-foreground">Kargo, KDV veya iskonto farkı varsa toplam tutarı yazın.</span>
        </FormField>

        <FormError message={error ?? undefined} />

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={onClose}>
            Vazgeç
          </Button>
          <Button type="submit" disabled={pending}>
            {mode === "approve" ? "Onayla" : "Satın Alındı"}
          </Button>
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
        <p className="text-sm">
          <span className="font-medium">{order.item_name}</span> siparişi reddedilecek.
        </p>
        <FormField label="Ret gerekçesi (en az 5 karakter)" htmlFor="reject-reason">
          <Textarea id="reject-reason" required minLength={5} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
        </FormField>
        <FormError message={error ?? undefined} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Vazgeç
          </Button>
          <Button type="submit" variant="destructive" disabled={pending || reason.trim().length < 5}>
            Reddet
          </Button>
        </div>
      </form>
    </Modal>
  );
}
