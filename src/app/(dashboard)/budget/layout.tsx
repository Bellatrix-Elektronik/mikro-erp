import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { requireApprovedProfile } from "@/lib/auth";
import { canSeeBudget } from "@/lib/roles";

export default async function BudgetLayout({ children }: { children: ReactNode }) {
  const profile = await requireApprovedProfile();
  if (!canSeeBudget(profile.role)) notFound();
  return children;
}
