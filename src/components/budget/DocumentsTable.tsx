"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { getCoreRowModel, getPaginationRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/ui/data-table";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { EmptyState, ToneBadge } from "@/components/ui/page";
import { formatDay, type DocumentRow } from "@/lib/budget";
import { formatTRY } from "@/lib/money";
import { DOC_STAGE_LABELS, DOC_STAGE_MISSING, TEAM_LABELS } from "@/lib/roles";

const COLUMNS: ColumnDef<DocumentRow>[] = [
  {
    id: "title",
    header: "Sipariş",
    meta: { className: "whitespace-normal min-w-56" },
    cell: ({ row: { original: r } }) => (
      <div>
        <Link href={`/orders/${r.id}`} className="text-primary hover:underline">
          {r.title}
        </Link>
        <div className="text-xs text-muted-foreground">{TEAM_LABELS[r.team]}</div>
      </div>
    ),
  },
  {
    id: "status",
    header: "Belge durumu",
    cell: ({ row: { original: r } }) =>
      r.complete ? (
        <ToneBadge tone="ok">Tamam · {DOC_STAGE_LABELS[r.docStage]}</ToneBadge>
      ) : (
        <ToneBadge tone="warn">{DOC_STAGE_MISSING[r.docStage]}</ToneBadge>
      ),
  },
  {
    id: "day",
    header: "Satın alma",
    meta: { className: "tabular-nums" },
    cell: ({ row: { original: r } }) => (
      <div>
        <div>{formatDay(r.day)}</div>
        {!r.complete && <div className="text-xs text-muted-foreground">{r.days === 0 ? "Bugün" : `${r.days} gün oldu`}</div>}
      </div>
    ),
  },
  { id: "responsible", header: "Sorumlu", cell: ({ row }) => row.original.responsible ?? "Atanmadı" },
  {
    id: "amount",
    header: "Tutar",
    meta: { className: "text-right tabular-nums" },
    cell: ({ row: { original: r } }) => (r.amountCents === null ? "Fiyat yok" : formatTRY(r.amountCents)),
  },
];

export function DocumentsTable({ rows }: { rows: DocumentRow[] }) {
  const [filter, setFilter] = useState<"all" | "missing" | "complete">("all");
  const data = useMemo(() => rows.filter((r) => filter === "all" || r.complete === (filter === "complete")), [rows, filter]);
  const table = useReactTable({
    data,
    columns: COLUMNS,
    getRowId: (r) => r.id,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 25 } },
  });
  const missing = rows.filter((r) => !r.complete).length;

  return (
    <>
      <NativeSelect aria-label="Belge durumu" className="mb-3 print:hidden" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
        <NativeSelectOption value="all">Tümü ({rows.length})</NativeSelectOption>
        <NativeSelectOption value="missing">Eksik ({missing})</NativeSelectOption>
        <NativeSelectOption value="complete">Tamam ({rows.length - missing})</NativeSelectOption>
      </NativeSelect>
      <DataTable
        table={table}
        emptyMessage={
          rows.length === 0 ? (
            <EmptyState title="Satın alınmış sipariş yok" description="Satın alınan siparişlerin fatura ve dekontu burada izlenir." />
          ) : (
            "Bu süzgece uyan sipariş yok."
          )
        }
      />
    </>
  );
}
