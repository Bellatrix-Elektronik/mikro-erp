import { describe, it, expect } from "vitest";
import { parseOrderForm } from "./orderValidation";

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  const base = { item_name: "Motor sürücü", quantity: "2", unit_price: "100,50" };
  for (const [k, v] of Object.entries({ ...base, ...fields })) fd.set(k, v);
  return fd;
}

describe("parseOrderForm", () => {
  it("geçerli minimal formu kabul eder", () => {
    const r = parseOrderForm(form({}));
    expect(r.error).toBeUndefined();
    expect(r.data).toEqual({
      item_name: "Motor sürücü",
      item_url: null,
      quantity: 2,
      total_price_cents: 20100,
      justification: null,
      needed_by: null,
      priority: "normal",
    });
  });

  it("toplamı birim fiyat x adet olarak hesaplar", () => {
    expect(parseOrderForm(form({ unit_price: "1.250,50", quantity: "3" })).data?.total_price_cents).toBe(375150);
  });

  it("çok kısa ve çok uzun ürün adını reddeder", () => {
    expect(parseOrderForm(form({ item_name: "a" })).error).toBeDefined();
    expect(parseOrderForm(form({ item_name: "a".repeat(256) })).error).toBeDefined();
    expect(parseOrderForm(form({ item_name: "a".repeat(255) })).data).toBeDefined();
  });

  it("geçersiz bağlantıyı reddeder, geçerliyi kabul eder", () => {
    expect(parseOrderForm(form({ item_url: "ftp://x.com" })).error).toBeDefined();
    expect(parseOrderForm(form({ item_url: "example.com" })).error).toBeDefined();
    expect(parseOrderForm(form({ item_url: "https://example.com/p?id=1" })).data?.item_url).toBe(
      "https://example.com/p?id=1",
    );
  });

  it.each(["0", "1.5", "100001", "abc", "-1"])("adet %j reddedilir", (q) => {
    expect(parseOrderForm(form({ quantity: q })).error).toBeDefined();
  });

  it("adet sınırlarını (1 ve 100000) kabul eder", () => {
    expect(parseOrderForm(form({ quantity: "1" })).data?.quantity).toBe(1);
    expect(parseOrderForm(form({ quantity: "100000" })).data?.quantity).toBe(100000);
  });

  it.each(["abc", "0", "", "-5"])("birim fiyat %j reddedilir", (p) => {
    expect(parseOrderForm(form({ unit_price: p })).error).toBeDefined();
  });

  it("1000 karakteri aşan gerekçeyi reddeder, boşu null yapar", () => {
    expect(parseOrderForm(form({ justification: "a".repeat(1001) })).error).toBeDefined();
    expect(parseOrderForm(form({ justification: "a".repeat(1000) })).data?.justification).toHaveLength(1000);
    expect(parseOrderForm(form({ justification: "   " })).data?.justification).toBeNull();
  });

  it("ihtiyaç tarihini doğrular", () => {
    expect(parseOrderForm(form({ needed_by: "05.12.2030" })).error).toBeDefined();
    expect(parseOrderForm(form({ needed_by: "2030-13-45" })).error).toBeDefined();
    expect(parseOrderForm(form({ needed_by: "2020-01-01" })).error).toBeDefined();
    expect(parseOrderForm(form({ needed_by: "2099-01-01" })).data?.needed_by).toBe("2099-01-01");
  });

  it("öncelik varsayılanı normal; geçersiz değer reddedilir", () => {
    expect(parseOrderForm(form({})).data?.priority).toBe("normal");
    expect(parseOrderForm(form({ priority: "urgent" })).data?.priority).toBe("urgent");
    expect(parseOrderForm(form({ priority: "kritik" })).error).toBeDefined();
  });
});
