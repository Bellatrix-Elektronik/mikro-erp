"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { Check, ExternalLink, FileText, History, Library, PackageCheck, Pencil, Plus, Search, ShoppingCart, Trash2, X } from "lucide-react";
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
import { NeededBy, PriorityBadge } from "@/components/orders/OrderMeta";
import { OrderActivityDialog } from "@/components/orders/OrderActivityDialog";
import { ExcelExportButton } from "@/components/ui/ExcelExportButton";
import { todayStamp, type ExcelColumn, type ExcelSheetSpec } from "@/lib/excelExport";
import { formatDate, formatTRY } from "@/lib/money";
import { ORDER_PRIORITY_LABELS, ORDER_STATUS_LABELS, TEAM_LABELS, canApproveOrders, canCreateOrder } from "@/lib/roles";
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
  | { kind: "cancel"; order: Order }
  | { kind: "activity"; order: Order };

const FILTERS: Filter[] = ["all", "pending", "approved", "ordered", "delivered", "rejected"];

// Durum renkleri Astro UXDS'in sıcaklık ölçeğini izler: bekleyen "dikkat" (sarı), ilerleyen "hazır" (mavi tonları),
// tamamlanan "normal" (yeşil), reddedilen "kritik" (kırmızı). Renk her zaman etiketle birlikte gösterilir.
const STATUS_STYLES: Record<OrderStatus, string> = {
  pending: "border-yellow-300/40 bg-yellow-300/10 text-yellow-200",
  approved: "border-cyan-300/40 bg-cyan-300/10 text-cyan-200",
  ordered: "border-indigo-300/40 bg-indigo-300/10 text-indigo-200",
  delivered: "border-emerald-300/40 bg-emerald-300/10 text-emerald-200",
  rejected: "border-red-400/40 bg-red-400/10 text-red-300",
};

/** Siparişin akıştaki adımı: talep → onay → satın alma → teslim. Reddedilen 0 döner. */
const STAGE: Record<OrderStatus, number> = { pending: 1, approved: 2, ordered: 3, delivered: 4, rejected: 0 };
const STAGE_LABELS = ["Talep", "Onay", "Satın alma", "Teslim"];

function StageTrack({ status }: { status: OrderStatus }) {
  const stage = STAGE[status];
  if (stage === 0) return null;
  return (
    <div
      className="mt-1.5 flex gap-[3px]"
      role="img"
      aria-label={`Adım ${stage}/4: ${STAGE_LABELS[stage - 1]}`}
      title={STAGE_LABELS.map((l, i) => `${i < stage ? "✓" : "·"} ${l}`).join("  ")}
    >
      {STAGE_LABELS.map((l, i) => (
        <span key={l} className={`h-[3px] w-4 rounded-full ${i < stage ? "bg-signal" : "bg-border"}`} />
      ))}
    </div>
  );
}

/** Arama kutusunun taradığı sütunlar. */
const SEARCHABLE = new Set(["item_name", "team", "requester", "approver"]);
const canGlobalFilter = (column: Column<Order>) => SEARCHABLE.has(column.id);
const getRowId = (o: Order) => o.id;
const DEFAULT_SORT: SortingState = [{ id: "created_at", desc: true }];

const helper = createColumnHelper<Order>();

