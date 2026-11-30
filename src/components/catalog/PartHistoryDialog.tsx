"use client";

import { useEffect, useState } from "react";
import { getPartHistory, type PartHistoryResult } from "@/app/actions/catalogActions";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-field";
import { formatDate, formatTRY } from "@/lib/money";
import { ORDER_STATUS_LABELS } from "@/lib/roles";
import type { Part } from "@/lib/supabase/database.types";

/** Referans fiyata göre fark: "+%12,5" / "−%3" / "referansla aynı". */
function diffLabel(value: number, reference: number): { text: string; tone: string } {
  const pct = ((value - reference) / reference) * 100;
  if (Math.abs(pct) < 0.05) return { text: "referansla aynı", tone: "text-muted-foreground" };
  const text = `${pct > 0 ? "+" : "−"}%${Math.abs(pct).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}`;
  return { text, tone: pct > 0 ? "text-red-300" : "text-emerald-300" };
}

/**
 * Parçanın katalog referans fiyatı değişiklikleri ve bu parçayla açılıp onaylanan siparişlerdeki
 * gerçek birim fiyatlar. Finans yeni referans fiyatı belirlerken gerçekleşen alımlara bakabilir.
 */
export function PartHistoryDialog({ part, onClose }: { part: Part; onClose: () => void }) {
  const [result, setResult] = useState<PartHistoryResult | null>(null);

  useEffect(() => {
    let active = true;
    getPartHistory(part.id).then((r) => {
      if (active) setResult(r);
    });
    return () => {
      active = false;
    };
  }, [part.id]);

  const reference = result?.reference ?? [];
  const purchases = result?.purchases ?? [];
  const lastPurchase = purchases[0];
  const lastDiff = lastPurchase ? diffLabel(lastPurchase.unit_price_cents, part.unit_price_cents) : null;

  return (
    <Modal title="Fiyat Geçmişi" onClose={onClose}>
      <div className="space-y-4 text-sm">
        <dl className="grid grid-cols-2 gap-y-1">
          <dt className="text-muted-foreground">Parça</dt>
          <dd className="font-medium">
            {part.code} — {part.name}
          </dd>
          <dt className="text-muted-foreground">Katalog fiyatı</dt>
          <dd className="tabular-nums">{formatTRY(part.unit_price_cents)}</dd>
          {lastPurchase && lastDiff && (
            <>
              <dt className="text-muted-foreground">Son alım</dt>
              <dd className="tabular-nums">
                {formatTRY(lastPurchase.unit_price_cents)} <span className={`text-xs ${lastDiff.tone}`}>{lastDiff.text}</span>
              </dd>
            </>
          )}
        </dl>

        {!result && <p className="text-muted-foreground">Yükleniyor…</p>}
        {result && !result.ok && <FormError message={result.error} />}

        {result?.ok && (
          <>
            <section>
              <h3 className="mb-1.5 font-medium">Gerçekleşen alımlar</h3>
              {purchases.length === 0 ? (
                <p className="text-muted-foreground">Bu parçayla katalogdan açılıp onaylanan sipariş yok.</p>
              ) : (
                <table className="w-full">
                  <thead className="text-xs text-muted-foreground">
                    <tr>
                      <th className="py-1 text-left font-normal">Tarih</th>
                      <th className="py-1 text-left font-normal">Durum</th>
                      <th className="py-1 text-right font-normal">Adet</th>
                      <th className="py-1 text-right font-normal">Birim fiyat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {purchases.map((p) => {
                      const diff = diffLabel(p.unit_price_cents, part.unit_price_cents);
                      return (
                        <tr key={p.id}>
                          <td className="py-1.5 text-muted-foreground">{formatDate(p.at)}</td>
                          <td className="py-1.5">{ORDER_STATUS_LABELS[p.status]}</td>
                          <td className="py-1.5 text-right tabular-nums">{p.quantity}</td>
                          <td className="py-1.5 text-right tabular-nums">
                            {formatTRY(p.unit_price_cents)}
                            <div className={`text-xs ${diff.tone}`}>{diff.text}</div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </section>

            <section>
              <h3 className="mb-1.5 font-medium">Katalog fiyatı değişiklikleri</h3>
              {reference.length === 0 ? (
                <p className="text-muted-foreground">Kayıt yok.</p>
              ) : (
                <ol className="divide-y divide-border">
                  {reference.map((r, i) => {
                    const prev = reference[i + 1];
                    return (
                      <li key={`${r.at}-${i}`} className="flex items-baseline justify-between gap-4 py-1.5">
                        <span className="text-muted-foreground">
                          {formatDate(r.at)}
                          {r.supplier && <span className="ml-2">{r.supplier}</span>}
                          {!prev && <span className="ml-2 text-xs">(ilk kayıt)</span>}
                        </span>
                        <span className="tabular-nums">
                          {prev && prev.unit_price_cents !== r.unit_price_cents && (
                            <span className="mr-2 text-xs text-muted-foreground line-through">{formatTRY(prev.unit_price_cents)}</span>
                          )}
                          {formatTRY(r.unit_price_cents)}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          </>
        )}

        <div className="flex justify-end">
          <Button variant="outline" onClick={onClose}>
            Kapat
          </Button>
        </div>
      </div>
    </Modal>
  );
}
