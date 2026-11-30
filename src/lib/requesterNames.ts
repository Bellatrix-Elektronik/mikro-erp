import "server-only";

import type { createClient } from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/**
 * Sipariş tablolarındaki "Talep Eden" ve "Onaylayan" sütunları için kullanıcı kimliği → görünen ad haritası.
 *
 * users RLS'i mühendise Kaptanın satırını göstermez; bu yüzden okunabilen kullanıcılar
 * order_requester_names() RPC'si ile tamamlanır (yalnızca görünen siparişlerin talep edenleri ve onaylayanları,
 * yalnızca ad soyad). RPC henüz veritabanında yoksa okunabilen kullanıcılarla yetinilir.
 */
export async function loadRequesterNames(supabase: ServerClient): Promise<Record<string, string>> {
  const [usersRes, requestersRes] = await Promise.all([
    supabase.from("users").select("id, full_name, email"),
    supabase.rpc("order_requester_names"),
  ]);

  const names: Record<string, string> = {};
  for (const r of requestersRes.data ?? []) {
    if (r.full_name) names[r.id] = r.full_name;
  }
  for (const u of usersRes.data ?? []) names[u.id] = u.full_name || u.email;
  return names;
}
