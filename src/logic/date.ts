import type { DateRange, HistoryFilter, PeriodBoxLabel } from '../types/models.ts';

export const MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export const MS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

export const DS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
export const DF = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function ymd(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function getToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function isValidYmd(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return (
    dt.getFullYear() === y &&
    dt.getMonth() === m - 1 &&
    dt.getDate() === d
  );
}

export function parseDate(s: string, fallback: Date = getToday()): Date {
  if (!isValidYmd(s)) return new Date(fallback.getFullYear(), fallback.getMonth(), fallback.getDate());
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() + n);
  return x;
}

export function monthStart(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

export function countDaysInclusive(startYmd: string, endYmd: string): number {
  const s = parseDate(startYmd);
  const e = parseDate(endYmd);
  const utcS = Date.UTC(s.getFullYear(), s.getMonth(), s.getDate());
  const utcE = Date.UTC(e.getFullYear(), e.getMonth(), e.getDate());
  const diff = Math.round((utcE - utcS) / 864e5) + 1;
  return Math.max(diff, 1);
}

export function rangeOf(
  f: HistoryFilter,
  anchor: Date,
  from?: string,
  to?: string,
  todayDate: Date = getToday()
): DateRange {
  const a = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());
  if (f === 'harian') {
    const key = ymd(a);
    return {
      s: key,
      e: key,
      label: `${DS[a.getDay()]}, ${a.getDate()} ${MS[a.getMonth()]} ${a.getFullYear()}`,
    };
  }
  if (f === 'mingguan') {
    const off = (a.getDay() + 6) % 7;
    const s = addDays(a, -off);
    const e = addDays(s, 6);
    return {
      s: ymd(s),
      e: ymd(e),
      label: `${s.getDate()} ${MS[s.getMonth()]} – ${e.getDate()} ${MS[e.getMonth()]} ${e.getFullYear()}`,
    };
  }
  if (f === 'bulanan') {
    const s = new Date(a.getFullYear(), a.getMonth(), 1);
    const e = new Date(a.getFullYear(), a.getMonth() + 1, 0);
    return {
      s: ymd(s),
      e: ymd(e),
      label: `${MONTHS[a.getMonth()]} ${a.getFullYear()}`,
    };
  }
  if (f === 'tahunan') {
    return {
      s: `${a.getFullYear()}-01-01`,
      e: `${a.getFullYear()}-12-31`,
      label: String(a.getFullYear()),
    };
  }
  const todayStr = ymd(todayDate);
  let fs = from && isValidYmd(from) ? from : todayStr;
  let fe = to && isValidYmd(to) ? to : todayStr;
  if (fs > fe) {
    const tmp = fs;
    fs = fe;
    fe = tmp;
  }
  const ds = parseDate(fs, todayDate);
  const de = parseDate(fe, todayDate);
  return {
    s: fs,
    e: fe,
    label: `${ds.getDate()} ${MS[ds.getMonth()]} ${ds.getFullYear()} – ${de.getDate()} ${MS[de.getMonth()]} ${de.getFullYear()}`,
  };
}

function formatCompactSpan(startYmd: string, endYmd: string): string {
  const s = parseDate(startYmd);
  const e = parseDate(endYmd);
  if (s.getFullYear() === e.getFullYear() && s.getMonth() === e.getMonth()) {
    if (s.getDate() === e.getDate()) {
      return `${s.getDate()} ${MS[s.getMonth()]}`;
    }
    return `${s.getDate()}-${e.getDate()} ${MS[s.getMonth()]}`;
  }
  return `${s.getDate()} ${MS[s.getMonth()]}-${e.getDate()} ${MS[e.getMonth()]}`;
}

export function periodBoxLabel(
  f: HistoryFilter,
  anchor: Date,
  from?: string,
  to?: string,
  todayDate: Date = getToday()
): PeriodBoxLabel {
  const a = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());
  if (f === 'bulanan') {
    return {
      top: String(a.getFullYear()),
      bottom: MS[a.getMonth()],
    };
  }
  if (f === 'tahunan') {
    return {
      top: 'Tahun',
      bottom: String(a.getFullYear()),
    };
  }
  if (f === 'harian') {
    return {
      top: `${MS[a.getMonth()]} ${a.getFullYear()}`,
      bottom: String(a.getDate()),
    };
  }
  const r = rangeOf(f, a, from, to, todayDate);
  if (f === 'mingguan') {
    return {
      top: 'Minggu',
      bottom: formatCompactSpan(r.s, r.e),
    };
  }
  return {
    top: 'Periode',
    bottom: formatCompactSpan(r.s, r.e),
  };
}

