// Sponsor listesinin saf hesapları. Para tutarı burada tutulmaz.

import type { Tone } from "./roles";
import type { Sponsor, SponsorStatus } from "./supabase/database.types";

export const SPONSOR_STATUS_LABELS: Record<SponsorStatus, string> = {
  idea: "Fikir",
  contacted: "İletişime geçildi",
  negotiating: "Görüşülüyor",
  confirmed: "Onaylandı",
  declined: "Reddedildi",
};

export const SPONSOR_STATUS_TONES: Record<SponsorStatus, Tone> = {
  idea: "neutral",
  contacted: "info",
  negotiating: "warn",
  confirmed: "ok",
  declined: "bad",
};

/** Listedeki grup sırası. */
export const SPONSOR_STATUS_ORDER: readonly SponsorStatus[] = ["negotiating", "contacted", "idea", "confirmed", "declined"];

export const isClosed = (status: SponsorStatus) => status === "confirmed" || status === "declined";

/** Onaylı sponsorda eksik kalan işler. */
export function missingTasks(s: Pick<Sponsor, "status" | "thanked" | "logo_placed">): string[] {
  if (s.status !== "confirmed") return [];
  return [s.thanked ? null : "Teşekkür edilmedi", s.logo_placed ? null : "Logo konmadı"].filter((t) => t !== null);
}

/** Sıradaki adımın tarihi geçmiş mi; kapanmış kayıtta uyarı verilmez. */
export const isStepOverdue = (s: Pick<Sponsor, "status" | "next_on">, today: string) =>
  !isClosed(s.status) && s.next_on !== null && s.next_on < today;

/** Kişinin bugün veya daha önce yapması gereken adımlar, en eski tarih önce. */
export function dueSteps<T extends Pick<Sponsor, "status" | "next_on" | "owner_id">>(sponsors: T[], userId: string, today: string): T[] {
  return sponsors
    .filter((s) => s.owner_id === userId && !isClosed(s.status) && s.next_on !== null && s.next_on <= today)
    .sort((a, b) => a.next_on!.localeCompare(b.next_on!));
}

export function searchSponsors(sponsors: Sponsor[], query: string, names: Record<string, string>): Sponsor[] {
  const fold = (s: string) => s.toLocaleLowerCase("tr-TR");
  const needle = fold(query.trim());
  if (!needle) return sponsors;
  return sponsors.filter((s) =>
    fold([s.name, s.contact, s.next_step, s.promise, s.note, s.owner_id ? (names[s.owner_id] ?? "") : ""].join(" ")).includes(needle),
  );
}

/** Yalnızca dolu gruplar; grup içinde yakın tarih önce, tarihsizler sonda, sonra ada göre. */
export function groupSponsors(sponsors: Sponsor[]): { status: SponsorStatus; sponsors: Sponsor[] }[] {
  return SPONSOR_STATUS_ORDER.map((status) => ({
    status,
    sponsors: sponsors
      .filter((s) => s.status === status)
      .sort((a, b) => (a.next_on ?? "9999").localeCompare(b.next_on ?? "9999") || a.name.localeCompare(b.name, "tr")),
  })).filter((g) => g.sponsors.length > 0);
}
