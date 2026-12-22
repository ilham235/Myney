function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance([r, g, b]) {
  const f = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrast(hex1, hex2) {
  const l1 = luminance(hexToRgb(hex1));
  const l2 = luminance(hexToRgb(hex2));
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

const checks = [
  // Light mode
  ['light: ink on bg', '#0E1512', '#E4EEE7', 4.5],
  ['light: ink on surface', '#0E1512', '#F1F7F2', 4.5],
  ['light: ink on surface-2', '#0E1512', '#D8E5DC', 4.5],
  ['light: muted on bg', '#55625B', '#E4EEE7', 4.5],
  ['light: muted on surface', '#55625B', '#F1F7F2', 4.5],
  ['light: muted on surface-2', '#55625B', '#D8E5DC', 4.5],
  ['light: accent-ink on accent', '#FFFFFF', '#41785F', 4.5],
  ['light: accent-ink on accent-grad start', '#FFFFFF', '#458064', 4.5],
  ['light: accent-ink on accent-grad end', '#FFFFFF', '#376A53', 4.5],
  ['light: white on hero-grad start', '#FFFFFF', '#458064', 4.5],
  ['light: white on hero-grad end', '#FFFFFF', '#376A53', 4.5],
  ['light: accent-deep on surface', '#2F6B51', '#F1F7F2', 4.5],
  ['light: accent-deep on bg', '#2F6B51', '#E4EEE7', 4.5],
  ['light: accent-deep on accent-soft', '#2F6B51', '#E2F0E8', 4.5],
  ['light: yellow-ink on yellow', '#14110A', '#F6C945', 4.5],
  ['light: yellow-ink on yellow-grad start', '#14110A', '#FAD560', 4.5],
  ['light: yellow-ink on yellow-grad end', '#14110A', '#F0BE30', 4.5],
  ['light: yellow-deep on yellow-soft', '#6B5300', '#FCF0C2', 4.5],
  ['light: income on surface', '#2F6B51', '#F1F7F2', 4.5],
  ['light: income on bg', '#2F6B51', '#E4EEE7', 4.5],
  ['light: danger on surface', '#B33A2E', '#F1F7F2', 4.5],
  ['light: danger on bg', '#B33A2E', '#E4EEE7', 4.5],
  ['light: danger on surface-2', '#B33A2E', '#D8E5DC', 4.5],
  ['light: danger on danger-soft', '#B33A2E', '#FBE8E5', 4.5],
  ['light: warn on surface', '#7A5C00', '#F1F7F2', 4.5],
  ['light: warn on bg', '#7A5C00', '#E4EEE7', 4.5],
  ['light: warn on surface-2', '#7A5C00', '#D8E5DC', 4.5],
  ['light: warn on warn-soft', '#7A5C00', '#FCF0C2', 4.5],

  // Dark mode
  ['dark: ink on bg', '#EEF3EF', '#0F1612', 4.5],
  ['dark: ink on surface', '#EEF3EF', '#18221D', 4.5],
  ['dark: ink on surface-2', '#EEF3EF', '#1F2B25', 4.5],
  ['dark: muted on bg', '#9BA8A0', '#0F1612', 4.5],
  ['dark: muted on surface', '#9BA8A0', '#18221D', 4.5],
  ['dark: muted on surface-2', '#9BA8A0', '#1F2B25', 4.5],
  ['dark: accent-ink on accent', '#08100C', '#5FA283', 4.5],
  ['dark: accent-ink on accent-grad start', '#08100C', '#6DB095', 4.5],
  ['dark: accent-ink on accent-grad end', '#08100C', '#559878', 4.5],
  ['dark: white on hero-grad start', '#FFFFFF', '#33684F', 4.5],
  ['dark: white on hero-grad end', '#FFFFFF', '#264F3E', 4.5],
  ['dark: accent-deep on surface', '#8CC5A8', '#18221D', 4.5],
  ['dark: accent-deep on bg', '#8CC5A8', '#0F1612', 4.5],
  ['dark: accent-deep on accent-soft', '#8CC5A8', '#1E3B2F', 4.5],
  ['dark: yellow-ink on yellow', '#14110A', '#F6C945', 4.5],
  ['dark: yellow-ink on yellow-grad start', '#14110A', '#FAD560', 4.5],
  ['dark: yellow-ink on yellow-grad end', '#14110A', '#F0BE30', 4.5],
  ['dark: yellow-deep on yellow-soft', '#F6C945', '#3A3110', 4.5],
  ['dark: income on surface', '#7CC4A3', '#18221D', 4.5],
  ['dark: income on bg', '#7CC4A3', '#0F1612', 4.5],
  ['dark: danger on surface', '#E08277', '#18221D', 4.5],
  ['dark: danger on bg', '#E08277', '#0F1612', 4.5],
  ['dark: danger on surface-2', '#E08277', '#1F2B25', 4.5],
  ['dark: danger on danger-soft', '#E08277', '#3D211E', 4.5],
  ['dark: warn on surface', '#F6C945', '#18221D', 4.5],
  ['dark: warn on bg', '#F6C945', '#0F1612', 4.5],
  ['dark: warn on surface-2', '#F6C945', '#1F2B25', 4.5],
  ['dark: warn on warn-soft', '#F6C945', '#3A3110', 4.5],
];

let failed = 0;
for (const [label, fg, bg, min] of checks) {
  const ratio = contrast(fg, bg);
  const ok = ratio >= min;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${ratio.toFixed(2)}:1 (min ${min}:1) | ${label} (${fg} on ${bg})`);
}
console.log(`\nTotal checked: ${checks.length}, failed: ${failed}`);
if (failed > 0) process.exitCode = 1;
