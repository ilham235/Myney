import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { buildPlanReminderCandidates } from '../logic/plans.ts';
import { PlanRepo, SettingsRepo } from './repositories.ts';

export const PLAN_REMINDER_CHANNEL_ID = 'myney_plan_reminders';

export type NotifPermState = 'granted' | 'denied' | 'prompt';

let channelCreated = false;
let tapListenerRegistered = false;

export async function ensureNotificationChannel(): Promise<void> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return;
  }
  if (channelCreated) return;
  try {
    await LocalNotifications.createChannel({
      id: PLAN_REMINDER_CHANNEL_ID,
      name: 'Pengingat Rencana',
      description: 'Pengingat jadwal perawatan dan pengeluaran berulang',
      importance: 3,
      visibility: 1,
    });
    channelCreated = true;
  } catch {
    // Abaikan jika channel sudah ada atau platform tidak mendukung
  }
}

export async function checkNotificationPermission(): Promise<NotifPermState> {
  if (!Capacitor.isNativePlatform()) {
    return 'prompt';
  }
  try {
    const res = await LocalNotifications.checkPermissions();
    if (res.display === 'granted') return 'granted';
    if (res.display === 'denied') return 'denied';
    return 'prompt';
  } catch {
    return 'denied';
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  await SettingsRepo.setNotifPermissionAsked(true);
  if (!Capacitor.isNativePlatform()) {
    await SettingsRepo.setNotifPermissionDeniedBanner(false);
    return true;
  }
  try {
    const res = await LocalNotifications.requestPermissions();
    const granted = res.display === 'granted';
    await SettingsRepo.setNotifPermissionDeniedBanner(!granted);
    if (granted) {
      await ensureNotificationChannel();
      await rescheduleAllPlanReminders();
    }
    return granted;
  } catch {
    await SettingsRepo.setNotifPermissionDeniedBanner(true);
    return false;
  }
}

export async function rescheduleAllPlanReminders(now?: Date): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  try {
    const pending = await LocalNotifications.getPending();
    const toCancel = (pending.notifications || [])
      .filter(
        (n) =>
          n.extra?.kind === 'plan-reminder' ||
          (typeof n.id === 'number' && n.id >= 1000)
      )
      .map((n) => ({ id: n.id }));

    if (toCancel.length > 0) {
      await LocalNotifications.cancel({ notifications: toCancel });
    }

    const perm = await checkNotificationPermission();
    if (perm !== 'granted') {
      return;
    }

    const [plans, reminderEnabled, reminderTime] = await Promise.all([
      PlanRepo.getAll(),
      SettingsRepo.getPlanReminderEnabled(),
      SettingsRepo.getPlanReminderTime(),
    ]);

    const candidates = buildPlanReminderCandidates({
      plans,
      reminderEnabled,
      reminderTime,
      now,
    });

    if (!candidates.length) return;

    await ensureNotificationChannel();

    await LocalNotifications.schedule({
      notifications: candidates.map((c) => ({
        id: c.id,
        title: c.title,
        body: c.body,
        channelId: PLAN_REMINDER_CHANNEL_ID,
        schedule: { at: c.triggerAt },
        isExactNotification: false,
        autoCancel: true,
        extra: {
          kind: 'plan-reminder',
          planId: c.planId,
          offsetKind: c.offsetKind,
        },
      })),
    });
  } catch {
    // Jangan gagalkan alur penyimpanan rencana jika penjadwalan notifikasi gagal
  }
}

export function registerNotificationTapHandler(
  onOpenPlan: (planId: string) => void
): void {
  if (!Capacitor.isNativePlatform() || tapListenerRegistered) return;
  tapListenerRegistered = true;

  void LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
    const extra = event.notification?.extra as Record<string, unknown> | undefined;
    const planId = typeof extra?.planId === 'string' ? extra.planId : '';
    if (planId) {
      onOpenPlan(planId);
    }
  }).catch(() => {
    tapListenerRegistered = false;
  });
}
