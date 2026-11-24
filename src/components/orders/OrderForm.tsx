"use client";

import { useActionState, useEffect, useState } from "react";
import { createOrder, updatePendingOrder, type OrderFormState } from "@/app/actions/orderActions";
import { centsToInput, formatTRY, parseTRYToCents } from "@/lib/money";
import { TEAM_LABELS } from "@/lib/roles";
import type { Order, TeamType } from "@/lib/supabase/database.types";

interface OrderFormProps {
  /** Düzenleme modunda beklemedeki sipariş; yoksa yeni talep oluşturulur. */
  order?: Order;
  /** Kaptan / Koordinatör sipariş açarken departman seçer (İş Kuralı 1). */
  chooseTeam: boolean;
  /** Yeni talepte forma önceden doldurulacak değerler (örn. metinden çıkarılan taslak). */
  initial?: { item_name: string; item_url: string | null; quantity: number; unit_price_cents: number | null; team?: TeamType | null };
  onDone: () => void;
}

const inputClass =
  "w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm focus:border-zinc-500 focus:outline-none";

export function OrderForm({ order, chooseTeam, initial, onDone }: OrderFormProps) {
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
        <label className="block space-y-1">
          <span className="text-xs font-medium text-zinc-700">Departman</span>
          <select name="team" required defaultValue={initial?.team ?? ""} className={inputClass}>
            <option value="" disabled>
              Seçiniz
            </option>
            {(Object.keys(TEAM_LABELS) as TeamType[]).map((t) => (
              <option key={t} value={t}>
                {TEAM_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
      )}

      <label className="block space-y-1">
        <span className="text-xs font-medium text-zinc-700">Ürün adı</span>
        <input name="item_name" required minLength={2} maxLength={255} defaultValue={order?.item_name ?? initial?.item_name} className={inputClass} />
      </label>

      <label className="block space-y-1">
        <span className="text-xs font-medium text-zinc-700">Ürün bağlantısı (opsiyonel)</span>
        <input
          name="item_url"
          type="url"
          placeholder="https://"
          defaultValue={order?.item_url ?? initial?.item_url ?? ""}
          className={inputClass}
        />
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-zinc-700">Adet</span>
          <input
            name="quantity"
            type="number"
            min={1}
            max={100000}
            step={1}
            required
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            className={inputClass}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-zinc-700">Birim fiyat (TL)</span>
          <input
            name="unit_price"
            inputMode="decimal"
            placeholder="1.250,00"
            required
            value={unitPrice}
            onChange={(e) => setUnitPrice(e.target.value)}
            className={inputClass}
          />
        </label>
      </div>

      <div className="flex items-center justify-between rounded-md bg-zinc-50 px-3 py-2 text-sm">
        <span className="text-zinc-600">Tahmini toplam</span>
        <span className="font-medium tabular-nums">{total !== null ? formatTRY(total) : "—"}</span>
      </div>

      {state.error && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </p>
      )}

      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onDone} className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-50">
          Vazgeç
        </button>
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
        >
          {pending ? "Kaydediliyor…" : order ? "Değişiklikleri Kaydet" : "Talebi Oluştur"}
        </button>
      </div>
    </form>
  );
}
