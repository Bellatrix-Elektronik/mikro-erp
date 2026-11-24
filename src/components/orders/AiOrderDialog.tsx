"use client";

import { useState, useTransition } from "react";
import { parseOrderText } from "@/app/actions/aiOrderAction";
import { Modal } from "@/components/ui/Modal";
import { OrderForm } from "@/components/orders/OrderForm";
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
        <p className="mb-3 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-600">
          Bilgiler yazdığınız metinden çıkarıldı. Kaydetmeden önce {chooseTeam ? "departmanı, " : ""}ürün adını, adedi ve fiyatı kontrol edin.
          {draft.unit_price_cents === null && " Metinde fiyat bulunamadı; birim fiyatı girmeniz gerekiyor."}
        </p>
        <OrderForm chooseTeam={chooseTeam} initial={draft} onDone={onClose} />
        <button type="button" onClick={() => setDraft(null)} className="mt-2 text-xs text-zinc-500 underline hover:text-zinc-800">
          Metne geri dön
        </button>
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
        <label className="block space-y-1">
          <span className="text-xs font-medium text-zinc-700">Talep metni</span>
          <textarea
            required
            autoFocus
            rows={4}
            maxLength={MAX_LENGTH}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Örnek: 4 adet BTS7960 motor sürücü lazım, tanesi 385 TL"
            className="w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm focus:border-zinc-500 focus:outline-none"
          />
          <span className="block text-right text-xs text-zinc-400">
            {text.length}/{MAX_LENGTH}
          </span>
        </label>

        {error && (
          <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-50">
            Vazgeç
          </button>
          <button
            type="submit"
            disabled={pending || text.trim().length < 3}
            className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            {pending ? "Ayrıştırılıyor…" : "Devam"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
