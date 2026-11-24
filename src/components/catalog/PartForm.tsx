"use client";

import { useActionState, useEffect } from "react";
import { createPart, updatePart, type PartFormState } from "@/app/actions/catalogActions";
import { centsToInput } from "@/lib/money";
import { TEAM_LABELS } from "@/lib/roles";
import type { Part, TeamType } from "@/lib/supabase/database.types";

interface PartFormProps {
  /** Düzenleme modunda mevcut parça; yoksa yeni standart parça tanımlanır. */
  part?: Part;
  onDone: () => void;
}

const inputClass =
  "w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm focus:border-zinc-500 focus:outline-none";
const labelText = "text-xs font-medium text-zinc-700";

export function PartForm({ part, onDone }: PartFormProps) {
  const action = part ? updatePart.bind(null, part.id) : createPart;
  const [state, formAction, pending] = useActionState<PartFormState, FormData>(action, {});

  useEffect(() => {
    if (state.ok) onDone();
  }, [state.ok, onDone]);

  return (
    <form action={formAction} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1">
          <span className={labelText}>Parça kodu</span>
          <input name="code" required minLength={2} maxLength={64} defaultValue={part?.code} placeholder="ELK-0001" className={inputClass} />
        </label>
        <label className="block space-y-1">
          <span className={labelText}>Departman</span>
          <select name="department" required defaultValue={part?.department ?? ""} className={inputClass}>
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
      </div>

      <label className="block space-y-1">
        <span className={labelText}>Parça adı</span>
        <input name="name" required minLength={2} maxLength={255} defaultValue={part?.name} className={inputClass} />
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1">
          <span className={labelText}>Kategori</span>
          <input name="category" required minLength={2} maxLength={100} defaultValue={part?.category} placeholder="Motor sürücü" className={inputClass} />
        </label>
        <label className="block space-y-1">
          <span className={labelText}>Referans birim fiyat (TL)</span>
          <input
            name="unit_price"
            inputMode="decimal"
            required
            placeholder="1.250,00"
            defaultValue={part ? centsToInput(part.unit_price_cents) : ""}
            className={inputClass}
          />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1">
          <span className={labelText}>Tedarikçi (opsiyonel)</span>
          <input name="supplier" maxLength={150} defaultValue={part?.supplier ?? ""} className={inputClass} />
        </label>
        <label className="block space-y-1">
          <span className={labelText}>Stok durumu</span>
          <input name="stock_status" maxLength={50} defaultValue={part?.stock_status ?? "Onaylı Standart"} className={inputClass} />
        </label>
      </div>

      <label className="block space-y-1">
        <span className={labelText}>Ürün bağlantısı (opsiyonel)</span>
        <input name="item_url" type="url" placeholder="https://" defaultValue={part?.item_url ?? ""} className={inputClass} />
      </label>

      <label className="block space-y-1">
        <span className={labelText}>Açıklama (opsiyonel)</span>
        <textarea name="description" rows={2} defaultValue={part?.description ?? ""} className={inputClass} />
      </label>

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
          {pending ? "Kaydediliyor…" : part ? "Değişiklikleri Kaydet" : "Parçayı Ekle"}
        </button>
      </div>
    </form>
  );
}
