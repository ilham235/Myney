export type TxType = 'in' | 'out';
export type AddTabType = 'out' | 'in' | 'transfer';
export type AccountGroup = 'aset' | 'liabilitas';
export type ThemeMode = 'auto' | 'light' | 'dark';
export type IntroMode = 'full' | 'short' | 'off';
export type HistoryFilter = 'harian' | 'mingguan' | 'bulanan' | 'tahunan' | 'periode';
export type ChartRange = 'mingguan' | 'bulanan' | 'tahunan' | 'periode';
export type TabId = 'riwayat' | 'grafik' | 'tambah' | 'laporan' | 'saya';
export type ReportTab = 'analisis' | 'rekening';
export type IconType = 'iconify' | 'image' | 'emoji';
export type PlanType = 'target' | 'perawatan';
export type PlanStatus = 'aktif' | 'selesai' | 'arsip';
export type PlanRecurUnit = 'hari' | 'minggu' | 'bulan' | 'tahun';
export type PlanDepositKind = 'setor' | 'tarik';
export type PlanFilter = 'semua' | 'target' | 'perawatan' | 'selesai';

export type IconSetPrefix =
  | 'mdi'
  | 'lucide'
  | 'tabler'
  | 'ph'
  | 'solar'
  | 'fa6-solid'
  | 'fluent-emoji-flat';

export interface IconSetMeta {
  prefix: IconSetPrefix;
  label: string;
  total: number;
  width: number;
  height: number;
}

export interface IconSpec {
  icon_type: IconType;
  icon_value: string;
  icon_bg?: string;
}

export interface Category {
  id: string;
  name: string;
  kind: TxType;
  icon_type: IconType;
  icon_value: string;
  icon_bg: string;
  hidden?: boolean;
  sort_order?: number;
  created_at?: number;
}

export interface Account {
  id: string;
  name: string;
  group: AccountGroup;
  icon_type: IconType;
  icon_value: string;
  init: number;
  sort_order?: number;
  created_at?: number;
}

export interface AccountWithBalance {
  account: Account;
  balance: number;
  txCount: number;
  allocated?: number;
  available?: number;
}

export interface Transaction {
  id: string;
  date: string; // YYYY-MM-DD
  kind: TxType;
  amount: number;
  category_id: string | null;
  account_id: string;
  note: string;
  image_path: string;
  plan_id?: string | null;
  plan_item_id?: string | null;
  created_at: number;
  updated_at: number;
}

export interface TransactionViewRow extends Transaction {
  category_name: string | null;
  category_icon_type: IconType | null;
  category_icon_value: string | null;
  category_icon_bg: string | null;
  account_name: string | null;
  plan_name?: string | null;
  plan_type?: PlanType | null;
}

export interface Transfer {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number;
  from_account_id: string;
  to_account_id: string;
  note: string;
  image_path: string;
  created_at: number;
  updated_at: number;
}

export interface TransferViewRow extends Transfer {
  from_account_name: string | null;
  to_account_name: string | null;
}

export type HistoryEntry =
  | ({ entryKind: 'tx' } & TransactionViewRow)
  | ({ entryKind: 'transfer' } & TransferViewRow);

export interface Budget {
  total: number;
  by: Record<string, number>;
}

export interface Profile {
  name: string;
}

export interface LastFilterSetting {
  filter: HistoryFilter;
  anchor: string;
  from: string;
  to: string;
}

export interface Plan {
  id: string;
  type: PlanType;
  name: string;
  icon_type: IconType;
  icon_value: string;
  icon_bg: string;
  target_amount: number;
  auto_target?: boolean;
  deadline: string | null;
  account_id: string;
  category_id: string | null;
  recur_every: number | null;
  recur_unit: PlanRecurUnit | null;
  next_due: string | null;
  remind_days_before: number;
  note: string;
  status: PlanStatus;
  created_at: number;
  updated_at: number;
}

export interface PlanItem {
  id: string;
  plan_id: string;
  name: string;
  est_price: number;
  qty: number;
  sort_order: number;
  transaction_id: string | null;
}

export interface PlanItemView extends PlanItem {
  actual_amount: number | null;
  transaction_date: string | null;
  effective_total: number;
  purchased: boolean;
}

export interface PlanDeposit {
  id: string;
  plan_id: string;
  date: string;
  kind: PlanDepositKind;
  amount: number;
  note: string;
  created_at: number;
}

