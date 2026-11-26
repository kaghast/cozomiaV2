import { type Metadata } from 'next';
import { Forbidden } from '@/components/admin/forbidden';
import { CannedResponses, ChatSettingsForm } from '@/components/admin/inbox/chat-settings';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Canlı destek ayarları' };

export default async function ChatSettingsPage() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'chat.handle')) return <Forbidden permission="chat.handle" />;
  const canEdit = can(me, 'chat.manage');
  return (
    <>
      <PageHeader title="Canlı destek ayarları" />
      <div className="grid gap-6 xl:grid-cols-2">
        <ChatSettingsForm canEdit={canEdit} />
        <CannedResponses canEdit={canEdit} />
      </div>
    </>
  );
}
