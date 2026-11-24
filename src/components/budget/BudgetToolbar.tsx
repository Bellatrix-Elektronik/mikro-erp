"use client";

import { useActionState, useCallback, useEffect, useState } from "react";
import { Printer, Settings2 } from "lucide-react";
import { updateBudgetSettings, type BudgetFormState } from "@/app/actions/budgetActions";
import { Modal } from "@/components/ui/Modal";
import { centsToInput } from "@/lib/money";

interface BudgetToolbarProps {
  canEdit: boolean;
  seasonName: string;
  limitCents: number;
}

const inputClass =
  "w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm focus:border-zinc-500 focus:outline-none";
const btn =
  "inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-700 hover:bg-zinc-50";

/** Yazdır / PDF ve (yetkiliyse) bütçe ayarı düğmeleri. Yazdırmada gizlenir. */
export function BudgetToolbar({ canEdit, seasonName, limitCents }: BudgetToolbarProps) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  return (
    <div className="flex gap-2 print:hidden">
      {canEdit && (
        <button type="button" className={btn} onClick={() => setOpen(true)}>
          <Settings2 className="h-4 w-4" strokeWidth={1.75} />
          Bütçe Ayarı
        </button>
      )}
      <button type="button" className={btn} onClick={() => window.print()}>
        <Printer className="h-4 w-4" strokeWidth={1.75} />
        Yazdır / PDF
      </button>

      {open && (
        <Modal title="Sezonluk Bütçe Ayarı" onClose={close}>
          <BudgetSettingsForm seasonName={seasonName} limitCents={limitCents} onDone={close} />
        </Modal>
      )}
    </div>
  );
}

function BudgetSettingsForm({ seasonName, limitCents, onDone }: { seasonName: string; limitCents: number; onDone: () => void }) {
  const [state, formAction, pending] = useActionState<BudgetFormState, FormData>(updateBudgetSettings, {});

  useEffect(() => {
    if (state.ok) onDone();
  }, [state.ok, onDone]);

  return (
    <form action={formAction} className="space-y-3">
      <label className="block space-y-1">
        <span className="text-xs font-medium text-zinc-700">Sezon adı</span>
        <input name="season_name" required minLength={2} maxLength={100} defaultValue={seasonName} className={inputClass} />
      </label>
      <label className="block space-y-1">
        <span className="text-xs font-medium text-zinc-700">Toplam bütçe limiti (TL)</span>
        <input name="total_limit" inputMode="decimal" required defaultValue={centsToInput(limitCents)} className={inputClass} />
        <span className="block text-xs text-zinc-500">
          Limit, onaylanmış ve satın alınmış siparişlerin toplamının altına düşürülemez.
        </span>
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
          {pending ? "Kaydediliyor…" : "Kaydet"}
        </button>
      </div>
    </form>
  );
}
