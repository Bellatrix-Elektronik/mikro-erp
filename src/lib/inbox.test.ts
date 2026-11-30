import { describe, it, expect } from "vitest";
import { REJECTED_WINDOW_DAYS, buildInbox, inboxActionCount, waitingLabel, type InboxRow } from "./inbox";

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-01T12:00:00Z");
const iso = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();

let seq = 0;
function order(over: Partial<InboxRow> = {}): InboxRow {
  seq += 1;
  return {
    id: `o${seq}`,
    status: "pending",
    requested_by: "u-eng",
    created_at: iso(1),
    finance_approved_at: null,
    ordered_at: null,
    rejected_at: null,
    priority: "normal",
    ...over,
  };
}

const ids = (q: { orders: InboxRow[] } | undefined) => q?.orders.map((o) => o.id);
const find = (qs: ReturnType<typeof buildInbox>, id: string) => qs.find((q) => q.id === id);

describe("buildInbox onaylayıcı rolleri", () => {
  const orders = [
    order({ id: "p", status: "pending" }),
    order({ id: "a", status: "approved" }),
    order({ id: "o", status: "ordered" }),
    order({ id: "d", status: "delivered" }),
    order({ id: "r", status: "rejected", rejected_at: iso(1) }),
  ];
  for (const role of ["finance", "executive"] as const) {
    it(`${role} onay, satın alma ve teslim kuyruklarını görür`, () => {
      const qs = buildInbox(orders, role, "u-fin", NOW);
      expect(qs.map((q) => q.id)).toEqual(["approve", "purchase", "receive"]);
      expect(ids(find(qs, "approve"))).toEqual(["p"]);
      expect(ids(find(qs, "purchase"))).toEqual(["a"]);
      expect(ids(find(qs, "receive"))).toEqual(["o"]);
      expect(qs.every((q) => q.actionable)).toBe(true);
    });
  }
});

describe("buildInbox mühendis", () => {
  const orders = [
    order({ id: "mine-o", status: "ordered", requested_by: "me" }),
    order({ id: "other-o", status: "ordered", requested_by: "other" }),
    order({ id: "mine-p", status: "pending", requested_by: "me" }),
    order({ id: "other-p", status: "pending", requested_by: "other" }),
    order({ id: "mine-r", status: "rejected", requested_by: "me", rejected_at: iso(2) }),
    order({ id: "other-r", status: "rejected", requested_by: "other", rejected_at: iso(2) }),
    order({ id: "mine-a", status: "approved", requested_by: "me" }),
  ];
  const qs = buildInbox(orders, "engineer", "me", NOW);

  it("yalnızca kendi siparişlerini içeren üç kuyruk döner", () => {
    expect(qs.map((q) => q.id)).toEqual(["receive", "myPending", "myRejected"]);
    expect(ids(find(qs, "receive"))).toEqual(["mine-o"]);
    expect(ids(find(qs, "myPending"))).toEqual(["mine-p"]);
    expect(ids(find(qs, "myRejected"))).toEqual(["mine-r"]);
  });
  it("yalnızca teslim kuyruğu işlem gerektirir", () => {
    expect(qs.filter((q) => q.actionable).map((q) => q.id)).toEqual(["receive"]);
  });
});

describe("reddedilen talepler penceresi", () => {
  it("pencereden eski ve rejected_at boş olanları dışlar", () => {
    const orders = [
      order({ id: "new", status: "rejected", requested_by: "me", rejected_at: iso(REJECTED_WINDOW_DAYS - 1) }),
      order({ id: "old", status: "rejected", requested_by: "me", rejected_at: iso(REJECTED_WINDOW_DAYS + 1) }),
      order({ id: "null", status: "rejected", requested_by: "me", rejected_at: null }),
    ];
    const qs = buildInbox(orders, "engineer", "me", NOW);
    expect(ids(find(qs, "myRejected"))).toEqual(["new"]);
  });
});

describe("kuyruk sıralaması", () => {
  it("işlem kuyruklarında önce öncelik, sonra en eski", () => {
    const orders = [
      order({ id: "n-old", priority: "normal", created_at: iso(10) }),
      order({ id: "n-new", priority: "normal", created_at: iso(1) }),
      order({ id: "h", priority: "high", created_at: iso(2) }),
      order({ id: "u", priority: "urgent", created_at: iso(3) }),
      order({ id: "u-old", priority: "urgent", created_at: iso(9) }),
    ];
    const qs = buildInbox(orders, "finance", "f", NOW);
    expect(ids(find(qs, "approve"))).toEqual(["u-old", "u", "h", "n-old", "n-new"]);
  });

  it("bilgi kuyruklarında yalnızca en eski önce gelir", () => {
    const orders = [
      order({ id: "new", status: "pending", requested_by: "me", priority: "urgent", created_at: iso(1) }),
      order({ id: "old", status: "pending", requested_by: "me", priority: "normal", created_at: iso(5) }),
    ];
    const qs = buildInbox(orders, "engineer", "me", NOW);
    expect(ids(find(qs, "myPending"))).toEqual(["old", "new"]);
  });
});

describe("inboxActionCount", () => {
  it("onaylayıcıda işlem kuyruklarının toplamına eşittir", () => {
    const orders = [
      order({ status: "pending" }),
      order({ status: "pending" }),
      order({ status: "approved" }),
      order({ status: "ordered" }),
      order({ status: "delivered" }),
    ];
    expect(inboxActionCount(orders, "executive", "x", NOW)).toBe(4);
    expect(inboxActionCount(orders, "finance", "x", NOW)).toBe(4);
  });
  it("mühendiste yalnızca teslim alınacaklar sayılır", () => {
    const orders = [
      order({ status: "ordered", requested_by: "me" }),
      order({ status: "pending", requested_by: "me" }),
      order({ status: "rejected", requested_by: "me", rejected_at: iso(1) }),
      order({ status: "ordered", requested_by: "other" }),
    ];
    expect(inboxActionCount(orders, "engineer", "me", NOW)).toBe(1);
  });
});

describe("waitingLabel", () => {
  it("aynı gün için bugün yazar", () => {
    expect(waitingLabel(iso(0), NOW)).toBe("bugün");
    expect(waitingLabel(new Date(NOW + 1000).toISOString(), NOW)).toBe("bugün");
  });
  it("gün sayısını yazar", () => {
    expect(waitingLabel(iso(1), NOW)).toBe("1 gündür");
    expect(waitingLabel(iso(12), NOW)).toBe("12 gündür");
  });
});
