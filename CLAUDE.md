# CLAUDE.md — Mikro-ERP İş Mantığı, Mimari ve Güvenlik Kılavuzu (Seçenek A)

Bu belge, **Mikro-ERP** projesinin bağlayıcı ürün mantığını, rol sınırlarını, veritabanı kurallarını (`schema.sql`) ve arayüz standartlarını tanımlar.

---

## 1. Mimari Karar (Seçenek A: Supabase + Next.js App Router)

- **Veritabanı, Auth ve İş Kuralları:** Supabase (PostgreSQL 15+, Supabase Auth, Row-Level Security + PL/pgSQL Trigger durum makinesi).
- **Frontend & Sunucu Katmanı:** Next.js (App Router, TypeScript), `@supabase/ssr`, Server Actions.
- **Arayüz Kütüphanesi:** Tailwind CSS + `shadcn/ui` + `@tanstack/react-table` + `lucide-react` + `Tremor` / `Recharts`.
- **Yapay Zeka Katmanı:** `@google/genai` SDK (varsayılan `gemini-3.6-flash`, `GEMINI_MODEL` ortam değişkeniyle yapılandırılabilir), yalnızca Server Action üzerinde çalışır.
- **Arşivlenen Katman:** C++17 Crow backend (`src/*.cpp`, `include/`, `CMakeLists.txt`, `Dockerfile`, `docker-compose.yml`) aktif veri yolundan çıkarılmıştır.
- **Prototip:** `index.html` yalnızca etkileşimli tasarım/akış referansıdır; üretim uygulamasında tüm veri işlemleri doğrudan Supabase üzerinden yürütülür.

---

## 2. Rol Hiyerarşisi, Terminoloji ve Yetki Matrisi

> **KRİTİK TERMİNOLOJİ KURALI:** Kullanıcı arayüzünde, bildirimlerde, tablolarda ve raporlarda **"Executive"** kelimesi **ASLA** kullanılmaz. Bu rolün Türkçe karşılığı her yerde **"Kaptan / Koordinatör"** (veya kısaca **"Kaptan"**) olarak yazılır. Veritabanı enum değeri (`role = 'executive'`) yalnızca teknik şema düzeyinde korunur.

| Eylem / Yetki | Kaptan / Koordinatör (`executive`) | Finans (`finance`) | Mühendis (`engineer`) | Onaysız Aday (`is_approved = false`) |
| :--- | :---: | :---: | :---: | :---: |
| **Sipariş Görünürlüğü** | Tüm Takımlar | Tüm Takımlar | Sadece Kendi Takımı (`electronics` / `mechanics`) | **0 Satır (RLS Engeli)** |
| **Yeni Sipariş Açma** | Evet *(Takım seçerek)* | **HAYIR (`can_create_order = false`)** | Evet *(Kendi takımına)* | **HAYIR** |
| **Kendi `pending` Siparişini İptal/Düzenleme** | Evet | - | Evet *(Onaylanmadan önce)* | **HAYIR** |
| **Sipariş Onaylama (`approved`)** | Evet *(Kendi açtığı dahil)* | Evet | **HAYIR** | **HAYIR** |
| **Satın Alma & Fatura Tutarı Güncelleme (`ordered`)** | Evet | Evet | **HAYIR** | **HAYIR** |
| **Teslim Alma (`delivered`)** | Evet | Evet | Evet *(Sadece kendi açtığı sipariş)* | **HAYIR** |
| **Sipariş Reddetme (`rejected`)** | Evet *(Min 5 krkt gerekçe; kendi siparişi için arayüzde yalnızca İptal)* | Evet *(Min 5 krkt gerekçe)* | **HAYIR** | **HAYIR** |
| **Parça Kataloğu Görünürlüğü** | Tüm Kütüphane | Tüm Kütüphane | Sadece Kendi Departmanı | **0 Satır (RLS Engeli)** |
| **Kataloğa Standart Parça Ekleme/Güncelleme** | Evet | Evet *(Maliyet/Tedarikçi)* | **HAYIR (Sadece Katalogdan Sipariş Açar)** | **HAYIR** |
| **Üye Başvurusu Onaylama** | Evet (`public.approve_user`) | **HAYIR** | **HAYIR** | **HAYIR** |
| **1M TL Bütçe Limitini Değiştirme** | Evet | Evet | **HAYIR (Salt Okunur Takım Özeti)** | **HAYIR** |

---

