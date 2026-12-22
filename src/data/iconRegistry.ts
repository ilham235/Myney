import { iconToSVG, replaceIDs } from '@iconify/utils';
import iconSetsMetaRaw from '../generated/iconSetsMeta.json';
import preloadedIconsRaw from '../generated/preloadedIcons.json';
import {
  expandIndonesianSearch,
  matchesIconItem,
} from '../logic/iconSynonyms.ts';
import type { IconSetMeta, IconSetPrefix } from '../types/models.ts';

interface PreloadedIconEntry {
  body: string;
  width: number;
  height: number;
}

type RawIndexTuple = [string, number] | [string, number, string];

export interface IconIndexEntry {
  fullName: string;
  prefix: IconSetPrefix;
  name: string;
  groupMask: number;
  tags?: string;
}

export interface IconSearchOptions {
  activeSet: 'all' | IconSetPrefix;
  groupBit: number | null;
  query: string;
  limit?: number;
}

export const ICON_SETS_META: IconSetMeta[] = iconSetsMetaRaw as IconSetMeta[];

const preloadedIcons = preloadedIconsRaw as Record<string, PreloadedIconEntry>;
const loadedIndex = new Map<IconSetPrefix, IconIndexEntry[]>();
const loadingIndexPromises = new Map<IconSetPrefix, Promise<IconIndexEntry[]>>();
const svgCache = new Map<string, string>();

const INDEX_LOADERS: Record<IconSetPrefix, () => Promise<{ default: unknown }>> = {
  mdi: () => import('../generated/index-mdi.json'),
  lucide: () => import('../generated/index-lucide.json'),
  tabler: () => import('../generated/index-tabler.json'),
  ph: () => import('../generated/index-ph.json'),
  solar: () => import('../generated/index-solar.json'),
  'fa6-solid': () => import('../generated/index-fa6-solid.json'),
  'fluent-emoji-flat': () => import('../generated/index-fluent-emoji-flat.json'),
};

export function isValidIconSetPrefix(p: string): p is IconSetPrefix {
  return p in INDEX_LOADERS;
}

export function parseIconifyName(
  fullName: string
): { prefix: IconSetPrefix; name: string } | null {
  const idx = fullName.indexOf(':');
  if (idx <= 0) return null;
  const prefix = fullName.slice(0, idx);
  const name = fullName.slice(idx + 1);
  if (!name || !isValidIconSetPrefix(prefix)) return null;
  return { prefix, name };
}

export async function loadIconSet(_prefix: IconSetPrefix): Promise<void> {
  // All curated icons are preloaded in preloadedIcons.json to keep the APK lightweight.
}

export async function loadIconIndex(
  prefix: IconSetPrefix
): Promise<IconIndexEntry[]> {
  const cached = loadedIndex.get(prefix);
  if (cached) return cached;

  const inflight = loadingIndexPromises.get(prefix);
  if (inflight) return inflight;

  const p = INDEX_LOADERS[prefix]().then((mod) => {
    const raw = (mod.default || mod) as RawIndexTuple[];
    const parsed: IconIndexEntry[] = raw.map((t) => ({
      fullName: `${prefix}:${t[0]}`,
      prefix,
      name: t[0],
      groupMask: t[1],
      tags: t[2],
    }));
    loadedIndex.set(prefix, parsed);
    loadingIndexPromises.delete(prefix);
    return parsed;
  });
  loadingIndexPromises.set(prefix, p);
  return p;
}

export async function ensureIconSetsLoaded(
  _prefixes: IconSetPrefix[]
): Promise<boolean> {
  return false;
}

export async function preloadIconsUsedByApp(fullNames: string[]): Promise<void> {
  const prefixes = new Set<IconSetPrefix>();
  for (const fullName of fullNames) {
    if (!fullName || preloadedIcons[fullName]) continue;
    const parsed = parseIconifyName(fullName);
    if (parsed) prefixes.add(parsed.prefix);
  }
  if (prefixes.size === 0) return;
  await ensureIconSetsLoaded(Array.from(prefixes));
}

