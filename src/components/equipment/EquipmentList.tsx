"use client";

import dynamic from "next/dynamic";
import { useCallback, useState, useTransition } from "react";
import { History, Pencil, Plus } from "lucide-react";
import { returnEquipment, setEquipmentActive } from "@/app/actions/equipmentActions";
import { ConfirmDialog } from "@/components/budget/lazy";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { EmptyState, Notice, PageHeader, Panel, ToneBadge } from "@/components/ui/page";
import {
  EQUIPMENT_FILTER_LABELS,
  daysLate,
  filterRows,
  loanStatusText,
  type EquipmentFilter,
  type EquipmentRow,
} from "@/lib/equipment";
import type { Equipment } from "@/lib/supabase/database.types";

const EquipmentDialog = dynamic(() => import("./dialogs").then((m) => m.EquipmentDialog));
const BorrowDialog = dynamic(() => import("./dialogs").then((m) => m.BorrowDialog));
const HistoryDialog = dynamic(() => import("./dialogs").then((m) => m.HistoryDialog));

export function EquipmentList({
  rows,
  names,
  userId,
  canManage,
  today,
}: {
  rows: EquipmentRow[];
  names: Record<string, string>;
  userId: string;
  canManage: boolean;
  today: string;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<EquipmentFilter>("all");
  const [editing, setEditing] = useState<Equipment | "new" | null>(null);
  const [borrowing, setBorrowing] = useState<Equipment | null>(null);
  const [history, setHistory] = useState<Equipment | null>(null);
  const [retiring, setRetiring] = useState<Equipment | null>(null);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const closeEdit = useCallback(() => setEditing(null), []);
  const closeBorrow = useCallback(() => setBorrowing(null), []);
  const closeHistory = useCallback(() => setHistory(null), []);
  const closeRetire = useCallback(() => setRetiring(null), []);

  const run = (action: () => Promise<{ error?: string }>) =>
    start(async () => {
      setError(undefined);
      setError((await action()).error);
    });

  const active = rows.filter((r) => r.item.is_active);
  // Kullanımdan kaldırılmış ama hâlâ birinde görünen kayıt da listede kalır ki iade alınabilsin.
  const listed = rows.filter((r) => r.item.is_active || r.loan);
  const retired = rows.filter((r) => !r.item.is_active && !r.loan);
  const mine = listed.filter((r) => r.loan?.borrower_id === userId);
  const shown = filterRows(listed, { query, filter, today, names });

  const row = ({ item, loan }: EquipmentRow) => {
    const late = loan ? daysLate(loan.due_on, today) : 0;
    const holder = loan ? (names[loan.borrower_id] ?? "—") : "";
    return (
      <li key={item.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 py-3">
        <div className="min-w-0 flex-1 basis-56">
          <div className="font-medium break-words">{item.name}</div>
          {item.location && <div className="break-words text-muted-foreground">Yer: {item.location}</div>}
          {item.note && <div className="break-words text-muted-foreground">{item.note}</div>}
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
            {!item.is_active && <ToneBadge tone="neutral">Kullanımdan kalktı</ToneBadge>}
            {loan ? (
              <span className="break-words tabular-nums">{loanStatusText(loan, holder)}</span>
            ) : (
              item.is_active && <ToneBadge tone="ok">Müsait</ToneBadge>
            )}
            {late > 0 && <ToneBadge tone="warn">{late} gün gecikti</ToneBadge>}
          </div>
          {loan?.note && <div className="mt-0.5 text-xs break-words text-muted-foreground">Ödünç notu: {loan.note}</div>}
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-1">
          {!loan && item.is_active && (
            <Button type="button" size="sm" aria-label={`Ödünç al: ${item.name}`} onClick={() => setBorrowing(item)}>
              Ödünç al
            </Button>
          )}
          {loan && (loan.borrower_id === userId || canManage) && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pending}
              aria-label={`İade et: ${item.name}`}
              onClick={() => run(() => returnEquipment(loan.id))}
            >
              İade et
            </Button>
          )}
          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Geçmiş: ${item.name}`} onClick={() => setHistory(item)}>
            <History strokeWidth={1.75} />
          </Button>
          {canManage && (
            <>
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Düzenle: ${item.name}`} onClick={() => setEditing(item)}>
                <Pencil strokeWidth={1.75} />
              </Button>
              {item.is_active ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={!!loan}
                  aria-label={`Kullanımdan kaldır: ${item.name}`}
                  onClick={() => setRetiring(item)}
                >
                  Kullanımdan kaldır
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={pending}
                  aria-label={`Geri al: ${item.name}`}
                  onClick={() => run(() => setEquipmentActive(item.id, true))}
                >
                  Geri al
                </Button>
              )}
            </>
          )}
        </div>
        {canManage && item.is_active && loan && (
          <p className="w-full text-xs text-muted-foreground">Dışarıdaki ekipman iade alınmadan kullanımdan kaldırılamaz.</p>
        )}
      </li>
    );
  };

  return (
    <>
      <PageHeader
        title="Ödünç ekipman"
        description="Takımın ödünç alınabilen ekipmanı."
        actions={
          canManage && (
            <Button type="button" onClick={() => setEditing("new")}>
              <Plus strokeWidth={1.75} />
              Ekipman ekle
            </Button>
          )
        }
      />

      {error && (
        <div className="mb-4">
          <Notice tone="bad">{error}</Notice>
        </div>
      )}

      {mine.length > 0 && (
        <Panel title="Bende olanlar" className="mb-5" flush>
          <ul className="divide-y">{mine.map(row)}</ul>
        </Panel>
      )}

      <div className="mb-3 flex flex-wrap gap-2">
        <Input type="search" aria-label="Ekipman ara" placeholder="Ad, yer veya kişi ara" className="max-w-xs" value={query} onChange={(e) => setQuery(e.target.value)} />
        <NativeSelect aria-label="Duruma göre süz" value={filter} onChange={(e) => setFilter(e.target.value as EquipmentFilter)}>
          {Object.entries(EQUIPMENT_FILTER_LABELS).map(([value, label]) => (
            <NativeSelectOption key={value} value={value}>
              {label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>

      <Panel title="Tüm ekipman" flush>
        {shown.length === 0 ? (
          <EmptyState title={active.length === 0 ? "Henüz ekipman yok" : "Aramaya uyan ekipman yok"} />
        ) : (
          <ul className="divide-y">{shown.map(row)}</ul>
        )}
        {canManage && retired.length > 0 && (
          <details className="border-t">
            <summary className="cursor-pointer px-4 py-2 text-muted-foreground">Kullanımdan kalkanlar ({retired.length})</summary>
            <ul className="divide-y border-t">{retired.map(row)}</ul>
          </details>
        )}
      </Panel>

      {editing && <EquipmentDialog item={editing === "new" ? null : editing} onClose={closeEdit} />}
      {borrowing && <BorrowDialog item={borrowing} today={today} onClose={closeBorrow} />}
      {history && <HistoryDialog item={history} names={names} onClose={closeHistory} />}
      {retiring && (
        <ConfirmDialog
          title="Kullanımdan kaldır"
          message={`“${retiring.name}” ödünç alınamayacak. Geçmişi korunur, sonradan geri alabilirsiniz.`}
          confirmLabel="Kullanımdan kaldır"
          action={() => setEquipmentActive(retiring.id, false)}
          onClose={closeRetire}
        />
      )}
    </>
  );
}
