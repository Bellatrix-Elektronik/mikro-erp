import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { PasswordForm } from "@/components/auth/PasswordForm";
import { PASSWORD_PATH, getSessionClaims, hasRecentRecovery, needsCode } from "@/lib/auth";
import { HOME_PATH } from "@/lib/paths";

export const metadata = { title: "Yeni parola" };

// Panel yerleşiminin dışındadır: onay bekleyen üye de parolasını sıfırlayabilsin ve /verify dönüşü korunsun.
export default async function NewPasswordPage() {
  if (!(await getSessionClaims())) redirect("/login");
  if (await needsCode()) redirect(`/verify?next=${PASSWORD_PATH}`);
  if (!(await hasRecentRecovery())) redirect("/account");

  return (
    <AuthShell title="Yeni parola belirleyin" signOutButton>
      <PasswordForm recovery />
      <p className="text-sm">
        <Link href={HOME_PATH} className="text-muted-foreground underline-offset-4 hover:underline">
          Panele git
        </Link>
      </p>
    </AuthShell>
  );
}
