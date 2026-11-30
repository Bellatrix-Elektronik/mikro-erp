"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import {
  Check,
  CircleDot,
  MessageSquare,
  PackageCheck,
  Pencil,
  ReceiptText,
  ShoppingCart,
  X,
  type LucideIcon,
} from "lucide-react";
import { addOrderComment, getOrderActivity, type OrderActivityItem } from "@/app/actions/orderActions";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/ui/form-field";
import { formatTRY } from "@/lib/money";
import type { Order, OrderEventKind } from "@/lib/supabase/database.types";

const MAX_COMMENT = 1000;

// passive: işlemi yapan kişi kayıtlı değilse (eski siparişlerden geriye dönük üretilen olaylar) kullanılan metin.
const EVENT_TEXT: Record<OrderEventKind, { label: string; passive: string; icon: LucideIcon; tone: string }> = {
  created: { label: "talep oluşturdu", passive: "Talep oluşturuldu", icon: CircleDot, tone: "text-yellow-200" },
  updated: { label: "talebi düzenledi", passive: "Talep düzenlendi", icon: Pencil, tone: "text-muted-foreground" },
  approved: { label: "onayladı", passive: "Onaylandı", icon: Check, tone: "text-cyan-200" },
  ordered: { label: "satın alındı olarak işaretledi", passive: "Satın alındı", icon: ShoppingCart, tone: "text-indigo-200" },
  delivered: { label: "teslim aldı", passive: "Teslim alındı", icon: PackageCheck, tone: "text-emerald-200" },
  rejected: { label: "reddetti", passive: "Reddedildi", icon: X, tone: "text-red-300" },
  price_changed: { label: "fatura tutarını güncelledi", passive: "Fatura tutarı güncellendi", icon: ReceiptText, tone: "text-muted-foreground" },
  comment: { label: "", passive: "Yorum", icon: MessageSquare, tone: "text-orbit" },
};

const DATE_TIME = new Intl.DateTimeFormat("tr-TR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Istanbul",
});

function EventLine({ item }: { item: OrderActivityItem }) {
  const meta = EVENT_TEXT[item.kind];
  const Icon = meta.icon;
  const priceChanged = item.from_cents !== null && item.to_cents !== null && item.from_cents !== item.to_cents;

  return (
    <li className="relative flex gap-3 pb-4 last:pb-0">
      <span className="relative z-10 mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border bg-card">
        <Icon className={`h-3.5 w-3.5 ${meta.tone}`} strokeWidth={1.75} aria-hidden />
      </span>
      <div className="min-w-0 flex-1 text-sm">
        <div className="flex flex-wrap items-baseline gap-x-2">
          {item.actor ? (
            <>
              <span className="font-medium">{item.actor}</span>
              {meta.label && <span className="text-muted-foreground">{meta.label}</span>}
            </>
          ) : (
            <span className="text-muted-foreground">{meta.passive}</span>
          )}
          <time className="text-xs text-muted-foreground/80" dateTime={item.created_at}>
            {DATE_TIME.format(new Date(item.created_at))}
          </time>
        </div>
        {priceChanged && (
          <div className="text-xs text-muted-foreground tabular-nums">
            Tutar <span className="line-through">{formatTRY(item.from_cents!)}</span> → {formatTRY(item.to_cents!)}
          </div>
        )}
        {item.body && (
          <p
            className={`mt-1 whitespace-pre-line rounded-md px-3 py-2 ${
              item.kind === "rejected" ? "bg-red-400/10 text-red-200" : "bg-muted"
            }`}
          >
            {item.body}
          </p>
        )}
      </div>
    </li>
  );
}

/** Siparişin zaman çizelgesi (kim, ne zaman, ne yaptı) ve yorumları. Siparişi görebilen herkes yorum yazabilir. */
export function OrderActivityDialog({ order, onClose }: { order: Order; onClose: () => void }) {
  const [items, setItems] = useState<OrderActivityItem[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const applyResult = useCallback((result: Awaited<ReturnType<typeof getOrderActivity>>) => {
    if (result.ok) {
      setItems(result.items ?? []);
      setLoadError(null);
    } else {
      setLoadError(result.error ?? "Geçmiş yüklenemedi.");
    }
  }, []);

  useEffect(() => {
    let active = true;
    getOrderActivity(order.id).then((result) => {
      if (active) applyResult(result);
    });
    return () => {
      active = false;
    };
  }, [order.id, applyResult]);

  return (
    <Modal title="Sipariş Geçmişi" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm">
          <span className="font-medium">{order.item_name}</span>
          <span className="text-muted-foreground">, {order.quantity} adet</span>
        </p>

        {loadError && <FormError message={loadError} />}
        {!items && !loadError && <p className="text-sm text-muted-foreground">Yükleniyor…</p>}
        {items && items.length === 0 && <p className="text-sm text-muted-foreground">Henüz kayıt yok.</p>}
        {items && items.length > 0 && (
          <ol className="relative max-h-80 overflow-y-auto pr-1 before:absolute before:top-3 before:bottom-3 before:left-3 before:w-px before:bg-border">
            {items.map((item) => (
              <EventLine key={item.id} item={item} />
            ))}
          </ol>
        )}

        <form
          className="space-y-2 border-t border-border pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            startTransition(async () => {
              const result = await addOrderComment(order.id, comment);
              if (!result.ok) {
                setError(result.error ?? "Yorum eklenemedi.");
                return;
              }
              setComment("");
              applyResult(await getOrderActivity(order.id));
            });
          }}
        >
          <label htmlFor="order-comment" className="text-sm font-medium">
            Yorum ekle
          </label>
          <Textarea
            id="order-comment"
            name="comment"
            rows={2}
            maxLength={MAX_COMMENT}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Soru, tedarikçi notu veya kargo bilgisi"
          />
          <FormError message={error ?? undefined} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Kapat
            </Button>
            <Button type="submit" disabled={pending || !comment.trim()}>
              {pending ? "Gönderiliyor…" : "Yorum Ekle"}
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
