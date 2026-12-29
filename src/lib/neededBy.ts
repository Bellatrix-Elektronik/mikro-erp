// İhtiyaç tarihi durumu (saf mantık; OrderMeta bileşeni ve testler kullanır).

import { todayIso } from "./money";
import type { OrderStatus } from "./supabase/database.types";

const DAY_MS = 86_400_000;
/** İhtiyaç tarihine bu kadar gün veya daha az kalmışsa uyarı rengiyle gösterilir. */
export const SOON_DAYS = 3;

export type NeededByTone = "overdue" | "soon" | "normal" | "closed";

export function neededByState(
  neededBy: string,
  status: OrderStatus,
  now?: number,
): { daysLeft: number; tone: NeededByTone; suffix: string } {
  const open = status !== "delivered" && status !== "rejected" && status !== "cancelled";
  const daysLeft = Math.round((Date.parse(neededBy) - Date.parse(todayIso(now))) / DAY_MS);
  const tone: NeededByTone = !open
    ? "closed"
    : daysLeft < 0
      ? "overdue"
      : daysLeft <= SOON_DAYS
        ? "soon"
        : "normal";
  const suffix = open && daysLeft < 0 ? ", gecikti" : open && daysLeft === 0 ? ", bugün" : "";
  return { daysLeft, tone, suffix };
}
