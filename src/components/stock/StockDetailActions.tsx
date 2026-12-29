"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { Minus, Pencil, Plus, ShoppingCart } from "lucide-react";
import { StockDialogs, type StockDialog } from "@/components/stock/StockDialogs";
import { Button } from "@/components/ui/button";
import type { StockItem } from "@/lib/supabase/database.types";

/** Telefonda ekranın altında duran büyük Kullan / Ekle düğmeleri (kutudaki QR bu sayfayı açar). */
export function StockDetailActions({ item }: { item: StockItem }) {
  const [dialog, setDialog] = useState<StockDialog | null>(null);
  const close = useCallback(() => setDialog(null), []);

  return (
    <div className="space-y-3 print:hidden">
      <div className="grid grid-cols-2 gap-3 max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-10 max-sm:border-t max-sm:bg-card max-sm:p-3 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Button className="h-14 text-base" disabled={item.quantity === 0} onClick={() => setDialog({ kind: "use", item })}>
          <Minus strokeWidth={1.75} /> Kullan
        </Button>
        <Button variant="outline" className="h-14 text-base" onClick={() => setDialog({ kind: "add", item })}>
          <Plus strokeWidth={1.75} /> Ekle
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => setDialog({ kind: "edit", item })}>
          <Pencil strokeWidth={1.75} /> Düzenle
        </Button>
        <Button asChild variant="outline">
          <Link href={`/orders/new?stock=${item.id}`}>
            <ShoppingCart strokeWidth={1.75} /> Talep aç
          </Link>
        </Button>
      </div>
      <StockDialogs dialog={dialog} onClose={close} />
    </div>
  );
}
