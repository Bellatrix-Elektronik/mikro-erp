"use client";

import { useActionState, useEffect, useId, useState } from "react";
import { createOrder, updatePendingOrder, type OrderFormState } from "@/app/actions/orderActions";
import { centsToInput, formatTRY, parseTRYToCents, todayIso } from "@/lib/money";
import { ORDER_PRIORITY_LABELS, TEAM_LABELS } from "@/lib/roles";
import type { Order, OrderPriority, TeamType } from "@/lib/supabase/database.types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { FormError, FormField } from "@/components/ui/form-field";

interface OrderFormProps {
  /** Düzenleme modunda beklemedeki sipariş; yoksa yeni talep oluşturulur. */
  order?: Order;
  /** Kaptan / Koordinatör sipariş açarken departman seçer (İş Kuralı 1). */
  chooseTeam: boolean;
  /** Yeni talepte forma önceden doldurulacak değerler (örn. metinden çıkarılan taslak). */
  initial?: { item_name: string; item_url: string | null; quantity: number; unit_price_cents: number | null; team?: TeamType | null };
  onDone: () => void;
}

export function OrderForm({ order, chooseTeam, initial, onDone }: OrderFormProps) {
  const id = useId();
  const action = order ? updatePendingOrder.bind(null, order.id) : createOrder;
  const [state, formAction, pending] = useActionState<OrderFormState, FormData>(action, {});

  const [quantity, setQuantity] = useState(String(order?.quantity ?? initial?.quantity ?? 1));
  const [unitPrice, setUnitPrice] = useState(() => {
    if (order) return centsToInput(Math.round(order.total_price_cents / order.quantity));
    return initial?.unit_price_cents ? centsToInput(initial.unit_price_cents) : "";
  });

  useEffect(() => {
    if (state.ok) onDone();
  }, [state.ok, onDone]);

  const unitCents = parseTRYToCents(unitPrice);
  const qty = Number(quantity);
  const total = unitCents !== null && Number.isInteger(qty) && qty > 0 ? unitCents * qty : null;

  return (
    <form action={formAction} className="space-y-3">
      {chooseTeam && !order && (
        <FormField label="Departman" htmlFor={`${id}-team`}>
          <NativeSelect id={`${id}-team`} name="team" required defaultValue={initial?.team ?? ""} className="w-full">
            <NativeSelectOption value="" disabled>
              Seçiniz
            </NativeSelectOption>
            {(Object.keys(TEAM_LABELS) as TeamType[]).map((t) => (
              <NativeSelectOption key={t} value={t}>
                {TEAM_LABELS[t]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FormField>
      )}

      <FormField label="Ürün adı" htmlFor={`${id}-name`}>
        <Input
          id={`${id}-name`}
          name="item_name"
          required
          minLength={2}
          maxLength={255}
          defaultValue={order?.item_name ?? initial?.item_name}
        />
      </FormField>

      <FormField label="Ürün bağlantısı (opsiyonel)" htmlFor={`${id}-url`}>
        <Input
          id={`${id}-url`}
          name="item_url"
          type="url"
          placeholder="https://"
          defaultValue={order?.item_url ?? initial?.item_url ?? ""}
        />
      </FormField>

      <div className="grid grid-cols-2 gap-3">
        <FormField label="Adet" htmlFor={`${id}-qty`}>
          <Input
            id={`${id}-qty`}
            name="quantity"
            type="number"
            min={1}
            max={100000}
            step={1}
            required
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
          />
        </FormField>
        <FormField label="Birim fiyat (TL)" htmlFor={`${id}-price`}>
          <Input
            id={`${id}-price`}
            name="unit_price"
            inputMode="decimal"
            placeholder="1.250,00"
            required
            value={unitPrice}
            onChange={(e) => setUnitPrice(e.target.value)}
          />
        </FormField>
      </div>

      <div className="flex items-center justify-between rounded-md bg-muted px-3 py-2 text-sm">
        <span className="text-muted-foreground">Tahmini toplam</span>
        <span className="font-medium tabular-nums">{total !== null ? formatTRY(total) : "—"}</span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <FormField label="Öncelik" htmlFor={`${id}-priority`}>
          <NativeSelect id={`${id}-priority`} name="priority" defaultValue={order?.priority ?? "normal"} className="w-full">
            {(Object.keys(ORDER_PRIORITY_LABELS) as OrderPriority[]).map((p) => (
              <NativeSelectOption key={p} value={p}>
                {ORDER_PRIORITY_LABELS[p]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FormField>
        <FormField label="İhtiyaç tarihi (opsiyonel)" htmlFor={`${id}-needed`}>
          <Input id={`${id}-needed`} name="needed_by" type="date" min={todayIso()} defaultValue={order?.needed_by ?? ""} />
        </FormField>
      </div>

      <FormField label="Gerekçe (opsiyonel)" htmlFor={`${id}-why`}>
        <Textarea
          id={`${id}-why`}
          name="justification"
          rows={2}
          maxLength={1000}
          placeholder="Hangi alt sistem için, neden gerekli?"
          defaultValue={order?.justification ?? ""}
        />
      </FormField>

      <FormError message={state.error} />

      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="outline" onClick={onDone}>
          Vazgeç
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Kaydediliyor…" : order ? "Değişiklikleri Kaydet" : "Talebi Oluştur"}
        </Button>
      </div>
    </form>
  );
}
