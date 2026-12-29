import { notFound } from "next/navigation";
import { BudgetHeader } from "@/components/budget/BudgetHeader";
import { DocumentsTable } from "@/components/budget/DocumentsTable";
import { requireApprovedProfile } from "@/lib/auth";
import { documentRows } from "@/lib/budget";
import { getOrders, getPeopleNames } from "@/lib/data";
import { todayIso } from "@/lib/money";
import { canSeeBudget } from "@/lib/roles";

export default async function DocumentsPage() {
  const [profile, orders, names] = await Promise.all([requireApprovedProfile(), getOrders(), getPeopleNames()]);
  if (!canSeeBudget(profile.role)) notFound();

  return (
    <>
      <BudgetHeader active="/budget/documents" description="Satın alınan siparişlerin fatura ve dekont durumu." />
      <DocumentsTable rows={documentRows(orders, names, todayIso())} />
    </>
  );
}
