"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import {
  createColumnHelper,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type FilterFn,
  type SortingState,
} from "@tanstack/react-table";
import { OrderActions } from "@/components/orders/OrderActions";
import { DocStageBadge, NeededBy, OrderAmount, PriorityBadge, StatusBadge } from "@/components/orders/OrderMeta";
import { ExcelExportButton } from "@/components/ui/ExcelExportButton";
import { Button } from "@/components/ui/button";
import { DataTable, SortableHeader } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Notice, PageHeader } from "@/components/ui/page";
import type { FinanceMember } from "@/lib/data";
import { todayStamp, type ExcelColumn, type ExcelSheetSpec } from "@/lib/excelExport";
import { formatDate, formatTRY } from "@/lib/money";
import type { Viewer } from "@/lib/orderPermissions";
import {
  DOC_STAGE_MISSING,
  ORDER_PRIORITY_LABELS,
  ORDER_STATUS_LABELS,
  TEAM_LABELS,
  canCreateOrder,
  isFinanceRole,
} from "@/lib/roles";
import type { Order, OrderStatus } from "@/lib/supabase/database.types";

const lower = (s: string) => s.toLocaleLowerCase("tr-TR");
const STATUSES = Object.keys(ORDER_STATUS_LABELS) as OrderStatus[];
const DEFAULT_SORT: SortingState = [{ id: "created_at", desc: true }];
const getRowId = (o: Order) => o.id;
const helper = createColumnHelper<Order>();

const EXPORT_COLUMNS: ExcelColumn[] = [
  { header: "Tarih", kind: "date", width: 12 },
  { header: "Sipariş", kind: "text", width: 36 },
  { header: "Kalem", kind: "int", width: 8 },
  { header: "Ekip", kind: "text", width: 12 },
  { header: "Talep eden", kind: "text", width: 22 },
  { header: "Sorumlu", kind: "text", width: 22 },
  { header: "Durum", kind: "text", width: 16 },
  { header: "Belge durumu", kind: "text", width: 28 },
  { header: "Öncelik", kind: "text", width: 10 },
  { header: "İhtiyaç tarihi", kind: "date", width: 12 },
  { header: "Tutar", kind: "money", width: 16 },
  { header: "Fiyatsız kalem", kind: "int", width: 14 },
  // Metin sütunu: toplam satırına girmez.
  { header: "Reddedilen veya iptal tutarı", kind: "text", width: 26 },
  { header: "Gerekçe", kind: "text", width: 36 },
  { header: "Ret gerekçesi", kind: "text", width: 30 },
];

