"use client";

import { useCallback, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ExternalLink, History, Pencil, Plus, Search, ShoppingCart } from "lucide-react";
import {
  createColumnHelper,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnFiltersState,
  type FilterFn,
  type SortingState,
} from "@tanstack/react-table";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { DataTable, SortableHeader } from "@/components/ui/data-table";
import { EmptyState, PageHeader } from "@/components/ui/page";
import { formatTRY } from "@/lib/money";
import { TEAM_LABELS, canCreateOrder, canManageCatalog } from "@/lib/roles";
import type { Part, TeamType, UserRole } from "@/lib/supabase/database.types";

const PartForm = dynamic(() => import("@/components/catalog/PartForm").then((m) => m.PartForm));
const PartHistoryDialog = dynamic(() => import("@/components/catalog/PartHistoryDialog").then((m) => m.PartHistoryDialog));

interface CatalogTableProps {
  parts: Part[];
  role: UserRole;
  team: TeamType | null;
}

type DeptFilter = "all" | TeamType;
type Dialog =
  | { kind: "create" }
  | { kind: "edit"; part: Part }
  | { kind: "history"; part: Part };

/** Kod, ad, kategori ve tedarikçide Türkçe büyük/küçük harf kuralıyla arar (İ/ı doğru eşleşir). */
const searchParts: FilterFn<Part> = (row, _columnId, value: string) => {
  const q = value.trim().toLocaleLowerCase("tr-TR");
  if (!q) return true;
  const p = row.original;
  return [p.code, p.name, p.category, p.supplier ?? ""].some((v) => v.toLocaleLowerCase("tr-TR").includes(q));
};

const DEFAULT_SORT: SortingState = [{ id: "code", desc: false }];
const getRowId = (p: Part) => p.id;
const helper = createColumnHelper<Part>();