const ORDER_EXPORT_COLUMNS: ExcelColumn[] = [
  { header: "Tarih", kind: "date", width: 12 },
  { header: "Ürün", kind: "text", width: 36 },
  { header: "Departman", kind: "text", width: 12 },
  { header: "Talep Eden", kind: "text", width: 22 },
  { header: "Onaylayan", kind: "text", width: 22 },
  { header: "Onay Tarihi", kind: "date", width: 12 },
  { header: "Durum", kind: "text", width: 14 },
  { header: "Öncelik", kind: "text", width: 10 },
  { header: "İhtiyaç Tarihi", kind: "date", width: 12 },
  { header: "Adet", kind: "int", width: 8 },
  { header: "Tutar", kind: "money", width: 16 },
  { header: "Talep Gerekçesi", kind: "text", width: 36 },
  { header: "Ret Gerekçesi", kind: "text", width: 30 },
  { header: "Bağlantı", kind: "text", width: 40 },
];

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
                  {o.part_id && (
                    <Library className="h-3.5 w-3.5 text-muted-foreground" strokeWidth={1.75} aria-label="Katalog parçası">
                      <title>Katalogdan açıldı</title>
                    </Library>
                  )}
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
                <NeededBy order={o} />
                {o.justification && (
                  <div className="mt-0.5 line-clamp-2 max-w-md text-xs text-muted-foreground" title={o.justification}>
                    {o.justification}
                  </div>
                )}
                {o.status === "rejected" && o.reject_reason && (
                  <div className="mt-0.5 text-xs text-red-300">Ret gerekçesi: {o.reject_reason}</div>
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
        helper.accessor(
          (o) => {
            // Onaylayan yalnızca onaylanmış hattaki siparişlerde anlamlıdır (onaylandı → satın alındı → teslim).
            if (!o.approved_by || o.status === "pending" || o.status === "rejected") return "";
            return o.approved_by === currentUserId ? "Siz" : (names[o.approved_by] ?? "—");
          },
          {
            id: "approver",
            header: ({ column }) => <SortableHeader column={column}>Onaylayan</SortableHeader>,
            cell: ({ getValue, row }) => {
              const name = getValue();
              if (!name) return <span className="text-muted-foreground/60">—</span>;
              return (
                <div className="leading-tight">
                  <div>{name}</div>
                  <div className="text-xs text-muted-foreground">{formatDate(row.original.finance_approved_at)}</div>
                </div>
              );
            },
            sortingFn: "text",
          }
        ),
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
              <div className="inline-flex flex-col">
                <Badge variant="outline" className={STATUS_STYLES[s]}>
                  {ORDER_STATUS_LABELS[s]}
                </Badge>
                <StageTrack status={s} />
              </div>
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
                <Button
                  variant="ghost"
                  size="xs"
                  title="Geçmiş ve yorumlar"
                  aria-label={`${o.item_name}: geçmiş ve yorumlar`}
                  onClick={() => open({ kind: "activity", order: o })}
                >
                  <History strokeWidth={1.75} />
                </Button>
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

  // Ekranda görünen (filtrelenmiş ve sıralanmış) satırlar aktarılır; "Siz" yerine gerçek ad yazılır.
  const exportSheets = (): ExcelSheetSpec[] => [
    {
      name: "Siparişler",
      columns: ORDER_EXPORT_COLUMNS,
      rows: table.getRowModel().rows.map(({ original: o }) => {
        const approved = o.approved_by && o.status !== "pending" && o.status !== "rejected";
        return [
          o.created_at,
          o.item_name,
          TEAM_LABELS[o.team],
          names[o.requested_by] ?? "—",
          approved ? (names[o.approved_by!] ?? "—") : null,
          approved ? o.finance_approved_at : null,
          ORDER_STATUS_LABELS[o.status],
          ORDER_PRIORITY_LABELS[o.priority],
          o.needed_by,
          o.quantity,
          o.total_price_cents,
          o.justification,
          o.reject_reason,
          o.item_url,
        ];
      }),
      totalRow: true,
    },
  ];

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
        <div className="flex items-start gap-2">
          <ExcelExportButton fileName={`siparisler-${todayStamp()}`} sheets={exportSheets} />
          {isCreator && (
            <>
              <Button variant="outline" onClick={() => open({ kind: "ai" })}>
                <FileText strokeWidth={1.75} />
                Metinden Talep
              </Button>
              <Button onClick={() => open({ kind: "create" })}>
                <Plus strokeWidth={1.75} />
                Yeni Talep
              </Button>
            </>
          )}
        </div>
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
                filter === f ? "border-signal font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              {f === "all" ? "Tümü" : ORDER_STATUS_LABELS[f]}
              <span className="ml-1.5 text-xs text-muted-foreground/70">{counts[f]}</span>
            </button>
          ))}
        </div>
        <div className="relative mb-2 w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.75} />
          <Input
            type="search"
            name="q"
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

      {dialog?.kind === "activity" && <OrderActivityDialog order={dialog.order} onClose={close} />}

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

/** Onay ve satın alma penceresi; Beni Bekleyenler sayfası da kullanır. */
export function InvoiceDialog({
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
          <dt className="text-muted-foreground">Öncelik</dt>
          <dd>{ORDER_PRIORITY_LABELS[order.priority]}</dd>
          {order.needed_by && (
            <>
              <dt className="text-muted-foreground">İhtiyaç tarihi</dt>
              <dd>
                <NeededBy order={order} showLabel={false} />
              </dd>
            </>
          )}
        </dl>
        {order.justification && (
          <div className="rounded-md bg-muted px-3 py-2 text-sm">
            <div className="text-xs text-muted-foreground">Talep gerekçesi</div>
            <p className="whitespace-pre-line">{order.justification}</p>
          </div>
        )}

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

/** Gerekçeli ret penceresi; Beni Bekleyenler sayfası da kullanır. */
export function RejectDialog({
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
