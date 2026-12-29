import { describe, expect, it } from "vitest";
import { passwordError } from "./password";

const EMAIL = "ayse.yilmaz@example.com";

describe("passwordError", () => {
  it("12 karakterin altını reddeder", () => {
    expect(passwordError("a".repeat(11), EMAIL)).not.toBeNull();
    expect(passwordError("kirmizi-araba", EMAIL)).toBeNull();
    expect(passwordError("a".repeat(12), EMAIL)).toBeNull();
  });

  it("72 baytı karakter değil bayt olarak sayar", () => {
    expect(passwordError("a".repeat(72), EMAIL)).toBeNull();
    expect(passwordError("a".repeat(73), EMAIL)).not.toBeNull();
    expect(passwordError("ş".repeat(36), EMAIL)).toBeNull();
    expect(passwordError("ş".repeat(37), EMAIL)).not.toBeNull();
  });

  it("e-postanın @ öncesini büyük/küçük harf ayırmadan reddeder", () => {
    expect(passwordError("xx-AYSE.YILMAZ-99", EMAIL)).not.toBeNull();
  });

  it("4 karakterden kısa e-posta adını dikkate almaz", () => {
    expect(passwordError("abc-uzun-parola", "abc@example.com")).toBeNull();
    expect(passwordError("abcd-uzun-parola", "abcd@example.com")).not.toBeNull();
  });

  it("bellatrix sözcüğünü reddeder", () => {
    expect(passwordError("BellaTrix-2026!", EMAIL)).not.toBeNull();
    expect(passwordError("BELLATRİX-2026!", EMAIL)).not.toBeNull();
  });
});
