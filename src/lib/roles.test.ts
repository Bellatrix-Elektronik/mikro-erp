import { describe, it, expect } from "vitest";
import {
  DOC_STAGES,
  DOC_STAGE_MISSING,
  PRIORITY_RANK,
  ROLE_LABELS,
  canCreateOrder,
  canManageCatalog,
  canManageMembers,
  canSeeBudget,
  isFinanceRole,
  roleTitle,
} from "./roles";

describe("PRIORITY_RANK", () => {
  it("acil, yüksek, normal sırasındadır", () => {
    expect(PRIORITY_RANK.urgent).toBeLessThan(PRIORITY_RANK.high);
    expect(PRIORITY_RANK.high).toBeLessThan(PRIORITY_RANK.normal);
  });
});

describe("yetki matrisi", () => {
  it("sipariş yalnızca ekibi olan üye ve kaptan açar", () => {
    expect(canCreateOrder("engineer", "electronics")).toBe(true);
    expect(canCreateOrder("executive", "mechanics")).toBe(true);
    expect(canCreateOrder("executive", null)).toBe(false);
    expect(canCreateOrder("finance", null)).toBe(false);
    expect(canCreateOrder("finance_captain", null)).toBe(false);
  });
  it("bütçe yalnızca finans kaptanına açıktır; üyeyi yalnızca kaptan yönetir", () => {
    const roles = ["engineer", "executive", "finance", "finance_captain"] as const;
    expect(roles.filter(canSeeBudget)).toEqual(["finance_captain"]);
    expect(roles.filter(canManageMembers)).toEqual(["executive"]);
    expect(roles.filter(isFinanceRole)).toEqual(["finance", "finance_captain"]);
    expect(roles.filter(canManageCatalog)).toEqual(["executive", "finance", "finance_captain"]);
  });
});

describe("etiketler", () => {
  it("arayüzde Executive veya Engineer geçmez", () => {
    for (const label of Object.values(ROLE_LABELS)) expect(label).not.toMatch(/executive|engineer/i);
  });
  it("yalnızca tamamlanan belge sürecinde eksik yoktur", () => {
    expect(DOC_STAGES.filter((s) => DOC_STAGE_MISSING[s] === null)).toEqual(["receipt_uploaded"]);
  });
});

describe("roleTitle", () => {
  it("ekipli rolleri ekibiyle, finansı tek başına yazar", () => {
    expect(roleTitle("executive", "electronics")).toBe("RC Kaptanı");
    expect(roleTitle("executive", "mechanics")).toBe("Human Powered Kaptanı");
    expect(roleTitle("executive", "rocket")).toBe("Roket Kaptanı");
    expect(roleTitle("engineer", "rocket")).toBe("Roket Üyesi");
    expect(roleTitle("executive", null)).toBe("Kaptan");
    expect(roleTitle("finance_captain", null)).toBe("Finans Kaptanı");
  });
});
