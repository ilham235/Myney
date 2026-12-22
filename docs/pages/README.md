# Peta Dokumentasi Halaman Myney

Folder ini berisi ketentuan fitur per halaman untuk aplikasi **Myney** (1 halaman = 1 file `.md`). Gunakan indeks ini untuk menemukan file sumber yang tepat sebelum mengubah kode.

## Daftar Halaman

| Halaman / Bagian | File Dokumentasi | Renderer Utama |
|---|---|---|
| **Riwayat** (Tab 1) | [01-riwayat.md](./01-riwayat.md) | `vRiwayat`, `topHist`, `vCal`, `histBody` (`src/ui/views.ts`) |
| **Grafik** (Tab 2) | [02-grafik.md](./02-grafik.md) | `vGrafik`, `grafikChartBody` (`src/ui/views.ts`) |
| **Tambah / Ubah** (Tab Tengah) | [03-tambah.md](./03-tambah.md) | `vTambah`, `addBody` (`src/ui/views.ts`) |
| **Laporan → Analisis** | [04-laporan-analisis.md](./04-laporan-analisis.md) | `vLaporan`, `vAnalisis` (`src/ui/views.ts`) |
| **Laporan → Rekening** | [05-laporan-rekening.md](./05-laporan-rekening.md) | `vLaporan`, `vRekening` (`src/ui/views.ts`) |
| **Saya** (Tab 5) | [07-saya.md](./07-saya.md) | `vSaya` (`src/ui/views.ts`) |
| **Intro & Navigasi Bawah** | [08-intro-dan-navigasi.md](./08-intro-dan-navigasi.md) | `renderNavHtml`, `introPlayer.ts`, `animations.ts` |

## Arsitektur Singkat

- **Render HTML**: `src/ui/views.ts` menghasilkan string HTML murni dari `ViewSnapshot` dan `UiState`.
- **State, Event & Database Calls**: `src/ui/app.ts` mengelola `UI`, `currentSnap`, `buildSnapshot()`, `refreshAndRender()`, serta seluruh handler `data-act` di `handleAction()`.
- **Animasi & Indikator**: `src/ui/animations.ts` menangani transisi halaman, ripple, bounce, eco mode (`anim-eco`), dan posisi sliding pill indicator (`.add-tab-ind`, `.g-type-ind`, `.rep-seg-ind`, `.theme-seg-ind`, `.g-ptab-ind`, dan bottom nav).
- **Styling**: `src/styles/main.css` dan `src/styles/theme.css`.
- **Model & Data**: `src/types/models.ts`, `src/data/queries.ts`, `src/data/repositories.ts`, `src/data/sqlite.ts`.

## Aturan Umum untuk Agent

1. **Jangan gunakan `rg`** jika tidak tersedia di sistem; gunakan `grep -rn`.
2. **Jangan duplikasi logika** indikator atau helper; gunakan pola `createSegSync` di `src/ui/animations.ts` atau helper di `src/logic/`.
3. **Verifikasi**: Setelah mengubah kode, selalu jalankan `npm run build && npm test`.
