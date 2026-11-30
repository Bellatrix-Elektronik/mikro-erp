"use client";

import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { approveMember } from "@/app/actions/memberActions";
import { formatDate } from "@/lib/money";
import { ROLE_LABELS, TEAM_LABELS } from "@/lib/roles";
import type { TeamType, UserProfile, UserRole } from "@/lib/supabase/database.types";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { FormError } from "@/components/ui/form-field";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

function appliedFor(u: UserProfile): string {
  if (u.requested_role === "engineer") {
    return u.requested_team ? `Mühendis · ${TEAM_LABELS[u.requested_team]}` : "Mühendis";
  }
  return ROLE_LABELS[u.requested_role];
}

export function MembersBoard({ pending, approved }: { pending: UserProfile[]; approved: UserProfile[] }) {
  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-lg font-semibold">Üye Onayları</h1>
        <p className="text-sm text-muted-foreground">Bekleyen başvuruları inceleyip rol ve departman atayarak onaylayın.</p>
      </div>

      <div className="space-y-2">
        <h2 className="text-sm font-semibold">
          Bekleyen Başvurular <span className="font-normal text-muted-foreground/70">{pending.length}</span>
        </h2>
        {pending.length === 0 ? (
          <p className="rounded-lg border border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
            Bekleyen başvuru yok.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border bg-card">
            {pending.map((u) => (
              <PendingRow key={u.id} user={u} />
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-2">
        <h2 className="text-sm font-semibold">
          Onaylı Üyeler <span className="font-normal text-muted-foreground/70">{approved.length}</span>
        </h2>
        <div className="rounded-lg border bg-card">
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow className="hover:bg-transparent">
                <TableHead className="h-9 px-3 text-xs text-muted-foreground">Ad Soyad</TableHead>
                <TableHead className="h-9 px-3 text-xs text-muted-foreground">E-posta</TableHead>
                <TableHead className="h-9 px-3 text-xs text-muted-foreground">Rol</TableHead>
                <TableHead className="h-9 px-3 text-xs text-muted-foreground">Departman</TableHead>
                <TableHead className="h-9 px-3 text-xs text-muted-foreground">Onay Tarihi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {approved.map((u) => (
                <TableRow key={u.id}>
                  <TableCell className="px-3 py-2 font-medium">{u.full_name || "—"}</TableCell>
                  <TableCell className="px-3 py-2 text-muted-foreground">{u.email}</TableCell>
                  <TableCell className="px-3 py-2 text-muted-foreground">{ROLE_LABELS[u.role]}</TableCell>
                  <TableCell className="px-3 py-2 text-muted-foreground">{u.team ? TEAM_LABELS[u.team] : "—"}</TableCell>
                  <TableCell className="px-3 py-2 text-muted-foreground">{formatDate(u.approved_at)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </section>
  );
}

function PendingRow({ user }: { user: UserProfile }) {
  const [role, setRole] = useState<UserRole>(user.requested_role);
  const [team, setTeam] = useState<TeamType | "">(user.requested_team ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  const needsTeam = role === "engineer";

  function approve() {
    setError(null);
    startTransition(async () => {
      const result = await approveMember(user.id, role, team);
      if (!result.ok) setError(result.error ?? "Onay tamamlanamadı.");
    });
  }

  return (
    <li className="space-y-2 px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-medium">{user.full_name || "(ad girilmemiş)"}</div>
          <div className="text-sm text-muted-foreground">{user.email}</div>
          <div className="mt-1 text-xs text-muted-foreground">
            Başvurduğu birim: <span className="text-foreground/85">{appliedFor(user)}</span> · {formatDate(user.created_at)}
          </div>
          {user.application_note && (
            <p className="mt-1.5 max-w-xl whitespace-pre-line rounded-md bg-muted px-2.5 py-1.5 text-sm text-foreground/85">
              {user.application_note}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <NativeSelect aria-label="Atanacak rol" value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
            {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
              <NativeSelectOption key={r} value={r}>
                {ROLE_LABELS[r]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {needsTeam && (
            <NativeSelect aria-label="Departman" value={team} onChange={(e) => setTeam(e.target.value as TeamType)}>
              <NativeSelectOption value="" disabled>
                Departman seçin
              </NativeSelectOption>
              {(Object.keys(TEAM_LABELS) as TeamType[]).map((t) => (
                <NativeSelectOption key={t} value={t}>
                  {TEAM_LABELS[t]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
          <Button type="button" onClick={approve} disabled={busy || (needsTeam && !team)}>
            <Check strokeWidth={1.75} />
            {busy ? "Onaylanıyor…" : "Onayla"}
          </Button>
        </div>
      </div>
      <FormError message={error ?? undefined} />
    </li>
  );
}
