export function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  }
  return Math.random().toString(36).slice(2, 11);
}

export function esc(s: unknown): string {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => {
    switch (c) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      case "'":
        return '&#39;';
      default:
        return c;
    }
  });
}

export function cap(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}

export function rp(n: number): string {
  return 'Rp ' + Math.round(n).toLocaleString('id-ID');
}

export function rps(n: number): string {
  return (n < 0 ? '-' : '') + rp(Math.abs(n));
}

export function numFmt(n: number): string {
  return Math.round(n).toLocaleString('id-ID');
}

export function numSigned(n: number): string {
  const rounded = Math.round(n);
  if (rounded < 0) return '-' + Math.abs(rounded).toLocaleString('id-ID');
  return rounded.toLocaleString('id-ID');
}

export function cmp(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1e6) {
    const v = abs / 1e6;
    const formatted =
      v >= 10
        ? String(Math.round(v))
        : v.toFixed(1).replace('.', ',').replace(/,0$/, '');
    return formatted + 'jt';
  }
  if (abs >= 1e3) {
    return Math.round(abs / 1e3) + 'rb';
  }
  return String(Math.round(abs));
}
