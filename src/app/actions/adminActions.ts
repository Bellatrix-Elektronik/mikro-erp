"use server";

// Panel yöneticisinin rol değiştirmesi. Yetki denetimi public.set_my_role içindedir (users.is_admin).

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { HOME_PATH } from "@/lib/paths";
import { createClient } from "@/lib/supabase/server";
import { TEAMS } from "@/lib/roles";
import type { TeamType, UserRole } from "@/lib/supabase/database.types";

const ROLES: readonly UserRole[] = ["engineer", "executive", "finance", "finance_captain"];

/** value: "rol" veya "rol:ekip" */
export async function switchMyRole(value: string): Promise<{ error: string }> {
  const [role, team] = value.split(":");
  if (!ROLES.includes(role as UserRole) || (team !== undefined && !TEAMS.includes(team as TeamType))) {
    return { error: "Geçersiz rol." };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_my_role", { p_role: role as UserRole, p_team: (team as TeamType | undefined) ?? null });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  redirect(HOME_PATH);
}
