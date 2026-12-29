"use client";

// Bütçe pencereleri. Sayfalar bunları next/dynamic ile yalnızca açıldığında yükler.

import { startTransition, useActionState, useEffect, useState, useTransition, type FormEvent, type ReactNode } from "react";
import {
  addDebtPayment,
  saveCashEntry,
  saveDebt,
  saveFoundationEntry,
  saveNote,
  updateBudgetSettings,
  type BudgetFormState,
} from "@/app/actions/budgetActions";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormError, FormField } from "@/components/ui/form-field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  CASH_SOURCE_LABELS,
  FOUNDATION_STATUS_LABELS,
  NOTE_KIND_LABELS,
  PAYMENT_METHOD_LABELS,
  debtRemaining,
  formatDay,
  purchaseDay,
} from "@/lib/budget";
import { centsToInput, formatTRY, todayIso } from "@/lib/money";
import type { CashEntry, Debt, FinanceNote, FoundationEntry, Order } from "@/lib/supabase/database.types";

type Action = (prev: BudgetFormState, form: FormData) => Promise<BudgetFormState>;
export type OrderOption = Pick<Order, "id" | "item_name" | "total_price_cents" | "ordered_at" | "created_at">;

function FormDialog({
  title,
  action,
  submitLabel,
  onClose,
  children,
}: {
  title: string;
  action: Action;
  submitLabel: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const [state, dispatch, pending] = useActionState(action, {});

  useEffect(() => {
    if (state.ok) onClose();
  }, [state, onClose]);

  // <form action> hata durumunda da alanları sıfırlar; bu yüzden onSubmit kullanılır.
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => dispatch(data));
  }

  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        {children}
        <FormError message={state.error} />
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={onClose}>
            Vazgeç
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? "Kaydediliyor…" : submitLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function Select({ id, name, label, options, ...props }: { id: string; name: string; label: string; options: Record<string, string> } & Omit<React.ComponentProps<"select">, "size">) {
  return (
    <FormField label={label} htmlFor={id}>
      <NativeSelect id={id} name={name} className="w-full" {...props}>
        {Object.entries(options).map(([value, text]) => (
          <NativeSelectOption key={value} value={value}>
            {text}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </FormField>
  );
}

function AmountField({ id, name = "amount", label = "Tutar (TL)", cents, required = true }: { id: string; name?: string; label?: string; cents?: number | null; required?: boolean }) {
  return (
    <FormField label={label} htmlFor={id}>
      <Input id={id} name={name} inputMode="decimal" required={required} defaultValue={cents == null ? "" : centsToInput(cents)} placeholder="0,00" />
    </FormField>
  );
}

function DateField({ id, name, label, value }: { id: string; name: string; label: string; value: string }) {
  return (
    <FormField label={label} htmlFor={id}>
      <Input id={id} name={name} type="date" defaultValue={value} />
    </FormField>
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  action,
  onClose,
}: {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  action: () => Promise<BudgetFormState>;
  onClose: () => void;
}) {
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  return (
    <Modal title={title} onClose={onClose}>
      <p>{message}</p>
      <FormError message={error} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          Vazgeç
        </Button>
        <Button
          type="button"
          variant="destructive"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const result = await action();
              if (result.ok) onClose();
              else setError(result.error);
            })
          }
        >
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

export function SettingsDialog({ seasonName, limitCents, onClose }: { seasonName: string; limitCents: number; onClose: () => void }) {
  return (
    <FormDialog title="Sezon ayarları" action={updateBudgetSettings} submitLabel="Ayarları kaydet" onClose={onClose}>
      <FormField label="Sezon adı" htmlFor="season-name">
        <Input id="season-name" name="season_name" required minLength={2} maxLength={100} defaultValue={seasonName} />
      </FormField>
      <AmountField id="season-limit" name="total_limit" label="Sezon tavanı (TL)" cents={limitCents} />
      <p className="text-xs text-muted-foreground">Tavan, taahhüt edilen siparişlerin toplamının altına indirilemez.</p>
    </FormDialog>
  );
}

export function CashDialog({ entry, onClose }: { entry: CashEntry | null; onClose: () => void }) {
  const [direction, setDirection] = useState<"in" | "out">(entry?.direction ?? "in");
  return (
    <FormDialog title={entry ? "Kasa kaydını düzenle" : "Kasa kaydı ekle"} action={saveCashEntry} submitLabel="Kaydet" onClose={onClose}>
      <input type="hidden" name="id" value={entry?.id ?? ""} />
      <Select
        id="cash-direction"
        name="direction"
        label="Yön"
        options={{ in: "Gelen para", out: "Giden para" }}
        value={direction}
        onChange={(e) => setDirection(e.target.value as "in" | "out")}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <AmountField id="cash-amount" cents={entry?.amount_cents} />
        <DateField id="cash-date" name="occurred_on" label="Tarih" value={entry?.occurred_on ?? todayIso()} />
      </div>
      <FormField label={direction === "in" ? "Kim getirdi" : "Kim harcadı"} htmlFor="cash-party">
        <Input id="cash-party" name="party" required minLength={2} maxLength={150} defaultValue={entry?.party} />
      </FormField>
      <Select id="cash-source" name="source" label="Kaynak" options={CASH_SOURCE_LABELS} defaultValue={entry?.source ?? "sponsor"} />
      <FormField label="Açıklama (isteğe bağlı)" htmlFor="cash-description">
        <Input id="cash-description" name="description" maxLength={500} defaultValue={entry?.description} />
      </FormField>
    </FormDialog>
  );
}

export function NoteDialog({ note, onClose }: { note: FinanceNote | null; onClose: () => void }) {
  return (
    <FormDialog title={note ? "Notu düzenle" : "Not ekle"} action={saveNote} submitLabel="Notu kaydet" onClose={onClose}>
      <input type="hidden" name="id" value={note?.id ?? ""} />
      <Select id="note-kind" name="kind" label="Tür" options={NOTE_KIND_LABELS} defaultValue={note?.kind ?? "general"} />
      <FormField label="Başlık" htmlFor="note-title">
        <Input id="note-title" name="title" required minLength={2} maxLength={150} defaultValue={note?.title} />
      </FormField>
      <FormField label="Not" htmlFor="note-body">
        <Textarea id="note-body" name="body" rows={5} maxLength={4000} defaultValue={note?.body} />
      </FormField>
      <div className="grid gap-3 sm:grid-cols-2">
        <AmountField id="note-amount" label="Tutar (isteğe bağlı)" cents={note?.amount_cents} required={false} />
        <DateField id="note-date" name="noted_on" label="Tarih" value={note?.noted_on ?? todayIso()} />
      </div>
    </FormDialog>
  );
}

export function DebtDialog({ debt, onClose }: { debt: Debt | null; onClose: () => void }) {
  return (
    <FormDialog title={debt ? "Borç veya alacağı düzenle" : "Borç veya alacak ekle"} action={saveDebt} submitLabel="Kaydet" onClose={onClose}>
      <input type="hidden" name="id" value={debt?.id ?? ""} />
      <Select
        id="debt-direction"
        name="direction"
        label="Tür"
        options={{ payable: "Takımın borcu", receivable: "Takımın alacağı" }}
        defaultValue={debt?.direction ?? "payable"}
      />
      <FormField label="Kişi veya kurum" htmlFor="debt-party">
        <Input id="debt-party" name="party" required minLength={2} maxLength={150} defaultValue={debt?.party} />
      </FormField>
      <div className="grid gap-3 sm:grid-cols-2">
        <AmountField id="debt-amount" label="Toplam tutar (TL)" cents={debt?.amount_cents} />
        <AmountField id="debt-paid" name="paid" label="Ödenen (TL)" cents={debt?.paid_cents ?? 0} required={false} />
      </div>
      <DateField id="debt-due" name="due_on" label="Son ödeme tarihi (isteğe bağlı)" value={debt?.due_on ?? ""} />
      <FormField label="Açıklama (isteğe bağlı)" htmlFor="debt-description">
        <Input id="debt-description" name="description" maxLength={500} defaultValue={debt?.description} />
      </FormField>
    </FormDialog>
  );
}

export function PaymentDialog({ debt, onClose }: { debt: Debt; onClose: () => void }) {
  return (
    <FormDialog title={`Ödeme ekle: ${debt.party}`} action={addDebtPayment} submitLabel="Ödemeyi ekle" onClose={onClose}>
      <input type="hidden" name="id" value={debt.id} />
      <p className="text-muted-foreground">
        Kalan: <span className="tabular-nums">{formatTRY(debtRemaining(debt))}</span>
      </p>
      <AmountField id="debt-payment" name="payment" label="Ödeme tutarı (TL)" />
    </FormDialog>
  );
}

/** prefill: siparişten eklerken dolu gelen alanlar; id yoksa yeni satır. */
export function FoundationDialog({
  entry,
  prefill,
  orders,
  onClose,
}: {
  entry: FoundationEntry | null;
  prefill?: OrderOption;
  orders: OrderOption[];
  onClose: () => void;
}) {
  return (
    <FormDialog title={entry ? "Satırı düzenle" : "Vakıf tablosuna satır ekle"} action={saveFoundationEntry} submitLabel="Satırı kaydet" onClose={onClose}>
      <input type="hidden" name="id" value={entry?.id ?? ""} />
      <div className="grid gap-3 sm:grid-cols-2">
        <DateField id="f-date" name="entry_date" label="Tarih" value={entry?.entry_date ?? todayIso()} />
        <FormField label="Belge no" htmlFor="f-doc">
          <Input id="f-doc" name="document_no" maxLength={64} defaultValue={entry?.document_no} />
        </FormField>
      </div>
      <FormField label="Firma" htmlFor="f-supplier">
        <Input id="f-supplier" name="supplier" required minLength={2} maxLength={150} defaultValue={entry?.supplier} />
      </FormField>
      <FormField label="Açıklama" htmlFor="f-description">
        <Input id="f-description" name="description" maxLength={500} defaultValue={entry?.description ?? prefill?.item_name} />
      </FormField>
      <div className="grid gap-3 sm:grid-cols-2">
        <AmountField id="f-amount" cents={entry?.amount_cents ?? prefill?.total_price_cents} />
        <Select id="f-method" name="payment_method" label="Ödeme şekli" options={PAYMENT_METHOD_LABELS} defaultValue={entry?.payment_method ?? "transfer"} />
      </div>
      <Select id="f-status" name="status" label="Durum" options={FOUNDATION_STATUS_LABELS} defaultValue={entry?.status ?? "draft"} />
      <FormField label="İlgili sipariş (isteğe bağlı)" htmlFor="f-order">
        <NativeSelect id="f-order" name="order_id" className="w-full" defaultValue={entry?.order_id ?? prefill?.id ?? ""}>
          <NativeSelectOption value="">Yok</NativeSelectOption>
          {orders.map((o) => (
            <NativeSelectOption key={o.id} value={o.id}>
              {formatDay(purchaseDay(o))} · {o.item_name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </FormField>
    </FormDialog>
  );
}

export function OrderPickDialog({ orders, onPick, onClose }: { orders: OrderOption[]; onPick: (order: OrderOption) => void; onClose: () => void }) {
  return (
    <Modal title="Siparişten ekle" size="lg" onClose={onClose}>
      {orders.length === 0 ? (
        <p className="text-muted-foreground">Satın alınmış siparişlerin tamamı tabloda.</p>
      ) : (
        <ul className="divide-y">
          {orders.map((o) => (
            <li key={o.id} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <div className="truncate font-medium">{o.item_name}</div>
                <div className="text-xs text-muted-foreground tabular-nums">
                  {formatDay(purchaseDay(o))} · {o.total_price_cents === null ? "Fiyat yok" : formatTRY(o.total_price_cents)}
                </div>
              </div>
              <Button type="button" variant="outline" size="sm" aria-label={`${o.item_name} siparişini seç`} onClick={() => onPick(o)}>
                Seç
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
