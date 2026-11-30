import { describe, it, expect } from "vitest";
import { centsToInput, formatDate, formatTRY, parseTRYToCents, todayIso } from "./money";

describe("parseTRYToCents", () => {
  it.each([
    ["1.250,50", 125050],
    ["1250,5", 125050],
    ["1250.50", 125050],
    ["1250", 125000],
    ["₺45", 4500],
    ["45 TL", 4500],
    ["  45  ", 4500],
    ["0,01", 1],
    ["1.234.567", 123456700],
    ["1.234", 123400],
  ])("%j girdisini %j kuruşa çevirir", (input, expected) => {
    expect(parseTRYToCents(input)).toBe(expected);
  });

  it.each(["abc", "", "   ", "-5", "1,2,3", "1,234", "12.345,678"])("geçersiz girdi %j için null döner", (input) => {
    expect(parseTRYToCents(input)).toBeNull();
  });
});

describe("formatTRY", () => {
  it("kuruşu Türkçe para biçimine çevirir", () => {
    const text = formatTRY(125050);
    expect(text).toContain("1.250,50");
    expect(text).toContain("₺");
  });
});

describe("formatDate", () => {
  it("null için tire döner", () => {
    expect(formatDate(null)).toBe("—");
  });
  it("YYYY-MM-DD tarihinin gününü korur", () => {
    expect(formatDate("2026-12-05")).toBe("05.12.2026");
  });
  it("UTC zamanını İstanbul gününe çevirir", () => {
    expect(formatDate("2026-11-30T21:30:00Z")).toBe("01.12.2026");
  });
});

describe("centsToInput", () => {
  it("tam liradan ondalık göstermez", () => {
    expect(centsToInput(125000)).toBe("1250");
  });
  it("kuruşu iki haneli yazar", () => {
    expect(centsToInput(125005)).toBe("1250,05");
    expect(centsToInput(125050)).toBe("1250,50");
  });
  it("parseTRYToCents ile gidiş dönüş tutarlıdır", () => {
    expect(parseTRYToCents(centsToInput(98765))).toBe(98765);
  });
});

describe("todayIso", () => {
  it("İstanbul gece yarısı sınırını uygular", () => {
    expect(todayIso(Date.parse("2026-11-30T21:30:00Z"))).toBe("2026-12-01");
    expect(todayIso(Date.parse("2026-11-30T20:30:00Z"))).toBe("2026-11-30");
  });
});
