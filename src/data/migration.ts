import { parseAndValidateBackup } from '../logic/backup.ts';
import { createSampleData } from '../logic/defaults.ts';
import { saveCategoryIconFile, saveImageFile } from './imageStore.ts';
import { AppDataRepo, SettingsRepo } from './repositories.ts';
import { initDatabase } from './sqlite.ts';

const LEGACY_KEY = 'myney.v1';

/**
 * Inisialisasi database SQLite pada peluncuran aplikasi:
 * 1. Menjalankan migrasi skema berversi (v1 -> v2 dengan mempertahankan data lama).
 * 2. Jika belum pernah diinisialisasi dan terdapat data lama di localStorage (`myney.v1`),
 *    migrasikan sekali saja ke SQLite + simpan gambar ke Directory.Data.
 * 3. Jika database masih kosong (instalasi baru), muat data contoh awal.
 */
export async function bootstrapDatabase(): Promise<void> {
  await initDatabase();
  const settings = await SettingsRepo.getAll();

  if (settings.initialized === '1') {
    return;
  }

  let legacyRaw: string | null = null;
  try {
    legacyRaw = localStorage.getItem(LEGACY_KEY);
  } catch {
    legacyRaw = null;
  }

  if (legacyRaw && settings.migrated_from_localstorage !== '1') {
    const validated = parseAndValidateBackup(legacyRaw);
    if (validated.ok) {
      const { state, txImagesById, transferImagesById, catImagesById } = validated.data;
      for (const cat of state.cats) {
        const iconData = catImagesById[cat.id];
        if (iconData) {
          cat.icon_type = 'image';
          cat.icon_value = await saveCategoryIconFile(iconData);
        }
      }
      for (const tx of state.tx) {
        const inlineDataUrl = txImagesById[tx.id];
        if (inlineDataUrl) {
          tx.image_path = await saveImageFile(inlineDataUrl);
        }
      }
      for (const tr of state.transfers) {
        const inlineDataUrl = transferImagesById[tr.id];
        if (inlineDataUrl) {
          tr.image_path = await saveImageFile(inlineDataUrl);
        }
      }
      await AppDataRepo.replaceAll(state, { clearImages: false });
      await SettingsRepo.set('migrated_from_localstorage', '1');
      try {
        localStorage.removeItem(LEGACY_KEY);
      } catch {
        // ignore
      }
      return;
    }
  }

  const initialSample = createSampleData();
  await AppDataRepo.replaceAll(initialSample, { clearImages: false });
  await SettingsRepo.set('migrated_from_localstorage', '1');
}
