import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { LogOut, UserRound } from "lucide-react";
import { signOut } from "@/app/actions/authActions";
import { Brand } from "@/components/layout/Brand";
import { RoleSwitch } from "@/components/layout/RoleSwitch";
import { SidebarNav } from "@/components/layout/SidebarNav";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { Button } from "@/components/ui/button";
import { requireApprovedProfile } from "@/lib/auth";
import { getOrders } from "@/lib/data";
import { inboxActionCount } from "@/lib/inbox";
import { toViewer } from "@/lib/orderPermissions";
import { canManageMembers, roleTitle } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const profile = await requireApprovedProfile();
  const roleLine = roleTitle(profile.role, profile.team);

  return (
    <div className="flex min-h-full flex-col lg:flex-row">
      <aside className="z-20 flex shrink-0 flex-col border-b bg-card lg:sticky lg:top-0 lg:h-dvh lg:w-56 lg:border-r lg:border-b-0 print:hidden">
        <div className="flex items-center justify-between px-4 py-3 lg:py-4">
          <Link href="/inbox" className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Brand />
          </Link>
          <div className="flex items-center gap-1 lg:hidden">
            <Button asChild variant="ghost" size="icon-sm">
              <Link href="/account" aria-label="Hesabım" title="Hesabım">
                <UserRound strokeWidth={1.75} />
              </Link>
            </Button>
            <ThemeToggle />
            <SignOutButton />
          </div>
        </div>
        <SidebarNav
          role={profile.role}
          badge={
            <Suspense fallback={null}>
              <InboxBadge />
            </Suspense>
          }
        />
        {profile.is_admin && (
          <div className="border-t px-3 py-2.5 lg:mt-auto">
            <RoleSwitch role={profile.role} team={profile.team} />
          </div>
        )}
        <div className={`${profile.is_admin ? "" : "mt-auto "}hidden items-center gap-1 border-t px-3 py-3 lg:flex`}>
          <Link href="/account" title="Hesabım" className="min-w-0 flex-1 rounded-md outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
            <div className="truncate font-medium">{profile.full_name || profile.email}</div>
            <div className="truncate text-xs text-muted-foreground">{roleLine}</div>
          </Link>
          <ThemeToggle />
          <SignOutButton />
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-5 lg:px-7 lg:py-6 print:p-0">
        <div className="mx-auto max-w-7xl">{children}</div>
      </main>
    </div>
  );
}

function SignOutButton() {
  return (
    <form action={signOut}>
      <Button type="submit" variant="ghost" size="icon-sm" aria-label="Çıkış yap" title="Çıkış yap">
        <LogOut strokeWidth={1.75} />
      </Button>
    </form>
  );
}

/** Sayfayı bekletmez: menü önce gelir, sayaç hazır olunca eklenir. Siparişleri sayfayla paylaşır (lib/data). */
async function InboxBadge() {
  const profile = await requireApprovedProfile();
  const countApplicants = async () => {
    if (!canManageMembers(profile.role)) return 0;
    const supabase = await createClient();
    const { count } = await supabase.from("users").select("id", { count: "exact", head: true }).eq("is_approved", false).is("deactivated_at", null);
    return count ?? 0;
  };
  const [orders, applicants] = await Promise.all([getOrders().catch(() => []), countApplicants()]);
  const count = inboxActionCount(orders, toViewer(profile), Date.now()) + applicants;
  if (count === 0) return null;
  return (
    <span aria-label={`${count} bekleyen iş`} className="ml-auto rounded-sm bg-primary px-1.5 text-xs font-medium text-primary-foreground tabular-nums">
      {count}
    </span>
  );
}
