# Halaman 08: Intro Startup & Navigasi Bawah

Komponen lintas halaman yang mengatur animasi pembuka aplikasi, navigasi bawah persisten, serta sistem performa animasi.

## File Terkait

- **Intro**: `src/ui/intro/intro.config.ts`, `src/ui/intro/introArtwork.ts`, `src/ui/intro/introPlayer.ts`, `src/ui/intro/introPreview.ts`
- **Navigasi & View**: `src/ui/views.ts` (`renderNavHtml`, `shouldHideNav`, `vNav`)
- **Animasi**: `src/ui/animations.ts` (`mountPersistentNav`, `syncPersistentNav`, `onPageRendered`, `onModalRendered`, `setEcoMode`, `isReducedMotion`, `createSegSync`)
- **Controller**: `src/ui/app.ts` (`go`, `handleAction` untuk `tab`, `anim-mode`, `intro-mode`)

## Ketentuan Fitur

1. **Intro Startup**:
   - Diputar di `#intro-root` saat aplikasi pertama kali dibuka sesuai mode (`full`, `short`, `off`) dan preferensi reduced motion.
2. **Navigasi Bawah Persisten (`#nav-root`)**:
   - 5 tombol: `riwayat`, `grafik`, `tambah` (tombol CTA tengah), `laporan`, dan `saya`.
   - Disembunyikan otomatis oleh `shouldHideNav(UI)` saat berada di halaman `tambah` atau `vPlanForm`.
3. **Sliding Pill Indicators (`createSegSync`)**:
   - Indikator pill geser dengan animasi spring dipakai pada:
     - `.add-tabs` → `.add-tab-ind` (`syncAddTabs`)
     - `.seg.g-type-seg` → `.g-type-ind` (`syncGrafikTypeSeg`)
     - `.seg.rep-seg` → `.rep-seg-ind` (`syncReportSeg`)
     - `.seg.theme-seg` → `.theme-seg-ind` (`syncThemeSeg`)
     - `#g-ptabs` → `.g-ptab-ind` (`syncGrafikPeriodTabs`)
4. **Eco Animation Mode (`anim-eco`)**:
   - `animations.ts` memantau frame-drop lewat `requestAnimationFrame` (`monitorFrameDrops`). Jika terjadi drop beruntun (`>= 90`), `setEcoMode(true)` aktif otomatis dan menambahkan class `anim-eco` pada `document.body`.
   - Dapat juga diatur lewat setting `anim_mode` (`'full' | 'eco'`).
