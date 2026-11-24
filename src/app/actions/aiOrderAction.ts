"use server";

// Doğal dil sipariş ayrıştırma (CLAUDE.md §4.4: önce önizleme, sonra kayıt).
// Bu action veritabanına yazmaz; yalnızca düzenlenebilir bir taslak döner. Kullanıcı önizlemeyi
// onayladığında kayıt standart createOrder akışıyla (RLS + trigger) yapılır.

import { getCurrentProfile } from "@/lib/auth";
import { canCreateOrder } from "@/lib/roles";
import { MAX_PROMPT_LENGTH, geminiErrorKind, parseOrderDraft, type OrderDraft } from "@/lib/geminiOrderParser";

export interface ParseOrderResult {
  ok: boolean;
  draft?: OrderDraft;
  error?: string;
}

export async function parseOrderText(text: string): Promise<ParseOrderResult> {
  // Oturum @supabase/ssr çerezlerinden okunur; yetkisiz kullanıcılar model çağrısına ulaşamaz.
  const profile = await getCurrentProfile();
  if (!profile) return { ok: false, error: "Oturumunuz sona ermiş. Lütfen yeniden giriş yapın." };
  if (!profile.is_approved || !canCreateOrder(profile.role)) {
    return { ok: false, error: "Sipariş talebi oluşturma yetkiniz yok." };
  }

  const trimmed = typeof text === "string" ? text.trim() : "";
  if (trimmed.length < 3) {
    return { ok: false, error: "Talep etmek istediğiniz ürünü, adedi ve varsa fiyatı yazın." };
  }
  if (trimmed.length > MAX_PROMPT_LENGTH) {
    return { ok: false, error: `Metin en fazla ${MAX_PROMPT_LENGTH} karakter olabilir.` };
  }

  try {
    return { ok: true, draft: await parseOrderDraft(trimmed) };
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (message.includes("GEMINI_API_KEY")) {
      return { ok: false, error: "Metinden talep özelliği sunucuda yapılandırılmamış." };
    }
    console.error("parseOrderText:", err);
    switch (geminiErrorKind(err)) {
      case "rate_limited":
        return { ok: false, error: "Kısa sürede çok fazla istek gönderildi. Bir dakika sonra tekrar deneyin veya formu elle doldurun." };
      case "overloaded":
        return { ok: false, error: "Ayrıştırma servisi şu anda yoğun. Biraz sonra tekrar deneyin veya formu elle doldurun." };
      case "model_unavailable":
        return { ok: false, error: "Yapılandırılan model kullanılamıyor (GEMINI_MODEL ayarını kontrol edin)." };
    }
    return { ok: false, error: "Metin ayrıştırılamadı. Tekrar deneyin veya formu elle doldurun." };
  }
}
