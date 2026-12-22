import { describe, expect, it } from 'vitest';
import { blankState } from '../../logic/defaults.ts';
import type { UiState } from '../../types/models.ts';
import { renderAppHtml, renderModalHtml, type ViewSnapshot } from '../views.ts';
import { TOUR_STEPS, renderTourMarkup } from '../roomTour.ts';

function makeSnapshot(overrides: Partial<ViewSnapshot> = {}): ViewSnapshot {
  const cats = blankState().cats;
  const accts = [
    {
      id: 'a-bank',
      name: 'Bank BCA',
      group: 'aset' as const,
      icon_type: 'emoji' as const,
      icon_value: '🏦',
      init: 5000000,
    },
    {
      id: 'a-tunai',
      name: 'Tunai',
      group: 'aset' as const,
      icon_type: 'emoji' as const,
      icon_value: '💵',
      init: 1000000,
    },
  ];
  return {
    profileName: 'Ilham',
    theme: 'light',
    introMode: 'short',
    hapticEnabled: true,
    sample: false,
    cats,
    accts,
    acctBalances: [
      {
        account: accts[0],
        balance: 5000000,
        txCount: 2,
      },
      {
        account: accts[1],
        balance: 1000000,
        txCount: 1,
      },
    ],
    counts: {
      txCount: 3,
      transferCount: 0,
      catCount: cats.length,
      acctCount: accts.length,
      imgCount: 0,
    },
    histRows: [],
    histTotals: { outTotal: 0, inTotal: 0, saldo: 0 },
    recentIcons: [],
    ...overrides,
  };
}

function makeBaseUi(overrides: Partial<UiState> = {}): UiState {
  const today = new Date(2026, 10, 12);
  return {
    tab: 'laporan',
    prevTab: 'riwayat',
    filter: 'bulanan',
    anchor: today,
    from: '2026-11-01',
    to: '2026-11-12',
    search: '',
    searchOpen: false,
    calOpen: false,
    calMonth: new Date(2026, 10, 1),
    gType: 'out',
    gRange: 'bulanan',
    gAnchor: today,
    gFrom: '2026-11-01',
    gTo: '2026-11-12',
    form: null,
    noteEditing: false,
    repTab: 'rekening',
    repMonth: new Date(2026, 10, 1),
    manage: false,
    modal: null,
    ...overrides,
  };
}

describe('UI Laporan (Analisis & Rekening) dan Saya', () => {
  it('menampilkan hanya sub-halaman Analisis dan Rekening pada tab Laporan', () => {
    const snap = makeSnapshot({
      rekening: {
        netWorth: {
          assets: 6000000,
          liabilities: 0,
          netWorth: 6000000,
          assetRows: [],
          liabilityRows: [],
        },
        balances: makeSnapshot().acctBalances,
      },
    });
    const html = renderAppHtml(snap, makeBaseUi({ repTab: 'rekening' }));
    expect(html).toContain('Analisis');
    expect(html).toContain('Rekening');
    expect(html).not.toContain('data-v="rencana"');
    expect(html).toContain('Total saldo');
    expect(html).toContain('6.000.000');
    expect(html).not.toContain('Dialokasikan:');
  });

  it('modal pemilih rekening menampilkan saldo rekening dan halaman Saya tampil bersih', () => {
    const snap = makeSnapshot();
    const acctHtml = renderModalHtml(snap, {
      k: 'acct-pick',
      target: 'acct',
      selectedId: 'a-bank',
    });
    expect(acctHtml).toContain('Bank BCA');
    expect(acctHtml).toContain('Saldo: Rp 5.000.000');

    const sayaHtml = renderAppHtml(snap, makeBaseUi({ tab: 'saya' }));
    expect(sayaHtml).toContain('Tampilan');
    expect(sayaHtml).toContain('data-act="open-tutorial"');
    expect(sayaHtml).not.toContain('Pengingat rencana');

    const offerHtml = renderTourMarkup(0);
    expect(offerHtml).toContain('Ikuti Tur');
    expect(offerHtml).toContain('data-act="tut-exit"');

    const step1Html = renderTourMarkup(1);
    expect(step1Html).toContain(`Tur 1 / ${TOUR_STEPS.length}`);
    expect(step1Html).toContain('tour-spot');
    expect(step1Html).toContain('Periode &amp; Ringkasan Riwayat');
  });
});
