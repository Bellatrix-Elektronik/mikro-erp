"use server";

// Üye onayı. Yetki denetimi public.approve_user içindedir (yalnızca Kaptan / Koordinatör, kendini onaylayamaz).

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { TeamType, UserRole } from "@/lib/supabase/database.types";

export interface ActionResult {
  ok: boolean;
  error?: string;
}

const ROLES: readonly UserRole[] = ["engineer", "finance", "executive"];
const TEAMS: readonly TeamType[] = ["electronics", "mechanics"];

export async function approveMember(userId: string, role: string, team: string): Promise<ActionResult> {
  if (!ROLES.includes(role as UserRole)) {
    return { ok: false, error: "Geçerli bir rol seçiniz." };
  }
  const isEngineer = role === "engineer";
  if (isEngineer && !TEAMS.includes(team as TeamType)) {
    return { ok: false, error: "Mühendis için departman seçilmelidir." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("approve_user", {
    p_user_id: userId,
    p_role: role as UserRole,
    p_team: isEngineer ? (team as TeamType) : null,
  });
  if (error) return { ok: false, error: error.message };

  revalidatePath("/", "layout"); // Üye Onayları, Beni Bekleyenler ve menü sayacı birlikte yenilenir
  return { ok: true };
}
