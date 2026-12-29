import { describe, expect, it } from "vitest";
import { MAX_DOCUMENT_BYTES, isDocumentPath, isUuid, newDocumentPath, resolveMime, validateDocument } from "./orderDocuments";

const order = "df0e96b9-0b70-4eb1-9700-96c8830a1c64";

describe("belge kuralları", () => {
  it("tür ve boyutu denetler", () => {
    expect(validateDocument("application/pdf", 1)).toBeNull();
    expect(validateDocument("image/webp", MAX_DOCUMENT_BYTES)).toBeNull();
    expect(validateDocument("text/html", 10)).toContain("PDF");
    expect(validateDocument("toString", 10)).toContain("PDF");
    expect(validateDocument("image/png", 0)).toContain("boş");
    expect(validateDocument("image/png", MAX_DOCUMENT_BYTES + 1)).toContain("10 MB");
  });
  it("türü gerekirse uzantıdan bulur", () => {
    expect(resolveMime({ type: "", name: "Fatura.JPEG" })).toBe("image/jpeg");
    expect(resolveMime({ type: "", name: "x.exe" })).toBe("");
    expect(resolveMime({ type: "image/png", name: "a.pdf" })).toBe("image/png");
  });
  it("yolu siparişe ve türe bağlar", () => {
    const path = newDocumentPath(order, "application/pdf");
    expect(isDocumentPath(order, "application/pdf", path)).toBe(true);
    expect(isDocumentPath(order, "image/png", path)).toBe(false);
    expect(isDocumentPath(order, "application/pdf", `${order}/../x.pdf`)).toBe(false);
    expect(isDocumentPath("11111111-1111-1111-1111-111111111111", "application/pdf", path)).toBe(false);
    expect(isUuid("abc")).toBe(false);
  });
});