export interface PlanSummaryView {
  plan: Plan;
  accountName: string;
  categoryName: string | null;
  terkumpul: number;
  targetEfektif: number;
  sisa: number;
  percent: number;
  monthsLeft: number | null;
  monthlyNeeded: number | null;
  isOverdueDeadline: boolean;
  itemCount: number;
  purchasedItemCount: number;
  daysLeft: number | null;
  dueStatus: 'terlambat' | 'mendekati' | 'normal' | null;
}

export interface PlanDetailView {
  summary: PlanSummaryView;
  items: PlanItemView[];
  deposits: PlanDeposit[];
  linkedTransactions: TransactionViewRow[];
  accountBalance: number;
  accountAllocated: number;
  accountAvailable: number;
}

export interface PlanFormItemDraft {
  id: string;
  name: string;
  est_price: number;
  qty: number;
  transaction_id: string | null;
}

export interface PlanFormState {
  id: string | null;
  type: PlanType;
  name: string;
  icon_type: IconType;
  icon_value: string;
  icon_bg: string;
  pendingIconDataUrl?: string;
  target_amount: number;
  auto_target: boolean;
  deadline: string;
  account_id: string;
  category_id: string;
  recur_every: number;
  recur_unit: PlanRecurUnit;
  next_due: string;
  remind_days_before: number;
  note: string;
  items: PlanFormItemDraft[];
}

export interface AppState {
  v: number;
  profile: Profile;
  theme: ThemeMode;
  introMode?: IntroMode;
  hapticEnabled?: boolean;
  planReminderEnabled?: boolean;
  planReminderTime?: string;
  sample: boolean;
  cats: Category[];
  accts: Account[];
  tx: Transaction[];
  transfers: Transfer[];
  budget: Budget;
  plans?: Plan[];
  plan_items?: PlanItem[];
  plan_deposits?: PlanDeposit[];
}

export interface TransactionForm {
  id?: string;
  editingOrigin?: 'tx' | 'transfer';
  mode: AddTabType;
  cat: string; // empty string if none selected
  fromAcct: string;
  toAcct: string;
  acct: string;
  expr: string; // e.g. "0", "15000+20000-2500"
  transferPadOpen?: boolean;
  note: string;
  img: string; // existing file path in Directory.Data
  pendingImgDataUrl?: string; // new compressed JPEG pending save
  imgRemoved?: boolean;
  date: string;
  initialDate: string;
  created_at?: number;
  plan_id?: string | null;
  plan_item_id?: string | null;
  planReturnAction?: {
    planId: string;
    action: 'beli' | 'item' | 'perawatan';
    planName?: string;
  } | null;
}

export type PlanAmountTarget =
  | { kind: 'plan-target' }
  | { kind: 'plan-item'; index: number }
  | { kind: 'plan-deposit' };

