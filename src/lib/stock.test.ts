import { describe, it, expect } from "vitest";
import { deductStock, indexStock, isLowStock, matchStock, matchesStockQuery, requestQuantity, stockHint, type StockEntry } from "./stock";

const entry = (patch: Partial<StockEntry>): StockEntry => ({
  id: "1",
  team: "mechanics",
  name: "Rulman 608",
  code: null,
  part_id: null,
  location: "Dolap 2",
  quantity: 6,
  ...patch,
});
const item = (name: string, quantity: string, product_code = "") => ({ heading: "", product_code, name, item_url: "", quantity, unit_price: "" });

describe("matchStock", () => {
  const stock = [
    entry({ id: "part", name: "Bambaşka", part_id: "p1" }),
    entry({ id: "code", name: "Sürücü", code: "BTS-7960" }),
    entry({ id: "name", name: "IŞIK şeridi" }),
    entry({ id: "empty", name: "Boş", quantity: 0 }),
  ];
  const ids = (line: { part_id?: string; product_code?: string; name?: string }) =>
    matchStock({ product_code: "", name: "", ...line }, indexStock(stock)).map((s) => s.id);

  it("katalog parçası, kod ve ad ile eşleşir", () => {
    expect(ids({ part_id: "p1" })).toEqual(["part"]);
    expect(ids({ product_code: "bts 7960" })).toEqual(["code"]);
    expect(ids({ name: "ışık ŞERİDİ" })).toEqual(["name"]);
  });
  it("adın bir kısmı ve tükenmiş kayıt eşleşmez", () => {
    expect(ids({ name: "ışık" })).toEqual([]);
    expect(ids({ name: "Boş" })).toEqual([]);
  });
  it("kodları farklı aynı adlı kayıtlar eşleşmez", () => {
    expect(ids({ name: "Sürücü", product_code: "L298" })).toEqual([]);
    expect(ids({ name: "Sürücü" })).toEqual(["code"]);
  });
  it("uyarı metni", () => {
    expect(stockHint([entry({})])).toBe("Stokta 6 adet var (Human Powered, Dolap 2)");
    expect(stockHint([entry({ location: "" })])).toBe("Stokta 6 adet var (Human Powered)");
    expect(stockHint([])).toBe("");
  });
});

describe("deductStock", () => {
  it("yeterli olanı çıkarır, eksik kadarını yazar", () => {
    const r = deductStock([item("Rulman 608", "4"), item("Kayış", "2")], [entry({})], "mechanics");
    expect(r).toMatchObject({ covered: 1, reduced: 0, items: [{ name: "Kayış" }] });
    expect(deductStock([item("Rulman 608", "10")], [entry({})], "mechanics")).toMatchObject({ reduced: 1, items: [{ quantity: "4" }] });
  });
  it("aynı stoğu iki satır için saymaz", () => {
    const r = deductStock([item("Rulman 608", "4"), item("Rulman 608", "4")], [entry({})], "mechanics");
    expect(r).toMatchObject({ covered: 1, reduced: 1 });
    expect(r.items).toEqual([item("Rulman 608", "2")]);
  });
  it("başka ekibin stoğunu düşmez, okunamayan adede dokunmaz", () => {
    expect(deductStock([item("Rulman 608", "4")], [entry({})], "electronics").items[0]!.quantity).toBe("4");
    expect(deductStock([item("Rulman 608", "iki")], [entry({})], "mechanics").items[0]!.quantity).toBe("iki");
  });
});

describe("yardımcılar", () => {
  it("azalan kalem ve önerilen adet", () => {
    expect(isLowStock({ quantity: 5, min_quantity: 5 })).toBe(true);
    expect(isLowStock({ quantity: 0, min_quantity: null })).toBe(false);
    expect(requestQuantity(3, 5)).toBe(7);
    expect(requestQuantity(30, 5)).toBe(1);
    expect(requestQuantity(0, null)).toBe(1);
  });
  it("Türkçe arama", () => {
    expect(matchesStockQuery({ name: "İğne rulman", code: null, location: "" }, "iğne")).toBe(true);
    expect(matchesStockQuery({ name: "Kablo", code: "AB1", location: "Raf IV" }, "raf ıv")).toBe(true);
    expect(matchesStockQuery({ name: "Kablo", code: null, location: "" }, "vida")).toBe(false);
  });
});
