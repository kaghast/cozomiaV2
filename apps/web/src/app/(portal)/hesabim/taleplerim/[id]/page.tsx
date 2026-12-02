import { type Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SupportRequestDetail } from '@/components/account/support-requests';

export const metadata: Metadata = { title: 'Talep', robots: { index: false } };

export default async function RequestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  return <SupportRequestDetail id={id} />;
}
