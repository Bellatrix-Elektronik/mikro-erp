import { notFound } from "next/navigation";
import { getDebts } from "@/components/budget/data";
import { DebtBoard } from "@/components/budget/DebtBoard";
import { requireApprovedProfile } from "@/lib/auth";
import { todayIso } from "@/lib/money";
import { canSeeBudget } from "@/lib/roles";

export default async function DebtsPage() {
  const [profile, debts] = await Promise.all([requireApprovedProfile(), getDebts()]);
  if (!canSeeBudget(profile.role)) notFound();

  return <DebtBoard debts={debts} today={todayIso()} />;
}
