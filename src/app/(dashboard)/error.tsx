"use client";

import { Button } from "@/components/ui/button";
import { EmptyState, Panel } from "@/components/ui/page";

export default function DashboardError({ reset }: { error: Error; reset: () => void }) {
  return (
    <Panel>
      <EmptyState
        title="Sayfa yüklenemedi"
        description="Veritabanına ulaşılamıyor olabilir. Bağlantınızı kontrol edip yeniden deneyin."
        action={
          <Button variant="outline" onClick={reset}>
            Yeniden dene
          </Button>
        }
      />
    </Panel>
  );
}
