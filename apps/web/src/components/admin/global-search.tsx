'use client';

import { Input } from '@cozomia/ui';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { api } from '@/lib/api/client';

interface Hit {
  type: 'contact' | 'company' | 'lead' | 'page' | 'post' | 'user';
  id: string;
  title: string;
  subtitle: string | null;
  href: string;
}

const TYPE_LABEL: Record<Hit['type'], string> = { contact: 'Kişi', company: 'Kurum', lead: 'Fırsat', page: 'Sayfa', post: 'Yazı', user: 'Kullanıcı' };

/** Admin global search (Ctrl/⌘+K). Results respect the user's permissions (API side). */
export function GlobalSearch() {
  const router = useRouter();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 200);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const results = useQuery({
    queryKey: ['admin', 'search', debounced],
    enabled: debounced.length >= 2,
    queryFn: () => api<{ data: Hit[] }>(`/admin/search?q=${encodeURIComponent(debounced)}`).then((r) => r.data),
  });
  const hits = results.data ?? [];
  const go = (h: Hit) => {
    setOpen(false);
    setQ('');
    router.push(h.href);
  };

  return (
    <div className="relative w-full max-w-md">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" aria-hidden="true" />
      <Input
        ref={inputRef}
        type="search"
        role="combobox"
        aria-expanded={open && hits.length > 0}
        aria-controls={listId}
        aria-activedescendant={open && hits[active] ? `${listId}-${active}` : undefined}
        aria-label="Ara (Ctrl+K)"
        placeholder="Kişi, kurum, fırsat, sayfa ara…  Ctrl+K"
        className="pl-9"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setActive((a) => Math.min(a + 1, hits.length - 1));
          else if (e.key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0));
          else if (e.key === 'Enter' && hits[active]) go(hits[active]);
          else if (e.key === 'Escape') setOpen(false);
        }}
      />
      {open && debounced.length >= 2 ? (
        <ul id={listId} role="listbox" className="absolute left-0 right-0 top-11 z-30 max-h-96 overflow-y-auto rounded-md border border-line bg-surface py-1 shadow-md">
          {results.isPending ? <li className="px-3 py-2 text-sm text-muted">Aranıyor…</li> : null}
          {results.data && !hits.length ? <li className="px-3 py-2 text-sm text-muted">Sonuç yok.</li> : null}
          {hits.map((h, i) => (
            <li
              key={`${h.type}-${h.id}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                go(h);
              }}
              onMouseEnter={() => setActive(i)}
              className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm aria-selected:bg-sunken"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{h.title}</span>
                {h.subtitle ? <span className="block truncate text-xs text-muted">{h.subtitle}</span> : null}
              </span>
              <span className="shrink-0 text-xs text-subtle">{TYPE_LABEL[h.type]}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
