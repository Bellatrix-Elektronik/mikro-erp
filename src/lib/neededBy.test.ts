import { describe, it, expect } from "vitest";
import { neededByState } from "./neededBy";

const NOW = Date.parse("2026-12-01T09:00:00Z"); // İstanbul: 2026-12-01

describe("neededByState", () => {
  it("kapalı durumlarda (teslim, ret, iptal) kapalı döner", () => {
    for (const status of ["delivered", "rejected", "cancelled"] as const) {
      const r = neededByState("2020-01-01", status, NOW);
      expect(r.tone).toBe("closed");
      expect(r.suffix).toBe("");
    }
  });
  it("geçmiş tarih gecikmiş sayılır", () => {
    expect(neededByState("2026-11-29", "pending", NOW)).toEqual({ daysLeft: -2, tone: "overdue", suffix: ", gecikti" });
  });
  it("bugün yaklaşıyor sayılır ve ', bugün' eki alır", () => {
    expect(neededByState("2026-12-01", "approved", NOW)).toEqual({ daysLeft: 0, tone: "soon", suffix: ", bugün" });
  });
  it("3 gün içinde yaklaşıyor sayılır", () => {
    expect(neededByState("2026-12-04", "ordered", NOW)).toEqual({ daysLeft: 3, tone: "soon", suffix: "" });
  });
  it("3 günden uzak normal sayılır", () => {
    expect(neededByState("2026-12-05", "pending", NOW)).toEqual({ daysLeft: 4, tone: "normal", suffix: "" });
  });
  it("İstanbul gün sınırını kullanır", () => {
    // 21:30 UTC, İstanbul'da ertesi gündür
    expect(neededByState("2026-12-01", "pending", Date.parse("2026-11-30T21:30:00Z")).daysLeft).toBe(0);
  });
});
