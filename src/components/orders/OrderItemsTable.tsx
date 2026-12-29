// Sipariş kalemleri, başlığa göre gruplu ve ara toplamlı. Tablo dar ekranda kendi içinde kayar.

import { Fragment } from "react";
import { ExternalLink } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatTRY } from "@/lib/money";
import { groupItems, lineTotal, sumItems } from "@/lib/orderEvents";
import type { OrderItem, OrderStatus } from "@/lib/supabase/database.types";

const money = (cents: number | null) => (cents === null ? "Fiyat yok" : formatTRY(cents));
const NUM = "px-3 py-2 text-right tabular-nums";

export function OrderItemsTable({ items, total, status }: { items: OrderItem[]; total: number | null; status: OrderStatus }) {
  const sum = sumItems(items);
  const unpriced = items.filter((i) => i.unit_price_cents === null).length;
  const purchased = status === "ordered" || status === "delivered";
  const actual = purchased && total !== null && (total !== sum || unpriced > 0);

  return (
    <>
      <Table>
        <TableHeader className="bg-muted/50">
          <TableRow className="hover:bg-transparent">
            {["Kod", "Ürün", "Adet", "Birim fiyat", "Tutar"].map((h, i) => (
              <TableHead key={h} className={`h-9 px-3 text-xs text-muted-foreground ${i > 1 ? "text-right" : ""}`}>
                {h}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {groupItems(items).map((group) => (
            <Fragment key={group.heading ?? ""}>
              {group.heading && (
                <TableRow className="bg-muted/30">
                  <TableCell colSpan={4} className="px-3 py-1.5 font-medium whitespace-normal">
                    {group.heading}
                  </TableCell>
                  <TableCell className="px-3 py-1.5 text-right font-medium tabular-nums">
                    {money(group.subtotal)}
                    {group.subtotal !== null && group.unpriced > 0 && (
                      <span className="block text-xs font-normal text-warn">{group.unpriced} kalem hariç</span>
                    )}
                  </TableCell>
                </TableRow>
              )}
              {group.items.map((item) => (
                <TableRow key={item.id} className="align-top">
                  <TableCell className="max-w-32 px-3 py-2 text-muted-foreground break-all whitespace-normal">{item.product_code ?? "-"}</TableCell>
                  <TableCell className="min-w-48 px-3 py-2 break-words whitespace-normal">
                    {item.item_url && /^https?:\/\//i.test(item.item_url) ? (
                      <a href={item.item_url} target="_blank" rel="noopener noreferrer" className="text-primary underline-offset-4 hover:underline">
                        {item.name}
                        <ExternalLink className="ml-1 inline size-3.5" strokeWidth={1.75} aria-hidden />
                      </a>
                    ) : (
                      item.name
                    )}
                  </TableCell>
                  <TableCell className={NUM}>{item.quantity}</TableCell>
                  <TableCell className={NUM}>{money(item.unit_price_cents)}</TableCell>
                  <TableCell className={NUM}>{money(lineTotal(item))}</TableCell>
                </TableRow>
              ))}
            </Fragment>
          ))}
        </TableBody>
      </Table>
      <dl className="grid justify-end gap-1 border-t px-3 py-2 text-right tabular-nums">
        <div className="flex justify-end gap-4">
          <dt className="text-muted-foreground">{actual ? "Gerçek tutar" : "Toplam"}</dt>
          <dd className="font-semibold">{money(total)}</dd>
        </div>
        {actual && (
          <div className="flex justify-end gap-4 text-xs text-muted-foreground">
            <dt>Kalem toplamı (tahmin)</dt>
            <dd>
              {money(sum)}
              {sum !== null && unpriced > 0 && `, ${unpriced} kalem fiyatsız`}
            </dd>
          </div>
        )}
        {!purchased && unpriced > 0 && <p className="text-xs text-warn">Tutar eksik: {unpriced} kalemin fiyatı girilmemiş.</p>}
      </dl>
    </>
  );
}
