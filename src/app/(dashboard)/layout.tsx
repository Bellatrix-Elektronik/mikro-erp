import type { ReactNode } from "react";
import { LogOut } from "lucide-react";
import { signOut } from "@/app/actions/authActions";
import { SidebarNav } from "@/components/layout/SidebarNav";
import { requireApprovedProfile } from "@/lib/auth";
import { inboxActionCount } from "@/lib/inbox";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABELS, TEAM_LABELS, canManageMembers } from "@/lib/roles";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  // Proxy iyimser yönlendirme yapar; bu kontrol sunucu tarafında kesin sınırdır.
  const profile = await requireApprovedProfile();
  const displayName = profile.full_name || profile.email;
  const roleLine = profile.team ? `${ROLE_LABELS[profile.role]}, ${TEAM_LABELS[profile.team]}` : ROLE_LABELS[profile.role];
  const isCaptain = canManageMembers(profile.role);

  // Menü sayacı: Beni Bekleyenler sayfasıyla aynı kural (lib/inbox). Okumalar RLS ile kullanıcının kendi oturumundadır.
  const supabase = await createClient();
  const [ordersRes, applicantsRes] = await Promise.all([
    supabase.from("orders").select("id, status, requested_by, created_at, finance_approved_at, ordered_at, rejected_at, priority"),
    isCaptain
      ? supabase.from("users").select("id", { count: "exact", head: true }).eq("is_approved", false)
      : Promise.resolve({ count: 0 }),
  ]);
  const inboxCount =
    inboxActionCount(ordersRes.data ?? [], profile.role, profile.id, Date.now()) + (applicantsRes.count ?? 0);

  return (
    <div className="flex min-h-full">
      <aside className="shell-surface sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-shell-line text-star print:hidden">
        <div className="flex items-center gap-3 px-5 pt-6 pb-8">
          <OrbitMark />
          <div>
            <div className="font-display text-[1.5rem] leading-none font-medium tracking-wide text-star">Mikro-ERP</div>
            <div className="mt-1 text-xs text-star/55">Parça ve bütçe masası</div>
          </div>
        </div>

        <SidebarNav showMembers={isCaptain} inboxCount={inboxCount} />

        <div className="mt-auto flex items-center gap-3 border-t border-shell-line bg-shell-deep/60 px-5 py-4">
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium text-star">{displayName}</div>
            <div className="truncate text-xs text-star/55">{roleLine}</div>
          </div>
          <form action={signOut}>
            <button
              type="submit"
              title="Çıkış yap"
              aria-label="Çıkış yap"
              className="rounded-md border border-shell-line p-1.5 text-star/70 outline-none transition-colors hover:border-orbit hover:text-star focus-visible:ring-2 focus-visible:ring-signal/70"
            >
              <LogOut className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </form>
        </div>
      </aside>

      <main className="min-w-0 flex-1 px-8 py-7 print:p-0">{children}</main>
    </div>
  );
}

/** Marka işareti: eğik bir yörünge ve üzerindeki uydu. */
function OrbitMark() {
  return (
    <svg aria-hidden viewBox="0 0 32 32" className="size-8 shrink-0">
      <circle cx="16" cy="16" r="4.5" className="fill-star" />
      <ellipse cx="16" cy="16" rx="14" ry="6" transform="rotate(-28 16 16)" className="fill-none stroke-orbit" strokeWidth="1.25" />
      <circle cx="27.4" cy="9.6" r="2.2" className="fill-signal" />
    </svg>
  );
}
