import { describe, it, expect } from "vitest";
import {
  bomRows,
  codeFromName,
  countDesignators,
  isBomRows,
  parseBomRows,
  parseOrderList,
  parseRows,
  sanitizeAiItems,
  shortFootprint,
  splitDelimited,
} from "./orderListParser";
import { zipEntries } from "./xlsxRead";

describe("parseOrderList", () => {
  it("Türkçe başlıklı, sekmeyle ayrılmış liste ve bölüm satırları", () => {
    const r = parseOrderList(
      [
        "Ürün Kodu\tÜrün Adı\tBağlantı\tAdet\tBirim Fiyat (TL)",
        "Motor sürücü:",
        "BTS7960\tH köprü\thttps://a.com/1\t4\t1.250,50 TL",
        "Bağlantı elemanı",
        "M3-10\tCivata M3\thttps://a.com/2\t1.000\t",
        "Toplam\t\t\t\t5.002",
      ].join("\n"),
    );
    expect(r.isTable).toBe(true);
    expect(r.items).toEqual([
      { heading: "Motor sürücü", product_code: "BTS7960", name: "H köprü", item_url: "https://a.com/1", quantity: "4", unit_price: "1250,50" },
      { heading: "Bağlantı elemanı", product_code: "M3-10", name: "Civata M3", item_url: "https://a.com/2", quantity: "1000", unit_price: "" },
    ]);
  });

  it("İngilizce başlıklı, tırnaklı CSV ve büyük harfli başlık", () => {
    const r = parseOrderList('SKU,Description,LINK,QTY,Price\nA-1,"Sensor, 3.3V ""mini""",www.b.com/x,2 pcs,"1,234.50"');
    expect(r.items[0]).toMatchObject({
      product_code: "A-1",
      name: 'Sensor, 3.3V "mini"',
      item_url: "https://www.b.com/x",
      quantity: "2",
      unit_price: "1234,50",
    });
  });

  it("noktalı virgül ayırıcıda ondalık virgül korunur; eksik hücre boş kalır", () => {
    const r = parseOrderList("kod;ad;link;adet;fiyat\nX1;Direnç;;;0,5");
    expect(r.items[0]).toMatchObject({ item_url: "", quantity: "", unit_price: "0,50" });
  });

  it("başlıksız liste sütun içeriğinden tanınır", () => {
    const r = parseOrderList(
      "STM32F407\tGeliştirme kartı discovery\thttps://c.com/1\t2\t950,00\nLM2596\tVoltaj düşürücü modül\thttps://c.com/2\t10\t35,90",
    );
    expect(r.items[1]).toEqual({
      heading: "",
      product_code: "LM2596",
      name: "Voltaj düşürücü modül",
      item_url: "https://c.com/2",
      quantity: "10",
      unit_price: "35,90",
    });
  });

  it("dikey çizgili tablo okunur", () => {
    const r = parseOrderList("| Kod | Ürün | Adet |\n|---|---|---|\n| A1 | Rulman | 8 |");
    expect(r.items).toHaveLength(1);
    expect(r.items[0]).toMatchObject({ product_code: "A1", name: "Rulman", quantity: "8" });
  });

  it("okunamayan fiyat olduğu gibi kalır (düzenleyicide işaretlenir)", () => {
    expect(parseOrderList("kod;ad;fiyat\nA;Sensör;12 $").items[0]?.unit_price).toBe("12 $");
  });

  it("serbest metin tablo sayılmaz", () => {
    expect(parseOrderList("4 adet BTS7960 motor sürücü lazım, tanesi 385 TL").isTable).toBe(false);
    expect(parseOrderList("Merhaba, sensör lazım.\nBir de kablo, mümkünse kırmızı.").isTable).toBe(false);
    expect(parseOrderList("Şu sensörden 3 tane lazım, https://a.com/s").isTable).toBe(false);
    expect(parseOrderList("").isTable).toBe(false);
  });

  it("200 satırdan fazlasını almaz ve sayısını bildirir", () => {
    const rows = [["kod", "ad"], ...Array.from({ length: 205 }, (_, i) => [`K${i}`, "Parça"])];
    const r = parseRows(rows);
    expect(r.items).toHaveLength(200);
    expect(r.dropped).toBe(5);
  });

  it("tırnak içindeki satır sonunu korur", () => {
    expect(splitDelimited('a;"b\nc"\nd;e', ";")).toEqual([["a", "b\nc"], ["d", "e"]]);
  });
});

