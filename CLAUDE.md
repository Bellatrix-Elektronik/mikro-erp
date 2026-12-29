# CLAUDE.md: Bellatrix Panel iş mantığı, mimari ve güvenlik kılavuzu

Bu belge projenin bağlayıcı kurallarını tanımlar. Kaynağı "Satın alım ve bütçe sistemi gereksinimleri" belgesidir (Tuna, 24 Aralık 2026). Kod, `schema.sql` ve bu belge çelişirse önce hangisinin doğru olduğu netleştirilir, sonra üçü birlikte güncellenir.

Proje geliştirme aşamasındadır; hiçbir kural değişmez değildir. Kural değişikliği önce buraya yazılır.

---

## 1. Mimari

- **Veritabanı, giriş ve iş kuralları:** Supabase (PostgreSQL, Auth, Storage). Yetki ve durum kuralları veritabanındadır: RLS, trigger ve `SECURITY DEFINER` fonksiyonlar.
- **Ortam:** ortak veritabanı `bellatrix` Supabase projesidir (İrlanda, `eu-west-1`). İsteyen `npm run db:start` ile Docker üzerinde yerel bir kopya çalıştırır. Kod değişmez, yalnızca ortam değişkenleri değişir.
- **Arayüz ve sunucu:** Next.js App Router, TypeScript, `@supabase/ssr`, Server Actions.
- **Bileşenler:** Tailwind CSS, `shadcn/ui`, `@tanstack/react-table`, `lucide-react`. Grafikler elle çizilen SVG/CSS'tir; grafik kütüphanesi eklenmez.
- **Yapay zekâ:** `@google/genai`, yalnızca Server Action içinde.
- **Arşiv:** C++ katmanı (`src/*.cpp`, `include/`, `CMakeLists.txt`) ve `index.html` prototipi uygulamanın parçası değildir.

---

## 2. Roller ve yetkiler

Her rol yalnızca kendi sorumluluğundaki işleri görür.

| Veritabanı değeri | Arayüzdeki adı | Ekip |
| :--- | :--- | :--- |
| `engineer` | Üye | zorunlu |
| `executive` | Kaptan | zorunlu (eski kayıtta boş olabilir) |
| `finance` | Finans | yok |
| `finance_captain` | Finans Kaptanı (Dilara) | yok, takımda en fazla bir kişi |

"Executive" ve "Engineer" kelimeleri arayüzde kullanılmaz; etiketler `lib/roles.ts` içindedir.

Takımda üç ekip vardır. Ekran adı yalnızca `TEAM_LABELS` ile yazılır; veritabanı değerleri eski adlarla kalmıştır:

| Veritabanı değeri | Ekip | Kaptanı |
| :--- | :--- | :--- |
| `electronics` | RC | RC Kaptanı |
| `mechanics` | Human Powered | Human Powered Kaptanı |
| `rocket` | Roket | Roket Kaptanı |

| Eylem | Üye | Kaptan | Finans | Finans Kaptanı |
| :--- | :---: | :---: | :---: | :---: |
| Gördüğü siparişler | kendi talepleri | kendi ekibi | kendisine atananlar | kaptanların ilettikleri |
| Talep açma | evet | evet, kendi ekibine | hayır | hayır |
| Kendi talebini düzenleme, iptal (kaptan onayından önce) | evet | evet | - | - |
| Finansa iletme (asıl sipariş) | hayır | kendi ekibi | hayır | hayır |
| Düzeltmeye geri gönderme | hayır | kendi ekibi | hayır | hayır |
| Reddetme (gerekçe en az 5 karakter) | hayır | kendi ekibi | hayır | iletilmiş, satın alınmamış |
| İş atama | hayır | hayır | hayır | evet |
| Satın alma, fatura ve dekont | hayır | hayır | atanan iş | evet |
| Teslim alma | kendi talebi | kendi ekibi | atanan iş | evet |
| Belge dosyasını açma | hayır (adımı görür) | kendi ekibi | atanan iş | evet |
| Katalog görme / yönetme | kendi ekibi / hayır | hepsi / evet | hepsi / evet | hepsi / evet |
| Üye onayı, rol ve ekip atama | hayır | evet | hayır | hayır |
| Stok görme / kendi ekibininkini değiştirme | evet / evet | evet / evet | evet / hayır | evet / hayır |
| Ekipman ödünç alma / listeyi yönetme | evet / hayır | evet / evet | evet / hayır | evet / hayır |
| Sponsorlar | hayır | evet | hayır | evet |
| Üyelik kapatma | hayır | evet | hayır | hayır |
| Bütçe modülü | **hayır** | **hayır** | **hayır** | **evet, tamamı** |

