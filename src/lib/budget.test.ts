import { describe, expect, it } from "vitest";
import {
  buildLedger,
  debtRemaining,
  documentRows,
  filterLedger,
  formatDay,
  foundationTotals,
  groupIncome,
  groupOrderSpend,
  isOverdue,
  monthlyBuckets,
  ordersNotInFoundation,
  percent,
  purchaseDay,
  sortFoundation,
  summarize,
} from "./budget";
import type { CashEntry, Debt, FoundationEntry, Order } from "./supabase/database.types";

let seq = 0;
const id = () => `id${++seq}`;

const entry = (over: Partial<CashEntry> = {}): CashEntry => ({
  id: id(),
  direction: "in",
  amount_cents: 100_00,
  occurred_on: "2026-10-05",
  source: "sponsor",
  party: "Acme",
  description: "",
  created_by: "f",
  created_at: "2026-10-05T10:00:00Z",
  ...over,
});

const order = (over: Partial<Order> = {}) =>
  ({
    id: id(),
    requested_by: "u1",
    team: "electronics",
    item_name: "Motor",
    total_price_cents: 30_00,
    unpriced_count: 0,
    status: "ordered",
    doc_stage: "none",
    assigned_to: null,
    created_at: "2026-10-01T09:00:00Z",
    ordered_at: "2026-10-10T09:00:00Z",
    ...over,
  }) as Order;

const debt = (over: Partial<Debt> = {}): Debt => ({
  id: id(),
  direction: "payable",
  party: "X",
  amount_cents: 100_00,
  paid_cents: 40_00,
  due_on: null,
  description: "",
  created_by: "f",
  created_at: "2026-10-01T00:00:00Z",
  ...over,
});

describe("summarize", () => {
  it("bakiyeden satın alınmış siparişleri düşer, onaylıyı yalnızca taahhüde sayar", () => {
    const s = summarize(
      [entry({ amount_cents: 1000_00 }), entry({ direction: "out", amount_cents: 50_00 })],
      [order(), order({ status: "delivered", total_price_cents: 20_00 }), order({ status: "approved" }), order({ status: "rejected" })],
      [debt(), debt({ direction: "receivable", paid_cents: 0 }), debt({ paid_cents: 100_00 })],
      500_00,
    );
    expect(s).toMatchObject({ totalIn: 1000_00, manualOut: 50_00, orderOut: 50_00, totalOut: 100_00, balance: 900_00 });
    expect(s).toMatchObject({ committed: 80_00, remaining: 420_00, openPayable: 60_00, openReceivable: 100_00 });
  });

  it("boş tutarları sayar ve toplama katmaz", () => {
    const s = summarize(
      [],
      [order({ total_price_cents: null }), order({ status: "approved", unpriced_count: 2 }), order({ unpriced_count: 1 })],
      [],
      100_00,
    );
    expect(s).toMatchObject({ orderOut: 30_00, unpricedPurchased: 1, unpricedCommitted: 2 });
  });
});

describe("defter", () => {
  const entries = [
    entry({ amount_cents: 100_00, occurred_on: "2026-10-05" }),
    entry({ direction: "out", amount_cents: 10_00, occurred_on: "2026-12-01", created_at: "2026-12-01T08:00:00Z" }),
  ];
  const rows = buildLedger(entries, [order(), order({ status: "approved" })], { u1: "Ada" });

  it("en yeni üstte, bakiye eskiden yeniye yürür", () => {
    expect(rows.map((r) => [r.day, r.kind, r.balanceCents])).toEqual([
      ["2026-12-01", "manual", 60_00],
      ["2026-10-10", "order", 70_00],
      ["2026-10-05", "manual", 100_00],
    ]);
    expect(rows[1]?.party).toBe("Ada");
  });

  it("yön ve aya göre süzer, bakiyeyi korur", () => {
    expect(filterLedger(rows, "out", "2026-10").map((r) => r.balanceCents)).toEqual([70_00]);
    expect(filterLedger(rows, "all", "")).toHaveLength(3);
  });

  it("hareketsiz ayları sıfırla doldurur ve yıl sınırını geçer", () => {
    expect(monthlyBuckets(rows, "2027-01-15")).toEqual([
      { key: "2026-10", inCents: 100_00, outCents: 30_00 },
      { key: "2026-11", inCents: 0, outCents: 0 },
      { key: "2026-12", inCents: 0, outCents: 10_00 },
      { key: "2027-01", inCents: 0, outCents: 0 },
    ]);
    expect(monthlyBuckets([], "2027-01-15")).toEqual([]);
  });
});

