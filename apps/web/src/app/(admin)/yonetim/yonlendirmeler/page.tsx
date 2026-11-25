import { type Metadata } from 'next';
import { RedirectsManager } from '@/components/admin/cms/site-admin';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Yönlendirmeler' };

export default async function RedirectsPage() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'seo.manage')) return <Forbidden permission="seo.manage" />;
  return (
    <>
      <PageHeader title="Yönlendirmeler" />
      <RedirectsManager />
    </>
  );
}
