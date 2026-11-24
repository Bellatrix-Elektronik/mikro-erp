import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "./database.types";
import { getSupabaseEnv } from "./env";

/**
 * Server Component / Server Action / Route Handler Supabase istemcisi.
 * Oturum çerezlerinden kullanıcının JWT'sini kullanır; RLS ve trigger kuralları bu kimlikle uygulanır.
 * service_role anahtarı ASLA kullanılmaz (CLAUDE.md §4.3).
 */
export async function createClient() {
  const { url, anonKey } = getSupabaseEnv();
  const cookieStore = await cookies();

  return createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Server Component içinden çerez yazılamaz; oturum yenilemesini src/proxy.ts üstlenir.
        }
      },
    },
  });
}