describe("sanitizeAiItems", () => {
  const source = "4 adet BTS7960 tanesi 385 TL https://a.com/1 ve 10 kablo toplam 200 TL";
  it("metinde geçmeyen bağlantı, fiyat ve kodu atar", () => {
    const [a] = sanitizeAiItems(
      { items: [{ name: "Sürücü", product_code: "UYDURMA", item_url: "https://evil.com", quantity: 4, unit_price_tl: 999 }] },
      source,
    );
    expect(a).toMatchObject({ product_code: "", item_url: "", unit_price: "" });
  });
  it("metindeki değerleri korur, toplamdan birim fiyat çıkarır", () => {
    const items = sanitizeAiItems(
      {
        items: [
          { name: "Sürücü", product_code: "bts7960", item_url: "https://a.com/1", quantity: 4, unit_price_tl: 385 },
          { name: "Kablo", quantity: 10, total_price_tl: 200 },
        ],
      },
      source,
    );
    expect(items[0]).toMatchObject({ product_code: "bts7960", item_url: "https://a.com/1", unit_price: "385" });
    expect(items[1]).toMatchObject({ quantity: "10", unit_price: "20" });
  });
  it("beklenmeyen yapıda boş döner", () => {
    expect(sanitizeAiItems(null, source)).toEqual([]);
    expect(sanitizeAiItems({ items: "x" }, source)).toEqual([]);
  });
});

describe("zipEntries", () => {
  it("zip olmayan dosyayı reddeder", () => {
    expect(() => zipEntries(new TextEncoder().encode("merhaba, bu bir zip değil, düz metin").buffer)).toThrow("okunamadı");
  });
});

describe("yabancı para birimi", () => {
  const price = (source: string, item: object) => sanitizeAiItems({ items: [{ name: "x", quantity: 5, ...item }] }, source)[0]!.unit_price;

  it("dövizli fiyatı TL saymaz", () => {
    expect(price("5 adet STM32 tanesi $12.40", { unit_price_tl: 12.4 })).toBe("");
    expect(price("5 adet STM32 tanesi 12,40 EUR", { unit_price_tl: 12.4 })).toBe("");
    expect(price("5 adet STM32 tanesi 12 dolar", { unit_price_tl: 12 })).toBe("");
    expect(price("5 adet STM32 tanesi 12,40", { unit_price_tl: 12.4, currency: "USD" })).toBe("");
  });

  it("TL fiyatı korur", () => {
    expect(price("5 adet STM32 tanesi 385 TL", { unit_price_tl: 385, currency: "TRY" })).not.toBe("");
    expect(price("5 adet STM32 tanesi 385", { unit_price_tl: 385 })).not.toBe("");
  });
});

describe("koddan ve dövizden notlar", () => {
  it("ürün kodunu addan çıkarır, ölçüleri kod saymaz", () => {
    expect(codeFromName("BTS7960 motor sürücü")).toBe("BTS7960");
    expect(codeFromName("STM32F407VGT6")).toBe("STM32F407VGT6");
    for (const n of ["M3x10 imbus civata", "100uF 25V kondansatör", "18650 pil yuvası", "NEMA 17 step motor", "AWG22 kablo", "karbon fiber plaka 3mm", "ESP32 ve OV2640 kart"]) {
      expect(codeFromName(n)).toBe("");
    }
  });
  it("dövizli fiyatı nota yazar, metinde olmayanı yazmaz", () => {
    const note = (item: object) => sanitizeAiItems({ items: [{ name: "x", quantity: 5, currency: "USD", ...item }] }, "5 adet x tanesi $12.40")[0]!.note;
    expect(note({ foreign_price: "$12.40" })).toBe("Metinde $12.40 yazıyor, TL karşılığını girin.");
    expect(note({ foreign_price: "$99" })).toBe("Fiyat USD yazılmış, TL karşılığını girin.");
  });
  it("TL fiyatta not yoktur", () => {
    expect(sanitizeAiItems({ items: [{ name: "x", quantity: 1, currency: "TRY", unit_price_tl: 5 }] }, "x 5 TL")[0]!.note).toBeUndefined();
  });
});

describe("toplam mı birim fiyat mı", () => {
  const price = (source: string, item: object) => sanitizeAiItems({ items: [{ name: "x", quantity: 2, ...item }] }, source)[0]!.unit_price;

  it("toplam yazmıyorsa tutarı bölmez", () => {
    expect(price("2 adet Arduino Nano 250 TL", { total_price_tl: 250 })).toBe("250");
  });
  it("toplam yazıyorsa adede böler", () => {
    expect(price("2 adet Arduino Nano toplam 250 TL", { total_price_tl: 250 })).toBe("125");
  });
});

