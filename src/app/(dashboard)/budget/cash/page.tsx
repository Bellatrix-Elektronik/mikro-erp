import { notFound } from "next/navigation";
import { CashLedger } from "@/components/budget/CashLedger";
import { getCashEntries } from "@/components/budget/data";
import { requireApprovedProfile } from "@/lib/auth";
import { buildLedger } from "@/lib/budget";
import { getOrders, getPeopleNames } from "@/lib/data";
import { canSeeBudget } from "@/lib/roles";

export default async function CashPage() {
  const [profile, entries, orders, names] = await Promise.all([requireApprovedProfile(), getCashEntries(), getOrders(), getPeopleNames()]);
  if (!canSeeBudget(profile.role)) notFound();

  return <CashLedger rows={buildLedger(entries, orders, names)} />;
}
