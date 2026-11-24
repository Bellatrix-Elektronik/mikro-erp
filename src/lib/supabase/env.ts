// Supabase genel (anon) bağlantı bilgileri. SUPABASE_SERVICE_ROLE_KEY bilinçli olarak burada YOKTUR (CLAUDE.md §4.3).
// NEXT_PUBLIC_* değişkenleri derleme sırasında satır içine gömülür; bu yüzden process.env erişimi açık yazılmalıdır.

export function getSupabaseEnv(): { url: string; anonKey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL ve NEXT_PUBLIC_SUPABASE_ANON_KEY tanımlanmalıdır (.env.example dosyasına bakınız)."
    );
  }

  return { url, anonKey };
}