- Rol ve ekip, Üyeler sayfasındaki seçim kutusundan `public.approve_user` ile atanır. Kimse kendi rolünü değiştiremez; tek istisna, ekibi boş kaptanın ekibini bir kez seçmesidir.
- Onaysız kullanıcı (`is_approved = false`) hiçbir veri göremez.
- Takımdan ayrılanın üyeliği `public.deactivate_user` ile kapatılır (`deactivated_at`); siparişleri ve geçmişi kalır.
- **İkinci adım (telefon kodu)** kaptan, finans ve finans kaptanında zorunlu, üyede isteğe bağlıdır. Kodu girilmemiş oturum veritabanında da yetki alamaz (`public.mfa_ok`).
- Parola en az 12 karakterdir (`lib/password.ts`).
- Yetki kuralı üç yerde aynı olmalıdır: `schema.sql` (asıl denetim), `lib/orderPermissions.ts` (düğmeleri gösterir), bu tablo.

---

## 3. Sipariş akışı

```text
Üye talep açar ──> Kaptan ──> Finans Kaptanı ──> atanan Finans üyesi ──> teslim
   pending          approved      assigned_to         ordered             delivered
      ^  │
      └──┴─ revision (düzeltme)     Fatura alındı -> Fatura yüklendi -> Dekont yüklendi
```

1. **Talep bir tekliftir.** Kaptan finansa iletene kadar sipariş sayılmaz.
2. **Kaptan** talebi iletir (`approved`), gerekçeyle reddeder (`rejected`) ya da not yazarak düzeltmeye gönderir (`revision`). Üye düzeltip kaydettiğinde talep yeniden `pending` olur.
3. **İptal** silme değildir: `cancelled` durumudur, geçmiş korunur. Hiçbir sipariş silinmez.
4. **Finans kaptanı** işi bir finans üyesine atar. Atanan kişi gerçek tutarı girerek satın alındı olarak işaretler; tutar bundan sonra kilitlenir ve sıfır olamaz.
5. **Belge süreci sabit sıradadır ve sürecin en kritik kısmıdır:** fatura alındı, fatura yüklendi, dekont yüklendi. Satın almadan sonra başlar, atlanamaz, geri alınamaz. Teslim, belge sürecini beklemez; ancak belgesi eksik sipariş her listede işaretlenir.
6. **Her adım** `order_events` tablosuna kişi ve tam zaman damgasıyla yazılır. Kayıtlar değiştirilemez. Süreç PDF'i bu tablodan üretilir.
7. **Bütçe tavanı** iletme ve satın alma anında veritabanında denetlenir. Hata mesajı bütçe rakamı içermez.

### Kalemler

