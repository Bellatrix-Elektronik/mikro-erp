import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { TotpEnroll } from "@/components/auth/TotpEnroll";
import { getCurrentProfile, getMfaState } from "@/lib/auth";
import { HOME_PATH } from "@/lib/paths";
import { ROLE_LABELS } from "@/lib/roles";

export const metadata = { title: "İkinci adım kurulumu" };

export default async function VerifySetupPage() {
  const [profile, mfa] = await Promise.all([getCurrentProfile(), getMfaState()]);
  if (!profile) redirect("/login");
  if (mfa.aal2) redirect(HOME_PATH);
  if (mfa.hasFactor !== false) redirect("/verify");
  if (!profile.is_approved) redirect("/waiting-room");

  return (
    <AuthShell
      title="İkinci adımı kurun"
      description={`${ROLE_LABELS[profile.role]} rolü için girişte telefon kodu zorunludur. Panele devam etmek için bir doğrulama uygulaması ekleyin.`}
      signOutButton
    >
      <TotpEnroll defaultName="Telefonum" fromSetup />
    </AuthShell>
  );
}
