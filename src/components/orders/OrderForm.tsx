"use client";

import { useState, useTransition } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ListPlus } from "lucide-react";
import { saveOrder } from "@/app/actions/orderActions";
import { OrderItemsEditor, newRow, type EditorRow } from "@/components/orders/OrderItemsEditor";
import { Button } from "@/components/ui/button";
import { FormError, FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Notice, Panel } from "@/components/ui/page";
import { Textarea } from "@/components/ui/textarea";
import { todayIso } from "@/lib/money";
import type { ParsedItem } from "@/lib/orderListParser";
import { MAX_ITEMS, autoTitle, checkItemDraft, isBlankItem, validateHeader, type ItemDraft } from "@/lib/orderValidation";
import { ORDER_PRIORITY_LABELS } from "@/lib/roles";
import type { StockEntry } from "@/lib/stock";
import type { OrderPriority, TeamType } from "@/lib/supabase/database.types";

const ListImport = dynamic(() => import("@/components/orders/ListImport").then((m) => m.ListImport));

export interface OrderFormHeader {
  title: string;
  justification: string;
  needed_by: string;
  priority: OrderPriority;
}

export function OrderForm({
  orderId = null,
  initialHeader,
  initialItems,
  submitLabel,
  cancelHref,
  stock = [],
  team = null,
}: {
  orderId?: string | null;
  initialHeader?: OrderFormHeader;
  initialItems?: ItemDraft[];
  submitLabel: string;
  cancelHref: string;
  /** Stok uyarısı ve BOM'dan düşme için eldeki kalemler */
  stock?: StockEntry[];
  team?: TeamType | null;
}) {
  const router = useRouter();
  const [header, setHeader] = useState<OrderFormHeader>(
    initialHeader ?? { title: "", justification: "", needed_by: "", priority: "normal" },
  );
  // Sunucu ve tarayıcıda aynı anahtarlar üretilsin diye ilk satırların anahtarı sıra numarasıdır.
  const [rows, setRows] = useState<EditorRow[]>(() =>
    (initialItems?.length ? initialItems : [undefined]).map((item, i) => ({ ...newRow(item, false), key: `initial-${i}` })),
  );
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [pending, startTransition] = useTransition();

  const set = (patch: Partial<OrderFormHeader>) => setHeader((h) => ({ ...h, ...patch }));
  const filled = rows.filter((r) => !isBlankItem(r));

  function addItems(items: ParsedItem[], dropped: number, info?: string) {
    const room = MAX_ITEMS - filled.length;
    const added = items.slice(0, room).map((item) => newRow(item, true));
    if (added.length > 0) setRows([...filled, ...added]);
    const skipped = dropped + items.length - added.length;
    setNotice(
      (added.length > 0 ? `${added.length} kalem eklendi. Kaydetmeden önce kontrol edin.` : "Yeni kalem eklenmedi.") +
        (info ? ` ${info}` : "") +
        (skipped > 0 ? ` ${skipped} satır alınmadı: bir siparişte en fazla ${MAX_ITEMS} kalem olabilir.` : ""),
    );
    setImporting(false);
  }

  function submit() {
    setSubmitted(true);
    setError(null);
    if (filled.length === 0) return setError("Siparişe en az bir kalem ekleyin.");
    const bad = rows.flatMap((r, i) => (!isBlankItem(r) && Object.keys(checkItemDraft(r).errors).length ? [i + 1] : []));
    if (bad.length > 0) return setError(`Şu satırları düzeltin: ${bad.join(", ")}.`);
    const checked = validateHeader(header, { isNew: orderId === null });
    if (!checked.header) return setError(checked.error ?? "Sipariş bilgilerini kontrol edin.");

    startTransition(async () => {
      const result = await saveOrder(
        orderId,
        checked.header!,
        filled.map((r) => checkItemDraft(r).item),
      );
      if (result.ok && result.id) router.push(`/orders/${result.id}`);
      else setError(result.error ?? "Talep kaydedilemedi.");
    });
  }

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {notice && <Notice tone="info">{notice}</Notice>}

      <Panel
        title="Kalemler"
        description="Yıldızlı alanlar zorunlu. Enter alt satıra geçer."
        flush
        actions={
          <Button type="button" variant="outline" size="sm" onClick={() => setImporting(true)}>
            <ListPlus strokeWidth={1.75} /> Hazır liste ekle
          </Button>
        }
      >
        <OrderItemsEditor rows={rows} onChange={setRows} submitted={submitted} stock={stock} />
      </Panel>

      <Panel title="Talep bilgileri" description="Hepsi isteğe bağlı.">
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Sipariş başlığı" htmlFor="order-title" className="sm:col-span-2">
            <Input
              id="order-title"
              maxLength={255}
              value={header.title}
              onChange={(e) => set({ title: e.target.value })}
              placeholder={autoTitle(filled.map((r) => r.name)) || "Boş bırakılırsa ilk ürün adından oluşturulur"}
            />
          </FormField>
          <FormField label="Gerekçe" htmlFor="order-why" className="sm:col-span-2">
            <Textarea
              id="order-why"
              rows={2}
              maxLength={1000}
              value={header.justification}
              onChange={(e) => set({ justification: e.target.value })}
              placeholder="Hangi alt sistem için, neden gerekli?"
            />
          </FormField>
          <FormField label="İhtiyaç tarihi" htmlFor="order-needed">
            <Input
              id="order-needed"
              type="date"
              min={orderId === null ? todayIso() : undefined}
              value={header.needed_by}
              onChange={(e) => set({ needed_by: e.target.value })}
            />
          </FormField>
          <FormField label="Öncelik" htmlFor="order-priority">
            <NativeSelect
              id="order-priority"
              className="w-full"
              value={header.priority}
              onChange={(e) => set({ priority: e.target.value as OrderPriority })}
            >
              {(Object.keys(ORDER_PRIORITY_LABELS) as OrderPriority[]).map((p) => (
                <NativeSelectOption key={p} value={p}>
                  {ORDER_PRIORITY_LABELS[p]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </FormField>
        </div>
      </Panel>

      <FormError message={error ?? undefined} />

      <div className="flex justify-end gap-2">
        <Button asChild variant="outline">
          <Link href={cancelHref}>Vazgeç</Link>
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Kaydediliyor…" : submitLabel}
        </Button>
      </div>

      {importing && <ListImport stock={stock} team={team} onAdd={addItems} onClose={() => setImporting(false)} />}
    </form>
  );
}
