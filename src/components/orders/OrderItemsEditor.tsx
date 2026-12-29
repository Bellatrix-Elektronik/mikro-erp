"use client";

import { useEffect, useMemo, useRef, type KeyboardEvent } from "react";
import { Copy, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatTRY } from "@/lib/money";
import { MAX_ITEMS, checkItemDraft, draftTotals, isBlankItem, type ItemDraft, type ItemErrors, type ItemField } from "@/lib/orderValidation";
import { indexStock, matchStock, stockHint, type StockEntry } from "@/lib/stock";

export interface EditorRow extends ItemDraft {
  key: string;
  /** true: kaydetmeyi beklemeden hataları göster (listeden gelen satırlar) */
  check: boolean;
  /** Fiyat girilene kadar gösterilen hatırlatma */
  note?: string;
}

let seq = 0;
// crypto.randomUUID yalnızca güvenli bağlamda (https) vardır.
export function newRow(values: Partial<ItemDraft> & { note?: string } = {}, check = false): EditorRow {
  seq += 1;
  return {
    key: `row-${seq}`,
    check,
    heading: "",
    product_code: "",
    name: "",
    item_url: "",
    quantity: "1",
    unit_price: "",
    part_id: null,
    ...values,
  };
}

const COLUMNS: { field: ItemField; label: string; mode?: "numeric" | "decimal" | "url"; className?: string }[] = [
  { field: "heading", label: "Başlık" },
  { field: "product_code", label: "Ürün kodu" },
  { field: "name", label: "Ürün adı *", className: "col-span-2 lg:col-span-1" },
  { field: "item_url", label: "Bağlantı", mode: "url", className: "col-span-2 lg:col-span-1" },
  { field: "quantity", label: "Adet *", mode: "numeric" },
  { field: "unit_price", label: "Birim fiyat (TL)", mode: "decimal" },
];

const GRID = "lg:grid lg:grid-cols-[2rem_minmax(7rem,1fr)_minmax(7rem,1fr)_minmax(10rem,1.6fr)_minmax(9rem,1.4fr)_4.5rem_7rem_4rem] lg:gap-1.5";

/** Satırın hataları; hiç dokunulmamış boş satır hata sayılmaz. */
export function rowErrors(row: EditorRow, submitted: boolean): ItemErrors {
  if (!(row.check || submitted) || isBlankItem(row)) return {};
  return checkItemDraft(row).errors;
}

