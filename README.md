# Bellatrix Panel

İTÜ Bellatrix takımının satın alım, belge ve bütçe paneli. Üye talep açar, ekibinin kaptanı onaylayıp finansa iletir, finans satın alır, fatura ve dekontu yükler. Her adım kişi ve zamanıyla kayıt altındadır.

## Sayfalar

| Sayfa | Ne işe yarar? | Kim görür? |
| :--- | :--- | :--- |
| **Beni bekleyenler** | Sizden işlem bekleyen siparişler | Herkes, kendi işini |
| **Siparişler** | Çok kalemli talep, hazır liste ekleme, onay, atama, satın alma, teslim, fatura ve dekont, süreç PDF'i | Herkes, yetkisi kadar |
| **Parça kataloğu** | Sık alınan parçalar ve fiyat geçmişi | Üye kendi ekibini, diğerleri hepsini |
| **Stok** | Parça miktarı ve yeri, kullanım kaydı, kutu etiketi, BOM'dan sipariş | Herkes; kendi ekibininkini değiştirir |
| **Ödünç ekipman** | Kimde, ne zaman dönecek | Herkes |
| **Sponsorlar** | Görüşmeler, sıradaki adım, teşekkür | Kaptanlar ve finans kaptanı |
| **Bütçe** | Kasa, belge takibi, notlar, borç ve alacak, vakıf tablosu | Yalnızca finans kaptanı |
| **Üyeler** | Başvuru onayı, rol ve ekip atama | Kaptanlar |

Roller, akış ve tasarım kurallarının tamamı [CLAUDE.md](CLAUDE.md) içindedir.

## Bilgisayarında çalıştırma

Gerekenler: [Node.js](https://nodejs.org) 20.9 veya üzeri ve dolu bir `.env.local` dosyası (örneği `.env.example`).

```bash
npm install
npm run dev
```

Ardından <http://localhost:3000> adresini açın. `npm run dev` her sayfayı ilk açılışta derler, bu yüzden yavaştır. Gerçek hızı görmek için `npm run build` ve `npm start` kullanın.

### İsteğe bağlı: yerel veritabanı

İnternetsiz çalışmak veya ortak veriyi bozmadan denemek için Supabase bilgisayarınızda da çalışabilir. [Docker Desktop](https://www.docker.com/products/docker-desktop) açık olmalıdır.

```bash
npm run db:start   # ilk seferde birkaç GB indirir
npm run db:reset   # şemayı ve deneme hesaplarını kurar (yerel verileri siler)
npm run dev
```

`db:start`, `.env.development.local` dosyasını yazar ve `npm run dev` artık yerel veritabanına bağlanır. Ortak veritabanına dönmek için bu dosyayı silin. Deneme hesaplarının hepsinin parolası `bellatrix1`:

| E-posta | Rol |
| :--- | :--- |
| `kaptan@bellatrix.test` | RC Kaptanı |
| `mekanik.kaptan@bellatrix.test` | Human Powered Kaptanı |
| `uye@bellatrix.test` | RC Üyesi |
| `mekanik.uye@bellatrix.test` | Human Powered Üyesi |
| `finans.kaptan@bellatrix.test` | Finans kaptanı |
| `finans@bellatrix.test` | Finans üyesi |
| `aday@bellatrix.test` | Onay bekleyen başvuru |

Veritabanı ekranı: <http://127.0.0.1:54323>. Durdurmak için `npm run db:stop`.

## Yayına alma

1. Türkiye'ye yakın bir bölgede (örneğin Frankfurt) bir Supabase projesi açın ya da Supabase'i kendi sunucunuza kurun.
2. `schema.sql` dosyasını SQL Editor'da çalıştırın. Dosya eski sürümü de yerinde yükseltir ve tekrar çalıştırılabilir. `supabase/seed.sql` dosyasını yayında **çalıştırmayın**.
3. `.env.example` dosyasını `.env.local` adıyla kopyalayıp değerleri doldurun.
4. Kendi hesabınızla kayıt olun ve ilk kaptanı SQL Editor'dan atayın:

   ```sql
   UPDATE public.users
   SET role = 'executive', team = 'electronics', is_approved = true
   WHERE email = 'kaptan@example.com';
   ```

5. Diğer herkesi Üyeler sayfasından onaylayın. Finans kaptanı atanmadan siparişler finansta ilerlemez.

## Komutlar

| Komut | Ne yapar? |
| :--- | :--- |
| `npm test` | Birim testleri |
| `npm run typecheck` | Tip denetimi |
| `npm run db:start`, `db:reset`, `db:stop` | Yerel veritabanı |

Birlikte çalışma düzeni: [CONTRIBUTING.md](CONTRIBUTING.md)
