# Halaman 03: Tambah / Ubah

Halaman full-screen (Tab `tambah`, bottom nav disembunyikan) untuk mencatat transaksi baru (`out`/`in`), transfer antar rekening (`transfer`), atau mengubah catatan yang sudah ada.

## File Terkait

- **View**: `src/ui/views.ts` (`vTambah`, `addBody`, `mCatManage`, `mCat`, `mPhotoPick`, `mDiscardConfirm`)
- **Controller**: `src/ui/app.ts` (`go`, `patchAddBody`, `requestCancelAdd`, `createAddDraft`, `persistAddDraft`, `setupAddInteractions`, handler `add-*` & `np-*`)
- **Logic**: `src/logic/calculator.ts` (`evaluateExpression`, `formatExpressionDisplay`)
- **Animasi**: `src/ui/animations.ts` (`syncAddTabs`, `resetAddTabCache`)
- **Style**: `src/styles/main.css` (`.add-screen`, `.add-tabs`, `.add-tab-ind`, `.add-body`, `.add-dock`, `.add-dock.numpad-collapsed`, `.add-numpad`)

## Ketentuan Fitur

1. **Tab Jenis Pencatatan (`.add-tabs`)**:
   - 3 tab: **Pengeluaran** (`out`), **Pemasukan** (`in`), **Transfer** (`transfer`) dengan sliding pill `.add-tab-ind`.
   - Berpindah tab memanggil `patchAddBody()` untuk memperbarui `#add-body` secara parsial.
   - **Aturan Edit**: Jika sedang mengedit transaksi (`editingOrigin === 'tx'`), tab `transfer` terkunci (`data-edit-locked="1"`). Sebaliknya jika mengedit transfer (`editingOrigin === 'transfer'`), tab `out`/`in` terkunci.
2. **Mode Pengeluaran / Pemasukan**:
   - Menampilkan grid kategori (`visibleCats`, kategori yang `hidden === true` tidak ditampilkan) + tombol **Atur** (`add-cat-manage`).
   - Saat menambah data baru, kategori dimulai kosong (`cat: ''`) dan **panel input nominal / numpad tidak muncul sebelum pengguna memilih kategori**. Begitu kategori diketuk (`add-cat-pick`), numpad langsung muncul; jika kategori yang sama diketuk lagi, pilihan kategori dibatalkan (`cat: ''`), warna kembali normal, dan numpad tertutup.
   - Tombol rekening di sisi kiri baris nominal (`add-pick-acct`) membuka `mAcctPick`.
3. **Mode Transfer**:
   - Menampilkan kartu **Dari rekening** (`add-pick-from`), tombol tukar (`add-swap-accts`), dan **Ke rekening** (`add-pick-to`).
   - **Collapsible Numpad**: Saat masuk ke mode `transfer`, `transferPadOpen` default-nya `false` sehingga `.add-dock` mendapat class `numpad-collapsed` (baris catatan & numpad tersembunyi). Mengetuk baris nominal (`data-act="add-amt-toggle-pad"`) akan membuka/tutup numpad.
4. **Numpad Kalkulator & Catatan**:
   - Mendukung ekspresi `+` dan `-` serta desimal koma. Jika masih ada operator, tombol kanan bawah menampilkan `=` untuk menghitung hasil sebelum simpan (`✓`).
   - Mengetuk baris catatan (`#add-note`) menyembunyikan numpad (`note-editing`) dan membuka keyboard sistem.
   - Mendukung lampiran foto via kamera/galeri (`mPhotoPick`) dan konfirmasi batal jika form berubah (`mDiscardConfirm`).
5. **Proteksi Simpan**:
   - `add-save` termasuk dalam `BUSY_ACTIONS` (`aria-busy="true"`).
