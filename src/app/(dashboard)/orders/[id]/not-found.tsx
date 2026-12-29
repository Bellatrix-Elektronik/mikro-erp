import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState, Panel } from "@/components/ui/page";

export default function NotFound() {
  return (
    <Panel flush>
      <EmptyState
        title="Sipariş bulunamadı"
        description="Bağlantı hatalı olabilir veya bu siparişi görme yetkiniz yok."
        action={
          <Button asChild variant="outline">
            <Link href="/orders">Siparişlere dön</Link>
          </Button>
        }
      />
    </Panel>
  );
}
