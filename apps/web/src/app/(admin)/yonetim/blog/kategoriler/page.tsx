import { type Metadata } from 'next';
import { TaxonomyManager } from '@/components/admin/cms/taxonomy-manager';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Kategoriler ve etiketler' };

export default async function TaxonomiesPage() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'content.read')) return <Forbidden permission="content.read" />;
  return (
    <>
      <PageHeader title="Kategoriler ve etiketler" lead="Kategori adları yayındaki yazılarda bir sonraki yayınlamada güncellenir." />
      <div className="grid gap-6 lg:grid-cols-2">
        <TaxonomyManager kind="CATEGORY" canEdit={can(me, 'content.update')} canDelete={can(me, 'content.delete')} />
        <TaxonomyManager kind="TAG" canEdit={can(me, 'content.update')} canDelete={can(me, 'content.delete')} />
      </div>
    </>
  );
}
