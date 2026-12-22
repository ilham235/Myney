# Halaman 01: Riwayat

Halaman utama (Tab `riwayat`) untuk melihat daftar transaksi dan transfer berdasarkan periode waktu, mencari catatan, serta membuka detail/edit/hapus transaksi.

## File Terkait

- **View**: `src/ui/views.ts` (`vRiwayat`, `topHist`, `vCal`, `histBody`, `txRowFlat`, `transferRowFlat`, `mTx`, `mTransfer`, `mPeriod`)
- **Controller**: `src/ui/app.ts` (`buildSnapshot`, `updateHistSummaryDom`, handler `#q`, `handleAction`)
- **Query**: `src/data/queries.ts` (`getHistoryEntriesInRange`, `getPeriodTotals`, `getDailyTotalsForMonth`, `getTransactionViewById`, `getTransferViewById`)
- **Style**: `src/styles/main.css` (bagian `.hist-*`, `.cal-*`, `.tx-row-flat`)

## Ketentuan Fitur

1. **Header & Filter Periode (`topHist`)**:
   - Mendukung mode filter: `harian`, `mingguan`, `bulanan`, `tahunan`, dan `periode` (rentang tanggal custom).
   - Navigasi maju/mundur periode dan modal pemilih periode (`mPeriod`).
   - Tombol kalender membuka/menutup tampilan kalender bulanan (`vCal`) yang menampilkan ringkasan pemasukan/pengeluaran harian.
2. **Pencarian (`#q`)**:
   - Input `#q` melakukan filter live ke `AppQueries.getHistoryEntriesInRange` dan `getPeriodTotals` lalu memperbarui `#hist-body` dan `.hist-metrics` secara parsial (`updateHistSummaryDom`) agar fokus keyboard pada `#q` tidak hilang.
3. **Ringkasan Periode**:
   - Menampilkan 3 metrik: **Pengeluaran**, **Pemasukan**, dan **Saldo** (selisih).
4. **Daftar Catatan (`histBody`)**:
   - Menggabungkan `tx` (transaksi biasa) dan `transfer` (antar rekening), dikelompokkan per tanggal.
   - Mengetuk baris transaksi membuka modal `mTx` (detail, foto lampiran, tombol **Ubah**, dan **Hapus** dengan konfirmasi).
   - Mengetuk baris transfer membuka modal `mTransfer` (detail, foto lampiran, tombol **Ubah**, dan **Hapus**).
5. **Proteksi Aksi**:
   - Aksi hapus (`tx-delete`) menggunakan `BUSY_ACTIONS` (`aria-busy="true"`) untuk mencegah klik ganda.