## 3. Düzeltilmiş Ürün ve İş Mantığı Kuralları (Business Logic)

Önceki taslaklarda bulunan mantıksal çelişkiler giderilmiş ve aşağıdaki **7 temel ERP iş kuralı** kesinleştirilmiştir:

1. **Siparişin Departmanı (`orders.team`) Sipariş Satırında Tutulur:**
   - Bir siparişin hangi departmana (`electronics` veya `mechanics`) ait olduğu, siparişi açan kişinin profilinden dolaylı türetilmez; doğrudan `orders.team` sütununa yazılır.
   - **Neden?** (a) Bir mühendis ileride takım değiştirirse geçmiş siparişlerin bütçe ve departman geçmişi bozulmamalıdır. (b) Kaptan (`executive`) bir departman adına sipariş açtığında, Kaptanın kendi profilinde takım olmadığı için sipariş "takımsız/hayalet" kalmamalıdır.
   - Mühendis sipariş açtığında trigger otomatik olarak `NEW.team := public.my_team()` atar; Kaptan sipariş açtığında hedef departmanı seçer.

2. **Kaptanın Kendi Siparişini Onaylayabilmesi (4-Göz kuralı kaldırıldı, 2026-11-24):**
   - Kaptan / Koordinatör hem sipariş açabilir hem de kendi açtığı siparişi dahil onaylayabilir, satın alındı olarak işaretleyebilir ve fatura tutarını revize edebilir. Küçük ekipte ikinci onaycı beklemek gereksiz yavaşlık yaratıyordu.
   - Mühendisin açtığı siparişi Finans veya Kaptan onaylar.
   - Kendi siparişinde arayüzde "Reddet" gösterilmez; talebi geri çekmek için "İptal" (`DELETE`) kullanılır.

3. **Zorunlu Sezonluk Bütçe Tavanı (Hard Budget Cap — 1.000.000 TL):**
   - Bütçe limiti yalnızca görsel bir grafik değildir. Bir sipariş `pending -> approved` veya `approved -> ordered` durumuna geçirilirken, veritabanı trigger'ı mevcut harcamaları (`approved`, `ordered`, `delivered` toplamı) kontrol eder.
   - Yeni siparişle birlikte toplam tutar `budget_settings.total_limit_cents` (varsayılan `100.000.000` kuruş = `1.000.000 TL`) sınırını aşıyorsa veritabanı işlemi `check_violation` hatasıyla reddeder.

4. **Tahmini Talep Fiyatı vs. Gerçek Satın Alma (Fatura) Tutarı:**
   - Mühendis siparişi açarken gördüğü liste fiyatını girer. Mühendis onay sonrasında fiyatı asla değiştiremez.
   - Ancak **Finans** (veya Kaptan), siparişi onaylarken (`approved`) veya satın alırken (`ordered`) kargo, KDV, gümrük veya tedarikçi iskontosundan doğan **gerçek fatura tutarını (`total_price_cents`)** güncelleyebilir. Sipariş `ordered` veya `delivered` olduktan sonra tutar tamamen kilitlenir.

5. **Mühendisin Kendi `pending` Talebini Geri Çekebilmesi / Düzeltebilmesi:**
   - Sipariş henüz `pending` aşamasındayken (Finans işlem yapmadan önce), siparişi açan mühendis yanlış girdiği adet/link/fiyat bilgisini güncelleyebilir veya talebi tamamen iptal edebilir (`DELETE`).
   - Her durum geçişi, beklemedeki talebin düzenlenmesi ve fatura tutarı revizyonu `trg_orders_log_event` ile `order_events` tablosuna (kim, ne zaman, eski/yeni tutar, ret gerekçesi) yazılır. Siparişi görebilen herkes aynı tabloya yorum ekleyebilir; kayıtlar değiştirilemez/silinemez. Arayüzde sipariş satırındaki "Geçmiş" düğmesi zaman çizelgesini açar.
   - Talep bağlamı (`justification` gerekçe, `needed_by` ihtiyaç tarihi, `priority` normal/yüksek/acil) da yalnızca `pending` iken düzenlenir; onaydan sonra trigger kilitler. Beni Bekleyenler işlem kuyrukları önce önceliğe, sonra bekleme süresine göre sıralanır.