export type ModalState =
  | { k: 'tx'; id: string; confirm?: boolean }
  | { k: 'transfer'; id: string; confirm?: boolean }
  | {
      k: 'cat';
      id: string | null;
      name: string;
      kind: TxType;
      icon_type: IconType;
      icon_value: string;
      icon_bg: string;
      hidden?: boolean;
      pendingIconDataUrl?: string;
      returnToCatManage?: boolean;
      confirm?: boolean;
    }
  | {
      k: 'cat-manage';
      kind: TxType;
    }
  | {
      k: 'icon-picker';
      returnTo: 'cat' | 'plan';
      catSnapshot?: {
        id: string | null;
        name: string;
        kind: TxType;
        icon_type: IconType;
        icon_value: string;
        icon_bg: string;
        hidden?: boolean;
        pendingIconDataUrl?: string;
        returnToCatManage?: boolean;
      };
      activeSet: 'all' | IconSetPrefix;
      activeGroup: number | null;
      query: string;
      emojiInput: string;
      selectedType: IconType;
      selectedValue: string;
      selectedBg: string;
      pendingCustomDataUrl?: string;
    }
  | {
      k: 'icon-crop';
      returnModal: Extract<ModalState, { k: 'icon-picker' }>;
      sourceDataUrl: string;
    }
  | {
      k: 'acct-pick';
      target: 'acct' | 'from' | 'to' | 'plan';
      selectedId: string;
      filterGroup?: AccountGroup;
      showAvailable?: boolean;
    }
  | {
      k: 'date-pick';
      returnTo?: 'tx' | 'plan-deadline' | 'plan-due' | 'plan-deposit';
      selectedDate: string; // YYYY-MM-DD
      viewYear: number;
      viewMonth: number; // 0..11
      ymOpen: boolean;
    }
  | { k: 'photo-pick' }
  | { k: 'discard-confirm'; target?: 'tx' | 'plan' }
  | {
      k: 'acct';
      id: string | null;
      name: string;
      group: AccountGroup;
      icon_type: IconType;
      icon_value: string;
      init: number;
      txCount?: number;
      transferBlockError?: boolean;
      transferToId?: string;
      confirm?: boolean;
    }
  | { k: 'budget'; total: number; by: Record<string, number> }
  | {
      k: 'period';
      mode: HistoryFilter;
      viewYear: number;
      calMonth: string; // YYYY-MM
      selectedDate: string; // YYYY-MM-DD
      from: string;
      to: string;
    }
  | { k: 'menu' }
  | { k: 'confirm'; title: string; text: string; ok: 'wipe' | 'sample-load'; label: string }
  | { k: 'backup' }
  | { k: 'restore'; parsed?: BackupImportResult | null; error?: string }
  | {
      k: 'plan-deposit';
      planId: string;
      planName: string;
      kind: PlanDepositKind;
      amount: number;
      date: string;
      note: string;
      terkumpul: number;
      targetEfektif: number;
      accountAvailable: number;
      error?: string;
      confirmOverAlloc?: boolean;
      overAllocMessage?: string;
    }
  | {
      k: 'plan-amount-pad';
      target: PlanAmountTarget;
      title: string;
      expr: string;
    }
  | {
      k: 'plan-del-confirm';
      planId: string;
      planName: string;
    }
  | {
      k: 'notif-rationale';
      planId: string;
    }
  | {
      k: 'reminder-time';
      hour: number;
      minute: number;
    };

export type PlanSubView =
  | { k: 'detail'; id: string }
  | { k: 'form'; draft: PlanFormState };

export interface UiState {
  tab: TabId;
  prevTab: TabId;
  filter: HistoryFilter;
  anchor: Date;
  from: string;
  to: string;
  search: string;
  searchOpen: boolean;
  calOpen: boolean;
  calMonth: Date;
  gType: TxType;
  gRange: ChartRange;
  gAnchor: Date;
  gFrom: string;
  gTo: string;
  gPage?: number;
  gMenuOpen?: boolean;
  form: TransactionForm | null;
  noteEditing: boolean;
  repTab: ReportTab;
  repMonth: Date;
  manage: boolean;
  modal: ModalState | null;
  planFilter?: PlanFilter;
  planSubView?: PlanSubView | null;
}

export interface DateRange {
  s: string;
  e: string;
  label: string;
}

export interface PeriodBoxLabel {
  top: string;
  bottom: string;
}

export interface BackupCategoryV2 {
  id: string;
  name: string;
  kind: TxType;
  icon_type: IconType;
  icon_value: string;
  icon_bg: string;
  hidden?: boolean;
  sort_order?: number;
  iconData?: string;
}

export interface BackupTransactionV2 extends Transaction {
  imgData?: string;
}

export interface BackupTransferV3 extends Transfer {
  imgData?: string;
}

export interface BackupPlanV4 extends Plan {
  iconData?: string;
}

export interface BackupPayload {
  app: 'Myney';
  formatVersion: 4;
  exportedAt: string;
  v: number;
  profile: Profile;
  theme: ThemeMode;
  introMode?: IntroMode;
  hapticEnabled?: boolean;
  planReminderEnabled?: boolean;
  planReminderTime?: string;
  sample: boolean;
  cats: BackupCategoryV2[];
  accts: Account[];
  tx: BackupTransactionV2[];
  transfers: BackupTransferV3[];
  budget: Budget;
  plans: BackupPlanV4[];
  plan_items: PlanItem[];
  plan_deposits: PlanDeposit[];
}

export interface BackupImportResult {
  state: AppState;
  txImagesById: Record<string, string>; // txId -> data:image/...
  transferImagesById: Record<string, string>; // transferId -> data:image/...
  catImagesById: Record<string, string>; // catId -> data:image/...
  planImagesById?: Record<string, string>; // planId -> data:image/...
}
