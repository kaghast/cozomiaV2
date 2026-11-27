import { type Metadata } from 'next';
import { NotificationList, NotificationPreferences } from '@/components/notifications/notifications-page';
import { PushToggle } from '@/components/notifications/push-toggle';

export const metadata: Metadata = { title: 'Bildirimler', robots: { index: false } };

export default function NotificationsPage() {
  return (
    <div className="grid gap-12">
      <h1 className="font-display text-3xl font-medium">Bildirimler</h1>
      <NotificationList />
      <div className="grid gap-6">
        <PushToggle />
        <NotificationPreferences />
      </div>
    </div>
  );
}