export function OrderItemsEditor({
  rows,
  onChange,
  submitted,
  stock,
}: {
  rows: EditorRow[];
  onChange: (rows: EditorRow[]) => void;
  submitted: boolean;
  stock: StockEntry[];
}) {
  const root = useRef<HTMLDivElement>(null);
  const focusNext = useRef<{ row: number; field: ItemField } | null>(null);
  const totals = draftTotals(rows);
  const full = rows.length >= MAX_ITEMS;
  const stockIndex = useMemo(() => indexStock(stock), [stock]);

  const focus = (row: number, field: ItemField) =>
    root.current?.querySelector<HTMLInputElement>(`[data-cell="${row}-${field}"]`)?.focus();

  useEffect(() => {
    if (!focusNext.current) return;
    focus(focusNext.current.row, focusNext.current.field);
    focusNext.current = null;
  }, [rows.length]);

  const update = (index: number, field: ItemField, value: string) =>
    onChange(
      rows.map((r, i) => {
        if (i !== index) return r;
        // Kodu değişen satır artık katalog parçası değildir.
        return { ...r, [field]: value, part_id: field === "product_code" ? null : r.part_id };
      }),
    );

  const insert = (at: number, row: EditorRow, field: ItemField) => {
    if (full) return;
    focusNext.current = { row: at, field };
    onChange([...rows.slice(0, at), row, ...rows.slice(at)]);
  };

  const remove = (index: number) => onChange(rows.length === 1 ? [newRow()] : rows.filter((_, i) => i !== index));

  // Enter formu göndermez; aynı sütunda alt satıra geçer, son satırda yeni satır açar.
  const onKeyDown = (e: KeyboardEvent, index: number, field: ItemField) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (index < rows.length - 1) focus(index + 1, field);
    else insert(rows.length, newRow({ heading: rows[index]!.heading }), field);
  };

  return (
    <div>
      <div ref={root} className="overflow-x-auto">
        <div className="lg:min-w-[60rem]">
          <div className={`hidden border-b px-3 py-2 text-xs font-medium text-muted-foreground ${GRID}`} aria-hidden>
            <span>#</span>
            {COLUMNS.map((c) => (
              <span key={c.field}>{c.label}</span>
            ))}
            <span />
          </div>
          <ul className="divide-y">
            {rows.map((row, index) => {
              const errors = rowErrors(row, submitted);
              const messages = Object.values(errors);
              const hint = stockHint(matchStock(row, stockIndex));
              return (
                <li key={row.key} className="px-3 py-3 lg:py-1.5">
                  <div className={`grid grid-cols-2 gap-2 lg:items-center ${GRID}`}>
                    <span className="col-span-2 text-xs font-medium text-muted-foreground tabular-nums lg:col-span-1">
                      {index + 1}
                      <span className="lg:hidden">. kalem</span>
                    </span>
                    {COLUMNS.map((c) => (
                      <label key={c.field} className={`min-w-0 ${c.className ?? ""}`}>
                        <span className="mb-1 block text-xs text-muted-foreground lg:sr-only">
                          <span className="hidden lg:inline">{index + 1}. satır </span>
                          {c.label}
                        </span>
                        <Input
                          data-cell={`${index}-${c.field}`}
                          value={row[c.field]}
                          inputMode={c.mode}
                          autoComplete="off"
                          aria-invalid={errors[c.field] ? true : undefined}
                          onChange={(e) => update(index, c.field, e.target.value)}
                          onKeyDown={(e) => onKeyDown(e, index, c.field)}
                        />
                      </label>
                    ))}
                    <span className="col-span-2 flex justify-end gap-0.5 lg:col-span-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={full}
                        aria-label={`${index + 1}. satırı çoğalt`}
                        title="Satırı çoğalt"
                        onClick={() => {
                          const { heading, product_code, name, item_url, quantity, unit_price, part_id } = row;
                          insert(index + 1, newRow({ heading, product_code, name, item_url, quantity, unit_price, part_id }), "name");
                        }}
                      >
                        <Copy strokeWidth={1.75} />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`${index + 1}. satırı sil`}
                        title="Satırı sil"
                        onClick={() => remove(index)}
                      >
                        <Trash2 strokeWidth={1.75} />
                      </Button>
                    </span>
                  </div>
                  {messages.length > 0 && (
                    <p className="mt-1 text-xs text-bad lg:pl-9">
                      {index + 1}. satır: {messages.join(", ")}.
                    </p>
                  )}
                  {row.note && !row.unit_price.trim() && <p className="mt-1 text-xs text-warn lg:pl-9">{row.note}</p>}
                  {hint && <p className="mt-1 text-xs break-words text-info lg:pl-9">{hint}</p>}
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t px-3 py-2.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={full}
          onClick={() => insert(rows.length, newRow({ heading: rows.at(-1)?.heading ?? "" }), "name")}
        >
          <Plus strokeWidth={1.75} /> Satır ekle
        </Button>
        <p className="text-right tabular-nums" aria-live="polite">
          {totals.count} kalem, toplam <span className="font-semibold">{totals.count > totals.unpriced ? formatTRY(totals.totalCents) : "Fiyat yok"}</span>
          {totals.unpriced > 0 && totals.count > totals.unpriced && (
            <span className="block text-xs text-warn">{totals.unpriced} kalem fiyatsız, tutar eksik</span>
          )}
          {totals.unlinked > 0 && (
            <span className="block text-xs text-muted-foreground">
              {totals.unlinked} kalemin bağlantısı yok, satın alan kişi ürünü kendisi arayacak
            </span>
          )}
        </p>
      </div>
    </div>
  );
}
