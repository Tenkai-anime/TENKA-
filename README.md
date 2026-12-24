# TENKAİ

React + TypeScript + Firebase (Spark) + GitHub Actions. Ücretli servis gerektirmez.

## İlk kurulum
1. https://console.firebase.google.com adresinde proje açın (Spark planında kalın; kart eklemeyin).
2. Authentication > Sign-in method: E-posta/Şifre'yi açın.
3. Firestore Database oluşturun (production mode).
4. Web ayarları (`VITE_FB_*`) için bir şey yapmanız gerekmez: **Yayınla** bunları Firebase'den okur, web uygulaması yoksa oluşturur.
   İsterseniz GitHub Variables ile elle de verebilirsiniz.
5. Proje ayarları > Service accounts > Generate new private key. JSON içeriğini yalnızca GitHub **Secrets** altına
   `FIREBASE_SERVICE_ACCOUNT` adıyla yapıştırın. Depoya veya sohbete koymayın.
   Yayında yetki hatası olursa bu hesaba Google Cloud IAM'de "Firebase Hosting Admin" ve "Firebase Rules Admin" rollerini ekleyin.
6. GitHub > Actions > **Yayınla** > Run workflow. Bu düğme yayın onayınızdır.
7. Sitede üye olun. Firebase konsolunda Authentication listesinden kendi UID'nizi kopyalayın; Firestore'da `admins` koleksiyonuna
   bu UID'yi belge kimliği olarak ekleyin. Yönetici paneli: `/control`.
8. İsteğe bağlı: App Check (reCAPTCHA v3) site anahtarını `VITE_APPCHECK_KEY` değişkenine ekleyin, sitede sorun olmadığını görünce zorunlu yapın.

## Günlük kullanım
- Katalog: `/control` > Katalog. Bölüm, video ve altyazı: ilgili sekme.
- TENKAİ AI: GitHub Actions günde bir kez çalıştırır (gecikebilir; depo 60 gün hareketsiz kalırsa GitHub zamanlamayı kapatır).
- Altyazı üretimi: `scripts/subtitles.py` (kendi bilgisayarınızda), çıkan SRT/VTT dosyasını panelden yükleyin.
- Geri alma: **Yayınla** iş akışını eski sürümün kimliğiyle çalıştırın (Sürümler sekmesinde görünür).

## Geliştirme
`npm ci`, `.env.example` dosyasını `.env.local` olarak kopyalayın, `npm run dev`. Testler: `npm test`, `npm run test:rules` (Java 25 gerekir).
- Toplu ekleme: TENKAİ CONTROL → "Toplu Ekle" (önizleme ve onay ister). Eksik bölüm bilgileri: "Eksik Raporu".
- Video: "Video Bul" sekmesi. Google Cloud Console'da "YouTube Data API v3" açıp bir API anahtarı oluşturun ve anahtarı yalnızca panele yazın (depoya eklemeyin). Yalnızca resmi kanallardaki, Türkiye'den açılan ve gömülebilen tam bölümler önerilir. Anahtarı Cloud Console'da site adresiyle (HTTP yönlendiren) kısıtlayın.
- Otomatik video: TENKAI AI her gece resmi kanallardaki (`@AnimeonTMSOfficialChannel`) tam bölümleri tarar. Bu iş için GitHub'da `YOUTUBE_API_KEY` adıyla bir secret tanımlanmalıdır. Secret yoksa adım atlanır.
