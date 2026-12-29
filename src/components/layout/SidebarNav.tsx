"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Boxes, ClipboardList, Handshake, Inbox, Library, LoaderCircle, Users, Wallet, Wrench, type LucideIcon } from "lucide-react";
import { cn } from "cn";
import { canManageMembers, canManageSponsors, canSeeBudget } from "@/lib/roles";
import type { UserRole } from "@/lib/supabase/database.types";

const ITEMS: { href: string; label: string; short?: string; icon: LucideIcon; show?: (r: UserRole) => boolean }[] = [
  { href: "/inbox", label: "Beni bekleyenler", short: "Bekleyenler", icon: Inbox },
  { href: "/orders", label: "Siparişler", icon: ClipboardList },
  { href: "/catalog", label: "Parça kataloğu", short: "Katalog", icon: Library },
  { href: "/stock", label: "Stok", icon: Boxes },
  { href: "/equipment", label: "Ödünç ekipman", short: "Ödünç", icon: Wrench },
  { href: "/sponsors", label: "Sponsorlar", icon: Handshake, show: canManageSponsors },
  { href: "/budget", label: "Bütçe", icon: Wallet, show: canSeeBudget },
  { href: "/members", label: "Üyeler", icon: Users, show: canManageMembers },
];

/** Tıklanan bağlantı yüklenirken ikonun yerine döner simge gösterir. */
function NavIcon({ icon: Icon }: { icon: LucideIcon }) {
  const { pending } = useLinkStatus();
  return pending ? (
    <LoaderCircle className="size-4 shrink-0 animate-spin" strokeWidth={1.75} aria-hidden />
  ) : (
    <Icon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
  );
}

/** Geniş ekranda dikey menü, dar ekranda yatay kayan şerit. badge: Beni bekleyenler sayacı (sunucudan akar). */
export function SidebarNav({ role, badge }: { role: UserRole; badge: ReactNode }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Ana menü" className="flex gap-0.5 overflow-x-auto px-1.5 lg:px-2 pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
      {ITEMS.filter((i) => !i.show || i.show(role)).map(({ href, label, short, icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-1.5 rounded-md px-2.5 lg:gap-2.5 py-1.5 whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active ? "bg-accent font-medium text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <span className="hidden lg:contents">
              <NavIcon icon={icon} />
            </span>
            {short ? (
              <>
                <span className="lg:hidden">{short}</span>
                <span className="hidden lg:inline">{label}</span>
              </>
            ) : (
              label
            )}
            {href === "/inbox" && badge}
          </Link>
        );
      })}
    </nav>
  );
}
