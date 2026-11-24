import { AuthForms } from "@/components/auth/AuthForms";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const initialError = error === "confirm" ? "E-posta doğrulama bağlantısı geçersiz veya süresi dolmuş." : undefined;

  return (
    <main className="flex min-h-full items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-6 rounded-lg border border-zinc-200 bg-white p-6">
        <div>
          <h1 className="text-lg font-semibold">Mikro-ERP</h1>
          <p className="text-sm text-zinc-500">Malzeme talep, onay ve bütçe yönetimi</p>
        </div>
        <AuthForms initialError={initialError} />
      </div>
    </main>
  );
}
