import { describe, expect, it } from "vitest";
import {
  buildProgress,
  describeEvent,
  formatDateTimeSeconds,
  formatElapsed,
  groupItems,
  type OrderEvent,
} from "./orderEvents";
import type { OrderEventKind, OrderItem } from "./supabase/database.types";

const names = { u1: "Ayşe Yılmaz", c1: "Can Işık", f1: "Dilara Öz", f2: "Ege Ak" };
const ALL_KINDS: OrderEventKind[] = [
  "created", "updated", "revision_requested", "resubmitted", "approved", "assigned", "ordered", "delivered",
  "rejected", "cancelled", "price_changed", "invoice_received", "invoice_uploaded", "receipt_uploaded", "comment",
];

const event = (kind: OrderEventKind, actor_id: string | null = "u1", target_id: string | null = null): OrderEvent => ({
  id: 1, order_id: "o", actor_id, target_id, kind, body: null, from_cents: null, to_cents: null,
  created_at: "2026-12-24T11:05:09Z",
});

const base = {
  status: "pending" as const, doc_stage: "none" as const, requested_by: "u1", created_at: "2026-12-20T09:00:00Z",
  approved_by: null, finance_approved_at: null, assigned_to: null, assigned_at: null, ordered_at: null,
  delivered_at: null, rejected_at: null, cancelled_at: null,
};
const states = (steps: ReturnType<typeof buildProgress>) => steps.map((s) => s.state);

describe("describeEvent", () => {
  it("her tür için etken ve edilgen cümle üretir", () => {
    for (const kind of ALL_KINDS) {
      expect(describeEvent(event(kind), names)).toContain("Ayşe Yılmaz");
      const passive = describeEvent(event(kind, null), names);
      expect(passive.length).toBeGreaterThan(5);
      expect(passive).not.toContain("null");
    }
  });
  it("atanan kişiyi yazar", () => {
    expect(describeEvent(event("assigned", "f1", "f2"), names)).toBe("Dilara Öz işi Ege Ak adlı kişiye atadı");
    expect(describeEvent(event("assigned", null, "yok"), names)).toBe("İş bir finans üyesine atandı");
    expect(describeEvent(event("assigned", "f1", null), names)).toBe("Dilara Öz iş atamasını kaldırdı");
  });
});

describe("zaman", () => {
  it("İstanbul saatini saniyeyle yazar", () => {
    expect(formatDateTimeSeconds("2026-12-24T22:05:09Z")).toBe("25.12.2026 01:05:09");
  });
  it("geçen süreyi iki birimle yazar", () => {
    expect(formatElapsed(0)).toBe("0 sn");
    expect(formatElapsed(65_000)).toBe("1 dk 5 sn");
    expect(formatElapsed(90_000_000)).toBe("1 gün 1 sa");
    expect(formatElapsed(86_400_000 + 5000)).toBe("1 gün");
  });
});

describe("buildProgress", () => {
  it("bekleyen talepte kaptan adımı sıradadır", () => {
    expect(states(buildProgress(base, [], names))).toEqual(["done", "current", "todo", "todo", "todo", "todo", "todo", "todo"]);
  });
  it("teslim belge sürecinden bağımsızdır", () => {
    const steps = buildProgress(
      { ...base, status: "delivered", finance_approved_at: "x", ordered_at: "x", delivered_at: "x", doc_stage: "invoice_received" },
      [event("invoice_received", "f1")],
      names,
    );
    expect(states(steps)).toEqual(["done", "done", "skipped", "done", "done", "current", "todo", "done"]);
    expect(steps[4]!.person).toBe("Dilara Öz");
  });
  it("ret ve iptal kaldığı adımda durur", () => {
    const rejected = buildProgress(
      { ...base, status: "rejected", finance_approved_at: "x", rejected_at: "y" },
      [event("rejected", "f1")],
      names,
    );
    expect(rejected[2]).toMatchObject({ state: "bad", person: "Dilara Öz", at: "y" });
    expect(buildProgress({ ...base, status: "cancelled" }, [], names)[1]!.state).toBe("stopped");
  });
  it("düzeltme kaptan adımında görünür", () => {
    const steps = buildProgress({ ...base, status: "revision" }, [event("revision_requested", "c1")], names);
    expect(steps[1]).toMatchObject({ state: "warn", person: "Can Işık" });
    expect(steps.some((s) => s.state === "current")).toBe(false);
  });
});

describe("groupItems", () => {
  const item = (position: number, heading: string | null, price: number | null): OrderItem => ({
    id: String(position), order_id: "o", position, heading, product_code: "K", name: "Parça", item_url: null,
    quantity: 2, unit_price_cents: price, part_id: null,
  });
  it("başlık sırasını korur ve fiyatsızları sayar", () => {
    const groups = groupItems([item(2, null, null), item(1, "Motor", 100), item(3, "Motor", null)]);
    expect(groups.map((g) => [g.heading, g.subtotal, g.unpriced])).toEqual([["Motor", 200, 1], ["Başlıksız", null, 1]]);
  });
  it("başlık yoksa tek adsız grup", () => {
    expect(groupItems([item(1, null, 50)])[0]).toMatchObject({ heading: null, subtotal: 100 });
  });
});
