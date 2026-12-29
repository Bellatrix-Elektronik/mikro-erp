"use client";

import { useRef, useState, useTransition } from "react";
import { parseOrderList as parseWithAi } from "@/app/actions/aiOrderAction";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { FormError, FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { MAX_BOARDS, bomRows, isBomRows, parseBomRows, parseOrderList, parseRows, type ParsedItem, type ParsedList } from "@/lib/orderListParser";
import { deductStock, type StockEntry } from "@/lib/stock";
import type { TeamType } from "@/lib/supabase/database.types";

const MAX_TEXT = 20_000;
const MAX_TEXT_FILE = 1024 * 1024;

/** Türkçe Excel'in CSV çıktısı çoğunlukla windows-1254'tür. */
async function readText(file: File): Promise<string> {
  if (file.size > MAX_TEXT_FILE) throw new Error("Metin dosyası en fazla 1 MB olabilir.");
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1254").decode(bytes);
  }
}

/** Seçilen dosyanın (yoksa yapıştırılan metnin) içeriği; xlsx hazır satırlar olarak gelir. */
async function load(file: File | null, text: string): Promise<{ source: string; rows: string[][] | null }> {
  if (file && /\.xlsx$/i.test(file.name)) {
    const { readXlsxRows } = await import("@/lib/xlsxRead");
    const rows = await readXlsxRows(file);
    return { rows, source: rows.map((r) => r.filter(Boolean).join(" ")).filter(Boolean).join("\n") };
  }
  return { rows: null, source: file ? await readText(file) : text };
}

const looksLikeBom = ({ source, rows }: { source: string; rows: string[][] | null }) => isBomRows(rows ?? bomRows(source) ?? []);

export function ListImport({
  stock,
  team,
  onAdd,
  onClose,
}: {
  stock: StockEntry[];
  team: TeamType | null;
  onAdd: (items: ParsedItem[], dropped: number, info?: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileIsBom, setFileIsBom] = useState(false);
  const [bomChoice, setBomChoice] = useState<boolean | null>(null); // null: kendiliğinden
  const [boards, setBoards] = useState("1");
  const [deduct, setDeduct] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const chosen = useRef<File | null>(null);

  const bom = bomChoice ?? (file ? fileIsBom : looksLikeBom({ source: text, rows: null }));

  function pickFile(next: File | null) {
    setError(null);
    setFile(next);
    setFileIsBom(false);
    setBomChoice(null);
    chosen.current = next;
    if (!next) return;
    load(next, "").then(
      (content) => {
        if (chosen.current === next) setFileIsBom(looksLikeBom(content));
      },
      () => {}, // Okuma hatası "Kalemleri ekle"de gösterilir.
    );
  }

  function readBom(source: string, rows: string[][] | null): void {
    const count = Number(boards);
    if (!/^\d+$/.test(boards.trim()) || count < 1 || count > MAX_BOARDS) throw new Error(`Kart adedi 1-${MAX_BOARDS} arasında olmalıdır.`);
    const parsed = parseBomRows(rows ?? bomRows(source) ?? [], count);
    if (!parsed || (parsed.items.length === 0 && parsed.skipped === 0)) {
      throw new Error("BOM başlığı bulunamadı. Reference/Designator, Value/Comment, Footprint, Qty gibi sütun başlıklarını ekleyin.");
    }
    const result = deduct && team ? deductStock(parsed.items, stock, team) : { items: parsed.items, covered: 0, reduced: 0 };
    const info = [
      result.covered > 0 && `${result.covered} kalem stoktan karşılandı, eklenmedi.`,
      result.reduced > 0 && `${result.reduced} kalemde yalnızca stokta eksik olan adet yazıldı.`,
      parsed.skipped > 0 && `${parsed.skipped} DNP satırı atlandı.`,
    ];
    onAdd(result.items, 0, info.filter(Boolean).join(" "));
  }

  async function read(): Promise<void> {
    const { source, rows } = await load(file, text);
    // Dosya algılaması bitmeden basılmış olabilir; karar içerikten yeniden verilir.
    if (bomChoice ?? looksLikeBom({ source, rows })) return readBom(source, rows);
    const list: ParsedList = rows ? parseRows(rows) : parseOrderList(source);

    if (list.isTable) return onAdd(list.items, list.dropped);
    if (looksLikeBom({ source, rows })) throw new Error("Bu bir BOM gibi görünüyor. BOM seçeneğini açın.");
    // Sütunları tanınamayan metin yapay zekâya gider.
    if (source.length > MAX_TEXT) throw new Error("Sütunlar tanınamadı ve metin 20.000 karakterden uzun. Başlık satırı ekleyin.");
    const result = await parseWithAi(source);
    if (!result.ok || !result.items) throw new Error(result.error ?? "Liste okunamadı.");
    onAdd(result.items, 0);
  }

  return (
    <Modal title="Hazır liste ekle" size="lg" onClose={onClose}>
      <p className="text-muted-foreground">
        Excel&apos;den kopyaladığınız satırları yapıştırın veya dosya seçin. Kalemler tabloya eklenir; siz kaydetmeden hiçbir şey gönderilmez.
      </p>
      <FormField label="Liste metni" htmlFor="list-text">
        <Textarea
          id="list-text"
          rows={8}
          className="max-h-64 font-mono"
          disabled={!!file}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"Ürün kodu;Ürün adı;Bağlantı;Adet;Birim fiyat\nBTS7960;Motor sürücü;https://…;4;385,00"}
        />
      </FormField>
      <FormField label="Veya dosya (.csv, .txt, .tsv, .xlsx)" htmlFor="list-file">
        <Input
          id="list-file"
          type="file"
          accept=".csv,.txt,.tsv,.xlsx"
          onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
        />
      </FormField>
      <div className="grid gap-3">
        <label className="flex items-center gap-2">
          <input type="checkbox" className="size-4 accent-primary" checked={bom} onChange={(e) => setBomChoice(e.target.checked)} />
          Bu bir BOM (kart malzeme listesi)
        </label>
        {bom && (
          <div className="flex flex-wrap items-end gap-x-6 gap-y-3 pl-6">
            <FormField label="Kart adedi" htmlFor="list-boards" className="w-28">
              <Input id="list-boards" type="number" inputMode="numeric" min={1} max={MAX_BOARDS} value={boards} onChange={(e) => setBoards(e.target.value)} />
            </FormField>
            {team && (
              <label className="flex h-8 items-center gap-2">
                <input type="checkbox" className="size-4 accent-primary" checked={deduct} onChange={(e) => setDeduct(e.target.checked)} />
                Stokta olanları düş
              </label>
            )}
          </div>
        )}
      </div>
      <FormError message={error ?? undefined} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          Vazgeç
        </Button>
        <Button
          type="button"
          disabled={pending || (!file && !text.trim())}
          onClick={() => {
            setError(null);
            startTransition(async () => {
              try {
                await read();
              } catch (e) {
                setError(e instanceof Error ? e.message : "Liste okunamadı.");
              }
            });
          }}
        >
          {pending ? "Okunuyor…" : "Kalemleri ekle"}
        </Button>
      </div>
    </Modal>
  );
}
