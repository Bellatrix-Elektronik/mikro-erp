// Parola kuralının tek kaynağı: kayıt, sıfırlama ve değiştirmede kullanılır. Girişte UYGULANMAZ.

export const PASSWORD_MIN_LENGTH = 12;
/** bcrypt ilk 72 bayttan sonrasını yok sayar. */
export const PASSWORD_MAX_BYTES = 72;
export const PASSWORD_HINT = `en az ${PASSWORD_MIN_LENGTH} karakter`;

const fold = (value: string) => value.replace(/İ/g, "i").toLowerCase();

/** Parola uygunsa null, değilse kullanıcıya gösterilecek gerekçe. */
export function passwordError(password: string, email: string): string | null {
  if ([...password].length < PASSWORD_MIN_LENGTH) return `Parola en az ${PASSWORD_MIN_LENGTH} karakter olmalıdır.`;
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) {
    return "Parola çok uzun (en çok 72 bayt; Türkçe harfler 2 bayt sayılır).";
  }
  const folded = fold(password);
  const localPart = fold(email.split("@")[0] ?? "");
  if (localPart.length >= 4 && folded.includes(localPart)) return "Parola e-posta adresinizi içeremez.";
  if (folded.includes("bellatrix")) return "Parola \"bellatrix\" sözcüğünü içeremez.";
  return null;
}

// Turnstile isteğe bağlıdır: site anahtarı tanımlı değilse jeton istenmez ve gönderilmez.
export const CAPTCHA_FIELD = "captcha_token";
export const CAPTCHA_MESSAGE = "Doğrulama kutusunun tamamlanmasını bekleyip tekrar deneyiniz.";

export function readCaptcha(formData: FormData): { ok: boolean; token: string | undefined } {
  if (!process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) return { ok: true, token: undefined };
  const value = formData.get(CAPTCHA_FIELD);
  return typeof value === "string" && value ? { ok: true, token: value } : { ok: false, token: undefined };
}
