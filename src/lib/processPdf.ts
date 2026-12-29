// Satın alma süreç raporu (A4). Saf fonksiyon: veri ve font baytları girer, PDF baytları çıkar.

import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { LOGO_BOX, LOGO_PATH } from "./logo";
import { formatTRY } from "./money";
import { DOCUMENT_KIND_LABELS } from "./orderDocuments";
import {
  EVENT_LABELS,
  formatDateTimeSeconds,
  formatElapsed,
  groupItems,
  lineTotal,
  sumItems,
  type OrderEvent,
  type PeopleNames,
} from "./orderEvents";
import { ORDER_STATUS_LABELS, TEAM_LABELS } from "./roles";
import type { Order, OrderDocument, OrderItem } from "./supabase/database.types";

export interface ProcessPdfInput {
  order: Order;
  items: OrderItem[];
  documents: OrderDocument[];
  events: OrderEvent[];
  names: PeopleNames;
  generatedAt: string;
  fonts: { regular: Uint8Array; semibold: Uint8Array };
}

const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = 40;
const BOTTOM = 52; // sayfa numarasının üstü
const WIDTH = PAGE.width - 2 * MARGIN;
const INK = rgb(0, 0, 0);
const RULE = rgb(0.72, 0.72, 0.72);
const SIZE = 9;
const LINE = 12;
const PAD = 4;

// Gömülü font Latin alt kümesidir; sık geçen eksik simgeler yazıyla karşılanır.
const REPLACEMENTS: Record<string, string> = { "Ω": "ohm", "\u2126": "ohm", "₀": "0", "₁": "1", "₂": "2", "₃": "3", "₄": "4" };

interface Column {
  header: string;
  width: number;
  right?: boolean;
}

