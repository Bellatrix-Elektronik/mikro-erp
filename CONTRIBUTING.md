# Birlikte çalışma

## Her iş için

1. **İşi seç.** Issues sayfasından bir iş al ve kendine ata. Yoksa önce kısa bir issue aç.
2. **Dal aç.** `git switch main`, `git pull`, sonra `git switch -c stok-arama` gibi kısa ve açık bir ad.
3. **Küçük tut.** Bir dal bir iş yapar ve birkaç günden uzun yaşamaz.
4. **Gönder.** `git push -u origin stok-arama`, ardından GitHub'da Pull Request aç. Bitmediyse "Draft" olarak aç.
5. **Onay al.** Otomatik kontroller yeşil olmalı ve ekipten bir kişi bakmış olmalı.
6. **Birleştir.** "Squash and merge" kullan, dalı sil.

`main` her zaman çalışır durumdadır. Doğrudan `main` dalına gönderilmez.

## Gizli bilgiler

- `.env.local` hiçbir zaman gönderilmez. Anahtarı takım içinde de sohbetten paylaşma, parola yöneticisi kullan.
- Yanlışlıkla gönderdiysen commit'i silmek yetmez: anahtarı hemen yenile ve kaptana haber ver.

## Veritabanı değişikliği

- Tek kaynak `schema.sql` dosyasıdır. Değişikliği oraya yaz; dosya tekrar çalıştırılabilir kalmalıdır.
- Canlı veritabanına yalnızca birleştirme sonrası ve tek kişi uygular. Uygulamadan önce yedek alınır.
- Denemek için `npm run db:start` ile yerel kopya kullan.

## Kurallar

Roller, sipariş akışı ve tasarım kuralları [CLAUDE.md](CLAUDE.md) içindedir. Kural değişecekse önce o dosya değişir.
