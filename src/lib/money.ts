// Para birimi yardımcıları. Tutarlar her yerde kuruş cinsinden tam sayıdır (CLAUDE.md §4.2);
// TL metni kuruşa çevrilirken kayan nokta (float) aritmetiği kullanılmaz.

const TRY_FORMAT = new Intl.NumberFormat("tr-TR", {
  style: "currency",
  currency: "TRY",
  minimumFractionDigits: 2,
});

const DATE_FORMAT = new Intl.DateTimeFormat("tr-TR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "Europe/Istanbul",
});

export function formatTRY(cents: number): string {
  return TRY_FORMAT.format(cents / 100);
}

export function formatDate(iso: string | null): string {
  return iso ? DATE_FORMAT.format(new Date(iso)) : "—";
}

const ISO_DAY_FORMAT = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" });

/** İstanbul saatine göre bugünün tarihi, YYYY-MM-DD (date input ve needed_by karşılaştırması için). */
export function todayIso(now: number = Date.now()): string {
  return ISO_DAY_FORMAT.format(new Date(now));
}

/**
 * "1.234,50", "1234,5", "1234.50" veya "1234" biçimindeki TL metnini kuruşa çevirir.
 * Geçersiz veya negatif girişte null döner.
 */
export function parseTRYToCents(input: string): number | null {
  let s = input.trim().replace(/\s|₺|TL/gi, "");
  if (!s) return null;

  if (s.includes(",")) {
    // Türkçe biçim: nokta binlik ayırıcı, virgül ondalık ayırıcı.
    s = s.replace(/\./g, "").replace(",", ".");
  } else if ((s.match(/\./g) ?? []).length > 1 || /\.\d{3}$/.test(s)) {
    // "1.234.567" veya "1.234" → binlik ayırıcı noktalar.
    s = s.replace(/\./g, "");
  }

  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!match) return null;

  const lira = Number(match[1]);
  const kurus = Number((match[2] ?? "0").padEnd(2, "0"));
  const cents = lira * 100 + kurus;
  return Number.isSafeInteger(cents) ? cents : null;
}

/** Kuruşu form alanında düzenlenebilir "1234,50" metnine çevirir. */
export function centsToInput(cents: number): string {
  const lira = Math.trunc(cents / 100);
  const kurus = Math.abs(cents % 100);
  return kurus === 0 ? String(lira) : `${lira},${String(kurus).padStart(2, "0")}`;
}
