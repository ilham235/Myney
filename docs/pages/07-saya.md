# Halaman 07: Saya

Halaman pengaturan dan manajemen data (Tab `saya`).

## File Terkait

- **View**: `src/ui/views.ts` (`vSaya`, `mBackup`, `mRestore`, `mConfirm`)
- **Controller**: `src/ui/app.ts` (handler `theme`, `toggle-haptic`, `toggle-plan-reminder`, `open-reminder-time`, `backup`, `backup-save`, `backup-export`, `restore`, `backup-import`, `ask-sample`, `ask-wipe`, `wipe`)
- **Animasi**: `src/ui/animations.ts` (`syncThemeSeg`, `resetThemeSegCache`)
- **Backup & Repo**: `src/data/backupService.ts`, `src/logic/backup.ts`, `src/data/repositories.ts` (`SettingsRepo`, `AppDataRepo`)

## Ketentuan Fitur

1. **Profil**:
   - Mengubah nama pengguna (`#p-name`, `data-bind="profile.name"`).
2. **Tampilan Tema (`.seg.theme-seg`)**:
   - Dua pilihan: **Terang** (`light`, ikon `I.sun`) dan **Gelap** (`dark`, ikon `I.moon`) dengan sliding pill `.theme-seg-ind` (`syncThemeSeg`).
   - (Catatan: opsi *Otomatis* dan kartu *Animasi intro* tidak ditampilkan di UI halaman Saya sejak versi `1.0.8`, namun handler `intro-mode` dan `anim-mode` tetap ada di `app.ts`.)
3. **Preferensi Input & Bantuan**:
   - Switch **Getaran tombol numpad** (`toggle-haptic`).
   - Tombol **Panduan aplikasi** (`open-tutorial`) untuk memulai ulang Room Tour interaktif (yang otomatis ditawarkan 1x saat pertama kali aplikasi dibuka).
4. **Manajemen Data**:
   - Ringkasan jumlah transaksi, transfer, kategori, dan rekening.
   - **Cadangkan data** (`backup` → ekspor `.json` beserta gambar lewat SAF/Share).
   - **Pulihkan dari cadangan** (`restore` → validasi & impor `.json`).
   - **Muat data contoh** (`ask-sample`) dan **Hapus semua data** (`ask-wipe` → `wipe`).
   - Aksi berat (`backup-export`, `backup-import`, `ask-wipe`, `wipe`) dikunci oleh `BUSY_ACTIONS`.
