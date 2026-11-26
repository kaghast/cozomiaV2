import { type Metadata } from 'next';
import { NotificationList, NotificationPreferences } from '@/components/notifications/notifications-page';

export const metadata: Metadata = { title: 'Bildirimler', robots: { index: false } };

export default function NotificationsPage() {
  return (
    <div className="grid gap-12">
      <h1 className="font-display text-3xl font-medium">Bildirimler</h1>
      <NotificationList />
      <NotificationPreferences />
    </div>
  );
}
