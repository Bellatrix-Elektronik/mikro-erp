import { redirect } from "next/navigation";
import { Clock, LogOut } from "lucide-react";
import { signOut } from "@/app/actions/authActions";
import { getCurrentProfile } from "@/lib/auth";
import { HOME_PATH } from "@/lib/paths";
import { ROLE_LABELS, TEAM_LABELS } from "@/lib/roles";

export default async function WaitingRoomPage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");
  if (profile.is_approved) redirect(HOME_PATH);

  return (
    <main className="shell-surface flex min-h-full items-center justify-center p-6">
      <div className="w-full max-w-md space-y-4 rounded-lg border border-shell-line bg-card p-7">
        <div className="flex items-center gap-2">
          <Clock className="h-5 w-5 text-orbit" strokeWidth={1.75} />
          <h1 className="text-2xl">Başvurunuz onay bekliyor</h1>
        </div>
        <p className="text-sm text-muted-foreground">
          Hesabınız Kaptan / Koordinatör tarafından onaylanana kadar sipariş, katalog ve bütçe ekranlarına erişemezsiniz.
        </p>
        <dl className="grid grid-cols-3 gap-y-2 rounded-md border border-border bg-muted p-3 text-sm">
          <dt className="text-muted-foreground">Ad Soyad</dt>
          <dd className="col-span-2">{profile.full_name || "-"}</dd>
          <dt className="text-muted-foreground">E-posta</dt>
          <dd className="col-span-2">{profile.email}</dd>
          <dt className="text-muted-foreground">Başvuru</dt>
          <dd className="col-span-2">
            {ROLE_LABELS[profile.requested_role]}
            {profile.requested_team ? `, ${TEAM_LABELS[profile.requested_team]}` : ""}
          </dd>
        </dl>
        <form action={signOut}>
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted"
          >
            <LogOut className="h-4 w-4" strokeWidth={1.75} />
            Çıkış Yap
          </button>
        </form>
      </div>
    </main>
  );
}
