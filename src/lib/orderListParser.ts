// Hazır listeyi (yapıştırılan metin, CSV, TSV, Excel satırları) yapay zekâ kullanmadan kalem satırlarına çevirir.
// Yapay zekâ çıktısının denetimi de buradadır (geminiOrderParser "server-only" olduğu için test edilemez).

import { centsToInput, parseTRYToCents } from "./money";
import { MAX_CODE, MAX_HEADING, MAX_ITEMS, MAX_NAME, isItemUrl } from "./orderValidation";

/** Düzenleyiciye eklenecek satır; okunamayan değer olduğu gibi bırakılır ve orada işaretlenir. */
export interface ParsedItem {
  heading: string;
  product_code: string;
  name: string;
  item_url: string;
  quantity: string;
  unit_price: string;
  /** Kullanıcının tamamlaması gereken bilgi (örn. dövizli fiyat) */
  note?: string;
}

export interface ParsedList {
  /** false: metin tablo biçiminde değil (serbest metin) */
  isTable: boolean;
  items: ParsedItem[];
  /** Sınır nedeniyle alınmayan satır sayısı */
  dropped: number;
}

type Column = "product_code" | "name" | "item_url" | "quantity" | "unit_price" | "heading";

// Sıra önemlidir: bir sütuna birden çok aday varsa listede önce gelen kazanır.
const HEADERS: Record<Column, string[]> = {
  product_code: ["urun kodu", "parca kodu", "stok kodu", "product code", "part number", "part no", "mpn", "sku", "kod", "kodu", "code"],
  name: ["urun adi", "parca adi", "malzeme adi", "product name", "name", "urun", "parca", "malzeme", "product", "ad", "adi", "description", "aciklama"],
  item_url: ["urun baglantisi", "urun linki", "baglanti", "link", "url"],
  quantity: ["adet", "miktar", "quantity", "qty"],
  unit_price: ["birim fiyat", "birim fiyati", "unit price", "fiyat", "price"],
  heading: ["baslik", "kategori", "grup", "bolum", "category", "group"],
};

/** "Ürün Kodu:", "BİRİM FİYAT (TL)" gibi başlıkları karşılaştırılabilir hale getirir. */
function fold(value: string): string {
  return value
    .toLocaleLowerCase("tr-TR")
    .replace(/\([^)]*\)/g, " ")
    .replace(/ç/g, "c")
    .replace(/ğ/g, "g")
    .replace(/ı/g, "i")
    .replace(/ö/g, "o")
    .replace(/ş/g, "s")
    .replace(/ü/g, "u")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Tırnaklı alanları (içinde ayırıcı, satır sonu veya "" olabilir) tanıyan bölücü. */
