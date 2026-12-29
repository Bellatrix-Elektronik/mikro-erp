"use client";

// Ekipman pencereleri; next/dynamic ile yalnızca açıldığında yüklenir.

import { useEffect, useState } from "react";
import { borrowEquipment, getLoanHistory, saveEquipment } from "@/app/actions/equipmentActions";
import { Modal } from "@/components/ui/Modal";
import { FormError, FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatDay } from "@/lib/budget";
import { DEFAULT_LOAN_DAYS, HISTORY_LIMIT, MAX_LOAN_DAYS, addDays } from "@/lib/equipment";
import { formatDate } from "@/lib/money";
import type { Equipment, EquipmentLoan } from "@/lib/supabase/database.types";
import { FormDialog } from "./FormDialog";

export function EquipmentDialog({ item, onClose }: { item: Equipment | null; onClose: () => void }) {
  return (
    <FormDialog title={item ? "Ekipmanı düzenle" : "Ekipman ekle"} action={saveEquipment} submitLabel="Ekipmanı kaydet" onClose={onClose}>
      <input type="hidden" name="id" value={item?.id ?? ""} />
      <FormField label="Ad" htmlFor="equipment-name">
        <Input id="equipment-name" name="name" required minLength={2} maxLength={150} defaultValue={item?.name} />
      </FormField>
      <FormField label="Yer (isteğe bağlı)" htmlFor="equipment-location">
        <Input id="equipment-location" name="location" maxLength={100} defaultValue={item?.location} />
      </FormField>
      <FormField label="Not (isteğe bağlı)" htmlFor="equipment-note">
        <Textarea id="equipment-note" name="note" rows={3} maxLength={500} defaultValue={item?.note} />
      </FormField>
    </FormDialog>
  );
}

export function BorrowDialog({ item, today, onClose }: { item: Equipment; today: string; onClose: () => void }) {
  return (
    <FormDialog title={`Ödünç al: ${item.name}`} action={borrowEquipment} submitLabel="Ödünç al" onClose={onClose}>
      <input type="hidden" name="id" value={item.id} />
      <FormField label="İade tarihi" htmlFor="borrow-due">
        <Input
          id="borrow-due"
          name="due_on"
          type="date"
          required
          min={today}
          max={addDays(today, MAX_LOAN_DAYS)}
          defaultValue={addDays(today, DEFAULT_LOAN_DAYS)}
        />
      </FormField>
      <FormField label="Not (isteğe bağlı)" htmlFor="borrow-note">
        <Input id="borrow-note" name="note" maxLength={300} />
      </FormField>
    </FormDialog>
  );
}

export function HistoryDialog({ item, names, onClose }: { item: Equipment; names: Record<string, string>; onClose: () => void }) {
  const [result, setResult] = useState<{ loans?: EquipmentLoan[]; error?: string }>();

  useEffect(() => {
    let active = true;
    getLoanHistory(item.id).then(
      (r) => active && setResult(r),
      () => active && setResult({ error: "Geçmiş yüklenemedi." }),
    );
    return () => {
      active = false;
    };
  }, [item.id]);

  const person = (id: string) => names[id] ?? "—";

  return (
    <Modal title={`Geçmiş: ${item.name}`} onClose={onClose}>
      {!result && (
        <p role="status" className="text-muted-foreground">
          Yükleniyor…
        </p>
      )}
      <FormError message={result?.error} />
      {result?.loans &&
        (result.loans.length === 0 ? (
          <p className="text-muted-foreground">Bu ekipman henüz ödünç alınmadı.</p>
        ) : (
          <>
            <ul className="divide-y">
              {result.loans.map((l) => (
                <li key={l.id} className="py-2">
                  <div className="font-medium break-words">{person(l.borrower_id)}</div>
                  <div className="text-xs text-muted-foreground tabular-nums">
                    Alındı {formatDate(l.taken_at)}, iade tarihi {formatDay(l.due_on)}
                  </div>
                  <div className="text-xs text-muted-foreground tabular-nums">
                    {l.returned_at
                      ? `İade edildi ${formatDate(l.returned_at)}${l.returned_by && l.returned_by !== l.borrower_id ? `, işaretleyen ${person(l.returned_by)}` : ""}`
                      : "Henüz iade edilmedi"}
                  </div>
                  {l.note && <div className="break-words text-muted-foreground">{l.note}</div>}
                </li>
              ))}
            </ul>
            {result.loans.length === HISTORY_LIMIT && <p className="text-xs text-muted-foreground">Son {HISTORY_LIMIT} kayıt.</p>}
          </>
        ))}
    </Modal>
  );
}
