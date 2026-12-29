import type { ReactNode } from "react";
import { signOut } from "@/app/actions/authActions";
import { Brand } from "@/components/layout/Brand";
import { Button } from "@/components/ui/button";

/** Panel dışındaki oturum sayfalarının ortak iskeleti. */
export function AuthShell({ title, description, signOutButton = false, children }: { title: string; description?: ReactNode; signOutButton?: boolean; children?: ReactNode }) {
  return (
    <main className="flex min-h-full flex-col items-center px-4 pt-[12vh] pb-10">
      <div className="mb-6 text-lg">
        <Brand />
      </div>
      <div className="w-full max-w-sm space-y-4 rounded-xl border bg-card p-5">
        <div>
          <h1>{title}</h1>
          {description && <p className="mt-1 text-muted-foreground">{description}</p>}
        </div>
        {children}
        {signOutButton && (
          <form action={signOut}>
            <Button type="submit" variant="outline">
              Çıkış yap
            </Button>
          </form>
        )}
      </div>
    </main>
  );
}
