import { describe, it, expect } from "vitest";
import { dueSteps, groupSponsors, isStepOverdue, missingTasks, searchSponsors } from "./sponsors";
import type { Sponsor } from "./supabase/database.types";

const today = "2026-12-27";
const sponsor = (name: string, extra: Partial<Sponsor> = {}): Sponsor => ({
  id: name,
  name,
  contact: "",
  status: "idea",
  owner_id: "u1",
  promise: "",
  next_step: "",
  next_on: null,
  thanked: false,
  logo_placed: false,
  note: "",
  created_by: "u1",
  created_at: "",
  updated_at: "",
  ...extra,
});

describe("sponsorlar", () => {
  it("durum sırasına göre gruplar, grupta tarihe göre sıralar", () => {
    const groups = groupSponsors([
      sponsor("d", { status: "declined" }),
      sponsor("tarihsiz", { status: "negotiating" }),
      sponsor("tarihli", { status: "negotiating", next_on: today }),
    ]);
    expect(groups.map((g) => g.status)).toEqual(["negotiating", "declined"]);
    expect(groups[0]?.sponsors.map((s) => s.name)).toEqual(["tarihli", "tarihsiz"]);
  });
  it("eksik işleri yalnızca onaylılarda söyler", () => {
    expect(missingTasks(sponsor("a"))).toEqual([]);
    expect(missingTasks(sponsor("a", { status: "confirmed", thanked: true }))).toEqual(["Logo konmadı"]);
  });
  it("kapanmış kayıtta gecikme uyarısı vermez", () => {
    expect(isStepOverdue(sponsor("a", { next_on: "2026-12-26" }), today)).toBe(true);
    expect(isStepOverdue(sponsor("a", { next_on: today }), today)).toBe(false);
    expect(isStepOverdue(sponsor("a", { status: "confirmed", next_on: "2026-12-01" }), today)).toBe(false);
  });
  it("yalnızca kendi açık ve günü gelmiş adımlarını verir", () => {
    const rows = [
      sponsor("bugun", { next_on: today }),
      sponsor("eski", { next_on: "2026-12-01" }),
      sponsor("ileri", { next_on: "2027-01-01" }),
      sponsor("kapali", { next_on: today, status: "declined" }),
      sponsor("baskasi", { next_on: today, owner_id: "u2" }),
    ];
    expect(dueSteps(rows, "u1", today).map((s) => s.name)).toEqual(["eski", "bugun"]);
  });
  it("görüşen kişinin adıyla arar", () => {
    expect(searchSponsors([sponsor("a"), sponsor("b", { owner_id: null })], "DENEME", { u1: "Deneme Üye" }).map((s) => s.name)).toEqual(["a"]);
  });
});
