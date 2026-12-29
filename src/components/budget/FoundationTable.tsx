"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { ListPlus, Plus } from "lucide-react";
import { getCoreRowModel, getPaginationRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import { deleteFoundationEntry, setFoundationStatus } from "@/app/actions/budgetActions";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { ExcelExportButton } from "@/components/ui/ExcelExportButton";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { EmptyState, Notice, Stat, StatRow } from "@/components/ui/page";
import {
  FOUNDATION_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  formatDay,
  foundationTotals,
  ordersNotInFoundation,
  sortFoundation,
} from "@/lib/budget";
import { formatTRY, todayIso } from "@/lib/money";
import type { FoundationEntry, FoundationStatus, Order } from "@/lib/supabase/database.types";
import { BudgetHeader } from "./BudgetHeader";
import type { OrderOption } from "./dialogs";
import { excelDay } from "./excel";
import { ConfirmDialog, FoundationDialog, OrderPickDialog } from "./lazy";
import { RowActions } from "./RowActions";

type Row = FoundationEntry & { seq: number };
type Editing = { entry: FoundationEntry | null; prefill?: OrderOption };

/** orders: yalnızca satın alınmış siparişler */
export function FoundationTable({ entries, orders }: { entries: FoundationEntry[]; orders: Order[] }) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const [picking, setPicking] = useState(false);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const closeEdit = useCallback(() => setEditing(null), []);
  const closeDelete = useCallback(() => setDeleting(null), []);

  const data = useMemo(() => sortFoundation(entries), [entries]);
  const totals = foundationTotals(entries);
  const titles = useMemo(() => new Map(orders.map((o) => [o.id, o.item_name])), [orders]);

  const columns = useMemo<ColumnDef<Row>[]>(
    () => [
      { id: "seq", header: "Sıra no", meta: { className: "tabular-nums" }, cell: ({ row }) => row.original.seq },
      { id: "date", header: "Tarih", meta: { className: "tabular-nums" }, cell: ({ row }) => formatDay(row.original.entry_date) },
      { id: "doc", header: "Belge no", cell: ({ row }) => row.original.document_no || "—" },
      { id: "supplier", header: "Firma", meta: { className: "whitespace-normal min-w-36" }, cell: ({ row }) => row.original.supplier },
      {
        id: "description",
        header: "Açıklama",
        meta: { className: "whitespace-normal min-w-48" },
        cell: ({ row }) => row.original.description || "—",
      },
      { id: "amount", header: "Tutar", meta: { className: "text-right tabular-nums" }, cell: ({ row }) => formatTRY(row.original.amount_cents) },
      { id: "method", header: "Ödeme şekli", cell: ({ row }) => PAYMENT_METHOD_LABELS[row.original.payment_method] },
      {
        id: "status",
        header: "Durum",
        cell: ({ row: { original: e } }) => (
          <NativeSelect
            size="sm"
            className="min-w-34"
            aria-label={`${e.seq}. satırın durumu`}
            value={e.status}
            disabled={pending}
            onChange={(ev) => {
              const status = ev.target.value as FoundationStatus;
              start(async () => setError((await setFoundationStatus(e.id, status)).error));
            }}
          >
            {Object.entries(FOUNDATION_STATUS_LABELS).map(([value, label]) => (
              <NativeSelectOption key={value} value={value}>
                {label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        ),
      },
      {
        id: "order",
        header: "İlgili sipariş",
        meta: { className: "whitespace-normal min-w-40" },
        cell: ({ row: { original: e } }) =>
          e.order_id ? (
            <Link href={`/orders/${e.order_id}`} className="text-primary hover:underline">
              {titles.get(e.order_id) ?? "Siparişi aç"}
            </Link>
          ) : (
            "—"
          ),
      },
      {
        id: "actions",
        header: () => <span className="sr-only">İşlemler</span>,
        meta: { className: "text-right" },
        cell: ({ row: { original: e } }) => (
          <RowActions name={`${e.seq}. satır, ${e.supplier}`} onEdit={() => setEditing({ entry: e })} onDelete={() => setDeleting(e)} />
        ),
      },
    ],
    [pending, titles],
  );

  const table = useReactTable({
    data,
    columns,
    getRowId: (r) => r.id,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 25 } },
    // Durum değişince sayfa başa dönmesin.
    autoResetPageIndex: false,
  });

  // Sütun sırası vakıf şablonudur; değiştirmeyin.
  const sheets = () => [
    {
      name: "Vakıf tablosu",
      columns: [
        { header: "Sıra no", kind: "int" as const, width: 8 },
        { header: "Tarih", kind: "date" as const, width: 12 },
        { header: "Belge no", kind: "text" as const, width: 16 },
        { header: "Firma", kind: "text" as const, width: 26 },
        { header: "Açıklama", kind: "text" as const, width: 40 },
        { header: "Tutar", kind: "money" as const, width: 16 },
        { header: "Ödeme şekli", kind: "text" as const, width: 14 },
        { header: "Durum", kind: "text" as const, width: 14 },
        { header: "İlgili sipariş", kind: "text" as const, width: 32 },
      ],
      rows: data.map((e) => [
        e.seq,
        excelDay(e.entry_date),
        e.document_no,
        e.supplier,
        e.description,
        e.amount_cents,
        PAYMENT_METHOD_LABELS[e.payment_method],
        FOUNDATION_STATUS_LABELS[e.status],
        e.order_id ? (titles.get(e.order_id) ?? null) : null,
      ]),
      totalRow: true,
    },
  ];

  // Silme sonrası boş kalan sayfada takılmamak için.
  const { pageIndex, pageSize } = table.getState().pagination;
  useEffect(() => {
    if (pageIndex > 0 && pageIndex * pageSize >= data.length) table.setPageIndex(Math.max(0, Math.ceil(data.length / pageSize) - 1));
  }, [table, pageIndex, pageSize, data.length]);

  return (
    <>
      <BudgetHeader
        active="/budget/foundation"
        description="Vakfa gönderilen ödeme talepleri."
        actions={
          <>
            <ExcelExportButton fileName={`vakif-tablosu-${todayIso()}`} sheets={sheets} />
            <Button type="button" variant="outline" onClick={() => setPicking(true)}>
              <ListPlus strokeWidth={1.75} />
              Siparişten ekle
            </Button>
            <Button type="button" onClick={() => setEditing({ entry: null })}>
              <Plus strokeWidth={1.75} />
              Satır ekle
            </Button>
          </>
        }
      />
      <StatRow>
        {(Object.keys(FOUNDATION_STATUS_LABELS) as FoundationStatus[]).map((s) => (
          <Stat key={s} label={FOUNDATION_STATUS_LABELS[s]} value={formatTRY(totals.byStatus[s].cents)} hint={`${totals.byStatus[s].count} satır`} />
        ))}
        <Stat label="Toplam" value={formatTRY(totals.cents)} hint={`${totals.count} satır`} />
      </StatRow>
      {error && (
        <div className="mb-3">
          <Notice tone="bad">{error}</Notice>
        </div>
      )}
      <DataTable
        table={table}
        emptyMessage={<EmptyState title="Tablo boş" description="“Satır ekle” ile elle girin ya da satın alınmış bir siparişten doldurun." />}
      />

      {picking && (
        <OrderPickDialog
          orders={ordersNotInFoundation(orders, entries)}
          onClose={() => setPicking(false)}
          onPick={(order) => {
            setPicking(false);
            setEditing({ entry: null, prefill: order });
          }}
        />
      )}
      {editing && <FoundationDialog entry={editing.entry} prefill={editing.prefill} orders={orders} onClose={closeEdit} />}
      {deleting && (
        <ConfirmDialog
          title="Satırı sil"
          message={`“${deleting.supplier}” firmasına ait ${formatTRY(deleting.amount_cents)} tutarındaki satır kalıcı olarak silinecek.`}
          confirmLabel="Satırı sil"
          action={() => deleteFoundationEntry(deleting.id)}
          onClose={closeDelete}
        />
      )}
    </>
  );
}
