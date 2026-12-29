import type { DocStage, OrderPriority, OrderStatus, TeamType, UserRole } from "./supabase/database.types";

/** Anlamsal renk tonu; ToneBadge, Notice ve Stat kullanır. Renk hiçbir zaman tek başına anlam taşımaz. */
export type Tone = "neutral" | "info" | "ok" | "warn" | "bad";

// 'executive' ve 'finance_captain' yalnızca veritabanı değerleridir; arayüzde her zaman bu etiketler gösterilir (CLAUDE.md §2).
export const ROLE_LABELS: Record<UserRole, string> = {
  executive: "Kaptan",
  finance_captain: "Finans Kaptanı",
  finance: "Finans",
  engineer: "Üye",
};

// Ekip adları 27 Aralık 2026'da değişti; veritabanı değerleri eski adlarla kaldı (electronics = RC, mechanics = Human Powered).
export const TEAM_LABELS: Record<TeamType, string> = { electronics: "RC", mechanics: "Human Powered", rocket: "Roket" };
export const TEAMS = Object.keys(TEAM_LABELS) as readonly TeamType[];

/** "RC Kaptanı", "Roket Üyesi", "Finans Kaptanı" */
export function roleTitle(role: UserRole, team: TeamType | null): string {
  if (!team || !roleNeedsTeam(role)) return ROLE_LABELS[role];
  return `${TEAM_LABELS[team]} ${role === "executive" ? "Kaptanı" : "Üyesi"}`;
}

/** Grafiklerde ekip rengi; renk ekibi izler, sıralamayı değil. */
export const TEAM_COLORS: Record<TeamType, string> = { electronics: "var(--team-electronics)", mechanics: "var(--team-mechanics)", rocket: "var(--team-rocket)" };

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "Kaptan onayında",
  revision: "Düzeltme bekliyor",
  approved: "Finansta",
  ordered: "Satın alındı",
  delivered: "Teslim alındı",
  rejected: "Reddedildi",
  cancelled: "İptal edildi",
};

export const ORDER_STATUS_TONES: Record<OrderStatus, Tone> = {
  pending: "warn",
  revision: "warn",
  approved: "info",
  ordered: "info",
  delivered: "ok",
  rejected: "bad",
  cancelled: "neutral",
};

export const ORDER_PRIORITY_LABELS: Record<OrderPriority, string> = { normal: "Normal", high: "Yüksek", urgent: "Acil" };

/** Kuyruk sıralamasında önce acil, sonra yüksek öncelikli talepler gelir. */
export const PRIORITY_RANK: Record<OrderPriority, number> = { urgent: 0, high: 1, normal: 2 };

/** Belge sürecinin sabit sırası. */
export const DOC_STAGES: readonly DocStage[] = ["none", "invoice_received", "invoice_uploaded", "receipt_uploaded"];
export const DOC_STAGE_LABELS: Record<DocStage, string> = {
  none: "Fatura bekleniyor",
  invoice_received: "Fatura alındı",
  invoice_uploaded: "Fatura yüklendi",
  receipt_uploaded: "Dekont yüklendi",
};
/** Sıradaki eksik; belge süreci tamamsa null. */
export const DOC_STAGE_MISSING: Record<DocStage, string | null> = {
  none: "Fatura ve dekont eksik",
  invoice_received: "Fatura dosyası ve dekont eksik",
  invoice_uploaded: "Dekont eksik",
  receipt_uploaded: null,
};

/** Ekibi atanmamış kaptan sipariş açamaz. */
export function canCreateOrder(role: UserRole, team: TeamType | null) {
  return (role === "engineer" || role === "executive") && team !== null;
}
export function isFinanceRole(role: UserRole) {
  return role === "finance" || role === "finance_captain";
}
export function canManageCatalog(role: UserRole) {
  return role !== "engineer";
}
export function canManageMembers(role: UserRole) {
  return role === "executive";
}
/** Bütçe modülünün tamamı yalnızca finans kaptanına açıktır. */
export function canSeeBudget(role: UserRole) {
  return role === "finance_captain";
}
export function roleNeedsTeam(role: UserRole) {
  return role === "engineer" || role === "executive";
}
/** Sponsor listesi: kaptanlar ve finans kaptanı. */
export function canManageSponsors(role: UserRole) {
  return role === "executive" || role === "finance_captain";
}
/** Ödünç ekipman listesini düzenleme (ödünç almayı her üye yapar). */
export function canManageEquipment(role: UserRole) {
  return role === "executive";
}
/** Yetkisi geniş roller ikinci adımı (telefon kodu) kurmak zorundadır. */
export function mfaRequired(role: UserRole) {
  return role !== "engineer";
}
