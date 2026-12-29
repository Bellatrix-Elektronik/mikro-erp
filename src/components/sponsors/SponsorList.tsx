"use client";

import dynamic from "next/dynamic";
import { useCallback, useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { deleteSponsor, setSponsorStatus } from "@/app/actions/sponsorActions";
import { excelDay } from "@/components/budget/excel";
import { ConfirmDialog } from "@/components/budget/lazy";
import { RowActions } from "@/components/budget/RowActions";
import { ExcelExportButton } from "@/components/ui/ExcelExportButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { EmptyState, Notice, PageHeader, Panel, ToneBadge } from "@/components/ui/page";
import { formatDay } from "@/lib/budget";
import type { ExcelSheetSpec } from "@/lib/excelExport";
import { todayIso } from "@/lib/money";
import {
  SPONSOR_STATUS_LABELS,
  SPONSOR_STATUS_ORDER,
  SPONSOR_STATUS_TONES,
  groupSponsors,
  isStepOverdue,
  missingTasks,
  searchSponsors,
} from "@/lib/sponsors";
import type { Sponsor, SponsorStatus } from "@/lib/supabase/database.types";

const SponsorDialog = dynamic(() => import("./SponsorDialog").then((m) => m.SponsorDialog));

export function SponsorList({ sponsors, names, today }: { sponsors: Sponsor[]; names: Record<string, string>; today: string }) {
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Sponsor | "new" | null>(null);
  const [deleting, setDeleting] = useState<Sponsor | null>(null);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const closeEdit = useCallback(() => setEditing(null), []);
  const closeDelete = useCallback(() => setDeleting(null), []);

  const person = (id: string | null) => (id ? (names[id] ?? "—") : "");
  const groups = groupSponsors(searchSponsors(sponsors, query, names));

  const sheets = (): ExcelSheetSpec[] => [
    {
      name: "Sponsorlar",
      columns: [
        { header: "Ad", kind: "text" },
        { header: "Durum", kind: "text", width: 18 },
        { header: "Görüşen kişi", kind: "text" },
        { header: "İletişim", kind: "text", width: 30 },
        { header: "Sıradaki adım", kind: "text", width: 30 },
        { header: "Adım tarihi", kind: "date" },
        { header: "Verilen sözler", kind: "text", width: 40 },
        { header: "Teşekkür", kind: "text", width: 10 },
        { header: "Logo", kind: "text", width: 10 },
        { header: "Not", kind: "text", width: 40 },
      ],
      rows: groups
        .flatMap((g) => g.sponsors)
        .map((s) => [
          s.name,
          SPONSOR_STATUS_LABELS[s.status],
          person(s.owner_id),
          s.contact,
          s.next_step,
          s.next_on ? excelDay(s.next_on) : null,
          s.promise,
          s.thanked ? "Evet" : "Hayır",
          s.logo_placed ? "Evet" : "Hayır",
          s.note,
        ]),
    },
  ];

  return (
    <>
      <PageHeader
        title="Sponsorlar"
        description="Görüşmeler, sıradaki adımlar ve verilen sözler."
        actions={
          <>
            {sponsors.length > 0 && <ExcelExportButton fileName={`sponsorlar-${todayIso()}`} sheets={sheets} />}
            <Button type="button" onClick={() => setEditing("new")}>
              <Plus strokeWidth={1.75} />
              Sponsor ekle
            </Button>
          </>
        }
      />

      {error && (
        <div className="mb-4">
          <Notice tone="bad">{error}</Notice>
        </div>
      )}

      <Input type="search" aria-label="Sponsor ara" placeholder="Ad, kişi veya adım ara" className="mb-3 max-w-xs" value={query} onChange={(e) => setQuery(e.target.value)} />

      {groups.length === 0 ? (
        <Panel flush>
          <EmptyState title={sponsors.length === 0 ? "Henüz sponsor yok" : "Aramaya uyan sponsor yok"} />
        </Panel>
      ) : (
        <div className="space-y-5">
          {groups.map((g) => (
            <Panel
              key={g.status}
              title={
                <>
                  <ToneBadge tone={SPONSOR_STATUS_TONES[g.status]}>{SPONSOR_STATUS_LABELS[g.status]}</ToneBadge>
                  <span className="ml-2 font-normal text-muted-foreground tabular-nums">{g.sponsors.length}</span>
                </>
              }
              flush
            >
              <ul className="divide-y">
                {g.sponsors.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 py-3">
                    <div className="min-w-0 flex-1 basis-56">
                      <div className="font-medium break-words">{s.name}</div>
                      <div className="break-words text-muted-foreground">
                        {s.owner_id ? `Görüşen: ${person(s.owner_id)}` : "Görüşen kişi yok"}
                      </div>
                      {(s.next_step || s.next_on) && (
                        <div className="mt-0.5 break-words">
                          Sıradaki adım: {s.next_step || "Yazılmadı"}
                          {s.next_on && <span className="ml-1 tabular-nums text-muted-foreground">({formatDay(s.next_on)})</span>}
                        </div>
                      )}
                      <div className="mt-1 flex flex-wrap gap-2 empty:hidden">
                        {isStepOverdue(s, today) && <ToneBadge tone="warn">Adım tarihi geçti</ToneBadge>}
                        {missingTasks(s).map((t) => (
                          <ToneBadge key={t} tone="warn">
                            {t}
                          </ToneBadge>
                        ))}
                      </div>
                    </div>
                    <div className="ml-auto flex items-center gap-1">
                      <NativeSelect
                        aria-label={`Durum: ${s.name}`}
                        value={s.status}
                        disabled={pending}
                        onChange={(e) => {
                          const status = e.target.value as SponsorStatus;
                          start(async () => {
                            setError(undefined);
                            setError((await setSponsorStatus(s.id, status)).error);
                          });
                        }}
                      >
                        {SPONSOR_STATUS_ORDER.map((v) => (
                          <NativeSelectOption key={v} value={v}>
                            {SPONSOR_STATUS_LABELS[v]}
                          </NativeSelectOption>
                        ))}
                      </NativeSelect>
                      <RowActions name={s.name} onEdit={() => setEditing(s)} onDelete={() => setDeleting(s)} />
                    </div>
                  </li>
                ))}
              </ul>
            </Panel>
          ))}
        </div>
      )}

      {editing && <SponsorDialog sponsor={editing === "new" ? null : editing} names={names} onClose={closeEdit} />}
      {deleting && (
        <ConfirmDialog
          title="Sponsoru sil"
          message={`“${deleting.name}” kaydı kalıcı olarak silinecek.`}
          confirmLabel="Sponsoru sil"
          action={() => deleteSponsor(deleting.id)}
          onClose={closeDelete}
        />
      )}
    </>
  );
}