describe("tekrarlanan bağlantı", () => {
  const url = "https://www.direnc.net/bts7960";
  const urls = (source: string, names: string[]) =>
    sanitizeAiItems({ items: names.map((name) => ({ name, quantity: 1, item_url: url })) }, source).map((i) => i.item_url);

  it("bir kez geçen bağlantıyı yalnızca ilgili üründe bırakır", () => {
    expect(urls(`motor ve sürücü lazım ${url}`, ["NEMA 17 step motor", "BTS7960 motor sürücü"])).toEqual(["", url]);
  });
  it("iki kez geçen bağlantıya dokunmaz", () => {
    expect(urls(`${url} kırmızı, ${url} siyah`, ["Kırmızı", "Siyah"])).toEqual([url, url]);
  });
});

describe("BOM", () => {
  const kicad = [
    '"Reference","Value","Footprint","Qty","DNP","MPN"',
    '"C1,C2,C3","100nF","Capacitor_SMD:C_0603_1608Metric","3","",""',
    '"R1,R2","10k","Resistor_SMD:R_0402_1005Metric","2","",""',
    '"R9","0R","Resistor_SMD:R_0402_1005Metric","1","DNP",""',
    '"U1","STM32F103C8T6","Package_QFP:LQFP-48_7x7mm_P0.5mm","1","","STM32F103C8T6"',
    '"C7","100nF","Capacitor_SMD:C_0603_1608Metric","1","",""',
  ].join("\n");

  it("KiCad: kılıflı ad, kart çarpanı, DNP ve birleştirme", () => {
    const r = parseBomRows(bomRows(kicad)!, 3)!;
    expect(isBomRows(bomRows(kicad)!)).toBe(true);
    expect(r.skipped).toBe(1);
    expect(r.items.map((i) => [i.name, i.product_code, i.quantity])).toEqual([
      ["100nF 0603", "", "12"],
      ["10k 0402", "", "6"],
      ["STM32F103C8T6 LQFP-48", "STM32F103C8T6", "3"],
    ]);
  });

  it("Altium: adet sütunu yoksa designator sayılır, aralıklar ve LCSC kodu", () => {
    const altium = [
      "Comment\tDescription\tDesignator\tFootprint\tLCSC Part #",
      "100nF\tCap\tC1-C3, C8\tC0603\tC14663",
      "=Value\tResistor 1k\tR1 - R4\tRESC0805\t",
      "Do not populate\t\tJ1\tHDR\t",
      "100 nF\tCap\tC9\tC0603\tc14663",
    ].join("\n");
    const r = parseBomRows(bomRows(altium)!)!;
    expect(r.skipped).toBe(1);
    expect(r.items.map((i) => [i.name, i.product_code, i.quantity])).toEqual([
      ["100nF 0603", "C14663", "5"],
      ["Resistor 1k 0805", "", "4"],
    ]);
  });

  it("KiCad eski çıktı: başlıktan önceki bilgi satırları ve Reference(s) / Quantity Per PCB", () => {
    const text = 'Source:;kart.sch\nDate:;bugün\n"Reference(s)";"Value";"Quantity Per PCB";"Manufacturer Part Number"\n"D1, D2";"LED";"2";"LTST-C190"';
    expect(parseBomRows(bomRows(text)!, 10)!.items[0]).toEqual({
      heading: "",
      product_code: "LTST-C190",
      name: "LED",
      item_url: "",
      quantity: "20",
      unit_price: "",
    });
  });

  it("sıradan sipariş listesi ve serbest metin BOM sayılmaz", () => {
    expect(isBomRows(bomRows("Ürün kodu;Ürün adı;Adet\nA;Sensör;2") ?? [])).toBe(false);
    expect(bomRows("4 adet sensör lazım, acil")).toBeNull();
  });

  it("kılıf kısaltma ve designator sayımı", () => {
    expect(shortFootprint("Package_TO_SOT_SMD:SOT-23-5")).toBe("SOT-23-5");
    expect(shortFootprint("Connector_PinHeader_2.54mm:PinHeader_1x04_P2.54mm_Vertical")).toBe("PinHeader 1x04");
    expect(shortFootprint("")).toBe("");
    expect(countDesignators("C1, C2, C3")).toBe(3);
    expect(countDesignators("C1-C3")).toBe(3);
    expect(countDesignators("R1-4;R9")).toBe(5);
  });
});
