import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/page";

export default function NotFound() {
  return (
    <main className="grid min-h-full place-items-center">
      <EmptyState
        title="Sayfa bulunamadı"
        description="Adres yanlış olabilir ya da bu sayfayı görme yetkiniz yok."
        action={
          <Button asChild variant="outline">
            <Link href="/inbox">Beni bekleyenlere dön</Link>
          </Button>
        }
      />
    </main>
  );
}
