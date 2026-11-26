'use client';

import { Alert, Badge, Card, EmptyState, Spinner, Table, Td, Th } from '@cozomia/ui';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';

interface Row {
  id: string;
  title: string;
  status: string;
  kind: string;
  _count: { modules: number; enrollments: number };
}

export function LmsProgramsList() {
  const q = useQuery({ queryKey: ['lms', 'programs'], queryFn: () => api<{ data: Row[] }>('/lms/programs').then((r) => r.data) });
  if (q.isPending) return <Spinner className="size-6" />;
  if (q.error) return <Alert tone="danger">{errorMessage(q.error)}</Alert>;
  if (!q.data.length) return <EmptyState title="Yönetebileceğiniz program yok">Programlar Satış → Programlar altında oluşturulur; eğitmenler programa atandığında burada görünür.</EmptyState>;
  return (
    <Card>
      <Table>
        <thead>
          <tr>
            <Th>Program</Th>
            <Th>Durum</Th>
            <Th className="text-right">Modül</Th>
            <Th className="text-right">Aktif öğrenci</Th>
          </tr>
        </thead>
        <tbody>
          {q.data.map((p) => (
            <tr key={p.id}>
              <Td>
                <Link href={`/yonetim/egitim/${p.id}`} className="font-medium">
                  {p.title}
                </Link>
              </Td>
              <Td>{p.status === 'PUBLISHED' ? <Badge tone="success">Yayında</Badge> : p.status === 'ARCHIVED' ? <Badge tone="warning">Arşivde</Badge> : <Badge>Taslak</Badge>}</Td>
              <Td className="text-right tabular-nums">{p._count.modules}</Td>
              <Td className="text-right tabular-nums">{p._count.enrollments}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Card>
  );
}
