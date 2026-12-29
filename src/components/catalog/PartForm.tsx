"use client";

import { useActionState, useEffect, useId } from "react";
import { createPart, updatePart, type PartFormState } from "@/app/actions/catalogActions";
import { centsToInput } from "@/lib/money";
import { TEAM_LABELS } from "@/lib/roles";
import type { Part, TeamType } from "@/lib/supabase/database.types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { FormError, FormField } from "@/components/ui/form-field";

interface PartFormProps {
  /** Düzenleme modunda mevcut parça; yoksa yeni standart parça tanımlanır. */
  part?: Part;
  onDone: () => void;
}

export function PartForm({ part, onDone }: PartFormProps) {
  const id = useId();
  const action = part ? updatePart.bind(null, part.id) : createPart;
  const [state, formAction, pending] = useActionState<PartFormState, FormData>(action, {});

  useEffect(() => {
    if (state.ok) onDone();
  }, [state.ok, onDone]);

  return (
    <form action={formAction} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Parça kodu" htmlFor={`${id}-code`}>
          <Input id={`${id}-code`} name="code" required minLength={2} maxLength={64} defaultValue={part?.code} placeholder="ELK-0001" />
        </FormField>
        <FormField label="Ekip" htmlFor={`${id}-dept`}>
          <NativeSelect id={`${id}-dept`} name="department" required defaultValue={part?.department ?? ""} className="w-full">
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
      </div>

      <FormField label="Parça adı" htmlFor={`${id}-name`}>
        <Input id={`${id}-name`} name="name" required minLength={2} maxLength={255} defaultValue={part?.name} />
      </FormField>

      <div className="grid grid-cols-2 gap-3">
        <FormField label="Kategori" htmlFor={`${id}-cat`}>
          <Input id={`${id}-cat`} name="category" required minLength={2} maxLength={100} defaultValue={part?.category} placeholder="Motor sürücü" />
        </FormField>
        <FormField label="Referans birim fiyat (TL)" htmlFor={`${id}-price`}>
          <Input
            id={`${id}-price`}
            name="unit_price"
            inputMode="decimal"
            required
            placeholder="1.250,00"
            defaultValue={part ? centsToInput(part.unit_price_cents) : ""}
          />
        </FormField>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <FormField label="Tedarikçi (isteğe bağlı)" htmlFor={`${id}-sup`}>
          <Input id={`${id}-sup`} name="supplier" maxLength={150} defaultValue={part?.supplier ?? ""} />
        </FormField>
        <FormField label="Stok durumu" htmlFor={`${id}-stock`}>
          <Input id={`${id}-stock`} name="stock_status" maxLength={50} defaultValue={part?.stock_status ?? "Onaylı Standart"} />
        </FormField>
      </div>

      <FormField label="Ürün bağlantısı (isteğe bağlı, talep için gerekli)" htmlFor={`${id}-url`}>
        <Input id={`${id}-url`} name="item_url" type="url" placeholder="https://" defaultValue={part?.item_url ?? ""} />
      </FormField>

      <FormField label="Açıklama (isteğe bağlı)" htmlFor={`${id}-desc`}>
        <Textarea id={`${id}-desc`} name="description" rows={2} defaultValue={part?.description ?? ""} />
      </FormField>

      <FormError message={state.error} />

      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="outline" onClick={onDone}>
          Vazgeç
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Kaydediliyor…" : part ? "Değişiklikleri kaydet" : "Parçayı ekle"}
        </Button>
      </div>
    </form>
  );
}
