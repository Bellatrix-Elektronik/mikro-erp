import { describe, it, expect } from "vitest";
import { REJECTED_WINDOW_DAYS, buildInbox, inboxActionCount, waitingLabel, type InboxRow } from "./inbox";
import type { Viewer } from "./orderPermissions";

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-20T12:00:00Z");
const iso = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();

let seq = 0;
function order(over: Partial<InboxRow> = {}): InboxRow {
  seq += 1;
  return {
    id: `o${seq}`,
    status: "pending",
    doc_stage: "none",
    team: "electronics",
    requested_by: "member",
    assigned_to: null,
    priority: "normal",
    created_at: iso(5),
    updated_at: iso(1),
    finance_approved_at: null,
    ordered_at: null,
    rejected_at: null,
    ...over,
  };
}

const member: Viewer = { id: "member", role: "engineer", team: "electronics" };
const captain: Viewer = { id: "captain", role: "executive", team: "electronics" };
const finCaptain: Viewer = { id: "fc", role: "finance_captain", team: null };
const finance: Viewer = { id: "fin", role: "finance", team: null };

const summary = (orders: InboxRow[], v: Viewer) =>
  Object.fromEntries(buildInbox(orders, v, NOW).map((q) => [q.id, q.orders.map((o) => o.id)]));

describe("buildInbox", () => {
  it("üye: düzeltme ve teslim işlem ister, onay bekleyen ve yeni reddedilen bilgidir", () => {
    const orders = [
      order({ id: "rev", status: "revision" }),
      order({ id: "way", status: "ordered" }),
      order({ id: "wait" }),
      order({ id: "rej", status: "rejected", rejected_at: iso(2) }),
      order({ id: "oldrej", status: "rejected", rejected_at: iso(REJECTED_WINDOW_DAYS + 1) }),
      order({ id: "other", requested_by: "x", status: "ordered" }),
      order({ id: "cancel", status: "cancelled" }),
    ];
    expect(summary(orders, member)).toEqual({ revision: ["rev"], receive: ["way"], myPending: ["wait"], myRejected: ["rej"] });
    expect(inboxActionCount(orders, member, NOW)).toBe(2);
  });

  it("kaptan: ekip onayları ve kendi teslimi; finanstakiler bilgi, başka ekip yok", () => {
    const orders = [
      order({ id: "p" }),
      order({ id: "mine", requested_by: "captain", status: "ordered" }),
      order({ id: "a", status: "approved" }),
      order({ id: "nodoc", status: "delivered", doc_stage: "invoice_uploaded" }),
      order({ id: "done", status: "delivered", doc_stage: "receipt_uploaded" }),
      order({ id: "mech", team: "mechanics" }),
    ];
    const s = summary(orders, captain);
    expect(s.approve).toEqual(["p"]);
    expect(s.receive).toEqual(["mine"]);
    expect([...(s.teamInFinance ?? [])].sort()).toEqual(["a", "nodoc"]);
    expect(inboxActionCount(orders, captain, NOW)).toBe(2);
  });

  it("finans kaptanı: atanmamış, kendi satın alması, eksik belge; başkalarınınki bilgi", () => {
    const orders = [
      order({ id: "free", status: "approved" }),
      order({ id: "mine", status: "approved", assigned_to: "fc" }),
      order({ id: "docFree", status: "ordered" }),
      order({ id: "docMine", status: "delivered", assigned_to: "fc", doc_stage: "invoice_received" }),
      order({ id: "theirs", status: "ordered", assigned_to: "fin" }),
      order({ id: "done", status: "delivered", assigned_to: "fc", doc_stage: "receipt_uploaded" }),
    ];
    const s = summary(orders, finCaptain);
    expect(s.unassigned).toEqual(["free"]);
    expect(s.purchase).toEqual(["mine"]);
    expect([...(s.documents ?? [])].sort()).toEqual(["docFree", "docMine"]);
    expect(s.othersWork).toEqual(["theirs"]);
    expect(inboxActionCount(orders, finCaptain, NOW)).toBe(4);
  });

  it("finans: yalnızca kendisine atananlar", () => {
    const orders = [
      order({ id: "a", status: "approved", assigned_to: "fin" }),
      order({ id: "d", status: "ordered", assigned_to: "fin" }),
      order({ id: "x", status: "approved", assigned_to: "fc" }),
    ];
    expect(summary(orders, finance)).toEqual({ purchase: ["a"], documents: ["d"] });
  });

  it("önce öncelik, sonra en uzun bekleyen; boş kuyruk dönmez", () => {
    const orders = [
      order({ id: "n-new", created_at: iso(1) }),
      order({ id: "n-old", created_at: iso(9) }),
      order({ id: "u", priority: "urgent", created_at: iso(1) }),
      order({ id: "h", priority: "high", created_at: iso(2) }),
    ];
    expect(summary(orders, captain)).toEqual({ approve: ["u", "h", "n-old", "n-new"] });
    expect(buildInbox([], captain, NOW)).toEqual([]);
  });
});

describe("waitingLabel", () => {
  it("bugün ve gün sayısı", () => {
    expect(waitingLabel(iso(0), NOW)).toBe("bugün");
    expect(waitingLabel(new Date(NOW + 1000).toISOString(), NOW)).toBe("bugün");
    expect(waitingLabel(iso(12), NOW)).toBe("12 gündür");
  });
});
