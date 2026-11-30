import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "./database.types";
import { getSupabaseEnv } from "./env";

const LOGIN_PATH = "/login";
const WAITING_ROOM_PATH = "/waiting-room";
import { HOME_PATH } from "@/lib/paths";

function isAuthCallback(pathname: string) {
  return pathname.startsWith("/auth/");
}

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
 * Her istekte Supabase oturumunu yeniler ve iyimser (optimistic) yönlendirme yapar:
 *  - Oturum yok            -> /login
 *  - is_approved = false   -> /waiting-room
 *  - Onaylı kullanıcı /login veya /waiting-room'a gelirse -> HOME_PATH (/inbox)
 *
 * Bu yalnızca bir kullanıcı deneyimi katmanıdır; asıl yetki sınırı PostgreSQL RLS + trigger'lardır
 * ve sunucu layout'ları (src/lib/auth.ts) aynı kontrolü tekrar yapar.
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
  const userId = data?.claims?.sub;
  const { pathname } = request.nextUrl;

  if (isAuthCallback(pathname)) {
    return response;
  }

  if (!userId) {
    return pathname.startsWith(LOGIN_PATH) ? response : redirectPreservingCookies(request, response, LOGIN_PATH);
  }

  // RLS: kullanıcı onaylı olmasa bile kendi satırını görebilir (users_select_policy).
  const { data: profile } = await supabase.from("users").select("is_approved").eq("id", userId).maybeSingle();
  const isApproved = profile?.is_approved === true;

  if (!isApproved) {
    return pathname.startsWith(WAITING_ROOM_PATH)
      ? response
      : redirectPreservingCookies(request, response, WAITING_ROOM_PATH);
  }

  if (pathname.startsWith(LOGIN_PATH) || pathname.startsWith(WAITING_ROOM_PATH)) {
    return redirectPreservingCookies(request, response, HOME_PATH);
  }

  return response;
}
