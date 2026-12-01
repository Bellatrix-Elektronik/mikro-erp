"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { ExternalLink, History, Pencil, Plus, Search, ShoppingCart } from "lucide-react";
import {
  createColumnHelper,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnFiltersState,
  type FilterFn,
  type SortingState,
} from "@tanstack/react-table";
import { orderFromPart } from "@/app/actions/catalogActions";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { FormError, FormField } from "@/components/ui/form-field";
import { DataTable, SortableHeader } from "@/components/ui/data-table";
import { PartForm } from "@/components/catalog/PartForm";
import { PartHistoryDialog } from "@/components/catalog/PartHistoryDialog";
import { formatTRY } from "@/lib/money";
import { TEAM_LABELS, canCreateOrder, canManageCatalog } from "@/lib/roles";
import type { Part, TeamType, UserRole } from "@/lib/supabase/database.types";

interface CatalogTableProps {
  parts: Part[];
  role: UserRole;
}

type DeptFilter = "all" | TeamType;
type Dialog =
  | { kind: "create" }
  | { kind: "edit"; part: Part }
  | { kind: "order"; part: Part }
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

export function CatalogTable({ parts, role }: CatalogTableProps) {
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sorting, setSorting] = useState<SortingState>(DEFAULT_SORT);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [globalFilter, setGlobalFilter] = useState("");

  const isManager = canManageCatalog(role);
  const isOrderer = canCreateOrder(role);
  // Mühendis RLS gereği zaten yalnızca kendi departmanını görür; filtre yalnızca tüm kütüphaneyi görenlere gösterilir.
  const showDeptFilter = isManager;

  const close = useCallback(() => setDialog(null), []);
  const startOrder = useCallback((part: Part) => {
    setNotice(null);
    setDialog({ kind: "order", part });
  }, []);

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
        header: ({ column }) => <SortableHeader column={column}>Departman</SortableHeader>,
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
              <History strokeWidth={1.75} /> Fiyat Geçmişi
            </Button>
            {isOrderer && (
              <Button variant="outline" size="xs" onClick={() => startOrder(row.original)}>
                <ShoppingCart strokeWidth={1.75} /> Sipariş Aç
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
    [isOrderer, isManager, startOrder],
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
  });

  const dept = (columnFilters.find((f) => f.id === "department")?.value as TeamType | undefined) ?? "all";
  const setDept = (d: DeptFilter) => setColumnFilters(d === "all" ? [] : [{ id: "department", value: d }]);

  const emptyMessage =
    parts.length === 0
      ? isManager
        ? "Kütüphane boş. Sağ üstteki \"Yeni Parça\" ile ilk standart parçayı tanımlayabilirsiniz."
        : "Departmanınızın kütüphanesinde henüz parça yok."
      : "Aramanızla eşleşen parça yok.";

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">Parça Kataloğu</h1>
          <p className="text-sm text-muted-foreground">{parts.length} onaylı standart parça</p>
        </div>
        {isManager && (
          <Button onClick={() => setDialog({ kind: "create" })}>
            <Plus strokeWidth={1.75} />
            Yeni Parça
          </Button>
        )}
      </div>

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
          <NativeSelect name="dept" value={dept} onChange={(e) => setDept(e.target.value as DeptFilter)} aria-label="Departman">
            <NativeSelectOption value="all">Tüm departmanlar</NativeSelectOption>
            {(Object.keys(TEAM_LABELS) as TeamType[]).map((t) => (
              <NativeSelectOption key={t} value={t}>
                {TEAM_LABELS[t]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        )}
      </div>

      {notice && (
        <p role="status" className="rounded-md border border-emerald-400/35 bg-emerald-400/10 px-3 py-2 text-sm text-emerald-300">
          {notice}{" "}
          <Link href="/orders" className="font-medium underline">
            Siparişlere git
          </Link>
        </p>
      )}

      <DataTable table={table} emptyMessage={emptyMessage} />

      {dialog?.kind === "create" && (
        <Modal title="Yeni Standart Parça" onClose={close}>
          <PartForm onDone={close} />
        </Modal>
      )}

      {dialog?.kind === "edit" && (
        <Modal title="Parçayı Düzenle" onClose={close}>
          <PartForm part={dialog.part} onDone={close} />
        </Modal>
      )}

      {dialog?.kind === "history" && <PartHistoryDialog part={dialog.part} onClose={close} />}

      {dialog?.kind === "order" && (
        <OrderFromPartDialog
          part={dialog.part}
          onClose={close}
          onCreated={(qty) => {
            setDialog(null);
            setNotice(`${dialog.part.name} için ${qty} adetlik sipariş talebi oluşturuldu.`);
          }}
        />
      )}
    </section>
  );
}

function OrderFromPartDialog({
  part,
  onClose,
  onCreated,
}: {
  part: Part;
  onClose: () => void;
  onCreated: (quantity: number) => void;
}) {
  const [quantity, setQuantity] = useState("1");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const qty = Number(quantity);
  const validQty = Number.isInteger(qty) && qty > 0;

  return (
    <Modal title="Katalogdan Sipariş Talebi" onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          startTransition(async () => {
            const result = await orderFromPart(part.id, qty);
            if (result.ok) onCreated(qty);
            else setError(result.error ?? "Talep oluşturulamadı.");
          });
        }}
      >
        <dl className="grid grid-cols-2 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Parça</dt>
          <dd className="font-medium">
            {part.code} — {part.name}
          </dd>
          <dt className="text-muted-foreground">Departman</dt>
          <dd>{TEAM_LABELS[part.department]}</dd>
          <dt className="text-muted-foreground">Birim fiyat</dt>
          <dd className="tabular-nums">{formatTRY(part.unit_price_cents)}</dd>
        </dl>

        <FormField label="Adet" htmlFor="part-order-qty">
          <Input
            id="part-order-qty"
            type="number"
            min={1}
            max={100000}
            step={1}
            required
            autoFocus
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
          />
        </FormField>

        <div className="flex items-center justify-between rounded-md bg-muted px-3 py-2 text-sm">
          <span className="text-muted-foreground">Tahmini toplam</span>
          <span className="font-medium tabular-nums">{validQty ? formatTRY(part.unit_price_cents * qty) : "—"}</span>
        </div>

        <FormError message={error ?? undefined} />

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={onClose}>
            Vazgeç
          </Button>
          <Button type="submit" disabled={pending || !validQty}>
            {pending ? "Oluşturuluyor…" : "Talebi Oluştur"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
