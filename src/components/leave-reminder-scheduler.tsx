import { useLeaveReminders } from '@/hooks/use-leave-reminders';

/** Keeps leave reminders scheduled from any tab; it draws nothing. */
export function LeaveReminderScheduler() {
  useLeaveReminders();
  return null;
}
