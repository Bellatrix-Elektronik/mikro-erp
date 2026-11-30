"use client";

import { useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ExcelSheetSpec } from "@/lib/excelExport";

interface ExcelExportButtonProps {
  /** Uzantısız dosya adı */
  fileName: string;
  /** Sayfalar: sabit veri (sunucu bileşeninden) ya da tıklama anında hesaplanan (örn. filtrelenmiş tablo). */
  sheets: ExcelSheetSpec[] | (() => ExcelSheetSpec[]);
  label?: string;
}

/** .xlsx dosyasını tarayıcıda üretip indirir. Kütüphane yalnızca tıklanınca yüklenir. */
export function ExcelExportButton({ fileName, sheets, label = "Excel'e Aktar" }: ExcelExportButtonProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function exportFile() {
    setBusy(true);
    setError(null);
    try {
      const [{ default: writeXlsxFile }, { buildSheet }] = await Promise.all([
        import("write-excel-file/browser"),
        import("@/lib/excelExport"),
      ]);
      const specs = typeof sheets === "function" ? sheets() : sheets;
      await writeXlsxFile(specs.map(buildSheet), { fontFamily: "Calibri", fontSize: 11 }).toFile(`${fileName}.xlsx`);
    } catch (e) {
      setError(e instanceof Error ? `Excel dosyası oluşturulamadı: ${e.message}` : "Excel dosyası oluşturulamadı.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-end print:hidden">
      <Button type="button" variant="outline" disabled={busy} onClick={exportFile}>
        <FileSpreadsheet strokeWidth={1.75} />
        {busy ? "Hazırlanıyor…" : label}
      </Button>
      {error && (
        <span role="alert" className="mt-1 text-xs text-red-300">
          {error}
        </span>
      )}
    </span>
  );
}
