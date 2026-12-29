import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    // Az önce açılmış sayfaya dönüşte sunucuya gitmeden önbellekten gösterir. Kullanıcının kendi işlemleri
    // revalidatePath ile önbelleği hemen temizler; başkasının değişikliği en geç 30 saniyede görünür.
    staleTimes: { dynamic: 30 },
  },
  // Süreç PDF'i yazı tiplerini çalışma anında diskten okur; bağımsız derlemeye dahil edilmelidir.
  outputFileTracingIncludes: { "/orders/[id]/process-pdf": ["./src/assets/fonts/*.ttf"] },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
