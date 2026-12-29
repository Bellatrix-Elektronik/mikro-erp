"use client";

import { useCallback, useState } from "react";
import { Printer, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ExcelExportButton } from "@/components/ui/ExcelExportButton";
import type { ExcelSheetSpec } from "@/lib/excelExport";
import { SettingsDialog } from "./lazy";

export function OverviewActions({
  seasonName,
  limitCents,
  fileName,
  sheets,
}: {
  seasonName: string;
  limitCents: number;
  fileName: string;
  sheets: ExcelSheetSpec[];
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  return (
    <>
      <ExcelExportButton fileName={fileName} sheets={sheets} />
      <Button type="button" variant="outline" onClick={() => window.print()}>
        <Printer strokeWidth={1.75} />
        Yazdır
      </Button>
      <Button type="button" onClick={() => setOpen(true)}>
        <Settings2 strokeWidth={1.75} />
        Sezon ayarları
      </Button>
      {open && <SettingsDialog seasonName={seasonName} limitCents={limitCents} onClose={close} />}
    </>
  );
}
