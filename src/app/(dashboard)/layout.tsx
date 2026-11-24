import type { ReactNode } from "react";
import { LogOut } from "lucide-react";
import { signOut } from "@/app/actions/authActions";
import { SidebarNav } from "@/components/layout/SidebarNav";
import { requireApprovedProfile } from "@/lib/auth";
import { ROLE_LABELS, TEAM_LABELS, canManageMembers } from "@/lib/roles";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  // Proxy iyimser yönlendirme yapar; bu kontrol sunucu tarafında kesin sınırdır.
  const profile = await requireApprovedProfile();

  return (
    <div className="flex min-h-full">
      <aside className="w-56 shrink-0 border-r border-zinc-200 bg-white print:hidden">
        <div className="border-b border-zinc-200 px-4 py-3">
          <span className="text-sm font-semibold">Mikro-ERP</span>
        </div>
        <SidebarNav showMembers={canManageMembers(profile.role)} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-end gap-4 border-b border-zinc-200 bg-white px-6 py-2.5 print:hidden">
          <div className="text-right">
            <div className="text-sm font-medium">{profile.full_name || profile.email}</div>
            <div className="text-xs text-zinc-500">
              {ROLE_LABELS[profile.role]}
              {profile.team ? ` · ${TEAM_LABELS[profile.team]}` : ""}
            </div>
          </div>
          <form action={signOut}>
            <button
              type="submit"
              title="Çıkış Yap"
              aria-label="Çıkış Yap"
              className="rounded-md border border-zinc-300 p-1.5 text-zinc-600 hover:bg-zinc-50"
            >
              <LogOut className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </form>
        </header>
        <main className="flex-1 p-6 print:p-0">{children}</main>
      </div>
    </div>
  );
}
