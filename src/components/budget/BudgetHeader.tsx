import type { ReactNode } from "react";
import { LinkTabs, PageHeader } from "@/components/ui/page";

const TABS = [
  { href: "/budget", label: "Özet" },
  { href: "/budget/cash", label: "Kasa" },
  { href: "/budget/documents", label: "Belge takibi" },
  { href: "/budget/notes", label: "Notlar" },
  { href: "/budget/debts", label: "Borç ve alacak" },
  { href: "/budget/foundation", label: "Vakıf tablosu" },
];

export function BudgetHeader({ active, description, actions }: { active: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <>
      <PageHeader title="Bütçe" description={description} actions={actions} />
      <LinkTabs items={TABS} active={active} />
    </>
  );
}
