import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import type { UserProfile } from "./supabase/database.types";

/** Geçerli oturumun profilini döner (istek başına bir kez sorgulanır). Oturum yoksa null. */
export const getCurrentProfile = cache(async (): Promise<UserProfile | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return null;

  const { data: profile } = await supabase.from("users").select("*").eq("id", userId).maybeSingle();
  return profile ?? null;
});

/** Onaylı kullanıcı zorunlu kılar; aksi halde /login veya /waiting-room'a yönlendirir. */
export async function requireApprovedProfile(): Promise<UserProfile> {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");
  if (!profile.is_approved) redirect("/waiting-room");
  return profile;
}
