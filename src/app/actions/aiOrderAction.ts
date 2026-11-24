"use server";

import { parseOrderWithGemini, type OrderCreateDto } from "@/lib/geminiOrderParser";

export interface AiOrderActionResult {
  success: boolean;
  order_id?: string;
  data?: OrderCreateDto;
  error?: string;
}

export async function createOrderFromNaturalLanguage(
  prompt: string,
  accessToken: string
): Promise<AiOrderActionResult> {
  try {
    if (!accessToken || typeof accessToken !== "string" || !accessToken.trim()) {
      return {
        success: false,
        error: "Oturum doğrulaması başarısız: Lütfen giriş yapınız.",
      };
    }

    if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
      return {
        success: false,
        error: "Lütfen sipariş etmek istediğiniz malzemeyi, adedi ve fiyatı belirten bir metin yazınız.",
      };
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseAnonKey) {
      return {
        success: false,
        error: "Supabase bağlantı değişkenleri (NEXT_PUBLIC_SUPABASE_URL / ANON_KEY) tanımlanmamış.",
      };
    }

    // 1. Gemini AI (gemini-2.5-flash) ile serbest metni şematik DTO formatına ayrıştır
    const orderDto = await parseOrderWithGemini(prompt);

    // 2. Oluşan DTO'yu doğrudan Supabase REST API'ye kullanıcının kendi JWT'si ile gönder
    // (PostgreSQL RLS 'orders_insert_policy' ve 'trg_orders_sanitize_insert' otomatik devreye girer)
    const response = await fetch(`${supabaseUrl}/rest/v1/orders?select=id`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${accessToken.trim()}`,
        Prefer: "return=representation",
      },
      body: JSON.stringify(orderDto),
      cache: "no-store",
    });

    const responseData = await response.json().catch(() => null);

    if (!response.ok) {
      const pgError = responseData?.message || responseData?.details || responseData?.error;

      if (response.status === 401) {
        return {
          success: false,
          error: "Yetkilendirme hatası: Oturum süreniz dolmuş veya token geçersiz.",
        };
      }

      if (response.status === 403 || responseData?.code === "42501") {
        return {
          success: false,
          error:
            "Yetki kısıtı (RLS): Finans rolü veya henüz Kaptan / Koordinatör onayı almamış üyeler sipariş oluşturamaz.",
        };
      }

      return {
        success: false,
        error: `Veritabanı Hatası: ${pgError || "Sipariş kaydedilemedi."}`,
      };
    }

    const createdRow = Array.isArray(responseData) ? responseData[0] : responseData;

    return {
      success: true,
      order_id: createdRow?.id,
      data: orderDto,
    };
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : "Beklenmeyen bir hata oluştu.";

    if (errorMessage.includes("GEMINI_API_KEY")) {
      return {
        success: false,
        error: "Sistem Yapılandırma Hatası: Sunucuda GEMINI_API_KEY tanımlanmamış.",
      };
    }

    return {
      success: false,
      error: errorMessage,
    };
  }
}
