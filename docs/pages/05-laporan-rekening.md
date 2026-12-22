# Halaman 05: Laporan → Rekening

Sub-halaman kedua dari Tab `laporan` (`repTab === 'rekening'`) untuk melihat total saldo, mengelola daftar rekening, serta memantau saldo yang dialokasikan ke Rencana.

## File Terkait

- **View**: `src/ui/views.ts` (`vRekening`, `mAcct`, `mAcctPick`)
- **Controller**: `src/ui/app.ts` (handler `acct-new`, `acct-manage`, `acct-edit`, `acct-save`, `acct-del`, `acct-reassign-del`, `ap-select`)
- **Logic**: `src/logic/defaults.ts` (`defaultAccounts`), `src/logic/finance.ts` (`accountBalance`)
- **Repo & Query**: `src/data/repositories.ts` (`AccountRepo`), `src/data/queries.ts` (`getAccountBalancesFromDb`)

## Ketentuan Fitur

1. **Tampilan Sederhana (Tanpa Pemisahan Aset & Liabilitas)**:
   - Kartu hero menampilkan **Total saldo** (penjumlahan saldo seluruh rekening).
   - Satu **Daftar rekening** menampilkan semua rekening beserta saldonya masing-masing.
2. **Kelola Rekening**:
   - Tombol **Tambah rekening** (`acct-new`) membuka modal `mAcct` (input Nama rekening, Saldo awal, dan Ikon).
   - Tombol **Kelola rekening** (`acct-manage`) mengaktifkan mode edit (`UI.manage`) untuk memunculkan tombol ubah (`acct-edit`) pada setiap baris rekening.
3. **Penghapusan Aman (`acct-del` & `acct-reassign-del`)**:
   - Jika rekening sudah dipakai oleh transaksi, transfer, atau rencana (`txCount > 0`), database menolak penghapusan langsung dan modal menampilkan opsi memindahkan seluruh catatan ke rekening lain sebelum menghapus.
4. **Kompatibilitas Skema**:
   - Kolom `grp` pada tabel SQLite `accounts` tetap dipertahankan (`'aset'` sebagai default untuk rekening baru) agar kompatibel dengan database lama dan file backup `.json`.
   - Rekening bawaan pada data contoh terdiri dari: `Tunai`, `Rekening Bank`, dan `E-wallet`.
