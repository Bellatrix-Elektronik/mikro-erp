"use server";

// Serbest metinden kalem listesi (CLAUDE.md §3: önce düzenlenebilir önizleme, sonra kayıt).
// Veritabanına yazmaz; kayıt yalnızca kullanıcı formu gönderdiğinde save_order ile yapılır.

import { getCurrentProfile } from "@/lib/auth";
import { canCreateOrder } from "@/lib/roles";
import { MAX_PROMPT_LENGTH, geminiErrorKind, parseOrderItems } from "@/lib/geminiOrderParser";
import type { ParsedItem } from "@/lib/orderListParser";

export interface ParseOrderListResult {
  ok: boolean;
  items?: ParsedItem[];
  error?: string;
}

export async function parseOrderList(text: string): Promise<ParseOrderListResult> {
  // Yetkisiz kullanıcılar model çağrısına ulaşamaz.
  const profile = await getCurrentProfile();
  if (!profile) return { ok: false, error: "Oturumunuz sona ermiş. Lütfen yeniden giriş yapın." };
  if (!profile.is_approved || !canCreateOrder(profile.role, profile.team)) {
    return { ok: false, error: "Sipariş talebi oluşturma yetkiniz yok." };
  }

  const trimmed = typeof text === "string" ? text.trim() : "";
  if (trimmed.length < 3) return { ok: false, error: "Listeyi yapıştırın veya bir dosya seçin." };
  if (trimmed.length > MAX_PROMPT_LENGTH) {
    return { ok: false, error: "Metin en fazla 20.000 karakter olabilir. Listeyi parçalara bölün." };
  }

  try {
    const items = await parseOrderItems(trimmed);
    if (items.length === 0) return { ok: false, error: "Metinde ürün bulunamadı. Ürünleri daha açık yazın." };
    return { ok: true, items };
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (message.includes("GEMINI_API_KEY")) {
      return {
        ok: false,
        error: "Serbest metin çözümleme sunucuda açık değil. Sütunlu bir liste yapıştırın (kod, ad, bağlantı, adet) veya kalemleri elle girin.",
      };
    }
    console.error("parseOrderList:", err);
    switch (geminiErrorKind(err)) {
      case "rate_limited":
        return { ok: false, error: "Kısa sürede çok fazla istek gönderildi. Bir dakika sonra tekrar deneyin." };
      case "overloaded":
      case "timeout":
        return { ok: false, error: "Çözümleme servisi şu anda yoğun. Biraz sonra tekrar deneyin." };
      case "model_unavailable":
        return { ok: false, error: "Yapılandırılan model kullanılamıyor (GEMINI_MODEL ayarını kontrol edin)." };
      case "bad_key":
        return { ok: false, error: "Çözümleme servisi anahtarı kabul etmedi (GEMINI_API_KEY ayarını kontrol edin)." };
    }
    return { ok: false, error: "Metin çözümlenemedi. Tekrar deneyin veya kalemleri elle girin." };
  }
}
