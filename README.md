# Myney (Android Offline Money Tracker)

Aplikasi pencatat keuangan pribadi **Myney** berbasis **Capacitor 8 + TypeScript + Vite** dengan penyimpanan **SQLite lokal** (`@capacitor-community/sqlite`), penyimpanan file gambar terkompresi di folder privat aplikasi (`Directory.Data`), serta ekspor/impor cadangan `.json` offline tanpa server dan tanpa akun.

## Struktur Proyek

```text
├── index.html                  # Entry HTML offline tanpa CDN eksternal
├── capacitor.config.ts         # Konfigurasi Capacitor (com.myney.app, SplashScreen, SystemBars)
├── vite.config.ts              # Konfigurasi bundler Vite
├── scripts/
│   └── build-icon-assets.mjs   # Pembangkit indeks pencarian & SVG preload offline dari @iconify-json/*
├── src/
│   ├── main.ts                 # Bootstrap font lokal (@fontsource) + stylesheet + aplikasi
│   ├── types/models.ts         # Tipe data domain v2, UI, dan cadangan
│   ├── styles/main.css         # Desain sage lembut + layout Riwayat baru + gaya pemilih ikon
│   ├── logic/                  # Logika murni (tanpa ketergantungan DOM/DB)
│   │   ├── date.ts             # Rentang tanggal, kotak periode, header harian
│   │   ├── finance.ts          # Saldo aset/liabilitas, kekayaan bersih, anggaran, grafik
│   │   ├── backup.ts           # Serialisasi & validasi skema cadangan .json (v2 & v1)
│   │   ├── iconSynonyms.ts     # Sinonim kata kunci Indonesia & 12 kelompok populer ikon
│   │   ├── emojiMigration.ts   # Palet 12 warna & migrasi emoji bawaan ke Iconify
│   │   ├── defaults.ts         # Kategori default diperluas & generator data contoh
│   │   └── format.ts           # Format Rupiah (Rp), angka polos, ringkas (rb/jt), escaping
│   ├── data/                   # Satu sumber kebenaran SQLite & repositori
│   │   ├── sqlite.ts           # Koneksi SQLite (PRAGMA foreign_keys = ON), migrasi v1 -> v2
│   │   ├── repositories.ts     # CategoryRepo, AccountRepo, TransactionRepo, BudgetRepo, SettingsRepo
│   │   ├── queries.ts          # Kueri SQL terpadu (Riwayat, Grafik, Analisis, Rekening, Kalender)
│   │   ├── events.ts           # Observer perubahan database
│   │   ├── iconRegistry.ts     # Pembaca @iconify/utils + lazy chunk loader offline
│   │   ├── imageStore.ts       # Simpan struk (receipts/) & ikon 128x128 (category-icons/)
│   │   ├── backupService.ts    # Ekspor (.json via SAF/Share) & impor tervalidasi
│   │   └── migration.ts        # Migrasi satu kali dari localStorage (myney.v1) ke SQLite
│   └── ui/                     # Lapisan tampilan & kontroler
│       ├── app.ts              # Kontroler state, tombol Back Android, gestur geser periode
│       ├── views.ts            # Tampilan Riwayat baru, Pilih periode, Grafik, Tambah, Laporan, Saya
│       ├── categoryIcon.ts     # Komponen tunggal CategoryIcon (Iconify/gambar/emoji)
│       ├── iconPicker.ts       # Pemilih ikon grid virtual 5+ kolom & pemotong gambar 1:1
│       ├── charts.ts           # Grafik batang & donat SVG lokal
│       └── icons.ts            # Ikon SVG chrome antarmuka lokal
└── app/                        # Proyek Android (Application ID: com.myney.app, minSdk 26)
```

## Cara Menjalankan

### 1. Instal Dependensi & Uji Unit

```bash
npm install
npm test
```

### 2. Mode Pengembangan Web (Pratinjau Cepat)

```bash
npm run dev
```

### 3. Build Web & Sinkronisasi ke Android

```bash
npm run build
npx cap copy android
```

Atau langsung buka root proyek di **Android Studio** (mendukung Gradle Kotlin DSL langsung di root).

## Cara Build APK Debug & Release (AAB)

### Build APK Debug

```bash
npm run build
npx cap copy android
gradle :app:assembleDebug
```

File APK debug tersedia di:
`app/build/outputs/apk/debug/app-debug.apk`

### Build Release AAB (Google Play)

1. Siapkan keystore upload (lihat bagian Penandatanganan di bawah).
2. Atur environment variable atau konfigurasi signing:
   - `KEYSTORE_PATH` (default: `my-upload-key.jks` di root proyek)
   - `STORE_PASSWORD`
   - `KEY_PASSWORD`
3. Jalankan build:

```bash
npm run build
npx cap copy android
gradle :app:bundleRelease
```

File AAB release tersedia di:
`app/build/outputs/bundle/release/app-release.aab`

## Cara Menandatangani Aplikasi (Signing)

Buat keystore upload baru menggunakan `keytool`:

```bash
keytool -genkeypair -v -keystore my-upload-key.jks \
  -keyalg RSA -keysize 2048 -validity 10000 -alias upload
```

Lalu ekspor variabel lingkungan sebelum menjalankan `gradle :app:bundleRelease`:

```bash
export KEYSTORE_PATH="$(pwd)/my-upload-key.jks"
export STORE_PASSWORD="<password-keystore>"
export KEY_PASSWORD="<password-key>"
gradle :app:bundleRelease
```

> **Catatan Keamanan:** Jangan pernah menyimpan file `.jks` atau password keystore ke repositori Git.
