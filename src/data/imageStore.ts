import { Capacitor, registerPlugin } from '@capacitor/core';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { uid } from '../logic/format.ts';

interface HapticPluginInterface {
  tap(): Promise<void>;
}

const HapticPlugin = registerPlugin<HapticPluginInterface>('HapticPlugin');

export function triggerHapticTap(enabled: boolean): void {
  if (!enabled) return;
  if (Capacitor.isNativePlatform()) {
    void HapticPlugin.tap().catch(() => {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(10);
      }
    });
    return;
  }
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate(10);
  }
}

const RECEIPTS_DIR = 'receipts';
const CAT_ICONS_DIR = 'category-icons';

const previewUrlCache = new Map<string, string>();
const webImageStore = new Map<string, string>();

export function getCachedImageUrl(path: string): string {
  if (!path) return '';
  if (path.startsWith('data:image/')) return path;
  return previewUrlCache.get(path) || '';
}

export function compressDataUrl(
  dataUrl: string,
  maxDim = 1280,
  quality = 0.75
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * k));
      const h = Math.max(1, Math.round(img.height * k));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context tidak tersedia'));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => reject(new Error('Gambar tidak dapat diproses'));
    img.src = dataUrl;
  });
}

function readBrowserFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => {
      if (typeof fr.result === 'string') resolve(fr.result);
      else reject(new Error('Gagal membaca file gambar'));
    };
    fr.onerror = () => reject(new Error('Gagal membaca file gambar'));
    fr.readAsDataURL(file);
  });
}

async function pickRawBrowserImage(
  source: 'gallery' | 'camera'
): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    if (source === 'camera') input.capture = 'environment';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      try {
        resolve(await readBrowserFile(file));
      } catch (err) {
        reject(err);
      }
    };
    input.click();
  });
}

export async function pickRawImageDataUrl(
  source: 'gallery' | 'camera'
): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) {
    return pickRawBrowserImage(source);
  }

  if (source === 'camera') {
    const perm = await Camera.checkPermissions();
    if (perm.camera !== 'granted') {
      const req = await Camera.requestPermissions({ permissions: ['camera'] });
      if (req.camera !== 'granted') {
        throw new Error('Izin kamera diperlukan untuk mengambil foto.');
      }
    }
  }

  try {
    const photo = await Camera.getPhoto({
      quality: 90,
      allowEditing: false,
      resultType: CameraResultType.DataUrl,
      source: source === 'camera' ? CameraSource.Camera : CameraSource.Photos,
      correctOrientation: true,
    });
    return photo.dataUrl || null;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/cancel/i.test(msg)) {
      return null;
    }
    throw err;
  }
}

export async function pickCompressedImage(
  source: 'gallery' | 'camera',
  maxDim = 1280,
  quality = 0.75
): Promise<string | null> {
  const raw = await pickRawImageDataUrl(source);
  if (!raw) return null;
  return compressDataUrl(raw, maxDim, quality);
}

function stripDataUrlPrefix(dataUrl: string): string {
  const idx = dataUrl.indexOf(',');
  return idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
}

export async function saveImageFile(dataUrl: string): Promise<string> {
  const compressed = dataUrl.startsWith('data:image/jpeg')
    ? dataUrl
    : await compressDataUrl(dataUrl);
  const path = `${RECEIPTS_DIR}/${uid()}.jpg`;

  if (!Capacitor.isNativePlatform()) {
    webImageStore.set(path, compressed);
    previewUrlCache.set(path, compressed);
    return path;
  }

  await Filesystem.writeFile({
    path,
    data: stripDataUrlPrefix(compressed),
    directory: Directory.Data,
    recursive: true,
  });

  await warmImageUrl(path, compressed);
  return path;
}

export async function saveCategoryIconFile(dataUrl: string): Promise<string> {
  const isWebp = dataUrl.startsWith('data:image/webp');
  const ext = isWebp ? 'webp' : 'png';
  const path = `${CAT_ICONS_DIR}/${uid()}.${ext}`;

  if (!Capacitor.isNativePlatform()) {
    webImageStore.set(path, dataUrl);
    previewUrlCache.set(path, dataUrl);
    return path;
  }

  await Filesystem.writeFile({
    path,
    data: stripDataUrlPrefix(dataUrl),
    directory: Directory.Data,
    recursive: true,
  });

  await warmImageUrl(path, dataUrl);
  return path;
}

