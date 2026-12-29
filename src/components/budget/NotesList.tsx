"use client";

import { useCallback, useState } from "react";
import { Plus } from "lucide-react";
import { deleteNote } from "@/app/actions/budgetActions";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { EmptyState, Panel, ToneBadge } from "@/components/ui/page";
import { NOTE_KIND_LABELS, formatDay } from "@/lib/budget";
import { formatTRY } from "@/lib/money";
import type { FinanceNote, FinanceNoteKind } from "@/lib/supabase/database.types";
import { BudgetHeader } from "./BudgetHeader";
import { ConfirmDialog, NoteDialog } from "./lazy";
import { RowActions } from "./RowActions";

const PAGE = 30;

export function NotesList({ notes }: { notes: FinanceNote[] }) {
  const [kind, setKind] = useState<FinanceNoteKind | "">("");
  const [limit, setLimit] = useState(PAGE);
  const [editing, setEditing] = useState<FinanceNote | "new" | null>(null);
  const [deleting, setDeleting] = useState<FinanceNote | null>(null);
  const closeEdit = useCallback(() => setEditing(null), []);
  const closeDelete = useCallback(() => setDeleting(null), []);
  const shown = notes.filter((n) => !kind || n.kind === kind);

  return (
    <>
      <BudgetHeader
        active="/budget/notes"
        description="Ani destekler, vakıf notları ve genel notlar."
        actions={
          <Button type="button" onClick={() => setEditing("new")}>
            <Plus strokeWidth={1.75} />
            Not ekle
          </Button>
        }
      />
      <NativeSelect aria-label="Not türü" className="mb-3 print:hidden" value={kind} onChange={(e) => setKind(e.target.value as FinanceNoteKind | "")}>
        <NativeSelectOption value="">Tüm notlar</NativeSelectOption>
        {Object.entries(NOTE_KIND_LABELS).map(([value, label]) => (
          <NativeSelectOption key={value} value={value}>
            {label}
          </NativeSelectOption>
        ))}
      </NativeSelect>

      <Panel flush>
        {shown.length === 0 ? (
          <EmptyState title={notes.length === 0 ? "Henüz not yok" : "Bu türde not yok"} />
        ) : (
          <ul className="divide-y">
            {shown.slice(0, limit).map((n) => (
              <li key={n.id} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <ToneBadge tone="neutral">{NOTE_KIND_LABELS[n.kind]}</ToneBadge>
                    <span className="text-xs text-muted-foreground tabular-nums">{formatDay(n.noted_on)}</span>
                    {n.amount_cents !== null && <span className="text-xs font-semibold tabular-nums">{formatTRY(n.amount_cents)}</span>}
                  </div>
                  <h2 className="mt-1 break-words">{n.title}</h2>
                  {n.body && <p className="mt-0.5 break-words whitespace-pre-wrap text-muted-foreground">{n.body}</p>}
                </div>
                <RowActions name={n.title} onEdit={() => setEditing(n)} onDelete={() => setDeleting(n)} />
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {shown.length > limit && (
        <Button type="button" variant="outline" className="mt-3" onClick={() => setLimit(limit + PAGE)}>
          Daha fazla göster
        </Button>
      )}

      {editing && <NoteDialog note={editing === "new" ? null : editing} onClose={closeEdit} />}
      {deleting && (
        <ConfirmDialog
          title="Notu sil"
          message={`“${deleting.title}” notu kalıcı olarak silinecek.`}
          confirmLabel="Notu sil"
          action={() => deleteNote(deleting.id)}
          onClose={closeDelete}
        />
      )}
    </>
  );
}
