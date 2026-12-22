export const MAX_OPERAND_DIGITS = 12;

export interface EvalResult {
  /** Nilai hasil evaluasi dalam angka (bisa desimal sebelum dibulatkan) */
  rawValue: number;
  /** Nilai rupiah bulat terdekat (`Math.round`) */
  roundedValue: number;
  /** Apakah ekspresi mengandung operator `+` atau `-` */
  hasOperator: boolean;
  /** Apakah diakhiri operator menggantung seperti `15000+` */
  hasTrailingOperator: boolean;
  /** Hasil valid untuk disimpan (> 0) */
  isPositive: boolean;
}

function splitOperandsAndOps(expr: string): {
  operands: string[];
  ops: Array<'+' | '-'>;
} {
  const clean = (expr || '0').trim() || '0';
  const operands: string[] = [];
  const ops: Array<'+' | '-'> = [];
  let cur = '';
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if ((ch === '+' || ch === '-') && i > 0) {
      operands.push(cur);
      ops.push(ch);
      cur = '';
    } else {
      cur += ch;
    }
  }
  operands.push(cur);
  return { operands, ops };
}

function parseOperand(raw: string): number {
  if (!raw || raw === '-') return 0;
  const normalized = raw.replace(',', '.');
  const num = Number(normalized);
  return Number.isFinite(num) ? num : 0;
}

function countDigits(operand: string): number {
  let c = 0;
  for (let i = 0; i < operand.length; i++) {
    const ch = operand[i];
    if (ch >= '0' && ch <= '9') c++;
  }
  return c;
}

/**
 * Mengevaluasi ekspresi penjumlahan/pengurangan sederhana secara kiri-ke-kanan.
 * Contoh: "12000+3000-500" -> rawValue: 14500, roundedValue: 14500.
 */
export function evaluateExpression(expr: string): EvalResult {
  const clean = (expr || '0').trim() || '0';
  const lastChar = clean[clean.length - 1];
  const hasTrailingOperator = lastChar === '+' || lastChar === '-';
  const { operands, ops } = splitOperandsAndOps(clean);

  let acc = parseOperand(operands[0] || '0');
  let hasOperator = ops.length > 0;

  for (let i = 0; i < ops.length; i++) {
    const rhsRaw = operands[i + 1];
    if (rhsRaw === '' || rhsRaw === undefined) {
      // Operator menggantung di akhir diabaikan saat hitung nilai sementara
      continue;
    }
    const rhs = parseOperand(rhsRaw);
    acc = ops[i] === '+' ? acc + rhs : acc - rhs;
  }

  // Jika hasilnya negatif namun hanya 1 angka negatif (sehabis evaluasi <= 0)
  if (!Number.isFinite(acc)) acc = 0;
  const roundedValue = Math.round(acc);
  return {
    rawValue: acc,
    roundedValue,
    hasOperator,
    hasTrailingOperator,
    isPositive: roundedValue > 0,
  };
}

function formatSingleOperand(raw: string): string {
  if (!raw) return '';
  const neg = raw.startsWith('-');
  const body = neg ? raw.slice(1) : raw;
  const commaIdx = body.indexOf(',');
  const intPart = commaIdx >= 0 ? body.slice(0, commaIdx) : body;
  const decPart = commaIdx >= 0 ? body.slice(commaIdx + 1) : null;

  const formattedInt = intPart
    ? Number(intPart).toLocaleString('id-ID')
    : '0';
  const prefix = neg ? '−' : '';
  if (decPart !== null) {
    return `${prefix}${formattedInt},${decPart}`;
  }
  return `${prefix}${formattedInt}`;
}

/**
 * Memformat ekspresi berjalan agar tampil dengan pemisah ribuan titik dan koma desimal.
 * Contoh: "15000+20000-2500,5" -> "15.000+20.000−2.500,5"
 */
export function formatExpressionDisplay(expr: string): string {
  const clean = (expr || '0').trim() || '0';
  const { operands, ops } = splitOperandsAndOps(clean);
  let out = formatSingleOperand(operands[0] || '0');
  for (let i = 0; i < ops.length; i++) {
    const opDisplay = ops[i] === '-' ? '−' : '+';
    out += opDisplay;
    if (operands[i + 1] !== undefined && operands[i + 1] !== '') {
      out += formatSingleOperand(operands[i + 1]);
    }
  }
  return out;
}

export function formatNumberId(n: number): string {
  const r = Math.round(n);
  if (r < 0) return '−' + Math.abs(r).toLocaleString('id-ID');
  return r.toLocaleString('id-ID');
}

export function appendDigit(expr: string, digit: string): string {
  if (!/^\d$/.test(digit)) return expr;
  const clean = expr || '0';
  const { operands, ops } = splitOperandsAndOps(clean);
  const lastIdx = operands.length - 1;
  let lastOp = operands[lastIdx];

  if (countDigits(lastOp) >= MAX_OPERAND_DIGITS) {
    return clean;
  }

  // Cegah nol di depan yang berlebihan
  if (lastOp === '0') {
    lastOp = digit;
  } else if (lastOp === '-0') {
    lastOp = `-${digit}`;
  } else {
    lastOp += digit;
  }

  operands[lastIdx] = lastOp;
  return rebuildExpression(operands, ops);
}

