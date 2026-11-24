import { requireApprovedProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { OrdersTable } from "@/components/orders/OrdersTable";

export default async function OrdersPage() {
  const profile = await requireApprovedProfile();
  const supabase = await createClient();

  // RLS: Kaptan / Finans tüm siparişleri, mühendis yalnızca kendi departmanını görür.
  const [ordersRes, usersRes] = await Promise.all([
    supabase.from("orders").select("*").order("created_at", { ascending: false }),
    supabase.from("users").select("id, full_name, email"),
  ]);

  if (ordersRes.error) {
    return (
      <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
        Siparişler yüklenemedi: {ordersRes.error.message}
      </p>
    );
  }

  const names: Record<string, string> = {};
  for (const u of usersRes.data ?? []) names[u.id] = u.full_name || u.email;

  return <OrdersTable orders={ordersRes.data} names={names} currentUserId={profile.id} role={profile.role} />;
}
