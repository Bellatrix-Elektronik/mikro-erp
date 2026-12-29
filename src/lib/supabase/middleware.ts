import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { HOME_PATH } from "@/lib/paths";
import type { Database } from "./database.types";
import { getSupabaseEnv } from "./env";

const LOGIN_PATH = "/login";

function redirectPreservingCookies(request: NextRequest, response: NextResponse, pathname: string) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = "";
  const redirect = NextResponse.redirect(url);
  // Yenilenen oturum çerezleri yönlendirme yanıtında kaybolmamalı.
  response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  return redirect;
}

/**
 * Oturumu yeniler ve yalnızca "giriş yapılmış mı" sorusuna göre yönlendirir. Her istekte (önbellek ve ön yükleme dahil)
 * çalıştığı için veritabanı sorgusu yapmaz; onay kontrolü lib/auth.ts içindedir, asıl yetki sınırı RLS'tir.
 */
export async function updateSession(request: NextRequest) {
  const { url, anonKey } = getSupabaseEnv();
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([key, value]) => response.headers.set(key, value));
      },
    },
  });

  // createServerClient ile getClaims arasına kod eklenmemeli: oturum yenilemesi burada gerçekleşir.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/auth/")) return response;
  if (!signedIn) return pathname.startsWith(LOGIN_PATH) ? response : redirectPreservingCookies(request, response, LOGIN_PATH);
  if (pathname.startsWith(LOGIN_PATH)) return redirectPreservingCookies(request, response, HOME_PATH);
  return response;
}
