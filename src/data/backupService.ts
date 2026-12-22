import { Capacitor, registerPlugin } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { createBackupPayload, parseAndValidateBackup } from '../logic/backup.ts';
import { getToday, ymd } from '../logic/date.ts';
import type { AppState, BackupImportResult } from '../types/models.ts';
import {
  clearAllAppImages,
  readImageAsDataUrl,
  saveCategoryIconFile,
  saveImageFile,
} from './imageStore.ts';
import { AppDataRepo } from './repositories.ts';

interface BackupPluginInterface {
  saveJsonFile(options: {
    filename: string;
    content: string;
  }): Promise<{ saved: boolean; cancelled?: boolean; uri?: string }>;
  pickJsonFile(): Promise<{
    picked: boolean;
    cancelled?: boolean;
    content?: string;
  }>;
}

const BackupPlugin = registerPlugin<BackupPluginInterface>('BackupPlugin');

export async function buildBackupJson(state: AppState): Promise<string> {
  const txImagesById: Record<string, string> = {};
  for (const tx of state.tx) {
    if (tx.image_path) {
      const dataUrl = await readImageAsDataUrl(tx.image_path);
      if (dataUrl) {
        txImagesById[tx.id] = dataUrl;
      }
    }
  }

  const transferImagesById: Record<string, string> = {};
  for (const tr of state.transfers || []) {
    if (tr.image_path) {
      const dataUrl = await readImageAsDataUrl(tr.image_path);
      if (dataUrl) {
        transferImagesById[tr.id] = dataUrl;
      }
    }
  }

  const catImagesById: Record<string, string> = {};
  for (const cat of state.cats) {
    if (cat.icon_type === 'image' && cat.icon_value) {
      const dataUrl = await readImageAsDataUrl(cat.icon_value);
      if (dataUrl) {
        catImagesById[cat.id] = dataUrl;
      }
    }
  }

  const planImagesById: Record<string, string> = {};
  for (const plan of state.plans || []) {
    if (plan.icon_type === 'image' && plan.icon_value) {
      const dataUrl = await readImageAsDataUrl(plan.icon_value);
      if (dataUrl) {
        planImagesById[plan.id] = dataUrl;
      }
    }
  }

  const payload = createBackupPayload(
    state,
    txImagesById,
    catImagesById,
    transferImagesById,
    planImagesById
  );
  return JSON.stringify(payload, null, 2);
}

export function defaultBackupFilename(): string {
  return `myney-cadangan-${ymd(getToday())}.json`;
}

export async function saveBackupViaSaf(
  state: AppState
): Promise<'saved' | 'cancelled'> {
  const json = await buildBackupJson(state);
  const filename = defaultBackupFilename();

  if (!Capacitor.isNativePlatform()) {
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return 'saved';
  }

  const res = await BackupPlugin.saveJsonFile({ filename, content: json });
  return res.saved ? 'saved' : 'cancelled';
}

export async function shareBackupFile(state: AppState): Promise<void> {
  const json = await buildBackupJson(state);
  const filename = defaultBackupFilename();

  if (!Capacitor.isNativePlatform()) {
    await saveBackupViaSaf(state);
    return;
  }

  await Filesystem.writeFile({
    path: filename,
    data: json,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
  });

  const uriRes = await Filesystem.getUri({
    path: filename,
    directory: Directory.Cache,
  });

  await Share.share({
    title: 'Cadangan Myney',
    text: 'File cadangan data Myney (.json)',
    files: [uriRes.uri],
    dialogTitle: 'Bagikan file cadangan Myney',
  });
}

export async function pickAndValidateBackupFile(): Promise<
  | { status: 'cancelled' }
  | { status: 'invalid'; error: string }
  | { status: 'ready'; result: BackupImportResult }
> {
  let content: string | null = null;

  if (!Capacitor.isNativePlatform()) {
    content = await new Promise<string | null>((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,application/json';
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) {
          resolve(null);
          return;
        }
        resolve(await file.text());
      };
      input.click();
    });
  } else {
    const res = await BackupPlugin.pickJsonFile();
    if (!res.picked || res.cancelled) {
      return { status: 'cancelled' };
    }
    content = res.content ?? '';
  }

  if (content === null) {
    return { status: 'cancelled' };
  }

  const validated = parseAndValidateBackup(content);
  if (!validated.ok) {
    return { status: 'invalid', error: validated.error };
  }
  return { status: 'ready', result: validated.data };
}

export async function applyValidatedBackup(
  result: BackupImportResult
): Promise<AppState> {
  await clearAllAppImages();

  const nextState: AppState = {
    ...result.state,
    cats: result.state.cats.map((c) => ({ ...c })),
    accts: result.state.accts.map((a) => ({ ...a })),
    tx: result.state.tx.map((t) => ({ ...t })),
    transfers: (result.state.transfers || []).map((tr) => ({ ...tr })),
    plans: (result.state.plans || []).map((p) => ({ ...p })),
    plan_items: (result.state.plan_items || []).map((pi) => ({ ...pi })),
    plan_deposits: (result.state.plan_deposits || []).map((pd) => ({ ...pd })),
  };

  for (const cat of nextState.cats) {
    const iconData = result.catImagesById[cat.id];
    if (iconData) {
      cat.icon_type = 'image';
      cat.icon_value = await saveCategoryIconFile(iconData);
    }
  }

  for (const plan of nextState.plans || []) {
    const iconData = result.planImagesById?.[plan.id];
    if (iconData) {
      plan.icon_type = 'image';
      plan.icon_value = await saveCategoryIconFile(iconData);
    }
  }

  for (const tx of nextState.tx) {
    const imgData = result.txImagesById[tx.id];
    if (imgData) {
      tx.image_path = await saveImageFile(imgData);
    } else {
      tx.image_path = '';
    }
  }

  for (const tr of nextState.transfers) {
    const imgData = result.transferImagesById[tr.id];
    if (imgData) {
      tr.image_path = await saveImageFile(imgData);
    } else {
      tr.image_path = '';
    }
  }

  await AppDataRepo.replaceAll(nextState, { clearImages: false });
  return nextState;
}