6. **Standart Parça Kütüphanesi (`public.parts`) Kalite Kontrolü:**
   - "Onaylı Standart Parça" kütüphanesine her mühendisin rastgele parça eklemesi kütüphaneyi standart olmaktan çıkarır.
   - Mühendisler kendi departmanlarının kütüphanesini görür ve katalogdan tek tıkla sipariş talebi oluşturur; ancak kütüphaneye yeni standart parça tanımlama ve referans fiyat güncelleme yetkisi yalnızca **Kaptan / Koordinatör** ve **Finans** rollerine aittir.
   - Katalogdan açılan sipariş `orders.part_id` ile parçaya bağlanır (aynı departman zorunlu, sonradan değiştirilemez). Referans fiyat/tedarikçi değişiklikleri trigger ile `part_price_history` tablosuna yazılır; katalogdaki "Fiyat Geçmişi" penceresi bu kayıtları ve bağlı siparişlerin gerçek birim fiyatlarını gösterir.

7. **Üye Başvuru Tercihinin Korunması (`requested_team` & `application_note`):**
   - Kayıt olan adayın hangi departmana/role başvurduğu ve başvuru notu `public.users` tablosunda (`application_note` ve aday takım tercihi olarak) saklanır; böylece Kaptan "Üye Onay Masası"nı açtığında adayın nereye başvurduğunu görür.
   - `is_approved = false` olduğu sürece aday hiçbir RLS fonksiyonundan (`my_team()`, `is_finance()`, `can_create_order()`) yetki alamaz; yetki yalnızca Kaptan `public.approve_user(p_user_id, p_role, p_team)` fonksiyonunu çağırdığında aktifleşir.

---

## 4. Veritabanı ve Uygulama Güvenlik Kuralları

1. **Tek Doğruluk Kaynağı (`public.users`) ve RLS:**
   - Tüm RLS yardımcı fonksiyonları (`is_finance()`, `is_executive()`, `my_team()`, `can_create_order()`) `AND is_approved = true` şartını zorunlu tutar.
   - Politikalarda yardımcı fonksiyonlar `(SELECT public.is_finance())` biçiminde sarılarak satır başına değil sorgu başına bir kez değerlendirilir.
2. **Parasal Değerler:**
   - Tüm tutarlar veritabanında kuruş cinsinden tam sayı (`BIGINT` / `total_price_cents`, `unit_price_cents`, `total_limit_cents`) olarak tutulur. `FLOAT` veya `DOUBLE` kullanılmaz.
3. **`service_role` Yasağı:**
   - Next.js Server Action'lar ve Server Component'ler Supabase'e her zaman kullanıcının kendi oturumuyla (`@supabase/ssr`) bağlanır. `SUPABASE_SERVICE_ROLE_KEY` uygulama içi CRUD işlemlerinde kullanılmaz.
4. **Yapay Zeka Sipariş Akışı (Önce Önizleme, Sonra Kayıt):**
   - Gemini (`@google/genai`, `gemini-3.6-flash`) serbest metni şematik JSON'a ayrıştırır ve kullanıcıya **düzenlenebilir önizleme** olarak sunar. Kullanıcı onayladıktan sonra standart sipariş oluşturma akışıyla kaydedilir.

---

## 5. Arayüz ve Tasarım Kuralları ("Anti-AI-Slop" Rehberi)

