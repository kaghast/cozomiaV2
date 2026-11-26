import { cn } from '@cozomia/ui';
import { type Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Forbidden } from '@/components/admin/forbidden';
import { CurriculumBuilder } from '@/components/admin/lms/curriculum';
import { AssessmentsAdmin, AssignmentsAdmin, CertificatesAdmin } from '@/components/admin/lms/assess';
import { AnnouncementsAdmin, LearnersAdmin, SessionsAdmin } from '@/components/admin/lms/delivery';
import { can, getMe, serverApi } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Eğitim yönetimi' };

const TABS = [
  { key: 'mufredat', label: 'Müfredat' },
  { key: 'canli-dersler', label: 'Canlı dersler' },
  { key: 'katilimcilar', label: 'Katılımcılar' },
  { key: 'odevler', label: 'Ödevler' },
  { key: 'degerlendirmeler', label: 'Değerlendirmeler' },
  { key: 'sertifikalar', label: 'Sertifikalar' },
  { key: 'duyurular', label: 'Duyurular' },
] as const;

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ sekme?: string }> }) {
  const [{ id }, { sekme }, me] = await Promise.all([params, searchParams, getMe()]);
  if (!me) return null;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  if (!can(me, 'lms.manage') && !can(me, 'lms.teach')) return <Forbidden permission="lms.teach" />;
  // 403 (not assigned) / 404 → no access page instead of an error.
  const tree = await serverApi<{ data: { program: { title: string; slug: string; status: string } } }>(`/lms/programs/${id}/curriculum`).catch(() => null);
  if (!tree) return <Forbidden permission="lms.teach" />;
  const tab = TABS.find((t) => t.key === sekme)?.key ?? 'mufredat';
  return (
    <>
      <nav aria-label="Konum" className="mb-2 text-sm text-muted">
        <Link href="/yonetim/egitim">Eğitim yönetimi</Link>
      </nav>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-display text-3xl font-medium">{tree.data.program.title}</h1>
        {tree.data.program.status === 'PUBLISHED' ? (
          <Link href={`/egitimler/${tree.data.program.slug}`} target="_blank" className="text-sm">
            Satış sayfası
          </Link>
        ) : null}
      </div>
      <nav aria-label="Bölümler" className="mb-6 flex flex-wrap gap-1 border-b border-line">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/yonetim/egitim/${id}?sekme=${t.key}`}
            aria-current={tab === t.key ? 'page' : undefined}
            className={cn('-mb-px border-b-2 px-3 py-2 text-sm', tab === t.key ? 'border-ink font-medium' : 'border-transparent text-muted hover:text-ink')}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {tab === 'mufredat' ? <CurriculumBuilder programId={id} /> : null}
      {tab === 'canli-dersler' ? <SessionsAdmin programId={id} /> : null}
      {tab === 'katilimcilar' ? <LearnersAdmin programId={id} canEnroll={can(me, 'enrollments.manage')} /> : null}
      {tab === 'duyurular' ? <AnnouncementsAdmin programId={id} /> : null}
      {tab === 'odevler' ? <AssignmentsAdmin programId={id} /> : null}
      {tab === 'degerlendirmeler' ? <AssessmentsAdmin programId={id} /> : null}
      {tab === 'sertifikalar' ? <CertificatesAdmin programId={id} canManage={can(me, 'lms.manage')} /> : null}
    </>
  );
}
