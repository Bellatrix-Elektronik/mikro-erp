"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardList, Package, PieChart, UserCheck, type LucideIcon } from "lucide-react";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

const BASE_ITEMS: NavItem[] = [
  { href: "/orders", label: "Siparişler", icon: ClipboardList },
  { href: "/catalog", label: "Parça Kataloğu", icon: Package },
  { href: "/budget", label: "Bütçe ve Raporlama", icon: PieChart },
];

const MEMBERS_ITEM: NavItem = { href: "/members", label: "Üye Onayları", icon: UserCheck };

export function SidebarNav({ showMembers }: { showMembers: boolean }) {
  const pathname = usePathname();
  const items = showMembers ? [...BASE_ITEMS, MEMBERS_ITEM] : BASE_ITEMS;

  return (
    <nav className="flex flex-col gap-0.5 p-2">
      {items.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm ${
              active ? "bg-zinc-200/70 font-medium text-zinc-900" : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
            }`}
          >
            <Icon className="h-4 w-4" strokeWidth={1.75} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
