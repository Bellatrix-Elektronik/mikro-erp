import { AuthForms } from "@/components/auth/AuthForms";
import { Brand } from "@/components/layout/Brand";

export const metadata = { title: "Giriş" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="flex min-h-full flex-col items-center px-4 pt-[12vh] pb-10">
      <div className="mb-6 text-lg">
        <Brand />
      </div>
      <div className="w-full max-w-sm rounded-xl border bg-card p-5">
        <AuthForms initialError={error === "confirm" ? "Bağlantı geçersiz veya süresi dolmuş. Bağlantıyı istediğiniz tarayıcıda açtığınızdan emin olun." : undefined} />
      </div>
      <p className="mt-4 max-w-sm text-center text-xs text-muted-foreground">
        Panel yalnızca Bellatrix üyelerine açıktır. Yeni başvurular kaptan onayından sonra etkinleşir.
      </p>
    </main>
  );
}