export function OrdersTable({
  orders,
  names,
  viewer,
  financeMembers,
}: {
  orders: Order[];
  names: Record<string, string>;
  viewer: Viewer;
  financeMembers: FinanceMember[];
}) {
  const [sorting, setSorting] = useState<SortingState>(DEFAULT_SORT);
  const [status, setStatus] = useState<OrderStatus | "all">("all");
  const [search, setSearch] = useState("");
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 25 });

  const canCreate = canCreateOrder(viewer.role, viewer.team);
  const person = (id: string | null) => (id ? (names[id] ?? "—") : "—");
  const shown = (id: string | null) => (id === viewer.id ? "Siz" : person(id));
  const assignee = (o: Order) => (o.assigned_to ? shown(o.assigned_to) : o.status === "approved" ? "Atanmadı" : "—");

  const columns = useMemo(
    () => [
      helper.accessor("item_name", {
        id: "title",
        header: ({ column }) => <SortableHeader column={column}>Sipariş</SortableHeader>,
        sortingFn: (a, b) => a.original.item_name.localeCompare(b.original.item_name, "tr"),
        meta: { className: "min-w-56 whitespace-normal" },
        cell: ({ row: { original: o } }) => (
          <>
            <Link href={`/orders/${o.id}`} className="font-medium break-words hover:text-primary hover:underline">
              {o.item_name}
            </Link>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <span>{o.item_count} kalem</span>
              <PriorityBadge priority={o.priority} />
              <NeededBy order={o} />
            </div>
          </>
        ),
      }),
      helper.accessor((o) => TEAM_LABELS[o.team], {
        id: "team",
        header: ({ column }) => <SortableHeader column={column}>Ekip</SortableHeader>,
      }),
      helper.accessor((o) => shown(o.requested_by), {
        id: "requester",
        header: ({ column }) => <SortableHeader column={column}>Talep eden</SortableHeader>,
      }),
      helper.accessor((o) => assignee(o), {
        id: "assignee",
        header: ({ column }) => <SortableHeader column={column}>Sorumlu</SortableHeader>,
      }),
      helper.accessor((o) => o.total_price_cents ?? -1, {
        id: "total",
        header: ({ column }) => <SortableHeader column={column}>Tutar</SortableHeader>,
        sortingFn: "basic",
        meta: { className: "text-right" },
        cell: ({ row }) => <OrderAmount order={row.original} />,
      }),
      helper.accessor("status", {
        header: "Durum",
        enableSorting: false,
        cell: ({ row: { original: o } }) => (
          <div className="flex flex-col items-start gap-1">
            <StatusBadge status={o.status} />
            <DocStageBadge order={o} />
          </div>
        ),
      }),
      helper.accessor("created_at", {
        header: ({ column }) => <SortableHeader column={column}>Tarih</SortableHeader>,
        sortingFn: "basic",
        cell: ({ getValue }) => <span className="text-muted-foreground tabular-nums">{formatDate(getValue())}</span>,
      }),
      helper.display({
        id: "actions",
        header: () => <span className="sr-only">İşlemler</span>,
        meta: { className: "text-right" },
        cell: ({ row }) => <OrderActions order={row.original} viewer={viewer} financeMembers={financeMembers} layout="row" />,
      }),
    ],
    // shown ve assignee yalnızca names ve viewer'a bağlıdır.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [names, viewer, financeMembers],
  );

  const data = useMemo(() => (status === "all" ? orders : orders.filter((o) => o.status === status)), [orders, status]);

  const matches: FilterFn<Order> = ({ original: o }, _column, value: string) =>
    lower(`${o.item_name} ${TEAM_LABELS[o.team]} ${person(o.requested_by)} ${person(o.assigned_to)}`).includes(value);

  // Sütun rol için hep aynı değeri gösterecekse gizlenir.
  const columnVisibility = {
    team: isFinanceRole(viewer.role),
    requester: viewer.role !== "engineer",
    assignee: viewer.role !== "finance",
  };

  const table = useReactTable({
    data,
    columns,
    getRowId,
    state: { sorting, pagination, columnVisibility, globalFilter: lower(search.trim()) },
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
    globalFilterFn: matches,
    getColumnCanGlobalFilter: (column) => column.id === "title",
    // Satırdaki bir işlem veriyi yenilediğinde kullanıcı aynı sayfada kalır.
    autoResetPageIndex: false,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  const firstPage = () => setPagination((p) => ({ ...p, pageIndex: 0 }));
  const pageCount = table.getPageCount();
  if (pagination.pageIndex > 0 && pagination.pageIndex >= pageCount) {
    setPagination({ ...pagination, pageIndex: Math.max(0, pageCount - 1) });
  }

  const exportSheets = (): ExcelSheetSpec[] => [
    {
      name: "Siparişler",
      columns: EXPORT_COLUMNS,
      rows: table.getPrePaginationRowModel().rows.map(({ original: o }) => {
        const dropped = o.status === "rejected" || o.status === "cancelled";
        const purchased = o.status === "ordered" || o.status === "delivered";
        return [
          o.created_at,
          o.item_name,
          o.item_count,
          TEAM_LABELS[o.team],
          person(o.requested_by),
          o.assigned_to ? person(o.assigned_to) : null,
          ORDER_STATUS_LABELS[o.status],
          purchased ? (DOC_STAGE_MISSING[o.doc_stage] ?? "Belgeler tamam") : null,
          ORDER_PRIORITY_LABELS[o.priority],
          o.needed_by,
          dropped ? null : o.total_price_cents,
          purchased ? 0 : o.unpriced_count,
          dropped && o.total_price_cents !== null ? formatTRY(o.total_price_cents) : null,
          o.justification,
          o.reject_reason,
        ];
      }),
      totalRow: true,
    },
  ];

  return (
    <>
      <PageHeader
        title="Siparişler"
        description={`${orders.length} kayıt`}
        actions={
          <>
            <ExcelExportButton fileName={`siparisler-${todayStamp()}`} sheets={exportSheets} />
            {canCreate && (
              <Button asChild>
                <Link href="/orders/new">
                  <Plus strokeWidth={1.75} /> Yeni talep
                </Link>
              </Button>
            )}
          </>
        }
      />

      {viewer.role === "executive" && !viewer.team && (
        <div className="mb-4">
          <Notice tone="warn">
            Talep açmak ve ekip taleplerini görmek için ekibinizi seçin.{" "}
            <Link href="/members" className="font-medium underline">
              Üyeler sayfasına git
            </Link>
          </Notice>
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.75} />
          <Input
            type="search"
            className="pl-8"
            aria-label="Siparişlerde ara"
            placeholder="Sipariş, ekip veya kişi ara"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              firstPage();
            }}
          />
        </div>
        <NativeSelect
          aria-label="Duruma göre süz"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as OrderStatus | "all");
            firstPage();
          }}
        >
          <NativeSelectOption value="all">Tüm durumlar ({orders.length})</NativeSelectOption>
          {STATUSES.map((s) => (
            <NativeSelectOption key={s} value={s}>
              {ORDER_STATUS_LABELS[s]} ({orders.filter((o) => o.status === s).length})
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>

      <DataTable table={table} emptyMessage={orders.length === 0 ? "Henüz sipariş yok." : "Aramaya veya duruma uyan sipariş yok."} />
    </>
  );
}
