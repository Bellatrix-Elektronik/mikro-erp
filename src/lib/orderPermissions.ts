// Bir kullanıcının bir siparişte ne yapabileceği (saf mantık). Düğmeleri göstermek içindir;
// asıl denetim schema.sql'deki trg_orders_state_machine ve belge fonksiyonlarındadır, kurallar birebir aynı olmalıdır.

import { isFinanceRole } from "./roles";
import type { Order, TeamType, UserProfile, UserRole } from "./supabase/database.types";

export interface Viewer {
  id: string;
  role: UserRole;
  team: TeamType | null;
}

export const toViewer = (p: UserProfile): Viewer => ({ id: p.id, role: p.role, team: p.team });

export type PermissionOrder = Pick<Order, "status" | "requested_by" | "team" | "assigned_to" | "doc_stage">;

export function orderPermissions(o: PermissionOrder, v: Viewer) {
  const owner = o.requested_by === v.id;
  const captain = v.role === "executive" && v.team === o.team;
  const financeCaptain = v.role === "finance_captain";
  const handler = financeCaptain || (isFinanceRole(v.role) && o.assigned_to === v.id);
  const open = o.status === "pending" || o.status === "revision";
  const inFinance = o.status === "approved" || o.status === "ordered" || o.status === "delivered";
  const purchased = o.status === "ordered" || o.status === "delivered";

  return {
    /** Kalemleri düzenle; 'revision' durumunda kaydetmek talebi yeniden kaptana gönderir */
    edit: owner && open,
    cancel: owner && open,
    /** Kaptan: finansa ilet (asıl sipariş) */
    approve: captain && o.status === "pending",
    /** Kaptan: düzeltme için geri gönder (kendi talebinde anlamsız) */
    requestRevision: captain && !owner && o.status === "pending",
    reject: !owner && ((captain && (o.status === "pending" || o.status === "approved")) || (financeCaptain && o.status === "approved")),
    assign: financeCaptain && inFinance && o.doc_stage !== "receipt_uploaded",
    /** Satın alındı olarak işaretle, gerçek tutarı gir */
    purchase: handler && o.status === "approved",
    deliver: o.status === "ordered" && (owner || captain || handler),
    markInvoiceReceived: handler && purchased && o.doc_stage === "none",
    uploadInvoice: handler && purchased && o.doc_stage !== "none",
    uploadReceipt: handler && purchased && (o.doc_stage === "invoice_uploaded" || o.doc_stage === "receipt_uploaded"),
    /** Belge dosyasını açabilir; diğerleri yalnızca hangi belgenin olduğunu görür */
    openDocuments: handler || captain,
  };
}
export type OrderPermissions = ReturnType<typeof orderPermissions>;
