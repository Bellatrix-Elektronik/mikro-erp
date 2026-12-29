"use client";

import { useCallback, useState } from "react";
import { Plus } from "lucide-react";
import { deleteDebt } from "@/app/actions/budgetActions";
import { Button } from "@/components/ui/button";
import { EmptyState, Panel, ToneBadge } from "@/components/ui/page";
import { debtRemaining, formatDay, isOverdue } from "@/lib/budget";
import { formatTRY } from "@/lib/money";
import type { Debt } from "@/lib/supabase/database.types";
import { BudgetHeader } from "./BudgetHeader";
import { ConfirmDialog, DebtDialog, PaymentDialog } from "./lazy";
import { RowActions } from "./RowActions";

const SECTIONS = [
  { direction: "payable", title: "Takımın borcu" },
  { direction: "receivable", title: "Takımın alacağı" },
] as const;

export function DebtBoard({ debts, today }: { debts: Debt[]; today: string }) {
  const [editing, setEditing] = useState<Debt | "new" | null>(null);
  const [paying, setPaying] = useState<Debt | null>(null);
  const [deleting, setDeleting] = useState<Debt | null>(null);
  const closeEdit = useCallback(() => setEditing(null), []);
  const closePay = useCallback(() => setPaying(null), []);
  const closeDelete = useCallback(() => setDeleting(null), []);

  const row = (d: Debt) => (
    <li key={d.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 py-3">
      <div className="min-w-0">
        <div className="font-medium break-words">{d.party}</div>
        {d.description && <div className="break-words text-muted-foreground">{d.description}</div>}
        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {d.due_on && <span className="tabular-nums">Son tarih {formatDay(d.due_on)}</span>}
          {isOverdue(d, today) && <ToneBadge tone="bad">Gecikti</ToneBadge>}
          {debtRemaining(d) === 0 && <ToneBadge tone="ok">Kapandı</ToneBadge>}
        </div>
      </div>
      <div className="ml-auto flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
        <dl className="flex gap-4 text-right tabular-nums">
          {[
            ["Tutar", d.amount_cents],
            ["Ödenen", d.paid_cents],
            ["Kalan", debtRemaining(d)],
          ].map(([label, cents]) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className={label === "Kalan" ? "font-semibold" : undefined}>{formatTRY(cents as number)}</dd>
            </div>
          ))}
        </dl>
        <div className="flex items-center gap-1">
          {debtRemaining(d) > 0 && (
            <Button type="button" variant="outline" size="sm" className="print:hidden" onClick={() => setPaying(d)}>
              Ödeme ekle
            </Button>
          )}
          <RowActions name={d.party} onEdit={() => setEditing(d)} onDelete={() => setDeleting(d)} />
        </div>
      </div>
    </li>
  );

  return (
    <>
      <BudgetHeader
        active="/budget/debts"
        description="Açık borç ve alacaklar, kısmi ödemeleriyle."
        actions={
          <Button type="button" onClick={() => setEditing("new")}>
            <Plus strokeWidth={1.75} />
            Borç veya alacak ekle
          </Button>
        }
      />
      <div className="space-y-5">
        {SECTIONS.map(({ direction, title }) => {
          const mine = debts.filter((d) => d.direction === direction);
          const open = mine.filter((d) => debtRemaining(d) > 0).sort((a, b) => (a.due_on ?? "9999").localeCompare(b.due_on ?? "9999"));
          const closed = mine.filter((d) => debtRemaining(d) === 0);
          const total = open.reduce((s, d) => s + debtRemaining(d), 0);
          return (
            <Panel key={direction} title={title} description={`Açık toplam ${formatTRY(total)}`} flush>
              {open.length === 0 ? <EmptyState title="Açık kayıt yok" /> : <ul className="divide-y">{open.map(row)}</ul>}
              {closed.length > 0 && (
                <details className="border-t">
                  <summary className="cursor-pointer px-4 py-2 text-muted-foreground">Kapananlar ({closed.length})</summary>
                  <ul className="divide-y border-t">{closed.map(row)}</ul>
                </details>
              )}
            </Panel>
          );
        })}
      </div>

      {editing && <DebtDialog debt={editing === "new" ? null : editing} onClose={closeEdit} />}
      {paying && <PaymentDialog debt={paying} onClose={closePay} />}
      {deleting && (
        <ConfirmDialog
          title="Kaydı sil"
          message={`“${deleting.party}” için ${formatTRY(deleting.amount_cents)} tutarındaki kayıt kalıcı olarak silinecek.`}
          confirmLabel="Kaydı sil"
          action={() => deleteDebt(deleting.id)}
          onClose={closeDelete}
        />
      )}
    </>
  );
}
