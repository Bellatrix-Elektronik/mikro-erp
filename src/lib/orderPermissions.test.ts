import { describe, it, expect } from "vitest";
import { orderPermissions, type PermissionOrder, type Viewer } from "./orderPermissions";

const order = (over: Partial<PermissionOrder> = {}): PermissionOrder => ({
  status: "pending",
  requested_by: "member",
  team: "electronics",
  assigned_to: null,
  doc_stage: "none",
  ...over,
});
const member: Viewer = { id: "member", role: "engineer", team: "electronics" };
const captain: Viewer = { id: "captain", role: "executive", team: "electronics" };
const otherCaptain: Viewer = { id: "c2", role: "executive", team: "mechanics" };
const finCaptain: Viewer = { id: "fc", role: "finance_captain", team: null };
const finance: Viewer = { id: "fin", role: "finance", team: null };

const allowed = (o: PermissionOrder, v: Viewer) =>
  Object.entries(orderPermissions(o, v))
    .filter(([, yes]) => yes)
    .map(([k]) => k)
    .sort();

describe("orderPermissions", () => {
  it("üye yalnızca açık talebini düzenler ve iptal eder", () => {
    expect(allowed(order(), member)).toEqual(["cancel", "edit"]);
    expect(allowed(order({ status: "revision" }), member)).toEqual(["cancel", "edit"]);
    expect(allowed(order({ status: "approved" }), member)).toEqual([]);
    expect(allowed(order({ status: "ordered" }), member)).toEqual(["deliver"]);
  });
  it("yalnızca ekibin kaptanı iletir, düzeltmeye gönderir, reddeder", () => {
    expect(allowed(order(), captain)).toEqual(["approve", "openDocuments", "reject", "requestRevision"]);
    expect(allowed(order(), otherCaptain)).toEqual([]);
  });
  it("kaptan kendi talebini iletebilir ama reddedemez", () => {
    expect(allowed(order({ requested_by: "captain" }), captain)).toEqual(["approve", "cancel", "edit", "openDocuments"]);
  });
  it("finans kaptanı atar, satın alır, iletilmiş siparişi reddeder", () => {
    expect(allowed(order({ status: "approved" }), finCaptain)).toEqual(["assign", "openDocuments", "purchase", "reject"]);
    expect(allowed(order(), finCaptain)).not.toContain("approve");
  });
  it("finans üyesi yalnızca atanan işte çalışır", () => {
    expect(allowed(order({ status: "approved" }), finance)).toEqual([]);
    expect(allowed(order({ status: "approved", assigned_to: "fin" }), finance)).toEqual(["openDocuments", "purchase"]);
  });
  it("belge adımları sırayla açılır", () => {
    const at = (doc_stage: PermissionOrder["doc_stage"]) =>
      orderPermissions(order({ status: "ordered", assigned_to: "fin", doc_stage }), finance);
    expect(at("none")).toMatchObject({ markInvoiceReceived: true, uploadInvoice: false, uploadReceipt: false });
    expect(at("invoice_received")).toMatchObject({ markInvoiceReceived: false, uploadInvoice: true, uploadReceipt: false });
    expect(at("invoice_uploaded")).toMatchObject({ uploadReceipt: true });
  });
});
