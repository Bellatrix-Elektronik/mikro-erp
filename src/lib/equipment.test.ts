import { describe, it, expect } from "vitest";
import { addDays, daysLate, dueDayError, dueLoans, filterRows, toRows } from "./equipment";
import type { Equipment, EquipmentLoan } from "./supabase/database.types";

const today = "2026-12-27";
const item = (id: string, name: string): Equipment => ({ id, name, location: "", note: "", is_active: true, created_at: "" });
const loan = (equipment_id: string, due_on: string, extra: Partial<EquipmentLoan> = {}): EquipmentLoan => ({
  id: `l-${equipment_id}`,
  equipment_id,
  borrower_id: "u1",
  due_on,
  note: "",
  taken_at: "",
  returned_at: null,
  returned_by: null,
  ...extra,
});

describe("tarih hesapları", () => {
  it("ay ve yıl sınırını geçer", () => {
    expect(addDays(today, 7)).toBe("2027-01-03");
  });
  it("gecikme gününü sayar, gecikme yoksa 0", () => {
    expect(daysLate("2026-12-24", today)).toBe(3);
    expect(daysLate(today, today)).toBe(0);
    expect(daysLate("2027-01-01", today)).toBe(0);
  });
  it("iade tarihini bugün ile 180 gün arasında kabul eder", () => {
    expect(dueDayError(today, today)).toBeNull();
    expect(dueDayError(addDays(today, 180), today)).toBeNull();
    expect(dueDayError(addDays(today, 181), today)).not.toBeNull();
    expect(dueDayError("2026-12-26", today)).not.toBeNull();
    expect(dueDayError("2027-02-30", today)).not.toBeNull();
    expect(dueDayError("", today)).not.toBeNull();
  });
});

describe("liste", () => {
  const rows = toRows([item("a", "İstasyon"), item("b", "Osiloskop"), item("c", "Matkap")], [loan("b", "2026-12-24"), loan("c", today)]);
  const names = { u1: "Deneme Üye" };
  const ids = (filter: "all" | "available" | "out" | "overdue", query = "") =>
    filterRows(rows, { filter, query, today, names }).map((r) => r.item.id);

  it("duruma göre süzer", () => {
    expect(ids("available")).toEqual(["a"]);
    expect(ids("out")).toEqual(["b", "c"]);
    expect(ids("overdue")).toEqual(["b"]);
  });
  it("Türkçe büyük harfle ve alan kişinin adıyla arar", () => {
    expect(ids("all", "istasyon")).toEqual(["a"]);
    expect(ids("all", "deneme")).toEqual(["b", "c"]);
  });
  it("bugün veya gecikmiş olan kendi ödünçlerini verir", () => {
    const loans = [loan("a", "2027-01-05"), loan("b", today), loan("c", "2026-12-01"), loan("d", "2026-12-01", { borrower_id: "u2" }), loan("e", "2026-12-01", { returned_at: "x" })];
    expect(dueLoans(loans, "u1", today).map((l) => l.equipment_id)).toEqual(["c", "b"]);
  });
});
