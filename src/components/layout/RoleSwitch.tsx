"use client";

import { useState, useTransition } from "react";
import { switchMyRole } from "@/app/actions/adminActions";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ROLE_LABELS, TEAMS, roleTitle } from "@/lib/roles";
import type { TeamType, UserRole } from "@/lib/supabase/database.types";

const OPTIONS: { value: string; label: string }[] = [
  ...TEAMS.map((t) => ({ value: `executive:${t}`, label: roleTitle("executive", t) })),
  ...TEAMS.map((t) => ({ value: `engineer:${t}`, label: roleTitle("engineer", t) })),
  { value: "finance_captain", label: ROLE_LABELS.finance_captain },
  { value: "finance", label: ROLE_LABELS.finance },
];

/** Yalnızca panel yöneticisinde görünür: paneli başka bir rolle kullanır. */
export function RoleSwitch({ role, team }: { role: UserRole; team: TeamType | null }) {
  const current = team ? `${role}:${team}` : role;
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div>
      <label htmlFor="role-switch" className="mb-1 block text-xs text-muted-foreground">
        Rolüm (yönetici)
      </label>
      <NativeSelect
        id="role-switch"
        size="sm"
        className="w-full"
        value={current}
        disabled={pending}
        onChange={(e) => {
          const value = e.target.value;
          setError(null);
          startTransition(async () => {
            const result = await switchMyRole(value);
            if (result?.error) setError(result.error);
          });
        }}
      >
        {OPTIONS.map((o) => (
          <NativeSelectOption key={o.value} value={o.value}>
            {o.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {error && (
        <p role="alert" className="mt-1 text-xs text-bad">
          {error}
        </p>
      )}
    </div>
  );
}
