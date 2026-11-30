"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { HOME_PATH } from "@/lib/paths";
import type { TeamType } from "@/lib/supabase/database.types";

export interface AuthFormState {
  error?: string;
  message?: string;
}

const TEAMS: readonly TeamType[] = ["electronics", "mechanics"];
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

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.code === "email_not_confirmed") {
      return {
        error: "E-posta adresiniz henüz doğrulanmadı. Gelen kutunuzdaki doğrulama bağlantısına tıklayınız.",
      };
    }
    return { error: "E-posta veya parola hatalı." };
  }

  // Onay durumu kontrolünü ve /waiting-room yönlendirmesini src/proxy.ts yapar.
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
  if (password.length < 8) {
    return { error: "Parola en az 8 karakter olmalıdır." };
  }
  if (!APPLICATION_UNITS.includes(unit as ApplicationUnit)) {
    return { error: "Başvurulan birimi seçiniz." };
  }
  const isFinanceApplication = unit === "finance";
  if (applicationNote.length > 1000) {
    return { error: "Başvuru notu en fazla 1000 karakter olabilir." };
  }

  const origin = (await headers()).get("origin") ?? "";
  const supabase = await createClient();

  // Bu meta veriler yalnızca BAŞVURU tercihidir; yetki vermez. handle_new_user trigger'ı
  // kaydı is_approved = false olarak açar, yetki public.approve_user ile Kaptan onayında verilir.
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${origin}/auth/confirm`,
      data: {
        full_name: fullName,
        requested_role: isFinanceApplication ? "finance" : "engineer",
        team: isFinanceApplication ? null : unit,
        application_note: applicationNote,
      },
    },
  });

  if (error) {
    return { error: "Başvuru oluşturulamadı. Lütfen bilgilerinizi kontrol edip tekrar deneyiniz." };
  }

  return {
    message:
      "Başvurunuz alındı. E-posta adresinize gelen bağlantıyla hesabınızı doğruladıktan sonra Kaptan / Koordinatör onayını bekleyeceksiniz.",
  };
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