export function CatalogTable({ parts, role, team }: CatalogTableProps) {
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [sorting, setSorting] = useState<SortingState>(DEFAULT_SORT);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [globalFilter, setGlobalFilter] = useState("");

  const isManager = canManageCatalog(role);
  const isOrderer = canCreateOrder(role, team);
  // Üye yalnızca kendi ekibinin parçalarını görür; ekip filtresi hepsini görenlere gösterilir.
  const showDeptFilter = isManager;

  const close = useCallback(() => setDialog(null), []);

  const columns = useMemo(
    () => [
      helper.accessor("code", {
        header: ({ column }) => <SortableHeader column={column}>Kod</SortableHeader>,
        cell: ({ getValue }) => <span className="font-mono text-xs">{getValue()}</span>,
        sortingFn: "text",
      }),
      helper.accessor("name", {
        header: ({ column }) => <SortableHeader column={column}>Parça</SortableHeader>,
        sortingFn: "text",
        meta: { className: "whitespace-normal" },
        cell: ({ row }) => {
          const p = row.original;
          return (
            <>
              <div className="flex items-center gap-1.5">
                <span className="font-medium">{p.name}</span>
                {p.item_url && (
                  <a
                    href={p.item_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Ürün bağlantısı"
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </a>
                )}
              </div>
              {p.description && <div className="mt-0.5 text-xs text-muted-foreground">{p.description}</div>}
            </>
          );
        },
      }),
      helper.accessor("category", {
        header: ({ column }) => <SortableHeader column={column}>Kategori</SortableHeader>,
        cell: ({ getValue }) => <span className="text-muted-foreground">{getValue()}</span>,
        sortingFn: "text",
      }),
      helper.accessor("department", {
        header: ({ column }) => <SortableHeader column={column}>Ekip</SortableHeader>,
        cell: ({ getValue }) => <span className="text-muted-foreground">{TEAM_LABELS[getValue()]}</span>,
        sortingFn: "text",
        filterFn: "equals",
      }),
      helper.accessor((p) => p.supplier ?? "", {
        id: "supplier",
        header: ({ column }) => <SortableHeader column={column}>Tedarikçi</SortableHeader>,
        cell: ({ getValue }) => <span className="text-muted-foreground">{getValue() || "—"}</span>,
        sortingFn: "text",
      }),
      helper.accessor("unit_price_cents", {
        header: ({ column }) => <SortableHeader column={column}>Birim Fiyat</SortableHeader>,
        cell: ({ getValue }) => formatTRY(getValue()),
        sortingFn: "basic",
        meta: { className: "text-right tabular-nums" },
      }),
      helper.accessor("stock_status", {
        header: "Durum",
        enableSorting: false,
        cell: ({ getValue }) => <Badge variant="outline">{getValue()}</Badge>,
      }),
      helper.display({
        id: "actions",
        header: "İşlemler",
        meta: { className: "text-right" },
        cell: ({ row }) => (
          <div className="flex justify-end gap-1">
            <Button variant="outline" size="xs" onClick={() => setDialog({ kind: "history", part: row.original })}>
              <History strokeWidth={1.75} /> Fiyat geçmişi
            </Button>
            {isOrderer && row.original.department === team && (
              <Button asChild variant="outline" size="xs">
                <Link href={`/orders/new?part=${row.original.id}`}>
                  <ShoppingCart strokeWidth={1.75} /> Talep aç
                </Link>
              </Button>
            )}
            {isManager && (
              <Button variant="outline" size="xs" onClick={() => setDialog({ kind: "edit", part: row.original })}>
                <Pencil strokeWidth={1.75} /> Düzenle
              </Button>
            )}
          </div>
        ),
      }),
    ],
    [isOrderer, isManager, team],
  );

  const table = useReactTable({
    data: parts,
    columns,
    getRowId,
    state: { sorting, columnFilters, globalFilter },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onGlobalFilterChange: setGlobalFilter,
    globalFilterFn: searchParts,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 25 } },
  });

  const dept = (columnFilters.find((f) => f.id === "department")?.value as TeamType | undefined) ?? "all";
  const setDept = (d: DeptFilter) => setColumnFilters(d === "all" ? [] : [{ id: "department", value: d }]);

  const emptyMessage =
    parts.length === 0 ? (
      <EmptyState title="Katalog boş" description={isManager ? "Sık alınan parçaları \"Yeni parça\" ile ekleyin." : "Ekibiniz için henüz parça eklenmemiş."} />
    ) : (
      "Aramanızla eşleşen parça yok."
    );

  return (
    <section className="space-y-4">
      <PageHeader
        title="Parça kataloğu"
        description={`${parts.length} onaylı parça. Katalogdan açılan talepte kod, bağlantı ve fiyat hazır gelir.`}
        actions={
          isManager && (
            <Button onClick={() => setDialog({ kind: "create" })}>
              <Plus strokeWidth={1.75} />
              Yeni parça
            </Button>
          )
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.75} />
          <Input
            type="search"
            name="q"
            value={globalFilter}
            onChange={(e) => setGlobalFilter(e.target.value)}
            placeholder="Kod, ad, kategori veya tedarikçi"
            aria-label="Katalogda ara"
            className="pl-8"
          />
        </div>
        {showDeptFilter && (
          <NativeSelect name="dept" value={dept} onChange={(e) => setDept(e.target.value as DeptFilter)} aria-label="Ekip">
            <NativeSelectOption value="all">Tüm ekipler</NativeSelectOption>
            {(Object.keys(TEAM_LABELS) as TeamType[]).map((t) => (
              <NativeSelectOption key={t} value={t}>
                {TEAM_LABELS[t]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        )}
      </div>


      <DataTable table={table} emptyMessage={emptyMessage} />

      {dialog?.kind === "create" && (
        <Modal title="Yeni parça" onClose={close}>
          <PartForm onDone={close} />
        </Modal>
      )}

      {dialog?.kind === "edit" && (
        <Modal title="Parçayı düzenle" onClose={close}>
          <PartForm part={dialog.part} onDone={close} />
        </Modal>
      )}

      {dialog?.kind === "history" && <PartHistoryDialog part={dialog.part} onClose={close} />}

    </section>
  );
}
