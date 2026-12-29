import { redirect } from "next/navigation";
import { signOut } from "@/app/actions/authActions";
import { Brand } from "@/components/layout/Brand";
import { Button } from "@/components/ui/button";
import { getCurrentProfile } from "@/lib/auth";
import { HOME_PATH } from "@/lib/paths";
import { ROLE_LABELS, TEAM_LABELS } from "@/lib/roles";

export const metadata = { title: "Üyelik durumu" };

export default async function WaitingRoomPage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");
  if (profile.is_approved) redirect(HOME_PATH);

  return (
    <main className="flex min-h-full flex-col items-center px-4 pt-[12vh] pb-10">
      <div className="mb-6 text-lg">
        <Brand />
      </div>
      <div className="w-full max-w-sm space-y-4 rounded-xl border bg-card p-5">
        <div>
          <h1>{profile.deactivated_at ? "Üyeliğiniz kapatılmış" : "Başvurunuz onay bekliyor"}</h1>
          <p className="mt-1 text-muted-foreground">
            {profile.deactivated_at
              ? "Panele erişiminiz kapalı. Yanlışlık olduğunu düşünüyorsanız kaptanınıza başvurun."
              : "Kaptan başvurunuzu onayladığında bu sayfayı yenileyerek panele girebilirsiniz."}
          </p>
        </div>
        <dl className="grid grid-cols-[6rem_1fr] gap-y-1.5">
          <dt className="text-muted-foreground">Ad soyad</dt>
          <dd>{profile.full_name || "Girilmemiş"}</dd>
          <dt className="text-muted-foreground">E-posta</dt>
          <dd className="break-all">{profile.email}</dd>
          {!profile.deactivated_at && (
            <>
              <dt className="text-muted-foreground">Başvuru</dt>
              <dd>
                {ROLE_LABELS[profile.requested_role]}
                {profile.requested_team ? `, ${TEAM_LABELS[profile.requested_team]}` : ""}
              </dd>
            </>
          )}
        </dl>
        <form action={signOut}>
          <Button type="submit" variant="outline">
            Çıkış yap
          </Button>
        </form>
      </div>
    </main>
  );
}
