"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PASSWORD_PATH } from "@/lib/auth";
import { CAPTCHA_MESSAGE, passwordError, readCaptcha } from "@/lib/password";
import { HOME_PATH } from "@/lib/paths";
import { TEAMS } from "@/lib/roles";
import type { TeamType } from "@/lib/supabase/database.types";

export interface AuthFormState {
  error?: string;
  message?: string;
}

// Kayıt formundaki "Başvurulan Birim" seçenekleri: iki departman veya Finans.
const APPLICATION_UNITS = [...TEAMS, "finance"] as const;
type ApplicationUnit = (typeof APPLICATION_UNITS)[number];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function signIn(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const email = readString(formData, "email").toLowerCase();
  const password = readString(formData, "password");

  if (!EMAIL_RE.test(email) || !password) {
    return { error: "Geçerli bir e-posta ve parola giriniz." };
  }

  const captcha = readCaptcha(formData);
  if (!captcha.ok) return { error: CAPTCHA_MESSAGE };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken: captcha.token } });
  if (error) {
    if (error.code === "email_not_confirmed") {
      return {
        error: "E-posta adresiniz henüz doğrulanmadı. Gelen kutunuzdaki doğrulama bağlantısına tıklayınız.",
      };
    }
    return { error: "E-posta veya parola hatalı." };
  }

  // Onaysız kullanıcıyı (dashboard) layout'u /waiting-room'a yönlendirir.
  redirect(HOME_PATH);
}

export async function signUp(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const fullName = readString(formData, "full_name");
  const email = readString(formData, "email").toLowerCase();
  const password = readString(formData, "password");
  const unit = readString(formData, "unit");
  const applicationNote = readString(formData, "application_note");

  if (fullName.length < 2 || fullName.length > 120) {
    return { error: "Ad soyad 2-120 karakter arasında olmalıdır." };
  }
  if (!EMAIL_RE.test(email)) {
    return { error: "Geçerli bir e-posta adresi giriniz." };
  }
  const weak = passwordError(password, email);
  if (weak) return { error: weak };
  if (!APPLICATION_UNITS.includes(unit as ApplicationUnit)) {
    return { error: "Başvurulan birimi seçiniz." };
  }
  const isFinanceApplication = unit === "finance";
  if (applicationNote.length > 1000) {
    return { error: "Başvuru notu en fazla 1000 karakter olabilir." };
  }

  const captcha = readCaptcha(formData);
  if (!captcha.ok) return { error: CAPTCHA_MESSAGE };

  const origin = (await headers()).get("origin") ?? "";
  const supabase = await createClient();

  // Bu meta veriler yalnızca BAŞVURU tercihidir; yetki vermez. handle_new_user trigger'ı
  // kaydı is_approved = false olarak açar, yetki public.approve_user ile Kaptan onayında verilir.
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${origin}/auth/confirm`,
      captchaToken: captcha.token,
      data: {
        full_name: fullName,
        requested_role: isFinanceApplication ? "finance" : "engineer",
        team: isFinanceApplication ? null : unit,
        application_note: applicationNote,
      },
    },
  });

  if (error?.code === "weak_password") {
    return { error: "Bu parola kabul edilmedi. Daha güçlü bir parola seçiniz." };
  }
  if (error) {
    return { error: "Başvuru oluşturulamadı. Lütfen bilgilerinizi kontrol edip tekrar deneyiniz." };
  }

  // "Confirm email" kapalıysa oturum hemen açılır.
  if (data.session) redirect("/waiting-room");

  return {
    message:
      "Başvurunuz alındı. E-posta adresinize gelen bağlantıyla hesabınızı doğruladıktan sonra kaptan onayını bekleyeceksiniz.",
  };
}

/** Hesap olsa da olmasa da aynı mesaj döner; yalnızca hız sınırı ayrıca bildirilir. */
export async function requestPasswordReset(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const email = readString(formData, "email").toLowerCase();
  if (!EMAIL_RE.test(email)) return { error: "Geçerli bir e-posta adresi giriniz." };
  const captcha = readCaptcha(formData);
  if (!captcha.ok) return { error: CAPTCHA_MESSAGE };

  const origin = (await headers()).get("origin") ?? "";
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/confirm?next=${PASSWORD_PATH}`,
    captchaToken: captcha.token,
  });
  if (error?.status === 429) return { error: "Çok fazla istek gönderildi. Bir süre sonra tekrar deneyiniz." };

  return { message: "Bu adrese kayıtlı bir hesap varsa parola sıfırlama bağlantısı gönderildi. Gelen kutunuzu kontrol ediniz." };
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
