import { describe, it, expect } from "vitest";
import {
  PRIORITY_RANK,
  ROLE_LABELS,
  canApproveOrders,
  canCreateOrder,
  canManageCatalog,
  canManageMembers,
} from "./roles";

describe("PRIORITY_RANK", () => {
  it("acil, yüksek, normal sırasındadır", () => {
    expect(PRIORITY_RANK.urgent).toBeLessThan(PRIORITY_RANK.high);
    expect(PRIORITY_RANK.high).toBeLessThan(PRIORITY_RANK.normal);
  });
});

describe("yetki matrisi", () => {
  it("mühendis yalnızca sipariş açabilir", () => {
    expect(canCreateOrder("engineer")).toBe(true);
    expect(canApproveOrders("engineer")).toBe(false);
    expect(canManageCatalog("engineer")).toBe(false);
    expect(canManageMembers("engineer")).toBe(false);
  });
  it("finans onaylar ve kataloğu yönetir; sipariş açamaz, üye yönetemez", () => {
    expect(canCreateOrder("finance")).toBe(false);
    expect(canApproveOrders("finance")).toBe(true);
    expect(canManageCatalog("finance")).toBe(true);
    expect(canManageMembers("finance")).toBe(false);
  });
  it("kaptan her şeyi yapabilir", () => {
    expect(canCreateOrder("executive")).toBe(true);
    expect(canApproveOrders("executive")).toBe(true);
    expect(canManageCatalog("executive")).toBe(true);
    expect(canManageMembers("executive")).toBe(true);
  });
});

describe("ROLE_LABELS", () => {
  it("hiçbir etikette Executive geçmez", () => {
    for (const label of Object.values(ROLE_LABELS)) {
      expect(label).not.toMatch(/executive/i);
    }
    expect(ROLE_LABELS.executive).toBe("Kaptan / Koordinatör");
  });
});
