import type { OrderPriority, OrderStatus, TeamType, UserRole } from "./supabase/database.types";

// KRİTİK TERMİNOLOJİ (CLAUDE.md §2): 'executive' arayüzde her zaman "Kaptan / Koordinatör" olarak gösterilir.
export const ROLE_LABELS: Record<UserRole, string> = {
  executive: "Kaptan / Koordinatör",
  finance: "Finans",
  engineer: "Mühendis",
};

/** Grafiklerde departman rengi; renk departmanı izler, sıralamayı değil. */
export const TEAM_COLORS: Record<TeamType, string> = {
  electronics: "#338ced", // mavi
  mechanics: "#e24d8b", // nebula pembesi
};

export const TEAM_LABELS: Record<TeamType, string> = {
  electronics: "Elektronik",
  mechanics: "Mekanik",
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "Beklemede",
  approved: "Onaylandı",
  ordered: "Satın Alındı",
  delivered: "Teslim Edildi",
  rejected: "Reddedildi",
};

export const ORDER_PRIORITY_LABELS: Record<OrderPriority, string> = {
  normal: "Normal",
  high: "Yüksek",
  urgent: "Acil",
};

/** Kuyruk sıralamasında önce acil, sonra yüksek öncelikli talepler gelir. */
export const PRIORITY_RANK: Record<OrderPriority, number> = { urgent: 0, high: 1, normal: 2 };

export function canCreateOrder(role: UserRole) {
  return role === "engineer" || role === "executive";
}

export function canApproveOrders(role: UserRole) {
  return role === "finance" || role === "executive";
}

/** Standart parça kütüphanesine ekleme/güncelleme yalnızca Kaptan / Koordinatör ve Finans'a aittir (İş Kuralı 6). */
export function canManageCatalog(role: UserRole) {
  return role === "finance" || role === "executive";
}

export function canManageMembers(role: UserRole) {
  return role === "executive";
}