export async function warmImageUrl(
  path: string,
  knownDataUrl?: string
): Promise<string> {
  if (!path) return '';
  if (path.startsWith('data:image/')) return path;
  const existing = previewUrlCache.get(path);
  if (existing) return existing;

  if (!Capacitor.isNativePlatform()) {
    const mem = knownDataUrl || webImageStore.get(path) || '';
    if (mem) previewUrlCache.set(path, mem);
    return mem;
  }

  try {
    const uriRes = await Filesystem.getUri({
      path,
      directory: Directory.Data,
    });
    const src = Capacitor.convertFileSrc(uriRes.uri);
    previewUrlCache.set(path, src);
    return src;
  } catch {
    if (knownDataUrl) {
      previewUrlCache.set(path, knownDataUrl);
      return knownDataUrl;
    }
    return '';
  }
}

function detectMime(path: string, b64: string): string {
  if (path.endsWith('.png') || b64.startsWith('iVBORw0KGgo')) return 'image/png';
  if (path.endsWith('.webp') || b64.startsWith('UklGR')) return 'image/webp';
  return 'image/jpeg';
}

export async function readImageAsDataUrl(path: string): Promise<string> {
  if (!path) return '';
  if (path.startsWith('data:image/')) return path;

  if (!Capacitor.isNativePlatform()) {
    return webImageStore.get(path) || previewUrlCache.get(path) || '';
  }

  try {
    const res = await Filesystem.readFile({
      path,
      directory: Directory.Data,
    });
    if (typeof res.data === 'string' && res.data.length > 0) {
      return res.data.startsWith('data:')
        ? res.data
        : `data:${detectMime(path, res.data)};base64,${res.data}`;
    }
    return '';
  } catch {
    return '';
  }
}

export function isManagedImagePath(path: string): boolean {
  return (
    path.startsWith(`${RECEIPTS_DIR}/`) || path.startsWith(`${CAT_ICONS_DIR}/`)
  );
}

export async function deleteImageFile(path: string): Promise<void> {
  if (!path || !isManagedImagePath(path)) return;
  previewUrlCache.delete(path);

  if (!Capacitor.isNativePlatform()) {
    webImageStore.delete(path);
    return;
  }

  try {
    await Filesystem.deleteFile({
      path,
      directory: Directory.Data,
    });
  } catch {
    // Abaikan jika file sudah tidak ada
  }
}

export async function clearAllReceiptImages(): Promise<void> {
  for (const key of Array.from(previewUrlCache.keys())) {
    if (key.startsWith(`${RECEIPTS_DIR}/`)) previewUrlCache.delete(key);
  }
  for (const key of Array.from(webImageStore.keys())) {
    if (key.startsWith(`${RECEIPTS_DIR}/`)) webImageStore.delete(key);
  }

  if (!Capacitor.isNativePlatform()) return;

  try {
    await Filesystem.rmdir({
      path: RECEIPTS_DIR,
      directory: Directory.Data,
      recursive: true,
    });
  } catch {
    // Abaikan
  }
}

export async function clearAllCategoryIconImages(): Promise<void> {
  for (const key of Array.from(previewUrlCache.keys())) {
    if (key.startsWith(`${CAT_ICONS_DIR}/`)) previewUrlCache.delete(key);
  }
  for (const key of Array.from(webImageStore.keys())) {
    if (key.startsWith(`${CAT_ICONS_DIR}/`)) webImageStore.delete(key);
  }

  if (!Capacitor.isNativePlatform()) return;

  try {
    await Filesystem.rmdir({
      path: CAT_ICONS_DIR,
      directory: Directory.Data,
      recursive: true,
    });
  } catch {
    // Abaikan
  }
}

export async function clearAllAppImages(): Promise<void> {
  await Promise.all([clearAllReceiptImages(), clearAllCategoryIconImages()]);
}
