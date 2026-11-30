"use client";

import { useState, useTransition } from "react";
import { parseOrderText } from "@/app/actions/aiOrderAction";
import { Modal } from "@/components/ui/Modal";
import { OrderForm } from "@/components/orders/OrderForm";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { FormError, FormField } from "@/components/ui/form-field";
import type { OrderDraft } from "@/lib/geminiOrderParser";

const MAX_LENGTH = 1000;

/**
 * İki adımlı metinden talep: (1) serbest metin yazılır ve ayrıştırılır,
 * (2) çıkan taslak standart sipariş formunda düzenlenebilir önizleme olarak açılır.
 * Kayıt yalnızca kullanıcı formu gönderdiğinde, standart createOrder akışıyla yapılır.
 */
export function AiOrderDialog({ chooseTeam, onClose }: { chooseTeam: boolean; onClose: () => void }) {
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<OrderDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (draft) {
    return (
      <Modal title="Talebi Kontrol Et" onClose={onClose}>
        <p className="mb-3 rounded-md border border-border bg-muted px-3 py-2 text-xs text-muted-foreground">
          Bilgiler yazdığınız metinden çıkarıldı. Kaydetmeden önce {chooseTeam ? "departmanı, " : ""}ürün adını, adedi ve fiyatı kontrol edin.
          {draft.unit_price_cents === null && " Metinde fiyat bulunamadı; birim fiyatı girmeniz gerekiyor."}
        </p>
        <OrderForm chooseTeam={chooseTeam} initial={draft} onDone={onClose} />
        <Button type="button" variant="link" size="sm" onClick={() => setDraft(null)} className="px-0 text-muted-foreground">
          Metne geri dön
        </Button>
      </Modal>
    );
  }

  return (
    <Modal title="Metinden Sipariş Talebi" onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          startTransition(async () => {
            const result = await parseOrderText(text);
            if (result.ok && result.draft) setDraft(result.draft);
            else setError(result.error ?? "Metin ayrıştırılamadı.");
          });
        }}
      >
        <FormField label="Talep metni" htmlFor="ai-order-text">
          <Textarea
            id="ai-order-text"
            required
            autoFocus
            rows={4}
            maxLength={MAX_LENGTH}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Örnek: 4 adet BTS7960 motor sürücü lazım, tanesi 385 TL"
          />
          <span className="block text-right text-xs text-muted-foreground">
            {text.length}/{MAX_LENGTH}
          </span>
        </FormField>

        <FormError message={error ?? undefined} />

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Vazgeç
          </Button>
          <Button type="submit" disabled={pending || text.trim().length < 3}>
            {pending ? "Ayrıştırılıyor…" : "Devam"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
