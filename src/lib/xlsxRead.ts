// .xlsx dosyasının ilk sayfasını paket eklemeden okur: xlsx bir zip'tir (DecompressionStream + DOMParser).
// Yalnızca tarayıcıda çalışır (DOMParser).

const MAX_FILE = 5 * 1024 * 1024;
const MAX_ENTRY = 20 * 1024 * 1024;
const MAX_ROWS = 2000;
const BROKEN = "Excel dosyası okunamadı. Dosyayı .xlsx veya CSV olarak yeniden kaydedin.";

/** Zip'in merkezi dizini: dosya adı -> içeriği metin olarak açan fonksiyon. */
export function zipEntries(buffer: ArrayBuffer): Map<string, () => Promise<string>> {
  const view = new DataView(buffer);
  let end = buffer.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error(BROKEN);

  const entries = new Map<string, () => Promise<string>>();
  let at = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error(BROKEN);
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const fullSize = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(buffer, at + 46, nameLength));
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);

    entries.set(name, async () => {
      if (fullSize > MAX_ENTRY) throw new Error("Excel sayfası çok büyük.");
      // Yerel başlığın ek alan uzunluğu merkezi dizindekinden farklı olabilir.
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const data = new Uint8Array(buffer, start, size);
      if (method === 0) return new TextDecoder().decode(data);
      if (method !== 8) throw new Error(BROKEN);
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      return new Response(stream).text();
    });
  }
  return entries;
}

const all = (node: Document | Element, tag: string) => Array.from(node.getElementsByTagNameNS("*", tag));

/** "B3" -> 1 */
function columnIndex(ref: string): number {
  let n = 0;
  for (const c of ref.replace(/\d+$/, "")) n = n * 26 + c.charCodeAt(0) - 64;
  return n - 1;
}

/** İlk sayfanın hücreleri, satır satır metin olarak. */
export async function readXlsxRows(file: Blob): Promise<string[][]> {
  if (file.size > MAX_FILE) throw new Error("Dosya en fazla 5 MB olabilir.");
  const entries = zipEntries(await file.arrayBuffer());
  const xml = async (path: string) => {
    const entry = entries.get(path);
    return entry ? new DOMParser().parseFromString(await entry(), "application/xml") : null;
  };
  const relations = async (path: string) => {
    const doc = await xml(path);
    return new Map(doc ? all(doc, "Relationship").map((r) => [r.getAttribute("Id"), r.getAttribute("Target") ?? ""]) : []);
  };
  const relId = (el: Element) =>
    el.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") ?? el.getAttribute("r:id");

  const [workbook, workbookRels] = await Promise.all([xml("xl/workbook.xml"), relations("xl/_rels/workbook.xml.rels")]);
  const first = workbook ? all(workbook, "sheet")[0] : undefined;
  const target = first ? workbookRels.get(relId(first)) : undefined;
  const path = target ? (target.startsWith("/") ? target.slice(1) : `xl/${target}`) : "xl/worksheets/sheet1.xml";
  const [sheet, strings, links] = await Promise.all([
    xml(path),
    xml("xl/sharedStrings.xml"),
    relations(`${path.replace(/([^/]+)$/, "_rels/$1")}.rels`),
  ]);
  if (!sheet) throw new Error(BROKEN);

  // rPh: Japonca okunuş notları; hücre metnine dahil değildir.
  const textOf = (el: Element) =>
    all(el, "t")
      .filter((t) => t.parentElement?.localName !== "rPh")
      .map((t) => t.textContent ?? "")
      .join("");
  const shared = strings ? all(strings, "si").map(textOf) : [];

  const hyperlinks = new Map<string, string>();
  for (const h of all(sheet, "hyperlink")) {
    const url = links.get(relId(h));
    const ref = h.getAttribute("ref")?.split(":")[0];
    if (ref && url && /^https?:\/\//i.test(url)) hyperlinks.set(ref, url);
  }

  return all(sheet, "row")
    .slice(0, MAX_ROWS)
    .map((row) => {
      const cells: string[] = [];
      const extra: string[] = [];
      for (const c of all(row, "c")) {
        const ref = c.getAttribute("r") ?? "";
        const type = c.getAttribute("t");
        const v = all(c, "v")[0]?.textContent ?? "";
        let value =
          type === "s" ? (shared[Number(v)] ?? "") : type === "inlineStr" ? textOf(c) : type === "e" ? "" : v;
        // Sayılar Türkçe ondalıkla yazılır; yoksa 1.234 gibi bir değer binlik ayırıcı sanılır.
        if ((!type || type === "n") && v && Number.isFinite(Number(v))) {
          value = String(Math.round(Number(v) * 100) / 100).replace(".", ",");
        }
        const link = hyperlinks.get(ref);
        if (link && !/^https?:\/\//i.test(value)) {
          if (/^(|link|url|t[ıi]kla(y[ıi]n[ıi]z)?|buraya|ürün linki|bağlantı)$/i.test(value.trim())) value = link;
          else extra.push(link);
        }
        const index = ref ? columnIndex(ref) : cells.length;
        if (index >= 0 && index < 100) cells[index] = value;
      }
      return [...Array.from(cells, (c) => c ?? ""), ...extra];
    });
}