export async function buildProcessPdf(input: ProcessPdfInput): Promise<Uint8Array> {
  const { order, items, documents, names, generatedAt } = input;
  // WOFF/WOFF2 gömülürse pdf-lib hata vermeden bozuk PDF üretir.
  for (const bytes of [input.fonts.regular, input.fonts.semibold]) {
    if (String.fromCharCode(...bytes.subarray(0, 3)) === "wOF") throw new Error("PDF fontu gerçek TTF olmalı, WOFF değil.");
  }
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  // Font dosyaları küçük; yeniden alt kümeleme glif bozabildiği için tümü gömülür.
  const regular = await pdf.embedFont(input.fonts.regular, { subset: false });
  const bold = await pdf.embedFont(input.fonts.semibold, { subset: false });
  const supported = new Set(regular.getCharacterSet());

  const code = order.id.slice(0, 8).toUpperCase();
  pdf.setTitle(`Satın alma süreç raporu ${code}`);
  pdf.setCreationDate(new Date(generatedAt));

  let page: PDFPage = pdf.addPage([PAGE.width, PAGE.height]);
  let y = PAGE.height - MARGIN; // bir sonraki satırın üst kenarı

  const clean = (text: string) =>
    Array.from(text.normalize("NFC").replace(/\s/g, " "), (ch) =>
      supported.has(ch.codePointAt(0)!) ? ch : (REPLACEMENTS[ch] ?? "?"),
    ).join("");

  /** Kelime sınırından böler; sütuna sığmayan uzun kelime (kod, bağlantı) harf harf bölünür. */
  function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
    const fits = (s: string) => font.widthOfTextAtSize(s, size) <= width;
    const lines: string[] = [];
    for (const paragraph of text.split(/\r?\n/)) {
      let line = "";
      for (const word of clean(paragraph).split(" ").filter(Boolean)) {
        const joined = line ? `${line} ${word}` : word;
        if (fits(joined)) {
          line = joined;
          continue;
        }
        if (line) lines.push(line);
        line = "";
        for (const ch of word) {
          if (line && !fits(line + ch)) {
            lines.push(line);
            line = "";
          }
          line += ch;
        }
      }
      if (line) lines.push(line);
    }
    return lines.length ? lines : [""];
  }

  function newPage() {
    page = pdf.addPage([PAGE.width, PAGE.height]);
    y = PAGE.height - MARGIN;
  }
  function ensure(height: number) {
    if (y - height < BOTTOM) newPage();
  }
  const draw = (text: string, x: number, top: number, font = regular, size = SIZE) =>
    page.drawText(text, { x, y: top - size, size, font, color: INK });
  const rule = (thickness = 0.5) =>
    page.drawLine({ start: { x: MARGIN, y }, end: { x: MARGIN + WIDTH, y }, thickness, color: thickness > 0.5 ? INK : RULE });

  function paragraph(text: string, font = regular, size = SIZE, gap = 0) {
    for (const line of wrap(text, font, size, WIDTH)) {
      ensure(size + 3);
      draw(line, MARGIN, y, font, size);
      y -= size + 3;
    }
    y -= gap;
  }

  /** Bölüm başlığı; altındaki ilk satırlarla aynı sayfada kalır. */
  function heading(text: string) {
    y -= 10;
    ensure(70);
    draw(text, MARGIN, y, bold, 11);
    y -= 18;
  }

  function table(columns: Column[], rows: ({ cells: string[]; bold?: boolean } | { group: string; amount: string })[]) {
    const cellX = (i: number) => MARGIN + columns.slice(0, i).reduce((a, c) => a + c.width, 0);

    function rowLines(cells: string[], font: PDFFont) {
      return cells.map((cell, i) => wrap(cell, font, SIZE, columns[i]!.width - 2 * PAD));
    }
    function paint(lines: string[][], font: PDFFont, from: number, count: number) {
      lines.forEach((cell, i) => {
        const column = columns[i]!;
        cell.slice(from, from + count).forEach((line, n) => {
          const x = column.right ? cellX(i) + column.width - PAD - font.widthOfTextAtSize(line, SIZE) : cellX(i) + PAD;
          draw(line, x, y - PAD - n * LINE, font);
        });
      });
      y -= count * LINE + 2 * PAD - 2;
    }
    function header() {
      paint(rowLines(columns.map((c) => c.header), bold), bold, 0, 1);
      rule(1);
    }

    ensure(50);
    header();
    for (const row of rows) {
      const font = "group" in row || row.bold ? bold : regular;
      let lines: string[][];
      if ("group" in row) {
        // Grup başlığı, tutar sütunu dışındaki tüm genişliği kullanır.
        const amountColumn = columns.length - 1;
        const title = wrap(row.group, bold, SIZE, WIDTH - columns[amountColumn]!.width - 2 * PAD);
        lines = columns.map((_, i) => (i === amountColumn ? [clean(row.amount)] : []));
        const height = title.length * LINE + 2 * PAD - 2;
        // Başlık, ilk kalemiyle birlikte taşınır.
        if (y - height - 3 * LINE < BOTTOM) {
          newPage();
          header();
        }
        title.forEach((line, n) => draw(line, MARGIN + PAD, y - PAD - n * LINE, bold));
        paint(lines, bold, 0, title.length);
        rule();
        continue;
      }
      lines = rowLines(row.cells, font);
      const total = Math.max(...lines.map((l) => l.length));
      let from = 0;
      // Sayfaya sığan satır bölünmez; bir sayfadan uzun satır sayfalara yayılır.
      const fullPage = Math.floor((PAGE.height - MARGIN - BOTTOM - 40) / LINE);
      while (from < total) {
        let room = Math.floor((y - BOTTOM - 2 * PAD) / LINE);
        if (room < 1 || (total - from > room && total <= fullPage)) {
          newPage();
          header();
          room = Math.floor((y - BOTTOM - 2 * PAD) / LINE);
        }
        const count = Math.min(room, total - from);
        paint(lines, font, from, count);
        from += count;
      }
      rule();
    }
  }

  const person = (id: string | null, fallback = "Bilinmiyor") => (id ? (names[id] ?? "Bilinmiyor") : fallback);
  const money = (cents: number | null) => (cents === null ? "Fiyat yok" : formatTRY(cents));
  const purchased = order.status === "ordered" || order.status === "delivered";

  // Başlık
  const logoScale = 30 / LOGO_BOX.height;
  page.drawSvgPath(LOGO_PATH, {
    x: MARGIN - LOGO_BOX.x * logoScale,
    y: y + LOGO_BOX.y * logoScale,
    scale: logoScale,
    color: rgb(1, 0.522, 0),
  });
  draw("İTÜ Bellatrix Uzay Takımı", MARGIN + LOGO_BOX.width * logoScale + 10, y - 9, bold, 11);
  y -= 42;
  paragraph("Satın alma süreç raporu", bold, 16, 4);
  paragraph(order.item_name, bold, 11, 6);

  const amount =
    money(order.total_price_cents) +
    (!purchased && order.unpriced_count > 0 ? ` (eksik: ${order.unpriced_count} kalemin fiyatı yok)` : "");
  const facts: [string, string][] = [
    ["Sipariş kodu", code],
    ["Ekip", TEAM_LABELS[order.team]],
    ["Talep eden", person(order.requested_by)],
    ["Atanan kişi", person(order.assigned_to, "Atanmadı")],
    [purchased ? "Gerçek tutar" : "Tutar", amount],
    ["Durum", ORDER_STATUS_LABELS[order.status]],
  ];
  if (order.justification) facts.push(["Gerekçe", order.justification]);
  if (order.reject_reason) facts.push(["Ret gerekçesi", order.reject_reason]);
  if (order.revision_note) facts.push(["Düzeltme notu", order.revision_note]);
  for (const [label, value] of facts) {
    const lines = wrap(value, regular, SIZE, WIDTH - 90);
    lines.forEach((line, i) => {
      ensure(LINE);
      if (i === 0) draw(label, MARGIN, y, bold);
      draw(line, MARGIN + 90, y);
      y -= LINE;
    });
  }

  // Kalemler
  heading("Kalemler");
  const itemRows = groupItems(items).flatMap((group) => [
    ...(group.heading
      ? [{ group: group.heading + (group.unpriced ? ` (${group.unpriced} kalem fiyatsız)` : ""), amount: money(group.subtotal) }]
      : []),
    ...group.items.map((item) => ({
      cells: [item.product_code ?? "-", item.name, String(item.quantity), money(item.unit_price_cents), money(lineTotal(item))],
    })),
  ]);
  table(
    [
      { header: "Kod", width: 105 },
      { header: "Ürün", width: WIDTH - 105 - 44 - 90 - 90 },
      { header: "Adet", width: 44, right: true },
      { header: "Birim fiyat", width: 90, right: true },
      { header: "Tutar", width: 90, right: true },
    ],
    itemRows,
  );
  y -= 4;
  const sum = sumItems(items);
  const unpriced = items.filter((i) => i.unit_price_cents === null).length;
  paragraph(`Kalem toplamı: ${money(sum)}${unpriced ? ` (${unpriced} kalem fiyatsız)` : ""}`, bold);
  if (purchased) paragraph(`Gerçek tutar: ${money(order.total_price_cents)}`, bold);

  // Belgeler
  heading("Belgeler");
  if (documents.length) {
    table(
      [
        { header: "Tür", width: 55 },
        { header: "Dosya adı", width: WIDTH - 55 - 115 - 105 },
        { header: "Yükleyen", width: 115 },
        { header: "Yüklenme zamanı", width: 105 },
      ],
      documents.map((d) => ({
        cells: [DOCUMENT_KIND_LABELS[d.kind], d.file_name, person(d.uploaded_by), formatDateTimeSeconds(d.uploaded_at)],
      })),
    );
    y -= 4;
  }
  if (order.status === "rejected" || order.status === "cancelled") {
    paragraph("Talep kapandığı için belge beklenmiyor.");
  } else {
    const missing = [
      order.doc_stage === "none" && "fatura alındı işareti",
      !documents.some((d) => d.kind === "invoice") && "fatura dosyası",
      !documents.some((d) => d.kind === "receipt") && "dekont",
    ].filter(Boolean);
    paragraph(missing.length ? `Eksik: ${missing.join(", ")}.` : "Eksik belge yok.", bold);
    if (!purchased) paragraph("Belge süreci satın almadan sonra başlar.");
  }

  // Adımlar (yorumlar adım sayılmaz)
  heading("Süreç adımları");
  const steps = input.events.filter((e) => e.kind !== "comment");
  table(
    [
      { header: "No", width: 28, right: true },
      { header: "Adım", width: WIDTH - 28 - 110 - 105 - 85 },
      { header: "Kişi", width: 110 },
      { header: "Tarih ve saat", width: 105 },
      { header: "Geçen süre", width: 85 },
    ],
    steps.map((e, i) => {
      let text = EVENT_LABELS[e.kind];
      if (e.kind === "assigned") text = e.target_id ? `İş atandı: ${person(e.target_id)}` : "İş ataması kaldırıldı";
      if (e.from_cents !== null && e.from_cents !== e.to_cents) text += `\nTutar: ${money(e.from_cents)} → ${money(e.to_cents)}`;
      if (e.body) text += `\n${e.body}`;
      const previous = steps[i - 1];
      return {
        cells: [
          String(i + 1),
          text,
          person(e.actor_id, "Kayıtlı değil"),
          formatDateTimeSeconds(e.created_at),
          previous ? formatElapsed(Date.parse(e.created_at) - Date.parse(previous.created_at)) : "-",
        ],
      };
    }),
  );

  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    page = p;
    const footer = `Oluşturulma: ${formatDateTimeSeconds(generatedAt)}  •  ${code}`;
    const number = `Sayfa ${i + 1}/${pages.length}`;
    draw(clean(footer), MARGIN, 32, regular, 8);
    draw(number, PAGE.width - MARGIN - regular.widthOfTextAtSize(number, 8), 32, regular, 8);
  });

  return pdf.save();
}
