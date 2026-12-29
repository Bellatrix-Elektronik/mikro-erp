import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";
import { ResetForm } from "@/components/auth/ResetForm";

export const metadata = { title: "Şifremi unuttum" };

export default function ResetPage() {
  return (
    <AuthShell title="Şifremi unuttum" description="E-posta adresinizi yazın; yeni parola belirlemeniz için bir bağlantı gönderelim.">
      <ResetForm />
      <p className="text-sm">
        <Link href="/login" className="text-muted-foreground underline-offset-4 hover:underline">
          Girişe dön
        </Link>
      </p>
    </AuthShell>
  );
}
