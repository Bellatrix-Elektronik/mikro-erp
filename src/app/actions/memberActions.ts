"use server";

// Üye onayı, rol ve ekip atama. Yetki denetimi public.approve_user içindedir (yalnızca kaptan; kimse kendi rolünü değiştiremez).

import { revalidatePath } from "next/cache";
import { TEAMS, roleNeedsTeam } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import type { TeamType, UserRole } from "@/lib/supabase/database.types";

export interface ActionResult {
  ok: boolean;
  error?: string;
}

const ROLES: readonly UserRole[] = ["engineer", "executive", "finance", "finance_captain"];

/** Bekleyen başvuruyu onaylar veya onaylı üyenin rolünü ve ekibini değiştirir. */
export async function assignMember(userId: string, role: string, team: string): Promise<ActionResult> {
  if (!ROLES.includes(role as UserRole)) return { ok: false, error: "Rol seçin." };
  const needsTeam = roleNeedsTeam(role as UserRole);
  if (needsTeam && !TEAMS.includes(team as TeamType)) return { ok: false, error: "Üye ve kaptan için ekip seçin." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("approve_user", {
    p_user_id: userId,
    p_role: role as UserRole,
    p_team: needsTeam ? (team as TeamType) : null,
  });
  if (error) return { ok: false, error: error.message };

  revalidatePath("/", "layout");
  return { ok: true };
}

/** Toplu onay yalnızca üye ve finans rolüne; kaptan ve finans kaptanı tek tek onaylanır. Biri başarısızsa diğerleri sürer. */
const BULK_ROLES: readonly string[] = ["engineer", "finance"];

export async function approveMembers(items: { userId: string; role: string; team: string }[]): Promise<Record<string, string>> {
  const errors: Record<string, string> = {};
  for (const { userId, role, team } of items) {
    if (!BULK_ROLES.includes(role)) {
      errors[userId] = "Bu rol toplu onaylanamaz; tek tek onaylayın.";
      continue;
    }
    const result = await assignMember(userId, role, team);
    if (!result.ok) errors[userId] = result.error ?? "Onaylanamadı.";
  }
  return errors;
}

/** Üyeliği kapatır; yetki ve engeller public.deactivate_user içindedir. */
export async function deactivateMember(userId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("deactivate_user", { p_user_id: userId });
  if (error) return { ok: false, error: error.message };

  revalidatePath("/", "layout");
  return { ok: true };
}
