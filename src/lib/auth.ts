import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import type { Factor } from "@supabase/supabase-js";
import { mfaRequired } from "./roles";
import { createClient } from "./supabase/server";
import type { UserProfile } from "./supabase/database.types";

export const PASSWORD_PATH = "/account/password";
/** /auth/confirm ve /verify yalnızca bu adreslere yönlendirebilir (açık yönlendirme olmasın). */
const NEXT_PATHS: readonly string[] = [PASSWORD_PATH];
export function safeNext(value: unknown): string | null {
  return typeof value === "string" && NEXT_PATHS.includes(value) ? value : null;
}

/** Oturum belirteci içeriği (istek başına bir kez). Oturum yoksa null. */
export const getSessionClaims = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.sub ? data.claims : null;
});

/** Kullanıcının tüm ikinci adım kayıtları (doğrulanmamışlar dahil); auth sunucusuna sorulamazsa null. */
export const getFactors = cache(async (): Promise<Factor[] | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return data.user.factors ?? [];
});

/** hasFactor null: öğrenilemedi. aal2 oturumda ek sorgu yapılmaz. */
export const getMfaState = cache(async (): Promise<{ aal2: boolean; hasFactor: boolean | null }> => {
  const claims = await getSessionClaims();
  if (!claims) return { aal2: false, hasFactor: false };
  if (claims.aal === "aal2") return { aal2: true, hasFactor: true };
  const factors = await getFactors();
  return { aal2: false, hasFactor: factors && factors.some((f) => f.status === "verified") };
});

/** Kod girilmesi gerekiyor mu? Bilinmiyorsa da /verify'a gidilir; o sayfa durumu açıklar. */
export async function needsCode(): Promise<boolean> {
  const { aal2, hasFactor } = await getMfaState();
  return !aal2 && hasFactor !== false;
}

/** MFA_ENFORCED="false" yalnızca kurulum zorunluluğunu kaldırır; kurulu faktör her zaman doğrulanır. */
export function mfaEnforced() {
  return process.env.MFA_ENFORCED !== "false";
}

const RECOVERY_WINDOW_SECONDS = 15 * 60;

/** Oturum son 15 dakikada e-posta bağlantısıyla mı açıldı? (mevcut parola sorulmadan yeni parola için) */
export async function hasRecentRecovery(): Promise<boolean> {
  const claims = await getSessionClaims();
  const now = Date.now() / 1000;
  return (claims?.amr ?? []).some(
    (e) => typeof e === "object" && (e.method === "recovery" || e.method === "otp") && now - e.timestamp <= RECOVERY_WINDOW_SECONDS,
  );
}

/** Geçerli oturumun profilini döner (istek başına bir kez sorgulanır). Oturum yoksa null. */
export const getCurrentProfile = cache(async (): Promise<UserProfile | null> => {
  const claims = await getSessionClaims();
  if (!claims) return null;

  const supabase = await createClient();
  const { data: profile } = await supabase.from("users").select("*").eq("id", claims.sub).maybeSingle();
  return profile ?? null;
});

/**
 * Onaylı ve (gerekiyorsa) ikinci adımı geçmiş kullanıcı zorunlu kılar.
 * /verify sayfaları bunu ÇAĞIRMAZ (yönlendirme döngüsü olur).
 */
export async function requireApprovedProfile(): Promise<UserProfile> {
  const [profile, mfa] = await Promise.all([getCurrentProfile(), getMfaState()]);
  if (!profile) redirect("/login");
  if (!mfa.aal2 && mfa.hasFactor !== false) redirect("/verify");
  if (!profile.is_approved) redirect("/waiting-room");
  if (!mfa.aal2 && mfaRequired(profile.role) && mfaEnforced()) redirect("/verify/setup");
  return profile;
}
