"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { getCoreRowModel, getPaginationRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import { deleteCashEntry } from "@/app/actions/budgetActions";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { ExcelExportButton } from "@/components/ui/ExcelExportButton";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { EmptyState, ToneBadge } from "@/components/ui/page";
import { CASH_SOURCE_LABELS, filterLedger, formatDay, monthLabel, type LedgerRow } from "@/lib/budget";
import { formatTRY, todayIso } from "@/lib/money";
import { DOC_STAGE_LABELS } from "@/lib/roles";
import type { CashEntry } from "@/lib/supabase/database.types";
import { excelDay } from "./excel";
import { CashDialog, ConfirmDialog } from "./lazy";
import { RowActions } from "./RowActions";
import { BudgetHeader } from "./BudgetHeader";

export function CashLedger({ rows }: { rows: LedgerRow[] }) {
  const [direction, setDirection] = useState<"all" | "in" | "out">("all");
  const [month, setMonth] = useState("");
  const [editing, setEditing] = useState<CashEntry | "new" | null>(null);
  const [deleting, setDeleting] = useState<CashEntry | null>(null);
  const closeEdit = useCallback(() => setEditing(null), []);
  const closeDelete = useCallback(() => setDeleting(null), []);

  const months = useMemo(() => [...new Set(rows.map((r) => r.day.slice(0, 7)))].sort().reverse(), [rows]);
  const data = useMemo(() => filterLedger(rows, direction, month), [rows, direction, month]);

  const columns = useMemo<ColumnDef<LedgerRow>[]>(
    () => [
      { id: "day", header: "Tarih", cell: ({ row }) => <span className="tabular-nums">{formatDay(row.original.day)}</span> },
      {
        id: "description",
        header: "Açıklama",
        meta: { className: "whitespace-normal min-w-56" },
        cell: ({ row: { original: r } }) =>
          r.kind === "order" ? (
            <div>
              <Link href={`/orders/${r.orderId}`} className="text-primary hover:underline">
                {r.description}
              </Link>
              <div className="mt-0.5 flex flex-wrap gap-1">
                <ToneBadge tone="neutral">Sipariş</ToneBadge>
                {r.docStage && <ToneBadge tone={r.docStage === "receipt_uploaded" ? "ok" : "warn"}>{DOC_STAGE_LABELS[r.docStage]}</ToneBadge>}
              </div>
            </div>
          ) : (
            <span>{r.description || "—"}</span>
          ),
      },
      {
        id: "party",
        header: "Kişi",
        cell: ({ row: { original: r } }) => (
          <div>
            <div>{r.party}</div>
            <div className="text-xs text-muted-foreground">
              {r.direction === "in" ? "Getiren" : "Harcayan"}
              {r.source && ` · ${CASH_SOURCE_LABELS[r.source]}`}
            </div>
          </div>
        ),
      },
      {
        id: "amount",
        header: "Tutar",
        meta: { className: "text-right tabular-nums" },
        cell: ({ row: { original: r } }) =>
          r.amountCents === null ? (
            <span className="text-warn">Fiyat yok</span>
          ) : (
            <span className={r.direction === "in" ? "text-ok" : undefined}>
              {r.direction === "in" ? "+" : "−"}
              {formatTRY(r.amountCents)}
            </span>
          ),
      },
      {
        id: "balance",
        header: "Bakiye",
        meta: { className: "text-right tabular-nums" },
        cell: ({ row }) => formatTRY(row.original.balanceCents),
      },
      {
        id: "actions",
        header: () => <span className="sr-only">İşlemler</span>,
        meta: { className: "text-right" },
        cell: ({ row: { original: r } }) =>
          r.entry && <RowActions name={r.party} onEdit={() => setEditing(r.entry)} onDelete={() => setDeleting(r.entry)} />,
      },
    ],
    [],
  );

  const table = useReactTable({
    data,
    columns,
    getRowId: (r) => r.key,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 25 } },
  });

  const sheets = () => [
    {
      name: "Kasa",
      columns: [
        { header: "Tarih", kind: "date" as const, width: 12 },
        { header: "Tür", kind: "text" as const, width: 10 },
        { header: "Açıklama", kind: "text" as const, width: 40 },
        { header: "Getiren / harcayan", kind: "text" as const, width: 24 },
        { header: "Kaynak", kind: "text" as const, width: 14 },
        { header: "Gelen", kind: "money" as const, width: 16 },
        { header: "Giden", kind: "money" as const, width: 16 },
        { header: "Bakiye", kind: "money" as const, width: 16 },
      ],
      rows: data.map((r) => [
        excelDay(r.day),
        r.kind === "order" ? "Sipariş" : r.direction === "in" ? "Gelen" : "Giden",
        r.description,
        r.party,
        r.source ? CASH_SOURCE_LABELS[r.source] : null,
        r.direction === "in" ? r.amountCents : null,
        r.direction === "out" ? r.amountCents : null,
        r.balanceCents,
      ]),
    },
  ];

  return (
    <>
      <BudgetHeader
        active="/budget/cash"
        description="Gelen ve giden para; satın alınan siparişler kendiliğinden işlenir."
        actions={
          <>
            <ExcelExportButton fileName={`kasa-${todayIso()}`} sheets={sheets} />
            <Button type="button" onClick={() => setEditing("new")}>
              <Plus strokeWidth={1.75} />
              Kayıt ekle
            </Button>
          </>
        }
      />
      <div className="mb-3 flex flex-wrap gap-2 print:hidden">
        <NativeSelect aria-label="Yön" value={direction} onChange={(e) => setDirection(e.target.value as typeof direction)}>
          <NativeSelectOption value="all">Gelen ve giden</NativeSelectOption>
          <NativeSelectOption value="in">Yalnızca gelen</NativeSelectOption>
          <NativeSelectOption value="out">Yalnızca giden</NativeSelectOption>
        </NativeSelect>
        <NativeSelect aria-label="Ay" value={month} onChange={(e) => setMonth(e.target.value)}>
          <NativeSelectOption value="">Tüm aylar</NativeSelectOption>
          {months.map((m) => (
            <NativeSelectOption key={m} value={m}>
              {monthLabel(m)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <DataTable
        table={table}
        emptyMessage={
          rows.length === 0 ? <EmptyState title="Kasada hareket yok" description="İlk gelen veya giden parayı “Kayıt ekle” ile girin." /> : "Bu süzgece uyan kayıt yok."
        }
      />

      {editing && <CashDialog entry={editing === "new" ? null : editing} onClose={closeEdit} />}
      {deleting && (
        <ConfirmDialog
          title="Kasa kaydını sil"
          message={`${formatDay(deleting.occurred_on)} tarihli ${formatTRY(deleting.amount_cents)} tutarındaki “${deleting.party}” kaydı kalıcı olarak silinecek.`}
          confirmLabel="Kaydı sil"
          action={() => deleteCashEntry(deleting.id)}
          onClose={closeDelete}
        />
      )}
    </>
  );
}
