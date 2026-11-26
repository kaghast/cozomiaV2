import { type Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AttemptRunner } from '@/components/learn/assess-client';

export const metadata: Metadata = { title: 'Değerlendirme', robots: { index: false } };

export default async function AssessmentPage({ params }: { params: Promise<{ programId: string; assessmentId: string }> }) {
  const { programId, assessmentId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(assessmentId) || !/^[0-9a-f-]{36}$/.test(programId)) notFound();
  return <AttemptRunner assessmentId={assessmentId} programId={programId} />;
}
