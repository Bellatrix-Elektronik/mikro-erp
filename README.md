ITÜ Bellatrix takım içi web arayüzü altyapısı.

# Mikro-ERP

Mikro-ERP, takımın malzeme siparişlerini, parça kataloğunu ve sezon bütçesini tek yerden yönettiği web uygulamasıdır. Bir parçaya ihtiyaç duyan üye talebini buradan açar; talep onaylanır, satın alınır ve teslim alınır. Kimin neyi, ne zaman ve kaç liraya istediği kayıt altında kalır.

## Neler yapılabiliyor?

| Sayfa | Ne işe yarar? |
| :--- | :--- |
| **Beni Bekleyenler** | Girişten sonra açılan sayfa. Rolünüze göre sizden işlem bekleyen siparişleri listeler. |
| **Siparişler** | Yeni talep açma, onaylama, satın alma, teslim alma ve reddetme. Her siparişin geçmişi ve yorumları vardır. |
| **Parça Kataloğu** | Onaylı standart parçalar. Katalogdan doğrudan sipariş açılabilir, parçanın fiyat geçmişi görülebilir. |
| **Bütçe ve Raporlama** | Harcama özeti ve grafikler, yazdırma/PDF ve Excel çıktısı. |
| **Üye Onayları** | Yeni üye başvurularının değerlendirildiği sayfa. Yalnızca Kaptan görür. |

Ayrıca sipariş, serbest metinle de yazılabilir: yapay zeka (Gemini) metni sipariş formuna çevirir, siz kontrol edip onaylamadan kayıt oluşmaz.

## Bir sipariş nasıl ilerler?

```mermaid
flowchart LR
    A[Talep açıldı] --> B[Onaylandı]
    B --> C[Satın alındı]
    C --> D[Teslim alındı]
    A --> E[Reddedildi]
```

1. **Talep:** Mühendis veya Kaptan siparişi açar. Onaylanana kadar talep düzenlenebilir ya da iptal edilebilir.
2. **Onay:** Finans veya Kaptan talebi onaylar ya da gerekçe yazarak reddeder.
3. **Satın alma:** Finans veya Kaptan siparişi verir, gerekirse tutarı gerçek fatura tutarına göre günceller.
4. **Teslim:** Parça gelince siparişi açan kişi, Finans veya Kaptan teslim alındı olarak işaretler.

Sezon bütçesi varsayılan olarak 1.000.000 TL'dir. Bu sınırı aşacak bir siparişin onayını veritabanı engeller.

## Roller

| Rol | Yetkileri |
| :--- | :--- |
| **Kaptan / Koordinatör** | Tüm siparişleri görür, sipariş açar ve onaylar, kataloğu ve bütçe limitini yönetir, yeni üyeleri onaylar. |
| **Finans** | Tüm siparişleri görür, onaylar ve satın alır, kataloğu ve bütçe limitini yönetir. Sipariş açamaz. |
| **Mühendis** | Yalnızca kendi departmanının (Elektronik veya Mekanik) siparişlerini ve parçalarını görür, sipariş açar, kendi siparişini teslim alır. |

Yeni kayıt olan kişi, Kaptan onaylayana kadar bekleme ekranında kalır ve hiçbir veriyi göremez.

## Kullanılan teknolojiler

- **Arayüz ve sunucu:** Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn/ui
- **Veritabanı ve giriş sistemi:** Supabase (PostgreSQL). Yetki ve bütçe kuralları veritabanında, satır düzeyinde güvenlik (RLS) ve trigger'larla uygulanır.
- **Yapay zeka:** Google Gemini
- **Testler:** Vitest

## Bilgisayarında çalıştırma

Gerekenler: [Node.js](https://nodejs.org) 20.9 veya üzeri, bir [Supabase](https://supabase.com) projesi ve yapay zekayla sipariş özelliği için bir Gemini API anahtarı.

**1. Projeyi indir ve paketleri kur**

```bash
git clone https://github.com/Bellatrix-Elektronik/mikro-erp.git
cd mikro-erp
npm install
```

**2. Ortam değişkenlerini ayarla**

`.env.example` dosyasını `.env.local` adıyla kopyala ve şu değerleri doldur:

| Değişken | Açıklama |
| :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase projesinin adresi |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase'in herkese açık (anon) anahtarı |
| `GEMINI_API_KEY` | Gemini anahtarı, yalnızca yapay zekayla sipariş için gerekir |
| `GEMINI_MODEL` | İsteğe bağlı, varsayılanı `gemini-3.6-flash` |

`.env.local` gizli anahtarlar içerir, GitHub'a yüklenmemelidir.

**3. Veritabanını hazırla** (yalnızca yeni bir Supabase projesi kuruyorsan)

`schema.sql` dosyasının içeriğini Supabase panelindeki SQL Editor'da çalıştır. Uygulamadan kayıt olduktan sonra ilk Kaptan'ı yine SQL Editor'dan ata:

```sql
UPDATE public.users
SET role = 'executive', team = NULL, is_approved = true
WHERE email = 'kaptan@example.com';
```

Sonraki üyeleri Kaptan, Üye Onayları sayfasından onaylar.

**4. Uygulamayı başlat**

```bash
npm run build
npm start
```

Ardından tarayıcıda <http://localhost:3000> adresini aç. Kod yazarken bunların yerine `npm run dev` kullanılabilir.

### Diğer komutlar

| Komut | Ne yapar? |
| :--- | :--- |
| `npm test` | Birim testlerini çalıştırır |
| `npm run typecheck` | TypeScript tip kontrolü yapar |

## Klasör yapısı

```text
schema.sql          Veritabanı tabloları, yetki kuralları ve trigger'lar
src/app/            Sayfalar ve sunucu işlemleri (actions/)
src/components/     Arayüz bileşenleri
src/lib/            Ortak kurallar, yardımcılar ve testler
CLAUDE.md           Ayrıntılı iş kuralları ve mimari kararlar
index.html          İlk tasarım prototipi, uygulamanın parçası değildir
```
