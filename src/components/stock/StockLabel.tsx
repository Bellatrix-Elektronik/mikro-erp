"use client";

import { useSyncExternalStore } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/page";
import { qrPath } from "@/lib/qr";

interface LabelProps {
  id: string;
  name: string;
  code: string | null;
  location: string;
}

const subscribe = () => () => {};

/** QR ve metin her temada siyah-beyazdır; okuyucular bunu ister. */
function Label({ name, code, location, url }: Omit<LabelProps, "id"> & { url: string }) {
  const qr = qrPath(url);
  return (
    <div className="flex w-full max-w-[9cm] items-center gap-3 rounded-md border border-black bg-white p-2 text-black break-inside-avoid">
      <svg viewBox={`0 0 ${qr.size} ${qr.size}`} shapeRendering="crispEdges" className="size-[3cm] shrink-0" role="img" aria-label="Stok sayfasının QR kodu">
        <rect width={qr.size} height={qr.size} fill="#fff" />
        <path d={qr.path} fill="#000" />
      </svg>
      <div className="min-w-0 break-words">
        <p className="line-clamp-3 font-semibold">{name}</p>
        {code && <p className="font-mono text-xs break-all">{code}</p>}
        <p className="text-sm">{location || "Yer:"}</p>
      </div>
    </div>
  );
}

/** Ekranda önizleme, yazdırırken yalnızca etiket (sayfanın kalanı print:hidden olmalıdır). */
export function StockLabel({ id, ...item }: LabelProps) {
  const origin = useSyncExternalStore(subscribe, () => window.location.origin, () => "");
  if (!origin) return null;
  const url = `${origin}/stock/${id}`;
  return (
    <>
      <Panel
        title="Etiket"
        description="Kutuya yapıştırın; QR bu sayfayı açar."
        className="print:hidden"
        actions={
          <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
            <Printer strokeWidth={1.75} /> Etiket yazdır
          </Button>
        }
      >
        <Label {...item} url={url} />
      </Panel>
      <div className="hidden print:block">
        <Label {...item} url={url} />
      </div>
    </>
  );
}
