import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import { qrMatrix, qrSvg, reedSolomon } from "./qr";

const draw = (m: boolean[][], x0: number, y0: number, n: number) =>
  Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => (m[y0 + y]![x0 + x] ? "1" : "0")).join(""));

describe("qr", () => {
  it("sürümü uzunluğa göre seçer", () => {
    expect(qrMatrix("a").length).toBe(21);
    expect(qrMatrix("x".repeat(14)).length).toBe(21);
    expect(qrMatrix("x".repeat(15)).length).toBe(25);
    expect(qrMatrix("x".repeat(213)).length).toBe(57);
    expect(() => qrMatrix("x".repeat(214))).toThrow();
  });

  it("bulucu desenler, zamanlama ve sabit koyu modül yerindedir", () => {
    const m = qrMatrix("https://example.com/stock/3f2b8c1e-9a4d-4e7f-b1c2-0123456789ab");
    const size = m.length;
    const finder = ["1111111", "1000001", "1011101", "1011101", "1011101", "1000001", "1111111"];
    expect(draw(m, 0, 0, 7)).toEqual(finder);
    expect(draw(m, size - 7, 0, 7)).toEqual(finder);
    expect(draw(m, 0, size - 7, 7)).toEqual(finder);
    for (let i = 8; i < size - 8; i++) expect([m[6]![i], m[i]![6]]).toEqual([i % 2 === 0, i % 2 === 0]);
    expect(m[size - 8]![8]).toBe(true);
  });

  it("biçim bilgisi M düzeyini iki kopyada aynı taşır", () => {
    const m = qrMatrix("deneme");
    const size = m.length;
    const first = [0, 1, 2, 3, 4, 5, 7, 8].map((y) => m[y]![8]).concat([7, 5, 4, 3, 2, 1, 0].map((x) => m[8]![x]));
    const second = Array.from({ length: 8 }, (_, i) => m[8]![size - 1 - i]).concat(Array.from({ length: 7 }, (_, i) => m[size - 7 + i]![8]));
    expect(second).toEqual(first);
    const bits = first.reduce((n, v, i) => n | (Number(v) << i), 0) ^ 0x5412;
    expect(bits >> 13).toBe(0);
  });

  it("Reed-Solomon bilinen örnek (1-M, HELLO WORLD)", () => {
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
    expect(reedSolomon(data, 10)).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  });

  it("doğrulanmış çıktı değişmez", () => {
    // Bu özetin matrisi bağımsız bir okuyucuyla okutulup referans kütüphaneyle karşılaştırıldı.
    const hash = createHash("sha256").update(qrSvg("https://example.com/stock/1")).digest("hex").slice(0, 16);
    expect(hash).toBe("f14bbe10a9f9bcad");
  });
});