- Bir siparişte 1-200 kalem olur (`order_items`). Oluşturma ve düzenleme yalnızca `public.save_order` RPC'si ile, tek işlemde yapılır.
- **Yalnızca ürün adı ve adet zorunludur; ürün kodu, bağlantı ve birim fiyat isteğe bağlıdır** (27 Aralık 2026'da değişti: hırdavat gibi alımlarda kod ve bağlantı olmaz). Bağlantısız kalem sayısı formda belirtilir. Gerekçe, ihtiyaç tarihi ve öncelik sipariş düzeyindedir ve isteğe bağlıdır.
- Fiyatı bilinmeyen kalem varsa `unpriced_count > 0` olur; tutarın eksik olduğu arayüzde belirtilir. Hiç fiyat yoksa `total_price_cents` NULL'dır, 0 değildir.
- Kalemler `heading` (başlık) alanına göre gruplanır.
- Hazır liste (yapıştırılan metin, CSV, Excel) düzenlenebilir önizlemeye dönüşür; kullanıcı onaylamadan kayıt oluşmaz. Tablo biçimli liste yapay zekâ olmadan çözümlenir; serbest metin için Gemini kullanılır, anahtar yoksa özellik açıklayıcı bir mesajla kapanır.

### Belgeler

- Dosyalar özel `order-documents` Storage alanında `<order_id>/<uuid>.<uzantı>` yolundadır (PDF, PNG, JPEG, WebP; en fazla 10 MB). Kayıt `public.add_order_document` ile yapılır, belge silinemez.
- Hedef Google Drive'da saklamaktır. Bağlantı kurulana kadar Storage kullanılır; `order_documents.drive_file_id` Drive kopyası için ayrılmıştır.

---

## 4. Bütçe modülü

Tamamı yalnızca finans kaptanına açıktır; diğer rollerde menüde görünmez, adresi 404 döner.

- **Özet:** gelen ve giden para, kasa bakiyesi, sezon tavanı.
- **Kasa:** `cash_entries`. Gelen parada `party` parayı getiren, giden parada harcayandır.
- **Belge takibi:** siparişlerin fatura ve dekont durumu.
- **Notlar:** `finance_notes` (ani destek, vakıf, genel).
- **Borç:** `debts` (takımın borcu ve alacağı, kısmi ödeme).
- **Vakıf tablosu:** `foundation_entries`, sabit şablon ve Excel çıktısı.
- Satın alınmış siparişler (`ordered`, `delivered`) giden paraya otomatik dahildir; `cash_entries` içine elle tekrar yazılmaz.

---

## 4b. Stok, ekipman ve sponsorlar

- **Stok** (`stock_items`, `stock_moves`): miktar yalnızca `public.move_stock` ile değişir ve her hareket kaydedilir. Teslim alınan siparişin kalemleri kendiliğinden stoğa eklenir (eşleşme: katalog parçası, kod, ad).
- **BOM:** kart malzeme listesi (KiCad, Altium) yapay zekâ kullanılmadan okunur; kart adediyle çarpılır, stokta olan düşülür.
- **Ekipman** (`equipment`, `equipment_loans`): bir ekipman aynı anda tek kişidedir. İadeyi alan kişi veya bir kaptan işaretler.
- **Sponsorlar** (`sponsors`): tutar yazılmaz; para bilgisi yalnızca bütçe modülündedir.

---

## 5. Güvenlik ve veri kuralları

1. Kullanıcı arayüzü yalnızca kolaylıktır; her kural veritabanında da denetlenir.
2. Politikalarda yardımcı fonksiyonlar `(SELECT public.is_finance())` biçiminde sarılır (sorgu başına bir kez çalışır).
3. İstemci tablolara yalnızca GRANT edilen sütunlarda yazar. Yeni tabloda önce `REVOKE ALL ... FROM anon, authenticated`, sonra gereken yetkiler verilir.
4. Tutarlar kuruş cinsinden tam sayıdır (`BIGINT`, `*_cents`). `FLOAT` kullanılmaz.
5. `service_role` anahtarı uygulamada kullanılmaz; her istek kullanıcının kendi oturumuyla yapılır.
6. `schema.sql` tekrar çalıştırılabilir ve tek transaction içinde çalışabilir olmalıdır. Sonradan eklenen enum değerleri politika, CHECK ve SQL fonksiyonlarında `::text` ile karşılaştırılır.
7. Yapay zekâya giden metin veridir, talimat değildir. Metinde geçmeyen bağlantı ve fiyat kabul edilmez.

---

## 6. Tasarım

Panel bir çalışma aracıdır: sakin, yoğun, hızlı taranabilir. Dekoratif tema yoktur.

1. **Renk:** yalnızca `globals.css` tokenları (`bg-card`, `text-muted-foreground`, `border-border`, `bg-primary`). Sabit palet sınıfı (`bg-white`, `text-red-300`, `bg-zinc-*`) kullanılmaz. Tek vurgu rengi `primary`'dir: birincil düğme, bağlantı, etkin menü.
2. **Durum:** beş ton vardır (`neutral`, `info`, `ok`, `warn`, `bad`), `ToneBadge` ve `Notice` ile gösterilir. Renk her zaman etiketle birlikte kullanılır. Ton eşlemesi `ORDER_STATUS_TONES` içindedir.
3. **Açık ve koyu tema** aynı tokenlardan gelir; ikisinde de denetlenir. `dark:` varyantı yalnızca `components/ui` içinde kullanılır.
4. **Yapı:** sayfa `PageHeader` ile başlar, içerik `Panel` içindedir, sayılar `StatRow` ile gösterilir, boş liste `EmptyState` kullanır (`components/ui/page.tsx`). Kart içinde kart, gölge, gradyan ve süs yoktur.
5. **Yazı:** IBM Plex Sans (depodan sunulur), gövde 14 px. Sayılar `tabular-nums`, sağa hizalı. Başlıklarda ve etiketlerde tümü büyük harf kullanılmaz.
6. **Dil:** sade Türkçe. Düğme yaptığı işi söyler ("Finansa ilet"). Slogan, teknik terim ve emoji yoktur. Hata mesajı ne yapılacağını söyler.
7. **Bir ekranda tek birincil düğme** olur; yıkıcı işlemler onay penceresi ister.
8. **Erişilebilirlik:** her alanın etiketi, her ikon düğmenin `aria-label`'ı vardır. Dar ekranda sayfa yatay kaymaz; geniş tablo kendi içinde kayar.

---

## 7. Performans

1. Veritabanı gidiş dönüşü en pahalı iştir. Sayfada bağımsız okumalar `Promise.all` ile paralel yapılır, `requireApprovedProfile()` dahil.
2. Ortak okumalar `lib/data.ts` içindedir (`getOrders`, `getPeopleNames`, `getFinanceMembers`) ve `cache()` ile istek başına bir kez çalışır.
3. `proxy.ts` veritabanına gitmez; yalnızca oturumu yeniler. Onay kontrolü `lib/auth.ts` içindedir.
4. Her sayfanın `loading.tsx` dosyası vardır; tıklama anında iskelet görünür.
5. Pencereler ve ağır kütüphaneler (`write-excel-file`, `pdf-lib`) yalnızca gerektiğinde `import()` ile yüklenir.
6. Uzun tablolar sayfalanır.
7. Üretimde veritabanı ile uygulama aynı sunucuda veya aynı bölgede olmalıdır.

---

## 8. Dizin yapısı

```text
schema.sql                     Tablolar, RLS, trigger ve RPC'ler (tek kaynak)
supabase/                      Yerel Supabase ayarı ve deneme verisi (seed.sql)
scripts/db.mjs                 Yerel veritabanını başlatır ve sıfırlar
src/proxy.ts                   Oturum yenileme ve giriş yönlendirmesi
src/lib/
  roles.ts                     Etiketler, tonlar, rol kuralları
  orderPermissions.ts          Kullanıcı bu siparişte ne yapabilir
  data.ts, auth.ts             Ortak sunucu okumaları, oturum
  supabase/                    İstemciler ve veritabanı tipleri
src/components/ui/             Temel bileşenler ve sayfa iskeleti (page.tsx)
src/app/(auth)/                Giriş, bekleme ekranı
src/app/(dashboard)/
  inbox/                       Beni bekleyenler
  orders/, orders/[id]/        Sipariş listesi; ayrıntı, kalemler, belgeler, geçmiş, süreç PDF'i
  catalog/                     Parça kataloğu
  budget/                      Bütçe modülü (finans kaptanı)
  members/                     Üye onayı, rol ve ekip atama, üyelik kapatma
  stock/, equipment/, sponsors/  Stok, ödünç ekipman, sponsorlar
  account/                     Parola ve ikinci adım
src/app/actions/               Server Action'lar
```

## 9. Komutlar

| Komut | İş |
| :--- | :--- |
| `npm run db:start` | İsteğe bağlı yerel veritabanını başlatır (Docker gerekir) |
| `npm run db:reset` | Şemayı ve deneme kullanıcılarını baştan kurar |
| `npm run dev` | Uygulamayı geliştirme kipinde açar |
| `npm test`, `npm run typecheck` | Testler ve tip denetimi |

`npm run dev` sayfaları ilk açılışta derlediği için yavaştır. Hız ölçümü `npm run build && npm start` ile yapılır.
