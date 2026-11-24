"use client";

import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { approveMember } from "@/app/actions/memberActions";
import { formatDate } from "@/lib/money";
import { ROLE_LABELS, TEAM_LABELS } from "@/lib/roles";
import type { TeamType, UserProfile, UserRole } from "@/lib/supabase/database.types";

const selectClass = "rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm focus:border-zinc-500 focus:outline-none";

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
        <p className="text-sm text-zinc-500">Bekleyen başvuruları inceleyip rol ve departman atayarak onaylayın.</p>
      </div>

      <div className="space-y-2">
        <h2 className="text-sm font-semibold">
          Bekleyen Başvurular <span className="font-normal text-zinc-400">{pending.length}</span>
        </h2>
        {pending.length === 0 ? (
          <p className="rounded-lg border border-zinc-200 bg-white px-4 py-8 text-center text-sm text-zinc-500">
            Bekleyen başvuru yok.
          </p>
        ) : (
          <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-white">
            {pending.map((u) => (
              <PendingRow key={u.id} user={u} />
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-2">
        <h2 className="text-sm font-semibold">
          Onaylı Üyeler <span className="font-normal text-zinc-400">{approved.length}</span>
        </h2>
        <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white">
          <table className="w-full text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-left text-xs font-medium text-zinc-500">
              <tr>
                <th className="px-3 py-2">Ad Soyad</th>
                <th className="px-3 py-2">E-posta</th>
                <th className="px-3 py-2">Rol</th>
                <th className="px-3 py-2">Departman</th>
                <th className="px-3 py-2">Onay Tarihi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {approved.map((u) => (
                <tr key={u.id}>
                  <td className="px-3 py-2 font-medium">{u.full_name || "—"}</td>
                  <td className="px-3 py-2 text-zinc-600">{u.email}</td>
                  <td className="px-3 py-2 text-zinc-600">{ROLE_LABELS[u.role]}</td>
                  <td className="px-3 py-2 text-zinc-600">{u.team ? TEAM_LABELS[u.team] : "—"}</td>
                  <td className="px-3 py-2 text-zinc-600">{formatDate(u.approved_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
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
          <div className="text-sm text-zinc-600">{user.email}</div>
          <div className="mt-1 text-xs text-zinc-500">
            Başvurduğu birim: <span className="text-zinc-700">{appliedFor(user)}</span> · {formatDate(user.created_at)}
          </div>
          {user.application_note && (
            <p className="mt-1.5 max-w-xl whitespace-pre-line rounded-md bg-zinc-50 px-2.5 py-1.5 text-sm text-zinc-700">
              {user.application_note}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Atanacak rol" value={role} onChange={(e) => setRole(e.target.value as UserRole)} className={selectClass}>
            {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
          {needsTeam && (
            <select aria-label="Departman" value={team} onChange={(e) => setTeam(e.target.value as TeamType)} className={selectClass}>
              <option value="" disabled>
                Departman seçin
              </option>
              {(Object.keys(TEAM_LABELS) as TeamType[]).map((t) => (
                <option key={t} value={t}>
                  {TEAM_LABELS[t]}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={approve}
            disabled={busy || (needsTeam && !team)}
            className="inline-flex items-center gap-1.5 rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            <Check className="h-4 w-4" strokeWidth={1.75} />
            {busy ? "Onaylanıyor…" : "Onayla"}
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </li>
  );
}
