import { type Metadata } from 'next';
import { FormDefinitions, SiteSettingsForm } from '@/components/admin/cms/site-admin';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Site ayarları' };

export default async function SiteSettingsPage() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'content.read')) return <Forbidden permission="content.read" />;
  const canEdit = can(me, 'settings.manage');
  return (
    <>
      <PageHeader title="Site ayarları" lead="İletişim bilgileri, sosyal medya bağlantıları, varsayılan SEO ve formlar." />
      <div className="grid gap-8">
        <SiteSettingsForm canEdit={canEdit} />
        <section>
          <h2 className="mb-4 text-lg font-semibold">Formlar</h2>
          <FormDefinitions canEdit={canEdit} />
        </section>
      </div>
    </>
  );
}