1. **Emoji Yasağı:** Butonlarda, menülerde, rozetlerde ve başlıklarda emoji kullanılmaz; yalnızca `lucide-react` çizgisel ikonları (`w-4 h-4`, `strokeWidth={1.75}`) kullanılır.
2. **Renk Disiplini ("Yörünge" teması, 2026-11-30):** Uzay proje takımı için koyu lacivert-mor kontrol odası. Esinlenme: Astro UXDS (uzay operasyonları koyu teması, sıcaklık ölçekli durum renkleri), NASA 1975 grafik standartları, Open MCT. Mor-indigo **gradyanlar**, neon gölgeler ve yanıp sönen noktalar yasaktır; düz koyu yüzeyler kullanılır. Tokenlar `globals.css` içindedir: sayfa `--background #0b1029`, panel `--card #11183a`, kabuk `shell #070b1f` (koordinat ızgaralı `.shell-surface`), tek vurgu kehribar `signal #f5b547` (aktif sayfa, birincil eylem, onaylanan tutar), ikincil çizgi `orbit #6f7bc8`. Bileşenlerde sabit `bg-white`/`text-zinc-*` yerine anlamsal tokenlar (`bg-card`, `text-muted-foreground`, `border-border`) kullanılır; yazdırma `@media print` ile açık zemine döner. Departman renkleri `lib/roles.ts` `TEAM_COLORS` (Elektronik `#338ced`, Mekanik `#e24d8b`; koyu yüzeyde CVD doğrulamalı). Sipariş durumları: bekleyen sarı, onaylı camgöbeği, satın alınan çivit, teslim yeşil, ret kırmızı; her zaman etiketle birlikte.
3. **Tipografi:** Gövde `IBM Plex Sans`, başlıklar ve büyük rakamlar `Jost` (`font-display`, Apollo dönemi Futura çizgisi). Etiketlerde tümü büyük harf kullanılmaz.
4. **Yerleşim:** Girişten sonra `Beni Bekleyenler` (`/inbox`, `lib/paths.ts` `HOME_PATH`) açılır: rolüne göre işlem bekleyen siparişler (Kaptan/Finans: onaylanacak, satın alınacak, teslim bekleyen; mühendis: teslim alacakları, onay bekleyen ve son 14 günde reddedilen talepleri), kuyruk kuralı `lib/inbox.ts`, menü sayacı aynı kuralı kullanır. Sol dikey kenar menü (`Beni Bekleyenler`, `Siparişler`, `Parça Kataloğu`, `Bütçe ve Raporlama`, `Üye Onayları`) kesikli bir yörünge çizgisi üzerindeki ara noktalar olarak çizilir, bulunulan sayfa kehribar noktayla işaretlenir; kullanıcı bilgisi ve çıkış menünün altındadır. İçerik alanında yoğun veri tablosu (`@tanstack/react-table`). Sipariş tablosunda "Talep Eden" ve "Onaylayan" sütunları ile durum rozetinin altında 4 adımlı akış çizgisi (talep, onay, satın alma, teslim) bulunur.
5. **Sade Dil:** "RLS Kalkanı Aktif!", "Gemini devrede!" gibi sloganlar ve son kullanıcıya açık teknik log/JWT pencereleri kaldırılır (Denetim/Simülasyon araçları yalnızca Kaptan için opsiyonel bir çekmecede tutulur).

---

## 6. Proje Dizin Yapısı ve Ortam Değişkenleri

```text
├── schema.sql                         # Supabase / PostgreSQL tablolar, RLS ve Trigger'lar
├── CLAUDE.md                          # İş mantığı, mimari ve geliştirme anayasası
├── .env.example                       # Ortam değişkenleri şablonu
├── src/
│   ├── app/
│   │   ├── (auth)/
│   │   │   ├── login/page.tsx         # Giriş ve Yeni Üye Başvuru ekranı
│   │   │   └── waiting-room/page.tsx  # is_approved = false adaylar için bekleme ekranı
│   │   ├── (dashboard)/
│   │   │   ├── layout.tsx             # Sol Sidebar + Üst Header + Rol kontrolü
│   │   │   ├── orders/page.tsx        # Sipariş tablosu ve durum aksiyonları
│   │   │   ├── catalog/page.tsx       # Donanım parça kütüphanesi (RLS departman izole)
│   │   │   ├── budget/page.tsx        # 1M TL bütçe analizi ve resmi yazdırma/PDF raporu
│   │   │   └── members/page.tsx       # Kaptan / Koordinatör üye onay masası
│   │   └── actions/
│   │       ├── aiOrderAction.ts       # Gemini doğal dil sipariş ayrıştırma & kayıt Server Action
│   │       └── orderActions.ts        # Sipariş oluşturma, onay, satın alma, teslimat, ret, iptal
│   ├── components/
│   │   ├── ui/                        # shadcn/ui temel bileşenleri
│   │   ├── orders/                    # Sipariş tablosu, Yeni Talep modalı, AI Talep önizlemesi
│   │   ├── catalog/                   # Parça listesi ve standart parça tanımlama formu
│   │   └── budget/                    # KPI kartları ve harcama grafikleri
│   └── lib/
│       ├── supabase/
│       │   ├── client.ts              # Tarayıcı Supabase istemcisi
│       │   ├── server.ts              # Server Component / Action Supabase istemcisi
│       │   └── middleware.ts          # Oturum yenileme ve bekleme odası yönlendirme yardımcıları
│       └── geminiOrderParser.ts       # @google/genai şematik sipariş ayrıştırıcı
```

### `.env.example` Şablonu
```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
GEMINI_API_KEY=your-gemini-api-key
GEMINI_MODEL=gemini-3.6-flash
DISCORD_WEBHOOK_URL=
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
```
