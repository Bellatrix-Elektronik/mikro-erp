"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

interface NavItem {
  href: string;
  label: string;
}

const INBOX_HREF = "/inbox";

const BASE_ITEMS: NavItem[] = [
  { href: INBOX_HREF, label: "Beni Bekleyenler" },
  { href: "/orders", label: "Siparişler" },
  { href: "/catalog", label: "Parça Kataloğu" },
  { href: "/budget", label: "Bütçe ve Raporlama" },
];

const MEMBERS_ITEM: NavItem = { href: "/members", label: "Üye Onayları" };

/**
 * Menü bir uçuş rotası gibi çizilir: sayfalar kesikli yörünge çizgisi üzerindeki ara noktalardır,
 * bulunulan sayfa kehribar renkli dolu noktayla işaretlenir.
 */
export function SidebarNav({ showMembers, inboxCount }: { showMembers: boolean; inboxCount: number }) {
  const pathname = usePathname();
  const items = showMembers ? [...BASE_ITEMS, MEMBERS_ITEM] : BASE_ITEMS;

  return (
    <nav aria-label="Ana menü" className="relative px-3">
      {/* Yörünge çizgisi: ilk ara noktadan sonuncusuna */}
      <span
        aria-hidden
        className="absolute top-5 bottom-5 left-[26px] border-l border-dashed border-orbit/60"
      />
      <ul className="relative flex flex-col gap-1">
        {items.map(({ href, label }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`group flex items-center gap-3.5 rounded-md py-2.5 pr-3 pl-[11px] text-[0.95rem] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-signal/70 ${
                  active ? "bg-shell-line/45 font-medium text-star" : "text-star/65 hover:bg-shell-line/25 hover:text-star"
                }`}
              >
                <span aria-hidden className="relative grid size-[15px] shrink-0 place-items-center">
                  {/* Dış halka: ara nokta; aktifken yörüngeye oturmuş uydu */}
                  <span
                    className={`absolute inset-0 rounded-full border transition-colors ${
                      active ? "border-signal/70" : "border-orbit group-hover:border-star/70"
                    }`}
                  />
                  <span
                    className={`size-[7px] rounded-full transition-colors ${
                      active ? "bg-signal" : "bg-shell group-hover:bg-orbit"
                    }`}
                  />
                </span>
                {label}
                {href === INBOX_HREF && inboxCount > 0 && (
                  <span
                    aria-label={`${inboxCount} bekleyen iş`}
                    className="ml-auto rounded-full bg-signal px-1.5 py-px text-xs font-medium text-primary-foreground tabular-nums"
                  >
                    {inboxCount}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
