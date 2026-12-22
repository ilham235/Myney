# Halaman 04: Laporan → Analisis

Sub-halaman pertama dari Tab `laporan` (`repTab === 'analisis'`) untuk membandingkan arus kas bulanan terhadap bulan sebelumnya serta memantau anggaran bulanan.

## File Terkait

- **View**: `src/ui/views.ts` (`vLaporan`, `reportSubpage`, `vAnalisis`, `mBudget`)
- **Controller**: `src/ui/app.ts` (`patchReportSubpage`, handler `rep-tab`, `rep-shift`, `budget`, `budget-save`)
- **Animasi**: `src/ui/animations.ts` (`syncReportSeg`, `resetReportSegCache`)
- **Query & Repo**: `src/data/queries.ts` (`getPeriodTotals`, `getBudgetStatus`), `src/data/repositories.ts` (`BudgetRepo`)

## Ketentuan Fitur

1. **Header Sub-Halaman Laporan (`.seg.rep-seg`)**:
   - Berisi 2 tab: **Analisis** dan **Rekening** dengan sliding pill `.rep-seg-ind`.
   - Berpindah tab memanggil `patchReportSubpage()` untuk memperbarui `#rep-subpage` tanpa me-render ulang header Laporan.
2. **Navigasi Bulan (`rep-shift`)**:
   - Tombol kiri/kanan menggeser `UI.repMonth` per bulan.
3. **Ringkasan & Perbandingan**:
   - Menampilkan total pengeluaran/pemasukan bulan terpilih, perbandingan terhadap bulan sebelumnya, serta rata-rata pengeluaran harian.
4. **Anggaran Bulanan (`mBudget`)**:
   - Tombol `data-act="budget"` membuka modal pengaturan total anggaran bulanan dan batas anggaran per kategori pengeluaran.
