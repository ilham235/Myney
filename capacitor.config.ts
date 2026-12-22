import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.myney.app',
  appName: 'Myney',
  webDir: 'dist',
  android: {
    path: '.',
    allowMixedContent: false,
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 2500,
      launchFadeOutDuration: 0,
      backgroundColor: '#3f765f',
      showSpinner: false,
    },
    SystemBars: {
      insetsHandling: 'css',
      initialViewportFitValueHint: 'cover',
    },
    /**
     * Strategi tunggal resize keyboard di Android:
     * AndroidManifest MainActivity memakai windowSoftInputMode="adjustResize" yang
     * otomatis ditangani oleh Capacitor SystemBars (insetsHandling: 'css').
     * Jangan aktifkan resizeOnFullScreen agar tidak terjadi double-resize.
     * JS hanya membaca keyboardWillShow/Hide + visualViewport sebagai fallback offset.
     */
    Keyboard: {},
  },
};

export default config;