export function shiftAnchor(
  f: HistoryFilter,
  a: Date,
  dir: number
): Date {
  const d = new Date(a.getFullYear(), a.getMonth(), a.getDate());
  if (f === 'harian') d.setDate(d.getDate() + dir);
  else if (f === 'mingguan') d.setDate(d.getDate() + 7 * dir);
  else if (f === 'bulanan') {
    d.setDate(1);
    d.setMonth(d.getMonth() + dir);
  } else if (f === 'tahunan') {
    d.setFullYear(d.getFullYear() + dir);
  }
  return d;
}

export function fullDate(s: string): string {
  const d = parseDate(s);
  return `${DF[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function dayHeaderParts(s: string): { dateLabel: string; weekday: string } {
  const d = parseDate(s);
  return {
    dateLabel: `${d.getDate()} ${MS[d.getMonth()]}`,
    weekday: DF[d.getDay()],
  };
}

export function dayLabel(s: string, todayDate: Date = getToday()): string {
  const todayStr = ymd(todayDate);
  if (s === todayStr) return 'Hari ini';
  if (s === ymd(addDays(todayDate, -1))) return 'Kemarin';
  const d = parseDate(s, todayDate);
  return `${DS[d.getDay()]}, ${d.getDate()} ${MS[d.getMonth()]} ${d.getFullYear()}`;
}

export function numpadDateLabel(s: string, todayDate: Date = getToday()): string {
  const todayStr = ymd(todayDate);
  if (s === todayStr) return 'Hari ini';
  if (s === ymd(addDays(todayDate, -1))) return 'Kemarin';
  const d = parseDate(s, todayDate);
  if (d.getFullYear() === todayDate.getFullYear()) {
    return `${d.getDate()} ${MS[d.getMonth()]}`;
  }
  return `${d.getDate()} ${MS[d.getMonth()]} ${d.getFullYear()}`;
}

export function dialogDateTitle(s: string): string {
  const d = parseDate(s);
  return `${DS[d.getDay()]}, ${d.getDate()} ${MS[d.getMonth()]} ${d.getFullYear()}`;
}

export interface GrafikPeriodTab {
  key: string;
  anchorYmd: string;
  label: string;
  active: boolean;
}

export function getGrafikPeriodTabs(
  range: 'mingguan' | 'bulanan' | 'tahunan',
  anchor: Date,
  todayDate: Date = getToday()
): GrafikPeriodTab[] {
  const t = new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate());
  const a = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());

  if (range === 'bulanan') {
    const activeKey = `${a.getFullYear()}-${pad(a.getMonth() + 1)}`;
    const tabs: GrafikPeriodTab[] = [];
    for (let i = -11; i <= 0; i++) {
      const d = new Date(t.getFullYear(), t.getMonth() + i, 1);
      const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
      tabs.push({
        key,
        anchorYmd: `${key}-01`,
        label: i === 0 ? 'Bulan ini' : `${MS[d.getMonth()]} ${d.getFullYear()}`,
        active: key === activeKey,
      });
    }
    return tabs;
  }

  if (range === 'mingguan') {
    const curOff = (t.getDay() + 6) % 7;
    const curMon = addDays(t, -curOff);
    const ancOff = (a.getDay() + 6) % 7;
    const activeKey = ymd(addDays(a, -ancOff));
    const tabs: GrafikPeriodTab[] = [];
    for (let i = -7; i <= 0; i++) {
      const s = addDays(curMon, i * 7);
      const e = addDays(s, 6);
      const key = ymd(s);
      const label =
        i === 0
          ? 'Pekan ini'
          : s.getMonth() === e.getMonth()
            ? `${s.getDate()}–${e.getDate()} ${MS[s.getMonth()]}`
            : `${s.getDate()} ${MS[s.getMonth()]}–${e.getDate()} ${MS[e.getMonth()]}`;
      tabs.push({
        key,
        anchorYmd: key,
        label,
        active: key === activeKey,
      });
    }
    return tabs;
  }

  const curYear = t.getFullYear();
  const activeKey = String(a.getFullYear());
  const tabs: GrafikPeriodTab[] = [];
  for (let i = -3; i <= 0; i++) {
    const y = curYear + i;
    const key = String(y);
    tabs.push({
      key,
      anchorYmd: `${key}-01-01`,
      label: i === 0 ? 'Tahun ini' : key,
      active: key === activeKey,
    });
  }
  return tabs;
}
