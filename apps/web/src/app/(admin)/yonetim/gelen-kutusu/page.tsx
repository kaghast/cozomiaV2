import { type Metadata } from 'next';
import { Suspense } from 'react';
import { Forbidden } from '@/components/admin/forbidden';
import { Inbox } from '@/components/admin/inbox/inbox';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Gelen kutusu' };

export default async function InboxPage() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'chat.handle') && !can(me, 'whatsapp.handle')) return <Forbidden permission="chat.handle" />;
  return (
    <Suspense fallback={null}>
      <Inbox meId={me.id} canLinkContact={can(me, 'crm.update')} />
    </Suspense>
  );
}
