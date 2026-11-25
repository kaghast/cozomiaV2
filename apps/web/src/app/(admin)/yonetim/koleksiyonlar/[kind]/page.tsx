import { COLLECTION_DESCRIPTORS, COLLECTION_KINDS, type CollectionKind } from '@cozomia/validation';
import { type Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CollectionsAdmin } from '@/components/admin/cms/collections-admin';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Koleksiyon' };

export default async function Page({ params }: { params: Promise<{ kind: string }> }) {
  const [{ kind: raw }, me] = await Promise.all([params, getMe()]);
  if (!me) return null;
  const kind = raw.toUpperCase() as CollectionKind;
  if (!COLLECTION_KINDS.includes(kind)) notFound();
  if (!can(me, 'content.read')) return <Forbidden permission="content.read" />;
  return (
    <>
      <nav aria-label="Konum" className="mb-2 text-sm text-muted">
        <Link href="/yonetim/koleksiyonlar">Koleksiyonlar</Link>
      </nav>
      <PageHeader title={COLLECTION_DESCRIPTORS[kind].plural} />
      <CollectionsAdmin
        kind={kind}
        perms={{ create: can(me, 'content.create'), update: can(me, 'content.update'), publish: can(me, 'content.publish'), delete: can(me, 'content.delete') }}
      />
    </>
  );
}
