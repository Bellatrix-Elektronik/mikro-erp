import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { VerifyForm } from "@/components/auth/VerifyForm";
import { getFactors, getSessionClaims, safeNext } from "@/lib/auth";
import { HOME_PATH } from "@/lib/paths";

export const metadata = { title: "Doğrulama kodu" };

// requireApprovedProfile burada çağrılmaz: yönlendirme döngüsü olur.
export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  const claims = await getSessionClaims();
  if (!claims) redirect("/login");
  if (claims.aal === "aal2") redirect(next ?? HOME_PATH);

  const factors = await getFactors();
  if (!factors) {
    return <AuthShell title="Oturum doğrulanamadı" description="Sayfayı yenileyin; sorun sürerse çıkış yapıp tekrar giriş yapın." signOutButton />;
  }
  const devices = factors.filter((f) => f.status === "verified").map((f, i) => ({ id: f.id, name: f.friendly_name || `Cihaz ${i + 1}` }));
  if (devices.length === 0) redirect(next ?? HOME_PATH);

  return (
    <AuthShell title="Doğrulama kodu" description="Telefonunuzdaki doğrulama uygulamasının gösterdiği kodu girin." signOutButton>
      <VerifyForm devices={devices} next={next} />
    </AuthShell>
  );
}
