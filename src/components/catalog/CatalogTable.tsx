"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { ExternalLink, Pencil, Plus, Search, ShoppingCart } from "lucide-react";
import { orderFromPart } from "@/app/actions/catalogActions";
import { Modal } from "@/components/ui/Modal";
import { PartForm } from "@/components/catalog/PartForm";
import { formatTRY } from "@/lib/money";
import { TEAM_LABELS, canCreateOrder, canManageCatalog } from "@/lib/roles";
import type { Part, TeamType, UserRole } from "@/lib/supabase/database.types";

interface CatalogTableProps {
  parts: Part[];
  role: UserRole;
}

type DeptFilter = "all" | TeamType;
type Dialog = { kind: "create" } | { kind: "edit"; part: Part } | { kind: "order"; part: Part };

const inputClass =
  "w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm focus:border-zinc-500 focus:outline-none";
const iconBtn =
  "inline-flex items-center gap-1 rounded-md border border-zinc-300 px-2 py-1 text-xs text-zinc-700 hover:bg-zinc-50 disabled:opacity-50";

export function CatalogTable({ parts, role }: CatalogTableProps) {
  const [query, setQuery] = useState("");
  const [dept, setDept] = useState<DeptFilter>("all");
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isManager = canManageCatalog(role);
  const isOrderer = canCreateOrder(role);
  // Mühendis RLS gereği zaten yalnızca kendi departmanını görür; filtre yalnızca tüm kütüphaneyi görenlere gösterilir.
  const showDeptFilter = isManager;

  const close = useCallback(() => setDialog(null), []);

  const visible = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("tr-TR");
    return parts.filter((p) => {
      if (dept !== "all" && p.department !== dept) return false;
      if (!q) return true;
      return [p.code, p.name, p.category, p.supplier ?? ""].some((v) => v.toLocaleLowerCase("tr-TR").includes(q));
    });
  }, [parts, query, dept]);

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">Parça Kataloğu</h1>
          <p className="text-sm text-zinc-500">{parts.length} onaylı standart parça</p>
        </div>
        {isManager && (
          <button
            type="button"
            onClick={() => setDialog({ kind: "create" })}
            className="inline-flex items-center gap-1.5 rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800"
          >
            <Plus className="h-4 w-4" strokeWidth={1.75} />
            Yeni Parça
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-zinc-400" strokeWidth={1.75} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Kod, ad, kategori veya tedarikçi"
            aria-label="Katalogda ara"
            className={`${inputClass} pl-8`}
          />
        </div>
        {showDeptFilter && (
          <select value={dept} onChange={(e) => setDept(e.target.value as DeptFilter)} aria-label="Departman" className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm">
            <option value="all">Tüm departmanlar</option>
            {(Object.keys(TEAM_LABELS) as TeamType[]).map((t) => (
              <option key={t} value={t}>
                {TEAM_LABELS[t]}
              </option>
            ))}
          </select>
        )}
      </div>

      {notice && (
        <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {notice}{" "}
          <Link href="/orders" className="font-medium underline">
            Siparişlere git
          </Link>
        </p>
      )}

      <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white">
        <table className="w-full text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 text-left text-xs font-medium text-zinc-500">
            <tr>
              <th className="px-3 py-2">Kod</th>
              <th className="px-3 py-2">Parça</th>
              <th className="px-3 py-2">Kategori</th>
              <th className="px-3 py-2">Departman</th>
              <th className="px-3 py-2">Tedarikçi</th>
              <th className="px-3 py-2 text-right">Birim Fiyat</th>
              <th className="px-3 py-2">Durum</th>
              <th className="px-3 py-2 text-right">İşlemler</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {visible.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-10 text-center text-zinc-500">
                  {parts.length === 0
                    ? isManager
                      ? "Kütüphane boş. Sağ üstteki \"Yeni Parça\" ile ilk standart parçayı tanımlayabilirsiniz."
                      : "Departmanınızın kütüphanesinde henüz parça yok."
                    : "Aramanızla eşleşen parça yok."}
                </td>
              </tr>
            )}
            {visible.map((p) => (
              <tr key={p.id} className="align-top hover:bg-zinc-50/60">
                <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-zinc-700">{p.code}</td>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-medium">{p.name}</span>
                    {p.item_url && (
                      <a href={p.item_url} target="_blank" rel="noopener noreferrer" title="Ürün bağlantısı" className="text-zinc-400 hover:text-zinc-700">
                        <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </a>
                    )}
                  </div>
                  {p.description && <div className="mt-0.5 text-xs text-zinc-500">{p.description}</div>}
                </td>
                <td className="px-3 py-2 text-zinc-600">{p.category}</td>
                <td className="px-3 py-2 text-zinc-600">{TEAM_LABELS[p.department]}</td>
                <td className="px-3 py-2 text-zinc-600">{p.supplier ?? "—"}</td>
                <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{formatTRY(p.unit_price_cents)}</td>
                <td className="px-3 py-2">
                  <span className="inline-block rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-xs text-zinc-700">{p.stock_status}</span>
                </td>
                <td className="px-3 py-2">
                  <div className="flex justify-end gap-1">
                    {isOrderer && (
                      <button
                        type="button"
                        className={iconBtn}
                        onClick={() => {
                          setNotice(null);
                          setDialog({ kind: "order", part: p });
                        }}
                      >
                        <ShoppingCart className="h-3.5 w-3.5" strokeWidth={1.75} /> Sipariş Aç
                      </button>
                    )}
                    {isManager && (
                      <button type="button" className={iconBtn} onClick={() => setDialog({ kind: "edit", part: p })}>
                        <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} /> Düzenle
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {dialog?.kind === "create" && (
        <Modal title="Yeni Standart Parça" onClose={close}>
          <PartForm onDone={close} />
        </Modal>
      )}

      {dialog?.kind === "edit" && (
        <Modal title="Parçayı Düzenle" onClose={close}>
          <PartForm part={dialog.part} onDone={close} />
        </Modal>
      )}

      {dialog?.kind === "order" && (
        <OrderFromPartDialog
          part={dialog.part}
          onClose={close}
          onCreated={(qty) => {
            setDialog(null);
            setNotice(`${dialog.part.name} için ${qty} adetlik sipariş talebi oluşturuldu.`);
          }}
        />
      )}
    </section>
  );
}

function OrderFromPartDialog({
  part,
  onClose,
  onCreated,
}: {
  part: Part;
  onClose: () => void;
  onCreated: (quantity: number) => void;
}) {
  const [quantity, setQuantity] = useState("1");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const qty = Number(quantity);
  const validQty = Number.isInteger(qty) && qty > 0;

  return (
    <Modal title="Katalogdan Sipariş Talebi" onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          startTransition(async () => {
            const result = await orderFromPart(part.id, qty);
            if (result.ok) onCreated(qty);
            else setError(result.error ?? "Talep oluşturulamadı.");
          });
        }}
      >
        <dl className="grid grid-cols-2 gap-y-1 text-sm">
          <dt className="text-zinc-500">Parça</dt>
          <dd className="font-medium">
            {part.code} — {part.name}
          </dd>
          <dt className="text-zinc-500">Departman</dt>
          <dd>{TEAM_LABELS[part.department]}</dd>
          <dt className="text-zinc-500">Birim fiyat</dt>
          <dd className="tabular-nums">{formatTRY(part.unit_price_cents)}</dd>
        </dl>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-zinc-700">Adet</span>
          <input
            type="number"
            min={1}
            max={100000}
            step={1}
            required
            autoFocus
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            className={inputClass}
          />
        </label>

        <div className="flex items-center justify-between rounded-md bg-zinc-50 px-3 py-2 text-sm">
          <span className="text-zinc-600">Tahmini toplam</span>
          <span className="font-medium tabular-nums">{validQty ? formatTRY(part.unit_price_cents * qty) : "—"}</span>
        </div>

        {error && (
          <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-50">
            Vazgeç
          </button>
          <button
            type="submit"
            disabled={pending || !validQty}
            className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            {pending ? "Oluşturuluyor…" : "Talebi Oluştur"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
