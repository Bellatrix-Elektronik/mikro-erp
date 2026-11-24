import { redirect } from "next/navigation";
import { Clock, LogOut } from "lucide-react";
import { signOut } from "@/app/actions/authActions";
import { getCurrentProfile } from "@/lib/auth";
import { ROLE_LABELS, TEAM_LABELS } from "@/lib/roles";

export default async function WaitingRoomPage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");
  if (profile.is_approved) redirect("/orders");

  return (
    <main className="flex min-h-full items-center justify-center p-6">
      <div className="w-full max-w-md space-y-4 rounded-lg border border-zinc-200 bg-white p-6">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-amber-600" strokeWidth={1.75} />
          <h1 className="text-base font-semibold">Başvurunuz onay bekliyor</h1>
        </div>
        <p className="text-sm text-zinc-600">
          Hesabınız Kaptan / Koordinatör tarafından onaylanana kadar sipariş, katalog ve bütçe ekranlarına erişemezsiniz.
        </p>
        <dl className="grid grid-cols-3 gap-y-2 rounded-md border border-zinc-200 bg-zinc-50 p-3 text-sm">
          <dt className="text-zinc-500">Ad Soyad</dt>
          <dd className="col-span-2">{profile.full_name || "-"}</dd>
          <dt className="text-zinc-500">E-posta</dt>
          <dd className="col-span-2">{profile.email}</dd>
          <dt className="text-zinc-500">Başvuru</dt>
          <dd className="col-span-2">
            {ROLE_LABELS[profile.requested_role]}
            {profile.requested_team ? ` · ${TEAM_LABELS[profile.requested_team]}` : ""}
          </dd>
        </dl>
        <form action={signOut}>
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-50"
          >
            <LogOut className="h-4 w-4" strokeWidth={1.75} />
            Çıkış Yap
          </button>
        </form>
      </div>
    </main>
  );
}
