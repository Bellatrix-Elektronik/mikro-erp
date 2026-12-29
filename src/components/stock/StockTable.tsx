"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { Minus, Pencil, Plus, Search, ShoppingCart } from "lucide-react";
import {
  createColumnHelper,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from "@tanstack/react-table";
import { StockDialogs, type StockDialog } from "@/components/stock/StockDialogs";
import { Button } from "@/components/ui/button";
import { DataTable, SortableHeader } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { EmptyState, PageHeader, ToneBadge } from "@/components/ui/page";
import { formatDate } from "@/lib/money";
import { TEAM_LABELS, canCreateOrder, isFinanceRole } from "@/lib/roles";
import { isLowStock, matchesStockQuery } from "@/lib/stock";
import type { StockItem, TeamType, UserRole } from "@/lib/supabase/database.types";

const DEFAULT_SORT: SortingState = [{ id: "name", desc: false }];
const getRowId = (i: StockItem) => i.id;
const helper = createColumnHelper<StockItem>();
const WIDE = "hidden md:table-cell";

export function StockTable({ items, role, team }: { items: StockItem[]; role: UserRole; team: TeamType | null }) {
  const [dialog, setDialog] = useState<StockDialog | null>(null);
  const [sorting, setSorting] = useState<SortingState>(DEFAULT_SORT);
  const [query, setQuery] = useState("");
  const [dept, setDept] = useState<"all" | TeamType>(isFinanceRole(role) || !team ? "all" : team);
  const [low, setLow] = useState(false);
  const [unplaced, setUnplaced] = useState(false);
  const editor = canCreateOrder(role, team); // Kendi ekibinin stoğunu üye ve kaptan değiştirir.
  const close = useCallback(() => setDialog(null), []);

  const data = useMemo(
    () =>
      items.filter(
        (i) => (dept === "all" || i.team === dept) && (!low || isLowStock(i)) && (!unplaced || !i.location.trim()) && matchesStockQuery(i, query),
      ),
    [items, dept, low, unplaced, query],
  );

  const columns = useMemo(
    () => [
      helper.accessor("name", {
        header: ({ column }) => <SortableHeader column={column}>Parça</SortableHeader>,
        sortingFn: "text",
        meta: { className: "whitespace-normal" },
        cell: ({ row }) => {
          const i = row.original;
          return (
            <div className="min-w-0 break-words">
              <Link href={`/stock/${i.id}`} className="font-medium underline-offset-4 hover:underline">
                {i.name}
              </Link>
              <div className="text-xs text-muted-foreground md:hidden">{[i.code, i.location || "Yer girilmemiş"].filter(Boolean).join(" · ")}</div>
            </div>
          );
        },
      }),
      helper.accessor((i) => i.code ?? "", {
        id: "code",
        header: ({ column }) => <SortableHeader column={column}>Kod</SortableHeader>,
        cell: ({ getValue }) => <span className="font-mono text-xs">{getValue() || "—"}</span>,
        sortingFn: "text",
        meta: { className: WIDE },
      }),
      helper.accessor("team", {
        header: ({ column }) => <SortableHeader column={column}>Ekip</SortableHeader>,
        cell: ({ getValue }) => <span className="text-muted-foreground">{TEAM_LABELS[getValue()]}</span>,
        sortingFn: "text",
        meta: { className: WIDE },
      }),
      helper.accessor("location", {
        header: ({ column }) => <SortableHeader column={column}>Yer</SortableHeader>,
        cell: ({ getValue }) => getValue() || <span className="text-muted-foreground">Girilmemiş</span>,
        sortingFn: "text",
        meta: { className: WIDE },
      }),
      helper.accessor("quantity", {
        header: ({ column }) => <SortableHeader column={column}>Miktar</SortableHeader>,
        sortingFn: "basic",
        meta: { className: "text-right tabular-nums" },
        cell: ({ row }) => (
          <div className="flex flex-col items-end gap-0.5">
            <span className="font-medium">{row.original.quantity}</span>
            {isLowStock(row.original) && <ToneBadge tone="warn">Azaldı</ToneBadge>}
          </div>
        ),
      }),
      helper.accessor("updated_at", {
        header: ({ column }) => <SortableHeader column={column}>Son güncelleme</SortableHeader>,
        cell: ({ getValue }) => <span className="text-muted-foreground tabular-nums">{formatDate(getValue())}</span>,
        sortingFn: "text",
        meta: { className: "hidden lg:table-cell" },
      }),
      helper.display({
        id: "actions",
        header: "İşlemler",
        meta: { className: "text-right whitespace-normal" },
        cell: ({ row }) => {
          const item = row.original;
          if (!editor || item.team !== team) return null;
          return (
            <div className="flex flex-wrap justify-end gap-1">
              <Button variant="outline" size="xs" disabled={item.quantity === 0} onClick={() => setDialog({ kind: "use", item })}>
                <Minus strokeWidth={1.75} /> Kullan
              </Button>
              <Button variant="outline" size="xs" onClick={() => setDialog({ kind: "add", item })}>
                <Plus strokeWidth={1.75} /> Ekle
              </Button>
              <Button variant="outline" size="xs" onClick={() => setDialog({ kind: "edit", item })}>
                <Pencil strokeWidth={1.75} /> Düzenle
              </Button>
              <Button asChild variant="outline" size="xs">
                <Link href={`/orders/new?stock=${item.id}`}>
                  <ShoppingCart strokeWidth={1.75} /> Talep aç
                </Link>
              </Button>
            </div>
          );
        },
      }),
    ],
    [editor, team],
  );

  const table = useReactTable({
    data,
    columns,
    getRowId,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 25 } },
  });

  return (
    <section className="space-y-4">
      <PageHeader
        title="Stok"
        description="Elde ne var, nerede duruyor. Teslim alınan siparişler kendiliğinden eklenir."
        actions={
          editor && (
            <Button onClick={() => setDialog({ kind: "create" })}>
              <Plus strokeWidth={1.75} /> Yeni parça
            </Button>
          )
        }
      />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.75} />
          <Input type="search" name="q" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ad, kod veya yer" aria-label="Stokta ara" className="pl-8" />
        </div>
        <NativeSelect value={dept} onChange={(e) => setDept(e.target.value as "all" | TeamType)} aria-label="Ekip">
          <NativeSelectOption value="all">Tüm ekipler</NativeSelectOption>
          {(Object.keys(TEAM_LABELS) as TeamType[]).map((t) => (
            <NativeSelectOption key={t} value={t}>
              {TEAM_LABELS[t]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <label className="flex items-center gap-2">
          <input type="checkbox" className="size-4 accent-primary" checked={low} onChange={(e) => setLow(e.target.checked)} />
          Azalanlar
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" className="size-4 accent-primary" checked={unplaced} onChange={(e) => setUnplaced(e.target.checked)} />
          Yeri girilmemiş
        </label>
      </div>

      <DataTable
        table={table}
        emptyMessage={
          items.length === 0 ? (
            <EmptyState title="Stok boş" description={editor ? "Dolaptaki parçaları \"Yeni parça\" ile ekleyin." : "Henüz stok kaydı yok."} />
          ) : (
            "Aramanızla veya süzgeçlerle eşleşen parça yok."
          )
        }
      />

      <StockDialogs dialog={dialog} onClose={close} />
    </section>
  );
}