export function splitDelimited(input: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < input.length; i++) {
    const c = input[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (input[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && cell.trim() === "") {
      quoted = true;
      cell = "";
    } else if (c === delimiter) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && input[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  row.push(cell);
  rows.push(row);
  return rows;
}

/** Ondalıklı İngilizce ("1,234.50") ve para birimi ekli yazımları da okur; TL dışı para birimi okunmaz. */
function priceToCents(value: string): number | null {
  let s = value.replace(/₺|\bTRY\b|TL/gi, "").replace(/\s/g, "");
  if (/^\d{1,3}(,\d{3})+\.\d{1,2}$/.test(s)) s = s.replace(/,/g, "");
  return parseTRYToCents(s);
}

function normalizePrice(value: string): string {
  if (!value) return "";
  const cents = priceToCents(value);
  if (cents === null) return value;
  return cents === 0 ? "" : centsToInput(cents);
}

function normalizeQuantity(value: string): string {
  const s = value.replace(/\s*(adet|ad\.?|pcs|pc|x)$/i, "").trim();
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return s.replace(/\./g, "");
  return /^\d+([.,]0+)?$/.test(s) ? String(parseInt(s, 10)) : value;
}

function normalizeUrl(value: string): string {
  return /^www\./i.test(value) ? `https://${value}` : value;
}

// Ölçü ve standart adları (AWG22, IP67, RS485) ürün kodu değildir.
const NOT_A_CODE = /^(AWG|IP|RS|DIN|ISO|EN|USB|CAT|RJ|PN|SAE)-?\d/;

/** Üründe tek bir kod varsa (BTS7960, STM32F407VGT6) onu döndürür; emin değilse boş bırakır. */
export function codeFromName(name: string): string {
  const codes = name.split(/[\s,;()/]+/).filter((w) => /^[A-Z]{2,}-?\d{2,}[A-Z0-9-]*$/.test(w) && w.length <= 64 && !NOT_A_CODE.test(w));
  return codes.length === 1 ? codes[0]! : "";
}

const looksLikeUrl = (v: string) => /^(https?:\/\/|www\.)\S+$/i.test(v);

function headerMap(row: string[]): Partial<Record<Column, number>> | null {
  const folded = row.map(fold);
  const map: Partial<Record<Column, number>> = {};
  for (const column of Object.keys(HEADERS) as Column[]) {
    for (const alias of HEADERS[column]) {
      const index = folded.indexOf(alias);
      if (index >= 0) {
        map[column] = index;
        break;
      }
    }
  }
  const found = Object.keys(map).length;
  return found >= 2 && (map.name !== undefined || map.product_code !== undefined) ? map : null;
}

/** Başlık satırı yoksa sütunlar içeriklerinden tanınır. */
function inferColumns(rows: string[][]): Partial<Record<Column, number>> | null {
  const data = rows.filter((r) => r.filter(Boolean).length >= 2);
  if (data.length === 0) return null;
  const width = Math.max(...data.map((r) => r.length));
  const values = Array.from({ length: width }, (_, i) => data.map((r) => r[i] ?? "").filter(Boolean));
  const share = (i: number, test: (v: string) => boolean) => {
    const v = values[i]!;
    return v.length === 0 ? 0 : v.filter(test).length / v.length;
  };
  const free = new Set(values.map((_, i) => i).filter((i) => values[i]!.length > 0));
  const map: Partial<Record<Column, number>> = {};
  const take = (column: Column, index: number | undefined) => {
    if (index === undefined) return;
    map[column] = index;
    free.delete(index);
  };
  const find = (test: (v: string) => boolean, min: number) => [...free].find((i) => share(i, test) > min);

  take("item_url", find(looksLikeUrl, 0.5));
  const isCount = (v: string) => /^\d{1,6}(\s*(adet|ad\.?|pcs|pc|x))?$/i.test(v);
  const isMoney = (v: string) => /₺|TL|[.,]\d{1,2}\b/i.test(v) && priceToCents(v) !== null;
  take("quantity", find(isCount, 0.6));
  take("unit_price", find(isMoney, 0.6) ?? find((v) => priceToCents(v) !== null, 0.6));

  const words = [...free].filter((i) => share(i, (v) => priceToCents(v) === null) > 0.5);
  const average = (i: number, f: (v: string) => number) => values[i]!.reduce((n, v) => n + f(v), 0) / values[i]!.length;
  const isCode = (v: string) => /\d/.test(v) && !/\s/.test(v);
  if (words.length === 1) {
    take(share(words[0]!, isCode) > 0.6 ? "product_code" : "name", words[0]);
  } else if (words.length > 1) {
    const code = words.find((i) => share(i, isCode) > 0.6);
    take("product_code", code);
    take("name", words.filter((i) => i !== code).sort((a, b) => average(b, (v) => v.length) - average(a, (v) => v.length))[0]);
  }

  const hasText = map.name !== undefined || map.product_code !== undefined;
  return hasText && (map.item_url !== undefined || map.quantity !== undefined) ? map : null;
}

/** Hücrelere ayrılmış satırlardan (CSV veya Excel) kalem listesi. */
export function parseRows(input: string[][]): ParsedList {
  const rows = input
    .map((r) => r.map((c) => c.trim()))
    // Markdown tablo çizgisi (|---|---|) veri değildir.
    .filter((r) => r.some(Boolean) && !r.every((c) => /^[-:=\s]*$/.test(c)));

  let header: Partial<Record<Column, number>> | null = null;
  let headerIndex = -1;
  for (let i = 0; i < Math.min(rows.length, 10) && !header; i++) {
    header = headerMap(rows[i]!);
    if (header) headerIndex = i;
  }
  const map = header ?? inferColumns(rows);
  if (!map) return { isTable: false, items: [], dropped: 0 };

  const items: ParsedItem[] = [];
  let heading = "";
  let dropped = 0;
  for (const [index, row] of rows.entries()) {
    if (index === headerIndex || (header && headerMap(row))) continue;
    const filled = row.filter(Boolean);
    if (filled.length === 1 && !looksLikeUrl(filled[0]!)) {
      heading = filled[0]!.replace(/[:：]+$/, "").slice(0, MAX_HEADING);
      continue;
    }
    const cell = (column: Column) => (map[column] === undefined ? "" : (row[map[column]] ?? ""));
    const url = cell("item_url") || row.find(looksLikeUrl) || "";
    if (/^(genel |ara )?toplam\b|^total\b/.test(fold(filled[0]!)) && !url) continue;
    if (index < headerIndex && !url) continue; // başlık satırının üstündeki açıklamalar
    if (items.length >= MAX_ITEMS) {
      dropped += 1;
      continue;
    }
    items.push({
      heading: cell("heading").slice(0, MAX_HEADING) || heading,
      product_code: cell("product_code") || codeFromName(cell("name")),
      name: cell("name"),
      item_url: normalizeUrl(url),
      quantity: normalizeQuantity(cell("quantity")),
      unit_price: normalizePrice(cell("unit_price")),
    });
  }
  return { isTable: items.length > 0, items, dropped };
}

/** Yapıştırılan veya dosyadan okunan metni ayırıcısını bularak çözümler. */
export function parseOrderList(input: string): ParsedList {
  const source = input.replace(/^\uFEFF/, "");
  const lineCount = source.split(/\r?\n/).filter((l) => l.trim()).length;
  for (const delimiter of ["\t", ";", "|", ","]) {
    if (!source.includes(delimiter)) continue;
    let rows = splitDelimited(source, delimiter);
    if (delimiter === "|") {
      rows = rows.map((r) => r.slice(r[0]?.trim() ? 0 : 1, r.at(-1)?.trim() ? r.length : -1));
    }
    const multi = rows.filter((r) => r.filter((c) => c.trim()).length >= 2).length;
    // Tek tük ayırıcı geçen serbest metin tablo sayılmaz.
    if (multi === 0 || multi * 2 < Math.min(lineCount, rows.length)) continue;
    const result = parseRows(rows);
    // Virgül düz yazıda da geçer: başlık yoksa adet sütunu aranır ("3 tane lazım, https://…" serbest metindir).
    const convincing =
      delimiter !== "," ||
      rows.slice(0, 10).some((r) => headerMap(r.map((c) => c.trim()))) ||
      result.items.some((i) => /^\d+$/.test(i.quantity));
    if (result.isTable && convincing) return result;
  }
  return { isTable: false, items: [], dropped: 0 };
}

// ---- BOM (kart malzeme listesi): KiCad, Altium ve benzeri çıktılar. Yapay zekâya gönderilmez. ----

export const MAX_BOARDS = 1000;

type BomColumn = "designator" | "value" | "name" | "footprint" | "quantity" | "dnp" | "mpn" | "lcsc" | "supplier" | "item_url" | "unit_price";

const BOM_HEADERS: Record<BomColumn, string[]> = {
  designator: ["reference", "references", "designator", "designators", "reference designator", "ref", "refs", "refdes"],
  value: ["value", "val", "comment", "designation"],
  name: ["urun adi", "parca adi", "malzeme adi", "part name", "name", "description", "aciklama", "parca", "urun", "malzeme"],
  footprint: ["footprint", "pcb footprint", "package", "kilif"],
  quantity: ["quantity per pcb", "qty per pcb", "qty", "quantity", "qnty", "adet", "miktar"],
  dnp: ["dnp", "do not populate"],
  mpn: ["manufacturer part number", "manufacturer part number 1", "manufacturer part", "mfr part number", "mfr part", "mpn", "part number", "urun kodu", "parca kodu"],
  lcsc: ["lcsc part", "lcsc part number", "lcsc", "jlcpcb part"],
  supplier: ["supplier part", "supplier part number", "supplier part number 1"],
  item_url: ["urun baglantisi", "link", "url"],
  unit_price: ["birim fiyat", "birim fiyati"], // Yalnızca Türkçe başlık TL sayılır.
};

interface BomHeader {
  index: number;
  map: Partial<Record<BomColumn, number>>;
  /** true: başlıklar bir kart listesine özgü (seçenek kendiliğinden açılır) */
  certain: boolean;
}

function bomHeader(rows: string[][]): BomHeader | null {
  let loose: BomHeader | null = null;
  // KiCad bazı çıktılarda başlıktan önce birkaç bilgi satırı yazar.
  for (let index = 0; index < Math.min(rows.length, 20); index++) {
    const folded = rows[index]!.map(fold);
    const map: BomHeader["map"] = {};
    for (const column of Object.keys(BOM_HEADERS) as BomColumn[]) {
      const alias = BOM_HEADERS[column].find((a) => folded.includes(a));
      if (alias) map[column] = folded.indexOf(alias);
    }
    const has = (c: BomColumn) => map[c] !== undefined;
    const certain =
      (has("designator") && (has("value") || has("footprint"))) || (has("footprint") && has("value") && has("quantity"));
    if (certain) return { index, map, certain };
    if (!loose && (has("value") || has("name") || has("mpn")) && (has("quantity") || has("designator") || has("footprint"))) {
      loose = { index, map, certain };
    }
  }
  return loose;
}

const trimRows = (rows: string[][]) => rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));

/** Metni, BOM başlığı bulunan ilk ayırıcıyla hücrelere böler. */
export function bomRows(input: string): string[][] | null {
  const source = input.replace(/^\uFEFF/, "");
  let loose: string[][] | null = null;
  for (const delimiter of ["\t", ";", ",", "|"]) {
    if (!source.includes(delimiter)) continue;
    const rows = trimRows(splitDelimited(source, delimiter));
    const header = bomHeader(rows);
    if (header?.certain) return rows;
    if (header) loose ??= rows;
  }
  return loose;
}

export function isBomRows(rows: string[][]): boolean {
  return bomHeader(trimRows(rows))?.certain ?? false;
}

/** "C1, C2, C5-C7" → 5 */
export function countDesignators(value: string): number {
  let count = 0;
  for (const token of value.replace(/\s*-\s*/g, "-").split(/[\s,;]+/).filter(Boolean)) {
    const range = /^([A-Za-z_]+)(\d+)-([A-Za-z_]*)(\d+)$/.exec(token);
    const span = range && (!range[3] || range[3] === range[1]) ? Number(range[4]) - Number(range[2]) + 1 : 1;
    count += span >= 1 && span <= 10_000 ? span : 1;
  }
  return count;
}

const CHIP = "01005|0201|0402|0603|0805|1206|1210|1812|2010|2512";
const PACKAGE = /(?:SOT|SOIC|SOP|TSSOP|MSOP|SSOP|LQFP|TQFP|QFN|DFN|BGA|DIP|TO|SOD|DO)-?\d+[A-Z]{0,2}(?:-\d+)?(?![A-Za-z0-9])/i;

/** "Capacitor_SMD:C_0603_1608Metric" → "0603"; tanınmayan kılıfın ilk iki parçası kalır. */
export function shortFootprint(footprint: string): string {
  const base = footprint.slice(footprint.lastIndexOf(":") + 1).trim();
  const chip = new RegExp(`(?:^|[_ -]|^(?:C|R|L|D|LED|CAPC|RESC|INDC))(${CHIP})(?=$|[_ ()-])`, "i").exec(base);
  if (chip) return chip[1]!;
  const pack = PACKAGE.exec(base);
  if (pack) return pack[0];
  return base.split("_").slice(0, 2).join(" ").slice(0, 30).trim();
}

export interface BomList {
  items: ParsedItem[];
  /** Dizilmeyecek (DNP) olduğu için atlanan satır sayısı */
  skipped: number;
}

const DNP = /\b(dnp|do not populate)\b/i;

/** Kart adediyle çarpılmış, aynı parçaları birleştirilmiş kalem listesi. Başlık tanınmazsa null. */
export function parseBomRows(input: string[][], boards = 1): BomList | null {
  const rows = trimRows(input);
  const header = bomHeader(rows);
  if (!header) return null;
  const { map } = header;

  const merged = new Map<string, { item: ParsedItem; quantity: number; raw: string }>();
  let skipped = 0;
  for (const row of rows.slice(header.index + 1)) {
    const cell = (column: BomColumn) => {
      const v = map[column] === undefined ? "" : (row[map[column]] ?? "");
      return v === "-" || v === "~" || v.startsWith("=") ? "" : v;
    };
    const flag = cell("dnp");
    if ((flag && !/^(0|no|false|hayır)$/i.test(flag)) || [cell("value"), cell("name"), cell("designator")].some((v) => DNP.test(v))) {
      skipped += 1;
      continue;
    }
    const code = (cell("mpn") || cell("lcsc") || cell("supplier")).slice(0, MAX_CODE);
    const value = cell("value") || cell("name");
    const footprint = cell("footprint");
    if (!code && !value && !footprint) continue;

    const short = shortFootprint(footprint);
    const label = !short || value.toLowerCase().includes(short.toLowerCase()) ? value : `${value} ${short}`.trim();
    const name = (label || code).slice(0, MAX_NAME);

    const written = normalizeQuantity(cell("quantity"));
    const quantity = /^\d+$/.test(written) ? Number(written) : cell("quantity") ? NaN : countDesignators(cell("designator")) || 1;
    if (quantity === 0) continue;

    // Birim büyük/küçük harfe duyarlıdır (1m ≠ 1M), bu yüzden değer olduğu gibi karşılaştırılır.
    const key = code ? `code:${code.toLowerCase().replace(/[\s-]+/g, "")}` : `name:${value}|${footprint}`;
    const existing = merged.get(key);
    if (existing) {
      existing.quantity += quantity;
      continue;
    }
    merged.set(key, {
      quantity,
      raw: cell("quantity"),
      item: {
        heading: "",
        product_code: code,
        name,
        item_url: normalizeUrl(cell("item_url")),
        quantity: "",
        unit_price: normalizePrice(cell("unit_price")),
      },
    });
  }
  // Okunamayan adet olduğu gibi bırakılır; düzenleyicide işaretlenir.
  const items = [...merged.values()].map(({ item, quantity, raw }) => ({
    ...item,
    quantity: Number.isNaN(quantity) ? raw : String(quantity * boards),
  }));
  return { items, skipped };
}

const FOREIGN_BEFORE = /(?:[$€£]|\b(?:USD|EUR|GBP))\s*$/i;
const FOREIGN_AFTER = /^\s*(?:[$€£]|(?:USD|EUR|GBP|dolar|euro|avro|sterlin)(?![a-z]*\s*kur))/i;

/** Metinde yazan bütün tutarlar (kuruş). Yanında yabancı para birimi yazan sayılar TL tutarı sayılmaz. */
function amountsIn(source: string): Set<number> {
  const amounts = new Set<number>();
  for (const match of source.matchAll(/\d+(?:[.,]\d+)*/g)) {
    const [token] = match;
    if (FOREIGN_BEFORE.test(source.slice(Math.max(0, match.index - 6), match.index))) continue;
    if (FOREIGN_AFTER.test(source.slice(match.index + token.length, match.index + token.length + 16))) continue;
    const cents = priceToCents(token);
    if (cents !== null) amounts.add(cents);
  }
  return amounts;
}

/** Metinde bir kez geçen bağlantı birden çok kaleme yazıldıysa yalnızca adı bağlantıyla en çok eşleşende bırakılır. */
function dropRepeatedUrls(items: ParsedItem[], source: string): void {
  for (const url of new Set(items.map((i) => i.item_url).filter(Boolean))) {
    const sharing = items.filter((i) => i.item_url === url);
    const allowed = source.split(url).length - 1;
    if (sharing.length <= allowed) continue;
    const slug = fold(url).replace(/ /g, "");
    const score = (i: ParsedItem) =>
      fold(`${i.product_code} ${i.name}`).split(" ").filter((w) => w.length >= 3 && slug.includes(w)).join("").length;
    const ranked = [...sharing].sort((a, b) => score(b) - score(a));
    for (const item of ranked.slice(allowed)) item.item_url = "";
  }
}

const SAYS_TOTAL = /toplam|hepsi|tamam[ıi]|tümü|total|ikisi|üçü/i;

/** Model çıktısını süzer: metinde geçmeyen bağlantı, fiyat ve ürün kodu kabul edilmez (CLAUDE.md §5.7). */
export function sanitizeAiItems(raw: unknown, source: string): ParsedItem[] {
  const list = (raw as { items?: unknown } | null)?.items;
  if (!Array.isArray(list)) return [];
  const amounts = amountsIn(source);
  const lower = source.toLocaleLowerCase("tr-TR");
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const cents = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v * 100) : null);

  const items: ParsedItem[] = [];
  for (const entry of list) {
    if (items.length >= MAX_ITEMS) break;
    const i = (entry ?? {}) as Record<string, unknown>;
    const name = str(i.name, 255);
    const code = str(i.product_code, 64);
    const url = str(i.item_url, 2000);
    const q = typeof i.quantity === "number" ? Math.floor(i.quantity) : 1;
    const quantity = q >= 1 && q <= 100_000 ? q : 1;

    // TL dışı fiyat çevrilmez; boş bırakılır, kullanıcı TL karşılığını yazar.
    const currency = str(i.currency, 8).toUpperCase();
    const isTry = currency === "" || currency === "TRY" || currency === "TL" || currency === "₺";
    let unit = isTry ? cents(i.unit_price_tl) : null;
    if (unit !== null && !amounts.has(unit)) unit = null;
    const total = isTry ? cents(i.total_price_tl) : null;
    if (unit === null && total !== null && amounts.has(total)) {
      // Metin toplamdan söz etmiyorsa yazılan tutar birim fiyattır.
      unit = SAYS_TOTAL.test(source) ? Math.round(total / quantity) || null : total;
    }

    const item: ParsedItem = {
      heading: str(i.heading, MAX_HEADING),
      product_code: code && lower.includes(code.toLocaleLowerCase("tr-TR")) ? code : codeFromName(name),
      name,
      item_url: url && isItemUrl(url) && source.includes(url) ? url : "",
      quantity: String(quantity),
      unit_price: unit === null ? "" : centsToInput(unit),
    };
    if (!isTry && unit === null) {
      const written = str(i.foreign_price, 40);
      const found = /\d/.test(written) && source.replace(/\s/g, "").includes(written.replace(/\s/g, ""));
      item.note = found ? `Metinde ${written} yazıyor, TL karşılığını girin.` : `Fiyat ${currency} yazılmış, TL karşılığını girin.`;
    }
    if (item.name || item.product_code || item.item_url) items.push(item);
  }
  dropRepeatedUrls(items, source);
  return items;
}