export function appendTripleZero(expr: string): string {
  const clean = expr || '0';
  const { operands, ops } = splitOperandsAndOps(clean);
  const lastIdx = operands.length - 1;
  let lastOp = operands[lastIdx];

  if (lastOp === '' || lastOp === '0' || lastOp === '-0') {
    // Jika masih 0 atau sesudah operator kosong, tetap '0' (bukan '000')
    operands[lastIdx] = lastOp === '-0' ? '-0' : '0';
    return rebuildExpression(operands, ops);
  }

  const remaining = MAX_OPERAND_DIGITS - countDigits(lastOp);
  if (remaining <= 0) return clean;
  const zeros = '0'.repeat(Math.min(3, remaining));
  operands[lastIdx] = lastOp + zeros;
  return rebuildExpression(operands, ops);
}

export function appendComma(expr: string): string {
  const clean = expr || '0';
  const { operands, ops } = splitOperandsAndOps(clean);
  const lastIdx = operands.length - 1;
  let lastOp = operands[lastIdx];

  if (lastOp.includes(',')) {
    return clean;
  }
  if (lastOp === '' || lastOp === '-') {
    lastOp += '0,';
  } else {
    lastOp += ',';
  }
  operands[lastIdx] = lastOp;
  return rebuildExpression(operands, ops);
}

export function appendOperator(expr: string, op: '+' | '-'): string {
  const clean = (expr || '0').trim() || '0';
  const lastChar = clean[clean.length - 1];
  if (lastChar === '+' || lastChar === '-') {
    return clean.slice(0, -1) + op;
  }
  if (lastChar === ',') {
    return clean.slice(0, -1) + op;
  }
  return clean + op;
}

export function backspaceExpression(expr: string): string {
  const clean = (expr || '0').trim();
  if (!clean || clean === '0' || clean.length <= 1) {
    return '0';
  }
  const next = clean.slice(0, -1);
  if (next === '' || next === '-') return '0';
  return next;
}

export function clearExpression(): string {
  return '0';
}

/**
 * Menjalankan aksi tombol hitung `=` pada ekspresi yang mengandung operator.
 * Mengembalikan string ekspresi hasil (atau '0' jika ≤ 0) dengan pembulatan ke rupiah terdekat.
 */
export function collapseExpressionToResult(expr: string): string {
  const ev = evaluateExpression(expr);
  if (ev.roundedValue <= 0) return '0';
  return String(ev.roundedValue);
}

function rebuildExpression(
  operands: string[],
  ops: Array<'+' | '-'>
): string {
  let out = operands[0] ?? '0';
  for (let i = 0; i < ops.length; i++) {
    out += ops[i] + (operands[i + 1] ?? '');
  }
  return out;
}

export interface AmountFontFitOptions {
  text: string;
  availableWidthPx: number;
  maxFontPx?: number;
  minFontPx?: number;
  stepPx?: number;
  measureWidth?: (text: string, fontSizePx: number) => number;
}

export interface AmountFontFitResult {
  fontSizePx: number;
  overflows: boolean;
}

/**
 * Mengestimasi lebar piksel ekspresi angka tabular-nums (font Sora bold)
 * saat DOM / Canvas tidak tersedia (mis. di test unit atau pre-layout).
 */
export function estimateExpressionWidthPx(
  text: string,
  fontSizePx: number
): number {
  if (!text || fontSizePx <= 0) return 0;
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch >= '0' && ch <= '9') {
      units += 0.64;
    } else if (ch === '.' || ch === ',') {
      units += 0.30;
    } else if (ch === '+' || ch === '-' || ch === '−') {
      units += 0.62;
    } else {
      units += 0.56;
    }
  }
  return units * fontSizePx;
}

/**
 * Mengecilkan ukuran font jumlah secara bertahap (misal 28px -> 18px) agar
 * angka atau ekspresi panjang muat tanpa terpotong di tepi layar.
 * Jika masih melebihi lebar pada minFontPx, menandai `overflows: true`.
 */
export function computeAmountFontSizePx({
  text,
  availableWidthPx,
  maxFontPx = 28,
  minFontPx = 18,
  stepPx = 1,
  measureWidth = estimateExpressionWidthPx,
}: AmountFontFitOptions): AmountFontFitResult {
  const safeMax = Math.max(minFontPx, maxFontPx);
  const safeMin = Math.min(safeMax, minFontPx);
  const step = Math.max(0.5, stepPx);

  if (!(availableWidthPx > 0)) {
    return { fontSizePx: safeMax, overflows: false };
  }

  for (let size = safeMax; size >= safeMin; size -= step) {
    const width = measureWidth(text, size);
    if (width <= availableWidthPx) {
      return { fontSizePx: size, overflows: false };
    }
  }

  const minWidth = measureWidth(text, safeMin);
  return {
    fontSizePx: safeMin,
    overflows: minWidth > availableWidthPx,
  };
}