function buildSvgMarkup(
  key: string,
  body: string,
  width: number,
  height: number,
  sizePx: number
): string {
  const cacheKey = `${key}@${sizePx}`;
  const existing = svgCache.get(cacheKey);
  if (existing) return existing;

  const renderData = iconToSVG(
    { body, width, height },
    { width: `${sizePx}px`, height: `${sizePx}px` }
  );
  const attrs = renderData.attributes;
  const viewBox = attrs.viewBox || `0 0 ${width} ${height}`;
  const cleanBody = replaceIDs(renderData.body);
  const svg = `<svg class="iconify-svg" xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${sizePx}" height="${sizePx}" aria-hidden="true" focusable="false">${cleanBody}</svg>`;
  svgCache.set(cacheKey, svg);
  return svg;
}

/**
 * Menghasilkan SVG inline secara sinkron jika ikon tersedia di preloadedIcons
 * atau set-nya sudah dimuat ke memori. Mengembalikan null jika chunk set masih lazy-loading.
 */
export function renderIconifySvgSync(
  fullName: string,
  sizePx = 22
): string | null {
  if (!fullName) return null;
  const pre = preloadedIcons[fullName];
  if (pre) {
    return buildSvgMarkup(fullName, pre.body, pre.width, pre.height, sizePx);
  }
  return null;
}

export async function renderIconifySvgAsync(
  fullName: string,
  sizePx = 22
): Promise<string> {
  const sync = renderIconifySvgSync(fullName, sizePx);
  if (sync) return sync;

  const fallback = preloadedIcons['mdi:tag-outline'];
  return buildSvgMarkup(
    'mdi:tag-outline',
    fallback.body,
    fallback.width,
    fallback.height,
    sizePx
  );
}

const EXCLUDED_ICON_RE =
  /(?:^|-)(?:off|alert|remove|cancel|error|warning|minus|plus|check|edit|lock|cog|arrow|chevron|dots|broken|linear|multiple|question|help)(?:-|$)/;
const STYLE_SUFFIX_RE =
  /-(?:outline|fill|filled|bold|duotone|solid|regular|light|thin|rounded|sharp|alt|\d+)$/;

export async function searchIcons(
  opts: IconSearchOptions
): Promise<IconIndexEntry[]> {
  const targetPrefixes: IconSetPrefix[] =
    opts.activeSet === 'all'
      ? ICON_SETS_META.map((s) => s.prefix)
      : [opts.activeSet];

  const indexes = await Promise.all(targetPrefixes.map((p) => loadIconIndex(p)));
  const expanded = expandIndonesianSearch(opts.query);
  const groupMaskBit = opts.groupBit !== null ? 1 << opts.groupBit : 0;
  const isSearching = expanded.expandedGroups.length > 0;
  const limit = opts.limit ?? 50;
  const perSetCap =
    !isSearching && opts.activeSet === 'all'
      ? Math.max(7, Math.ceil(limit / targetPrefixes.length))
      : limit;
  const seenBase = new Set<string>();

  const results: IconIndexEntry[] = [];
  for (const list of indexes) {
    let addedFromSet = 0;
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (item.groupMask === 0) continue;
      if (groupMaskBit && (item.groupMask & groupMaskBit) === 0) continue;
      if (EXCLUDED_ICON_RE.test(item.name)) continue;
      if (
        isSearching &&
        !matchesIconItem(item.name, item.tags, expanded)
      ) {
        continue;
      }
      if (!isSearching) {
        const baseKey = `${item.prefix}:${item.name.replace(STYLE_SUFFIX_RE, '')}`;
        if (seenBase.has(baseKey)) continue;
        seenBase.add(baseKey);
      }
      results.push(item);
      addedFromSet++;
      if (results.length >= limit) {
        return results;
      }
      if (addedFromSet >= perSetCap) {
        break;
      }
    }
  }
  return results;
}
