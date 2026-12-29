import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { buildProcessPdf, type ProcessPdfInput } from "./processPdf";
import type { OrderEvent } from "./orderEvents";
import type { OrderEventKind } from "./supabase/database.types";

const font = (name: string) => readFileSync(join(process.cwd(), "src/assets/fonts", name));
const at = (minute: number) => new Date(Date.UTC(2026, 11, 20, 9, minute, 7)).toISOString();

function sample(): ProcessPdfInput {
  const id = "df0e96b9-0b70-4eb1-9700-96c8830a1c64";
  const event = (n: number, kind: OrderEventKind, extra: Partial<OrderEvent> = {}): OrderEvent => ({
    id: n, order_id: id, actor_id: "u2", target_id: null, kind, body: null, from_cents: null, to_cents: null,
    created_at: at(n * 137), ...extra,
  });
  return {
    order: {
      id, requested_by: "u1", team: "electronics", item_name: "Güç dağıtım kartı İĞŞÇÖÜ ığşçöü bileşenleri ve çok uzun sipariş başlığı ".repeat(2),
      item_url: null, quantity: 120, total_price_cents: 123456789, item_count: 60, unpriced_count: 9, status: "delivered",
      doc_stage: "invoice_uploaded", revision_note: null, assigned_to: "u3", assigned_by: "u2", assigned_at: at(1), cancelled_at: null,
      created_at: at(0), updated_at: at(9), finance_approved_at: at(2), ordered_at: at(3), delivered_at: at(4), rejected_at: null,
      approved_by: "u2", reject_reason: null, justification: "Yarış öncesi şasi üzerindeki kablolamanın yenilenmesi gerekiyor. ".repeat(6),
      needed_by: "2027-01-10", priority: "urgent", part_id: null,
    },
    items: Array.from({ length: 60 }, (_, i) => ({
      id: String(i), order_id: id, position: i + 1, heading: i < 25 ? "Motor sürücü" : i < 45 ? "Bağlantı elemanları ve çok uzun bir başlık adı" : null,
      product_code: i % 7 === 0 ? "STM32F407VGT6-EVAL-BOARD-UZUNKODUZUNKODUZUNKOD-REV-C" : `KOD-${i + 1}`,
      name: i % 5 === 0 ? "Yüksek akım dayanımlı, ısı emicili MOSFET sürücü modülü (10kΩ geçit direnci, çift kanallı, optik yalıtımlı) ".repeat(2) : "Şönt direnci 5 mΩ",
      item_url: null, quantity: i === 0 ? 100000 : 2, unit_price_cents: i % 6 === 3 ? null : i === 0 ? 1234567 : 4590, part_id: null,
    })),
    documents: [
      {
        id: "d1", order_id: id, kind: "invoice", storage_path: "x", file_name: "e-fatura_GİB2026000000123_çok_uzun_dosya_adı_boşluksuz_örnek_şirketi.pdf",
        mime_type: "application/pdf", size_bytes: 10, uploaded_by: "u3", uploaded_at: at(600), drive_file_id: null,
      },
    ],
    events: [
      event(0, "created", { actor_id: "u1" }),
      event(1, "revision_requested", { body: "Adetleri kontrol edin, bağlantılar eksik görünüyor." }),
      event(2, "resubmitted", { actor_id: "u1", from_cents: 100000, to_cents: 123400 }),
      event(3, "comment", { body: "yorum" }),
      event(4, "approved"),
      event(5, "assigned", { target_id: "u3" }),
      event(6, "ordered", { actor_id: "u3", from_cents: 123400, to_cents: 123456789 }),
      event(7, "delivered", { actor_id: null }),
      event(900, "invoice_received", { actor_id: "u3" }),
      event(901, "invoice_uploaded", { actor_id: "u3" }),
    ],
    names: { u1: "Muhammed Abdülkerim Büyükçelikoğulları-Şahintürk", u2: "Çağrı Işıldak", u3: "Dilara Öz" },
    generatedAt: at(1000),
    fonts: { regular: font("IBMPlexSans-Regular.ttf"), semibold: font("IBMPlexSans-SemiBold.ttf") },
  };
}

describe("buildProcessPdf", () => {
  it("Türkçe ve uzun içerikle çok sayfalı A4 PDF üretir", async () => {
    const bytes = await buildProcessPdf(sample());
    if (process.env.PDF_OUT) writeFileSync(process.env.PDF_OUT, bytes);
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBeGreaterThan(2);
    expect(pdf.getPage(0).getWidth()).toBeCloseTo(595.28);
  });

  it("boş liste, bir sayfadan uzun not ve desteklenmeyen karakterle çalışır", async () => {
    const input = sample();
    input.items = [];
    input.documents = [];
    input.events = [{ ...input.events[1]!, body: `Not 🚀 ₂\n${"uzun satır\n".repeat(150)}` }];
    const pdf = await PDFDocument.load(await buildProcessPdf(input));
    expect(pdf.getPageCount()).toBeGreaterThan(1);
  });
});
