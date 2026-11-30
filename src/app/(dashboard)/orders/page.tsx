import { requireApprovedProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadRequesterNames } from "@/lib/requesterNames";
import { OrdersTable } from "@/components/orders/OrdersTable";

export default async function OrdersPage() {
  const profile = await requireApprovedProfile();
  const supabase = await createClient();

  // RLS: Kaptan / Finans tüm siparişleri, mühendis yalnızca kendi departmanını görür.
  const [ordersRes, names] = await Promise.all([
    supabase.from("orders").select("*").order("created_at", { ascending: false }),
    loadRequesterNames(supabase),
  ]);

  if (ordersRes.error) {
    return (
      <p role="alert" className="rounded-md border border-red-400/35 bg-red-400/10 px-3 py-2 text-sm text-red-300">
        Siparişler yüklenemedi: {ordersRes.error.message}
      </p>
    );
  }

  return <OrdersTable orders={ordersRes.data} names={names} currentUserId={profile.id} role={profile.role} />;
}
