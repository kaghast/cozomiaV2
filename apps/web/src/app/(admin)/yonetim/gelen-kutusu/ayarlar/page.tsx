import { type Metadata } from 'next';
import { Forbidden } from '@/components/admin/forbidden';
import { CannedResponses, ChatSettingsForm } from '@/components/admin/inbox/chat-settings';
import { InvitationRules, IysPanel, WhatsappSettings } from '@/components/admin/inbox/communication-settings';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'İletişim ayarları' };

export default async function ChatSettingsPage() {
  const me = await getMe();
  if (!me) return null;
  const chat = can(me, 'chat.handle');
  const whatsapp = can(me, 'whatsapp.handle');
  if (!chat && !whatsapp) return <Forbidden permission="chat.handle" />;
  const canEdit = can(me, 'chat.manage');
  return (
    <>
      <PageHeader title="İletişim ayarları" />
      <div className="grid gap-6 xl:grid-cols-2">
        {chat ? <ChatSettingsForm canEdit={canEdit} /> : null}
        <CannedResponses canEdit={canEdit} />
        {chat ? <InvitationRules canEdit={canEdit} /> : null}
        {whatsapp ? <WhatsappSettings canManage={can(me, 'whatsapp.manage')} /> : null}
        {can(me, 'privacy.manage') ? <IysPanel /> : null}
      </div>
    </>
  );
}
