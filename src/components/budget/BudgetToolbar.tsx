"use client";

import { useActionState, useCallback, useEffect, useState } from "react";
import { Printer, Settings2 } from "lucide-react";
import { updateBudgetSettings, type BudgetFormState } from "@/app/actions/budgetActions";
import { Modal } from "@/components/ui/Modal";
import { ExcelExportButton } from "@/components/ui/ExcelExportButton";
import type { ExcelSheetSpec } from "@/lib/excelExport";
import { centsToInput } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormError, FormField } from "@/components/ui/form-field";

interface BudgetToolbarProps {
  canEdit: boolean;
  seasonName: string;
  limitCents: number;
  exportFileName: string;
  exportSheets: ExcelSheetSpec[];
}

/** Excel, Yazdır / PDF ve (yetkiliyse) bütçe ayarı düğmeleri. Yazdırmada gizlenir. */
export function BudgetToolbar({ canEdit, seasonName, limitCents, exportFileName, exportSheets }: BudgetToolbarProps) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  return (
    <div className="flex items-start gap-2 print:hidden">
      <ExcelExportButton fileName={exportFileName} sheets={exportSheets} />
      {canEdit && (
        <Button type="button" variant="outline" onClick={() => setOpen(true)}>
          <Settings2 strokeWidth={1.75} />
          Bütçe Ayarı
        </Button>
      )}
      <Button type="button" variant="outline" onClick={() => window.print()}>
        <Printer strokeWidth={1.75} />
        Yazdır / PDF
      </Button>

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
      <FormField label="Sezon adı" htmlFor="budget-season">
        <Input id="budget-season" name="season_name" required minLength={2} maxLength={100} defaultValue={seasonName} />
      </FormField>
      <FormField label="Toplam bütçe limiti (TL)" htmlFor="budget-limit">
        <Input id="budget-limit" name="total_limit" inputMode="decimal" required defaultValue={centsToInput(limitCents)} />
        <span className="block text-xs text-muted-foreground">
          Limit, onaylanmış ve satın alınmış siparişlerin toplamının altına düşürülemez.
        </span>
      </FormField>

      <FormError message={state.error} />

      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="outline" onClick={onDone}>
          Vazgeç
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Kaydediliyor…" : "Kaydet"}
        </Button>
      </div>
    </form>
  );
}
