# Halaman 02: Grafik

Halaman analisis visual (Tab `grafik`) untuk melihat proporsi pengeluaran atau pemasukan per kategori dalam bentuk Donut Chart dan daftar persentase/nominal.

## File Terkait

- **View**: `src/ui/views.ts` (`vGrafik`, `grafikChartBody`, `getMemoizedDonutSvg`)
- **Chart SVG**: `src/ui/charts.ts`
- **Controller**: `src/ui/app.ts` (`patchGrafikType`, handler `g-type`, `g-menu-toggle`, `g-range-menu`, `g-period-pick`, `g-page`)
- **Animasi**: `src/ui/animations.ts` (`syncGrafikTypeSeg`, `resetGrafikTypeCache`, `syncGrafikPeriodTabs`, `resetGrafikIndicatorCache`, `syncGrafikPager`, `scrollGrafikPagerTo`)
- **Query**: `src/data/queries.ts` (`getTotalsByCategory`, `getGrafikPeriodTabs`)

## Ketentuan Fitur

1. **Toggle Jenis Transaksi (`.seg.g-type-seg`)**:
   - Dua pilihan: **Pengeluaran** (`out`) dan **Pemasukan** (`in`).
   - Memakai sliding pill indicator `.g-type-ind` (`syncGrafikTypeSeg`).
   - Saat berpindah tipe (`data-act="g-type"`), controller memanggil `patchGrafikType()` yang hanya memperbarui `#g-chart-body` tanpa me-render ulang seluruh halaman.
2. **Pemilih Periode**:
   - Tombol kalender (`g-menu-toggle`) membuka menu dropdown `#g-period-menu` (`Pekan`, `Bulan`, `Tahun`, `Periode`).
   - Untuk `mingguan`, `bulanan`, dan `tahunan`, tampil bar tab periode horizontal `#g-ptabs` dengan indikator `.g-ptab-ind`.
   - Untuk `periode`, tampil dua input tanggal (`Dari` dan `Sampai`).
3. **Pager 3 Halaman (`#g-pager`)**:
   - Halaman 0: **PER KATEGORI** (Donut + persentase per kategori).
   - Halaman 1: **NOMINAL PER KATEGORI** (Donut + nominal Rupiah per kategori).
   - Halaman 2: **TOTAL & RATA-RATA** (Total, rata-rata/hari, rata-rata/transaksi, jumlah transaksi, transaksi terbesar).
   - Mendukung swipe horizontal maupun klik dot indikator (`g-page`).
4. **Daftar Kategori (`.g-cat-card`)**:
   - Menampilkan progress bar dan nominal tiap kategori di bawah kartu grafik.
