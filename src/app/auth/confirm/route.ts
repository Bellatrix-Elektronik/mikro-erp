import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { PASSWORD_PATH, safeNext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { HOME_PATH } from "@/lib/paths";

// E-posta doğrulama ve parola sıfırlama bağlantılarının döndüğü uç nokta (token_hash veya PKCE code akışı).
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");

  const supabase = await createClient();
  let ok = false;

  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    ok = !error;
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    ok = !error;
  }

  // Onaysız kullanıcıyı panel yerleşimi /waiting-room'a yönlendirir. İkinci adım gerekiyorsa
  // /account/password kendisi /verify'a gönderip geri getirir.
  const next = type === "recovery" ? PASSWORD_PATH : safeNext(searchParams.get("next"));
  const target = ok ? (next ?? HOME_PATH) : "/login?error=confirm";
  return NextResponse.redirect(new URL(target, request.url));
}
