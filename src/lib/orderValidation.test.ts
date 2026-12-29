import { describe, it, expect } from "vitest";
import { MAX_ITEMS, autoTitle, checkItemDraft, draftTotals, isBlankItem, validateSaveOrder, type ItemDraft } from "./orderValidation";

const NOW = Date.parse("2026-12-20T09:00:00Z");
const draft = (over: Partial<ItemDraft> = {}): ItemDraft => ({
  heading: "",
  product_code: "BTS7960",
  name: "Motor sürücü",
  item_url: "https://example.com/p",
  quantity: "4",
  unit_price: "385",
  part_id: null,
  ...over,
});
const item = (over: Partial<ItemDraft> = {}) => checkItemDraft(draft(over)).item;
const save = (header: object, items: unknown, isNew = true) => validateSaveOrder(header, items, { isNew, now: NOW });

describe("checkItemDraft", () => {
  it("geçerli satırı kuruşa çevirir", () => {
    const r = checkItemDraft(draft({ unit_price: "1.250,50" }));
    expect(r.errors).toEqual({});
    expect(r.item).toMatchObject({ quantity: 4, unit_price_cents: 125050, heading: null });
  });
  it("fiyat isteğe bağlıdır", () => {
    expect(checkItemDraft(draft({ unit_price: " " })).item.unit_price_cents).toBeNull();
  });
  it("eksik ve hatalı hücreleri tek tek işaretler", () => {
    const r = checkItemDraft(draft({ product_code: "a".repeat(65), name: "a", item_url: "www.x.com", quantity: "1,5", unit_price: "12 $" }));
    expect(Object.keys(r.errors).sort()).toEqual(["item_url", "name", "product_code", "quantity", "unit_price"]);
  });
  it.each(["0", "100001", "-1", ""])("adet %j reddedilir", (quantity) => {
    expect(checkItemDraft(draft({ quantity })).errors.quantity).toBeDefined();
  });
  it("ürün kodu ve bağlantı isteğe bağlıdır", () => {
    expect(checkItemDraft(draft({ product_code: "", item_url: "" })).errors).toEqual({});
    expect(draftTotals([draft({ item_url: "" }), draft()]).unlinked).toBe(1);
  });
  it("boş satırı tanır", () => {
    expect(isBlankItem(draft({ product_code: "", name: "", item_url: "", unit_price: "", quantity: "1" }))).toBe(true);
    expect(isBlankItem(draft({ product_code: "", name: "", item_url: "", unit_price: "", quantity: "3" }))).toBe(false);
  });
});

describe("draftTotals ve autoTitle", () => {
  it("fiyatsız satırları sayar", () => {
    expect(draftTotals([draft(), draft({ unit_price: "" })])).toEqual({ count: 2, unpriced: 1, unlinked: 0, totalCents: 154000 });
  });
  it("veritabanıyla aynı başlığı üretir", () => {
    expect(autoTitle(["A"])).toBe("A");
    expect(autoTitle(["A", "B", "C"])).toBe("A ve 2 kalem daha");
  });
});

describe("validateSaveOrder", () => {
  it("geçerli girdiyi temizler", () => {
    const r = save({ title: " ", justification: " x ", needed_by: "", priority: "" }, [item()]);
    expect(r.data?.header).toEqual({ title: null, justification: "x", needed_by: null, priority: "normal" });
    expect(r.data?.items).toHaveLength(1);
  });
  it("satır numarasıyla hata verir", () => {
    expect(save({}, [item(), item({ item_url: "www.x.com" })]).error).toBe("2. satır: bağlantı http:// veya https:// ile başlamalıdır.");
  });
  it("kalem sayısını sınırlar", () => {
    expect(save({}, []).error).toBeDefined();
    expect(save({}, "x").error).toBeDefined();
    expect(save({}, Array(MAX_ITEMS + 1).fill(item())).error).toBeDefined();
  });
  it("geçmiş tarihi yalnızca yeni talepte reddeder, olmayan günü her zaman", () => {
    expect(save({ needed_by: "2026-12-19" }, [item()]).error).toBeDefined();
    expect(save({ needed_by: "2026-12-19" }, [item()], false).data).toBeDefined();
    expect(save({ needed_by: "2027-02-30" }, [item()]).error).toBeDefined();
  });
  it("geçersiz öncelik ve uzun gerekçeyi reddeder", () => {
    expect(save({ priority: "kritik" }, [item()]).error).toBeDefined();
    expect(save({ justification: "a".repeat(1001) }, [item()]).error).toBeDefined();
  });
  it("tip olarak yanlış değerleri reddeder ve geçersiz part_id'yi atar", () => {
    expect(save({}, [{ ...item(), quantity: "4" }]).error).toBeDefined();
    expect(save({}, [{ ...item(), unit_price_cents: -5 }]).error).toBeDefined();
    expect(save({}, [{ ...item(), part_id: "abc" }]).data?.items[0]?.part_id).toBeNull();
  });
});
