import { type Metadata } from 'next';
import { MenuEditor } from '@/components/admin/cms/menu-editor';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Menüler' };

export default async function MenusPage() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'content.read')) return <Forbidden permission="content.read" />;
  const canEdit = can(me, 'content.update');
  return (
    <>
      <PageHeader title="Menüler" />
      <div className="grid gap-6 xl:grid-cols-2">
        <MenuEditor
          menuKey="header"
          title="Ana navigasyon"
          description="Sitenin üstündeki ana menü. Bir öğeyi “Mega menüye dönüştür” ile sütunlu açılır menü yapabilirsiniz. Yayında olmayan sayfalara giden bağlantılar gösterilmez."
          canEdit={canEdit}
          allowColumns
        />
        <MenuEditor menuKey="header_cta" title="Ek başlık butonları (yalnızca çok geniş ekranlarda; boş bırakılabilir)" canEdit={canEdit} />
        <MenuEditor menuKey="education" title="Eğitim menüsü (ikincil menü)" canEdit={canEdit} />
        <MenuEditor menuKey="footer" title="Alt menü" canEdit={canEdit} />
      </div>
    </>
  );
}
