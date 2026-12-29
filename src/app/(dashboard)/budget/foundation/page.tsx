import { notFound } from "next/navigation";
import { getFoundationEntries } from "@/components/budget/data";
import { FoundationTable } from "@/components/budget/FoundationTable";
import { requireApprovedProfile } from "@/lib/auth";
import { ordersNotInFoundation } from "@/lib/budget";
import { getOrders } from "@/lib/data";
import { canSeeBudget } from "@/lib/roles";

export default async function FoundationPage() {
  const [profile, entries, orders] = await Promise.all([requireApprovedProfile(), getFoundationEntries(), getOrders()]);
  if (!canSeeBudget(profile.role)) notFound();

  // ordersNotInFoundation boş listeyle tüm satın alınanları yeniden eskiye sıralar.
  return <FoundationTable entries={entries} orders={ordersNotInFoundation(orders, [])} />;
}
