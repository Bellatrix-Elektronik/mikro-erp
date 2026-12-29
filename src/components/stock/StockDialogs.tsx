"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import { moveStock, saveStockItem, type StockResult } from "@/app/actions/stockActions";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { FormError, FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { MAX_STOCK } from "@/lib/stock";
import type { StockItem } from "@/lib/supabase/database.types";

export type StockDialog = { kind: "use" | "add" | "edit"; item: StockItem } | { kind: "create" };

const toCount = (v: string) => (/^\d+$/.test(v.trim()) ? Number(v.trim()) : NaN);

/** Kullan / Ekle / Düzenle / Yeni parça pencereleri. */
export function StockDialogs({ dialog, onClose }: { dialog: StockDialog | null; onClose: () => void }) {
  if (!dialog) return null;
  if (dialog.kind === "use" || dialog.kind === "add") {
    return (
      <Modal title={dialog.kind === "use" ? "Stoktan kullan" : "Stoğa ekle"} onClose={onClose}>
        <MoveForm item={dialog.item} use={dialog.kind === "use"} onDone={onClose} />
      </Modal>
    );
  }
  return (
    <Modal title={dialog.kind === "edit" ? "Parçayı düzenle" : "Yeni parça"} onClose={onClose}>
      <ItemForm item={dialog.kind === "edit" ? dialog.item : undefined} onDone={onClose} />
    </Modal>
  );
}

function useSubmit(action: () => Promise<StockResult>, onDone: () => void) {
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(undefined);
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) onDone();
        else setError(result.error);
      } catch {
        setError("İşlem yapılamadı. Bağlantınızı kontrol edip yeniden deneyin.");
      }
    });
  };
  return { error, pending, submit };
}

function Footer({ pending, label, onDone }: { pending: boolean; label: string; onDone: () => void }) {
  return (
    <div className="flex justify-end gap-2 pt-1">
      <Button type="button" variant="outline" onClick={onDone}>
        Vazgeç
      </Button>
      <Button type="submit" disabled={pending}>
        {pending ? "Kaydediliyor…" : label}
      </Button>
    </div>
  );
}

function MoveForm({ item, use, onDone }: { item: StockItem; use: boolean; onDone: () => void }) {
  const id = useId();
  const [amount, setAmount] = useState("1");
  const [note, setNote] = useState("");
  const { error, pending, submit } = useSubmit(() => moveStock(item.id, (use ? -1 : 1) * toCount(amount), note), onDone);

  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="break-words">
        <span className="font-medium">{item.name}</span> <span className="text-muted-foreground">(stokta {item.quantity} adet)</span>
      </p>
      <FormField label="Adet" htmlFor={`${id}-amount`}>
        <Input
          id={`${id}-amount`}
          type="number"
          inputMode="numeric"
          required
          min={1}
          max={use ? item.quantity : MAX_STOCK}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </FormField>
      <FormField label="Not (isteğe bağlı)" htmlFor={`${id}-note`}>
        <Input id={`${id}-note`} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder={use ? "Nerede kullanıldı?" : "Nereden geldi?"} />
      </FormField>
      <FormError message={error} />
      <Footer pending={pending} label={use ? "Stoktan düş" : "Stoğa ekle"} onDone={onDone} />
    </form>
  );
}

function ItemForm({ item, onDone }: { item?: StockItem; onDone: () => void }) {
  const id = useId();
  const [form, setForm] = useState({
    name: item?.name ?? "",
    code: item?.code ?? "",
    location: item?.location ?? "",
    min: item?.min_quantity?.toString() ?? "",
    quantity: "0",
  });
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const { error, pending, submit } = useSubmit(
    () =>
      saveStockItem(item?.id ?? null, {
        name: form.name,
        code: form.code,
        location: form.location,
        min_quantity: form.min.trim() ? toCount(form.min) : null,
        quantity: item ? undefined : toCount(form.quantity),
      }),
    onDone,
  );

  return (
    <form onSubmit={submit} className="space-y-3">
      <FormField label="Parça adı" htmlFor={`${id}-name`}>
        <Input id={`${id}-name`} required minLength={2} maxLength={255} value={form.name} onChange={(e) => set({ name: e.target.value })} />
      </FormField>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Kod (isteğe bağlı)" htmlFor={`${id}-code`}>
          <Input id={`${id}-code`} maxLength={64} value={form.code} onChange={(e) => set({ code: e.target.value })} />
        </FormField>
        <FormField label="Yer" htmlFor={`${id}-location`}>
          <Input id={`${id}-location`} maxLength={100} value={form.location} onChange={(e) => set({ location: e.target.value })} placeholder="Dolap 2, kutu 4" />
        </FormField>
        <FormField label="Alt sınır (isteğe bağlı)" htmlFor={`${id}-min`}>
          <Input id={`${id}-min`} type="number" inputMode="numeric" min={1} max={MAX_STOCK} value={form.min} onChange={(e) => set({ min: e.target.value })} />
        </FormField>
        {!item && (
          <FormField label="Başlangıç miktarı" htmlFor={`${id}-quantity`}>
            <Input
              id={`${id}-quantity`}
              type="number"
              inputMode="numeric"
              required
              min={0}
              max={MAX_STOCK}
              value={form.quantity}
              onChange={(e) => set({ quantity: e.target.value })}
            />
          </FormField>
        )}
      </div>
      <FormError message={error} />
      <Footer pending={pending} label={item ? "Değişiklikleri kaydet" : "Parçayı ekle"} onDone={onDone} />
    </form>
  );
}
