'use client';

import { type PageMeta } from '@cozomia/shared';
import { Alert, Badge, Card, EmptyState, Input, Select, Spinner, Table, Td, Th } from '@cozomia/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Home } from 'lucide-react';
import Link from 'next/link';
import { useFormatter } from 'next-intl';
import { useState } from 'react';
import { Pagination } from '@/components/admin/pagination';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { type ContentStatus, STATUS_LABEL } from './publish-panel';

interface Row {
  id: string;
  title: string;
  slug: string;
  path: string;
  status: ContentStatus;
  hasUnpublishedChanges: boolean;
  isHome?: boolean;
  author?: string | null;
  updatedAt: string;
  scheduledAt: string | null;
}

/** Shared list for pages (/cms/pages) and posts (/cms/posts). */
export function ContentTable({ resource, editBase }: { resource: 'pages' | 'posts'; editBase: string }) {
  const format = useFormatter();
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState({ q: '', status: '', page: 1 });
  const params = new URLSearchParams({ page: String(filters.page), pageSize: '25' });
  if (filters.q) params.set('q', filters.q);
  if (filters.status) params.set('status', filters.status);
  const query = useQuery({
    queryKey: ['admin', resource, 'list', filters],
    queryFn: () => api<{ data: Row[]; meta: PageMeta }>(`/cms/${resource}?${params}`),
    placeholderData: keepPreviousData,
  });

  return (
    <Card>
      <form
        role="search"
        className="flex flex-wrap gap-3 border-b border-line p-4"
        onSubmit={(e) => {
          e.preventDefault();
          setFilters((f) => ({ ...f, q: q.trim(), page: 1 }));
        }}
      >
        <Input aria-label="Ara" type="search" placeholder="Başlık veya adres ile ara" className="min-w-56 flex-1" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select aria-label="Durum" className="w-48" value={filters.status} onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value, page: 1 }))}>
          <option value="">Tüm durumlar</option>
          <option value="PUBLISHED">Yayında</option>
          <option value="SCHEDULED">Zamanlandı</option>
          <option value="DRAFT">Taslak</option>
        </Select>
      </form>
      {query.error ? <Alert tone="danger" className="m-4">{errorMessage(query.error)}</Alert> : null}
      {query.isPending ? (
        <div className="grid place-items-center p-10">
          <Spinner className="size-6" />
        </div>
      ) : query.data?.data.length === 0 ? (
        <EmptyState title="Kayıt bulunamadı" />
      ) : query.data ? (
        <>
          <Table>
            <thead>
              <tr>
                <Th>Başlık</Th>
                <Th>Adres</Th>
                <Th>Durum</Th>
                {resource === 'posts' ? <Th>Yazar</Th> : null}
                <Th>Güncellendi</Th>
              </tr>
            </thead>
            <tbody>
              {query.data.data.map((r) => (
                <tr key={r.id} className="hover:bg-sunken/60">
                  <Td>
                    <Link href={`${editBase}/${r.id}`} className="flex items-center gap-2 font-medium underline-offset-4 hover:underline">
                      {r.isHome ? <Home className="size-4 text-muted" aria-label="Ana sayfa" /> : null}
                      {r.title}
                    </Link>
                  </Td>
                  <Td className="font-mono text-xs text-muted">{r.path}</Td>
                  <Td>
                    <span className="flex flex-wrap gap-1">
                      <Badge tone={STATUS_LABEL[r.status].tone}>{STATUS_LABEL[r.status].label}</Badge>
                      {r.hasUnpublishedChanges && r.status === 'PUBLISHED' ? <Badge tone="warning">Değişiklik var</Badge> : null}
                    </span>
                  </Td>
                  {resource === 'posts' ? <Td className="text-muted">{r.author ?? '—'}</Td> : null}
                  <Td className="text-muted">{format.dateTime(new Date(r.updatedAt), { dateStyle: 'medium', timeStyle: 'short' })}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pagination meta={query.data.meta} onPage={(page) => setFilters((f) => ({ ...f, page }))} />
        </>
      ) : null}
    </Card>
  );
}
