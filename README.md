# Myney — Pencatat Keuangan Offline (Android)

> [!WARNING]
> **Disclaimer:** Proyek ini masih dalam tahap pengembangan (*work in progress*) dan **belum 100% sempurna**. Beberapa bagian masih terus disempurnakan, jadi harap selalu **cadangkan data (`.json`)** secara berkala sebelum memperbarui atau mencoba versi baru.

Aplikasi pencatat keuangan pribadi **Myney** berbasis **Capacitor 8 + TypeScript + Vite**. Seluruh data berjalan **100% offline** di perangkat Anda tanpa server, tanpa akun, dan tanpa izin internet (`INTERNET` dihapus di `AndroidManifest.xml`).

## Fitur Utama

- **100% Offline SQLite & File Lokal**: Semua transaksi, transfer, kategori, rekening, anggaran, dan foto struk disimpan di SQLite privat (`@capacitor-community/sqlite`) dan folder privat perangkat (`Directory.Data`).
- **Riwayat**: Daftar transaksi & transfer per harian, mingguan, bulanan, tahunan, atau rentang tanggal khusus, lengkap dengan kalender harian dan pencarian cepat.
- **Grafik**: Ringkasan pengeluaran & pemasukan dalam grafik donat interaktif 3 halaman dan persentase per kategori.
- **Tambah (+)**: Input cepat Pengeluaran, Pemasukan, dan Transfer dengan numpad kalkulator (`+` / `−`), 455 ikon terkurasi + emoji + foto kustom, dan lampiran struk.
- **Laporan (Analisis & Rekening)**: Perbandingan arus kas bulanan, batas anggaran bulanan, serta pengelolaan Total Saldo & daftar rekening.
- **Room Tour Interaktif**: Panduan spotlight otomatis saat pertama kali install (dapat dibuka ulang lewat **Saya → Panduan aplikasi**).
- **Cadangkan & Pulihkan (`.json`)**: Ekspor dan impor seluruh data beserta gambar secara offline.

## Cara Menjalankan (Development)

### 1. Prasyarat
- **Node.js** (disarankan v20+)
- **npm**

### 2. Instalasi & Uji Unit
```bash
npm install
npm test
```

### 3. Jalankan Mode Web (Pratinjau di Browser)
```bash
npm run dev
```
Buka `http://localhost:5173/` di browser (aktifkan tampilan mobile di DevTools untuk simulasi layar HP).

### 4. Sinkronisasi ke Proyek Android
```bash
npm run cap:sync
```
Perintah ini menjalankan `npm run build` lalu menyalin hasil `dist/` ke proyek Android (`npx cap sync android`).

## Cara Build APK Android

### Build APK Debug
Pastikan **Android SDK** dan **Gradle** sudah tersedia (atau buka folder proyek di **Android Studio**), lalu jalankan:
```bash
npm run cap:sync
gradle :app:assembleDebug
```
Hasil APK berada di:
`app/build/outputs/apk/debug/app-debug.apk`

### Build Release (Signed AAB / APK)
1. Buat keystore upload (simpan di luar Git):
   ```bash
   keytool -genkeypair -v -keystore my-upload-key.jks \
     -keyalg RSA -keysize 2048 -validity 10000 -alias upload
   ```
2. Atur environment variable:
   ```bash
   export KEYSTORE_PATH="$(pwd)/my-upload-key.jks"
   export STORE_PASSWORD="<password-keystore>"
   export KEY_PASSWORD="<password-key>"
   ```
3. Build release:
   ```bash
   npm run cap:sync
   gradle :app:assembleRelease
   ```
   *(Atau `gradle :app:bundleRelease` untuk `.aab` Google Play).*

> **Catatan Keamanan:** Jangan pernah meng-commit file `.jks`, `.keystore`, atau `.env` ke repositori Git.
