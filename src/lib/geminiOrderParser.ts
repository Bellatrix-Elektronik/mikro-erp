import { GoogleGenAI, Type, type Schema } from "@google/genai";

export interface OrderCreateDto {
  item_name: string;
  item_url?: string | null;
  quantity: number;
  total_price_cents: number;
}

const orderSchema: Schema = {
  type: Type.OBJECT,
  description: "ERP malzeme siparişi yapılandırılmış DTO nesnesi",
  properties: {
    item_name: {
      type: Type.STRING,
      description: "Malzemenin tam ve teknik adı (Örn: STM32F407VGT6 Geliştirme Kartı)",
    },
    item_url: {
      type: Type.STRING,
      description: "Varsa ürünün tedarikçi web bağlantısı (https://...)",
      nullable: true,
    },
    quantity: {
      type: Type.INTEGER,
      description: "Sipariş edilecek parça adedi (0'dan büyük pozitif tam sayı)",
    },
    total_price_cents: {
      type: Type.INTEGER,
      description: "Toplam tutarın kuruş cinsinden tam sayı değeri (Birim Fiyat * Adet * 100)",
    },
  },
  required: ["item_name", "quantity", "total_price_cents"],
};

export async function parseOrderWithGemini(userPrompt: string): Promise<OrderCreateDto> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY ortam değişkeni tanımlanmamış.");
  }

  const trimmedPrompt = userPrompt.trim();
  if (!trimmedPrompt) {
    throw new Error("Sipariş metni boş olamaz.");
  }

  const ai = new GoogleGenAI({ apiKey });
  const modelName = process.env.GEMINI_MODEL || "gemini-2.5-flash";

  const response = await ai.models.generateContent({
    model: modelName,
    contents: `Aşağıdaki doğal dille yazılmış malzeme siparişi talebini ayrıştır ve şemaya uygun JSON çıktısı ver:\n\n"${trimmedPrompt}"`,
    config: {
      systemInstruction:
        "Sen bir ERP sipariş ayrıştırıcısısın. Kullanıcı sana birim fiyat ve adet verdiğinde, " +
        "total_price_cents değerini (Birim Fiyat * Adet * 100) formülüyle tam sayı (kuruş) olarak hesaplamak zorundasın. " +
        "Kullanıcı sadece toplam fiyat verdiyse onu 100 ile çarpıp kuruşa çevir. " +
        "Sadece ve sadece tanımlı JSON şemasına uygun JSON döndür.",
      responseMimeType: "application/json",
      responseSchema: orderSchema,
      temperature: 0.1,
    },
  });

  const responseText = response.text;
  if (!responseText) {
    throw new Error("Gemini AI modelinden boş yanıt döndü.");
  }

  let parsed: OrderCreateDto;
  try {
    parsed = JSON.parse(responseText);
  } catch {
    throw new Error("Gemini yanıtı geçerli bir JSON formatına dönüştürülemedi.");
  }

  if (
    !parsed.item_name ||
    typeof parsed.item_name !== "string" ||
    parsed.item_name.trim().length < 2
  ) {
    throw new Error("Malzeme adı geçerli bir teknik isim olarak ayrıştırılamadı (en az 2 karakter olmalı).");
  }

  if (!parsed.quantity || typeof parsed.quantity !== "number" || parsed.quantity <= 0) {
    throw new Error("Sipariş adedi anlaşılamadı veya 0'dan büyük bir sayı girilmedi.");
  }

  if (
    typeof parsed.total_price_cents !== "number" ||
    parsed.total_price_cents <= 0 ||
    !Number.isInteger(parsed.total_price_cents)
  ) {
    throw new Error("Fiyat bilgisi eksik veya anlaşılamadı. Lütfen ürünün birim veya toplam fiyatını belirtiniz.");
  }

  const validUrl =
    parsed.item_url && /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(parsed.item_url.trim())
      ? parsed.item_url.trim()
      : null;

  return {
    item_name: parsed.item_name.trim(),
    item_url: validUrl,
    quantity: Math.floor(parsed.quantity),
    total_price_cents: Math.floor(parsed.total_price_cents),
  };
}
