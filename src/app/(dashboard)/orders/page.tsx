import { OrdersTable } from "@/components/orders/OrdersTable";
import { requireApprovedProfile } from "@/lib/auth";
import { getFinanceMembers, getOrders, getPeopleNames } from "@/lib/data";
import { toViewer } from "@/lib/orderPermissions";

export default async function OrdersPage() {
  const profilePromise = requireApprovedProfile();
  const [profile, orders, names, financeMembers] = await Promise.all([
    profilePromise,
    getOrders(),
    getPeopleNames(),
    profilePromise.then((p) => (p.role === "finance_captain" ? getFinanceMembers() : [])),
  ]);

  return <OrdersTable orders={orders} names={names} viewer={toViewer(profile)} financeMembers={financeMembers} />;
}
