import { MfaDevices } from "@/components/auth/MfaDevices";
import { PasswordForm } from "@/components/auth/PasswordForm";
import { PageHeader, Panel } from "@/components/ui/page";
import { getFactors, requireApprovedProfile } from "@/lib/auth";
import { formatDate } from "@/lib/money";
import { mfaRequired, roleTitle } from "@/lib/roles";

export const metadata = { title: "Hesabım" };

export default async function AccountPage() {
  const [profile, factors] = await Promise.all([requireApprovedProfile(), getFactors()]);
  const devices = (factors ?? [])
    .filter((f) => f.status === "verified")
    .map((f, i) => ({ id: f.id, name: f.friendly_name || `Cihaz ${i + 1}`, added: formatDate(f.created_at) }));

  return (
    <>
      <PageHeader title="Hesabım" description="Parolanız ve girişte istenen ikinci adım." />
      <div className="space-y-5">
        <Panel title="Bilgiler">
          <dl className="grid grid-cols-[6rem_1fr] gap-y-1.5">
            <dt className="text-muted-foreground">Ad soyad</dt>
            <dd>{profile.full_name || "Girilmemiş"}</dd>
            <dt className="text-muted-foreground">E-posta</dt>
            <dd className="break-all">{profile.email}</dd>
            <dt className="text-muted-foreground">Rol</dt>
            <dd>
              {roleTitle(profile.role, profile.team)}
            </dd>
          </dl>
        </Panel>
        <Panel title="Parola">
          <PasswordForm />
        </Panel>
        <Panel title="İkinci adım (telefon kodu)">
          {factors ? (
            <MfaDevices devices={devices} required={mfaRequired(profile.role)} />
          ) : (
            <p className="text-muted-foreground">Cihaz listesi şu an okunamadı. Sayfayı yenileyin.</p>
          )}
        </Panel>
      </div>
    </>
  );
}