describe("gruplama", () => {
  it("geleni kişi ve kaynağa göre toplar", () => {
    const g = groupIncome([
      entry({ party: "İpek" }),
      entry({ party: " ipek " }),
      entry({ party: "İpek", source: "member", amount_cents: 1_00 }),
      entry({ direction: "out" }),
    ]);
    expect(g.map((x) => [x.label, x.detail, x.cents, x.count])).toEqual([
      ["İpek", "Sponsor", 200_00, 2],
      ["İpek", "Üye", 1_00, 1],
    ]);
  });

  it("sipariş harcamasını ekip ve kişiye göre toplar", () => {
    const g = groupOrderSpend(
      [order(), order({ total_price_cents: null }), order({ team: "mechanics", requested_by: "u2" })],
      { u1: "Ada", u2: "Can" },
      { electronics: "Elektronik", mechanics: "Mekanik", rocket: "Roket" },
    );
    expect(g.map((x) => [x.detail, x.label, x.cents, x.unpriced])).toEqual([
      ["Elektronik", "Ada", 30_00, 1],
      ["Mekanik", "Can", 30_00, 0],
    ]);
  });
});

describe("borç", () => {
  it("kısmi ödemede kalanı ve gecikmeyi hesaplar", () => {
    expect(debtRemaining(debt())).toBe(60_00);
    expect(isOverdue(debt({ due_on: "2026-12-01" }), "2026-12-02")).toBe(true);
    expect(isOverdue(debt({ due_on: "2026-12-02" }), "2026-12-02")).toBe(false);
    expect(isOverdue(debt({ due_on: "2026-12-01", paid_cents: 100_00 }), "2026-12-02")).toBe(false);
  });
});

describe("belge ve vakıf", () => {
  it("eksik belgeleri en eskiden başlayarak öne alır", () => {
    const rows = documentRows(
      [
        order({ id: "done", doc_stage: "receipt_uploaded" }),
        order({ id: "new", ordered_at: "2026-10-20T09:00:00Z" }),
        order({ id: "old" }),
        order({ status: "approved" }),
      ],
      {},
      "2026-10-25",
    );
    expect(rows.map((r) => [r.id, r.days])).toEqual([
      ["old", 15],
      ["new", 5],
      ["done", 15],
    ]);
  });

  it("vakıf satırlarını numaralar, toplar ve ekli siparişleri ayırır", () => {
    const f = (over: Partial<FoundationEntry>) =>
      ({ id: id(), entry_date: "2026-10-01", created_at: "2026-10-01T00:00:00Z", amount_cents: 5_00, status: "draft", order_id: null, ...over }) as FoundationEntry;
    const list = [f({ entry_date: "2026-11-01", status: "paid" }), f({ order_id: "a" })];
    expect(sortFoundation(list).map((e) => [e.seq, e.entry_date])).toEqual([
      [1, "2026-10-01"],
      [2, "2026-11-01"],
    ]);
    expect(foundationTotals(list)).toMatchObject({ cents: 10_00, byStatus: { paid: { count: 1, cents: 5_00 } } });
    expect(ordersNotInFoundation([order({ id: "a" }), order({ id: "b" }), order({ status: "approved" })], list).map((o) => o.id)).toEqual(["b"]);
  });
});

describe("tarih ve yüzde", () => {
  it("satın alma gününü İstanbul saatine göre verir, DATE değerini kaydırmaz", () => {
    expect(purchaseDay({ ordered_at: "2026-10-31T22:30:00Z", created_at: "" })).toBe("2026-11-01");
    expect(formatDay("2026-11-01")).toBe("01.11.2026");
    expect(percent(1, 0)).toBe(0);
  });
});
