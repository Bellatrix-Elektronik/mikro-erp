"use server";

// Parola ve ikinci adım (TOTP) işlemleri. Hepsi kullanıcının kendi oturumuyla çalışır.

import { createClient as createPlainClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  PASSWORD_PATH,
  getCurrentProfile,
  getFactors,
  getSessionClaims,
  hasRecentRecovery,
  needsCode,
  requireApprovedProfile,
  safeNext,
} from "@/lib/auth";
import { CAPTCHA_MESSAGE, passwordError, readCaptcha } from "@/lib/password";
import { HOME_PATH } from "@/lib/paths";
import { mfaRequired } from "@/lib/roles";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export interface AccountFormState {
  error?: string;
  message?: string;
}

export interface Enrollment {
  error?: string;
  factorId?: string;
  qr?: string;
  secret?: string;
}

const RATE_LIMITED = "Çok fazla deneme yapıldı. Bir süre sonra tekrar deneyiniz.";
const WRONG_CODE = "Kod doğrulanamadı. Telefonunuzdaki güncel kodu giriniz.";

// Girişle aynı biçimde kırpılır; aksi halde belirlenen parolayla girilemez.
function read(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function newPasswordError(formData: FormData, email: string): string | null {
  const password = read(formData, "password");
  if (password !== read(formData, "password_repeat")) return "Yeni parolalar eşleşmiyor.";
  return passwordError(password, email);
}

function updateError(code: string | undefined): string {
  if (code === "same_password") return "Yeni parola eskisiyle aynı olamaz.";
  if (code === "weak_password") return "Bu parola kabul edilmedi. Daha güçlü bir parola seçiniz.";
  if (code === "reauthentication_needed") return "Güvenlik için çıkış yapıp tekrar giriş yaptıktan sonra deneyiniz.";
  return "Parola değiştirilemedi. Tekrar deneyiniz.";
}

export async function changePassword(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const profile = await requireApprovedProfile();
  if (await needsCode()) redirect("/verify");

  const current = read(formData, "current_password");
  if (!current) return { error: "Mevcut parolanızı giriniz." };
  const invalid = newPasswordError(formData, profile.email);
  if (invalid) return { error: invalid };
  const captcha = readCaptcha(formData);
  if (!captcha.ok) return { error: CAPTCHA_MESSAGE };

  // Mevcut parola, kalıcı oturuma dokunmayan ayrı bir istemciyle doğrulanır.
  const { url, anonKey } = getSupabaseEnv();
  const probe = createPlainClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const check = await probe.auth.signInWithPassword({
    email: profile.email,
    password: current,
    options: { captchaToken: captcha.token },
  });
  if (check.error) return { error: check.error.status === 429 ? RATE_LIMITED : "Mevcut parola doğrulanamadı." };
  await probe.auth.signOut({ scope: "local" });

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: read(formData, "password"), current_password: current });
  if (error) return { error: updateError(error.code) };
  return { message: "Parolanız değiştirildi." };
}

/** Sıfırlama bağlantısıyla gelen için mevcut parola sorulmaz. */
export async function setRecoveredPassword(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const claims = await getSessionClaims();
  if (!claims) redirect("/login");
  if (await needsCode()) redirect(`/verify?next=${PASSWORD_PATH}`);
  if (!(await hasRecentRecovery())) redirect("/account");

  const invalid = newPasswordError(formData, typeof claims.email === "string" ? claims.email : "");
  if (invalid) return { error: invalid };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: read(formData, "password") });
  if (error) return { error: updateError(error.code) };
  return { message: "Yeni parolanız kaydedildi." };
}

export async function verifyCode(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  if (!(await getSessionClaims())) redirect("/login");
  const code = read(formData, "code").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { error: "6 haneli kodu giriniz." };

  const factors = ((await getFactors()) ?? []).filter((f) => f.status === "verified");
  const factor = factors.find((f) => f.id === read(formData, "factor_id")) ?? factors[0];
  if (!factor) return { error: "Kayıtlı cihaz okunamadı. Sayfayı yenileyiniz." };

  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
  if (error) return { error: error.status === 429 ? RATE_LIMITED : WRONG_CODE };
  redirect(safeNext(read(formData, "next")) ?? HOME_PATH);
}

export async function startEnrollment(deviceName: string): Promise<Enrollment> {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");
  if (await needsCode()) redirect("/verify");
  if (!profile.is_approved) redirect("/waiting-room");

  const name = String(deviceName).trim().slice(0, 40);
  if (!name) return { error: "Cihaza bir ad verin." };

  const supabase = await createClient();
  const factors = await getFactors();
  if (!factors) return { error: "Oturum doğrulanamadı. Çıkış yapıp tekrar giriş yapın." };
  // Yarım kalmış kurulumlar aynı adı ve kotayı meşgul etmesin.
  for (const f of factors.filter((f) => f.status !== "verified")) {
    await supabase.auth.mfa.unenroll({ factorId: f.id });
  }

  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: name, issuer: "Bellatrix Panel" });
  if (error) {
    return {
      error: error.code === "mfa_factor_name_conflict" ? "Bu adda bir cihaz zaten var; başka bir ad verin." : "Kurulum başlatılamadı. Tekrar deneyiniz.",
    };
  }
  // SVG içindeki # gibi karakterler data adresini kesmesin.
  const svg = data.totp.qr_code.slice(data.totp.qr_code.indexOf(",") + 1);
  return { factorId: data.id, qr: `data:image/svg+xml;utf-8,${encodeURIComponent(svg)}`, secret: data.totp.secret };
}

export async function confirmEnrollment(factorId: string, code: string, fromSetup: boolean): Promise<AccountFormState> {
  if (!(await getSessionClaims())) redirect("/login");
  // İlk cihaz henüz doğrulanmamış sayılır; yalnızca başka doğrulanmış cihaz varsa önce kod istenir.
  if (await needsCode()) redirect("/verify");
  const digits = String(code).replace(/\s/g, "");
  if (!/^\d{6}$/.test(digits)) return { error: "6 haneli kodu giriniz." };

  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: String(factorId), code: digits });
  if (error) return { error: error.status === 429 ? RATE_LIMITED : WRONG_CODE };
  if (fromSetup) redirect(HOME_PATH);
  revalidatePath("/account");
  return { message: "Cihaz eklendi." };
}

export async function removeFactor(factorId: string): Promise<AccountFormState> {
  const profile = await requireApprovedProfile();
  const claims = await getSessionClaims();
  if (claims?.aal !== "aal2") return { error: "Cihaz kaldırmak için önce kodla doğrulama yapın." };

  const verified = ((await getFactors()) ?? []).filter((f) => f.status === "verified");
  if (!verified.some((f) => f.id === factorId)) return { error: "Cihaz bulunamadı." };
  if (verified.length === 1 && mfaRequired(profile.role)) {
    return { error: "Rolünüz için ikinci adım zorunlu; son cihaz kaldırılamaz. Önce yeni bir cihaz ekleyin." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) return { error: "Cihaz kaldırılamadı. Tekrar deneyiniz." };
  // Belirteçteki doğrulama düzeyi güncellensin.
  await supabase.auth.refreshSession();
  revalidatePath("/", "layout");
  return { message: "Cihaz kaldırıldı." };
}
