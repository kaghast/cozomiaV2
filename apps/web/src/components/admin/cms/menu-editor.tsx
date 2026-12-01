'use client';

import { Alert, Button, Card, CardBody, CardDescription, CardHeader, CardTitle, Checkbox, Input, Select, Spinner } from '@cozomia/ui';
import { NAV_COLUMN_STYLE_LABELS, NAV_COLUMN_STYLES, type NavColumnStyle } from '@cozomia/validation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Columns3, LayoutPanelTop, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';

interface Target {
  label: string;
  pageId: string | null;
  url: string | null;
  openInNewTab: boolean;
}
interface LinkItem extends Target {
  description?: string | null;
  style?: 'DEFAULT' | 'MUTED';
}
interface Column extends Target {
  style?: NavColumnStyle;
  items: LinkItem[];
}
interface TopItem extends Target {
  columns: Column[];
}
type PageOption = { id: string; title: string; status: string };

const blank = (): Target => ({ label: '', pageId: null, url: '', openInNewTab: false });

function move<T>(list: T[], i: number, d: -1 | 1): T[] {
  const next = [...list];
  [next[i], next[i + d]] = [next[i + d]!, next[i]!];
  return next;
}

function RowTools({ i, n, onMove, onRemove }: { i: number; n: number; onMove: (d: -1 | 1) => void; onRemove: () => void }) {
  const cls = 'grid size-8 place-items-center rounded-sm hover:bg-sunken disabled:opacity-30';
  return (
    <div className="flex items-center gap-0.5">
      <button type="button" aria-label="Yukarı" disabled={i === 0} onClick={() => onMove(-1)} className={cls}>
        <ArrowUp className="size-4" />
      </button>
      <button type="button" aria-label="Aşağı" disabled={i === n - 1} onClick={() => onMove(1)} className={cls}>
        <ArrowDown className="size-4" />
      </button>
      <button type="button" aria-label="Sil" onClick={onRemove} className={cls}>
        <Trash2 className="size-4" />
      </button>
    </div>
  );
}

/** Page select or custom URL. `optional` allows "no link" (mega-menu items and column headings). */
function TargetFields({ value, pages, onChange, optional = false }: { value: Target; pages: PageOption[]; onChange: (t: Partial<Target>) => void; optional?: boolean }) {
  const mode = value.pageId ? 'page' : value.url !== null ? 'url' : 'none';
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <Select
        aria-label="Hedef"
        value={value.pageId ?? (mode === 'none' ? '__none' : '')}
        onChange={(e) => {
          const v = e.target.value;
          if (v === '__none') onChange({ pageId: null, url: null });
          else if (v === '') onChange({ pageId: null, url: value.url ?? '' });
          else onChange({ pageId: v, url: null });
        }}
      >
        {optional ? <option value="__none">Bağlantı yok</option> : null}
        <option value="">Özel bağlantı…</option>
        {pages.map((p) => (
          <option key={p.id} value={p.id}>
            {p.title} {p.status !== 'PUBLISHED' ? '(taslak)' : ''}
          </option>
        ))}
      </Select>
      {mode === 'url' ? <Input aria-label="Bağlantı" placeholder="/egitimler veya https://…" value={value.url ?? ''} onChange={(e) => onChange({ url: e.target.value })} /> : null}
    </div>
  );
}

/**
 * Menu editor (ADR-038). Every menu is a list of links; in the header menu an item can also get
 * columns, which turns it into a mega menu: column heading + links (with a short description) and
 * an optional small "see all" style link.
 */
export function MenuEditor({ menuKey, title, description, canEdit, allowColumns = false }: { menuKey: 'header' | 'header_cta' | 'education' | 'footer'; title: string; description?: string; canEdit: boolean; allowColumns?: boolean }) {
  const qc = useQueryClient();
  const menu = useQuery({ queryKey: ['admin', 'menu', menuKey], queryFn: () => api<{ data: TopItem[] }>(`/cms/navigation/${menuKey}`).then((r) => r.data) });
  const pages = useQuery({
    queryKey: ['admin', 'pages', 'all-for-menu'],
    queryFn: () => api<{ data: PageOption[] }>('/cms/pages?pageSize=100').then((r) => r.data),
  });
  const [items, setItems] = useState<TopItem[] | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  useEffect(() => {
    if (menu.data) setItems(menu.data);
  }, [menu.data]);
  const save = useMutation({
    mutationFn: () => api<{ data: TopItem[] }>(`/cms/navigation/${menuKey}`, { method: 'PUT', body: { items } }),
    onSuccess: (r) => {
      qc.setQueryData(['admin', 'menu', menuKey], r.data);
      setNotice({ tone: 'success', text: 'Menü kaydedildi.' });
    },
    onError: (e) => setNotice({ tone: 'danger', text: errorMessage(e) }),
  });

  if (!items) return <Spinner className="size-6" />;
  const pageList = pages.data ?? [];
  const setTop = (i: number, patch: Partial<TopItem>) => setItems(items.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  const setCol = (i: number, c: number, patch: Partial<Column>) => setTop(i, { columns: items[i]!.columns.map((col, k) => (k === c ? { ...col, ...patch } : col)) });
  const setLink = (i: number, c: number, l: number, patch: Partial<LinkItem>) => setCol(i, c, { items: items[i]!.columns[c]!.items.map((x, k) => (k === l ? { ...x, ...patch } : x)) });

  return (
    <Card className={allowColumns ? 'xl:col-span-2' : undefined}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>
          {description ?? 'Yayında olmayan sayfalara giden bağlantılar sitede gösterilmez; sayfa yayınlandığında otomatik görünür.'}
        </CardDescription>
      </CardHeader>
      <CardBody className="grid gap-3">
        {notice ? <Alert tone={notice.tone}>{notice.text}</Alert> : null}
        <fieldset disabled={!canEdit} className="grid gap-3">
          {items.map((it, i) => {
            const isMega = it.columns.length > 0;
            return (
              <div key={i} className="grid gap-3 rounded-md border border-line p-3">
                <div className="grid gap-2 sm:grid-cols-[1fr_1.4fr_auto]">
                  <Input aria-label="Etiket" placeholder="Etiket" value={it.label} onChange={(e) => setTop(i, { label: e.target.value })} />
                  <TargetFields value={it} pages={pageList} optional={isMega} onChange={(t) => setTop(i, t)} />
                  <RowTools i={i} n={items.length} onMove={(d) => setItems(move(items, i, d))} onRemove={() => setItems(items.filter((_, j) => j !== i))} />
                </div>
                {isMega ? (
                  <div className="grid gap-3 rounded-md bg-sunken/60 p-3">
                    <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.12em] text-subtle">
                      <LayoutPanelTop className="size-4" aria-hidden /> Mega menü — üst bağlantı “Genel bakış” olarak gösterilir
                    </p>
                    <div className="grid gap-3 lg:grid-cols-2">
                      {it.columns.map((col, c) => (
                        <div key={c} className="grid content-start gap-2 rounded-md border border-line bg-surface p-3">
                          <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                            <Input aria-label="Sütun başlığı" placeholder="Sütun başlığı (ör. Cozomia Apps)" value={col.label} onChange={(e) => setCol(i, c, { label: e.target.value })} />
                            <RowTools i={c} n={it.columns.length} onMove={(d) => setTop(i, { columns: move(it.columns, c, d) })} onRemove={() => setTop(i, { columns: it.columns.filter((_, k) => k !== c) })} />
                          </div>
                          <Select aria-label="Sütun türü" value={col.style ?? 'LINKS'} onChange={(e) => setCol(i, c, { style: e.target.value as NavColumnStyle })}>
                            {NAV_COLUMN_STYLES.map((st) => (
                              <option key={st} value={st}>
                                {NAV_COLUMN_STYLE_LABELS[st]}
                              </option>
                            ))}
                          </Select>
                          {col.style === 'NEXT_PROGRAM' ? (
                            <p className="text-xs text-muted">Yayındaki programlardan başlangıcı en yakın olan dönem otomatik gösterilir. Buraya eklediğiniz bağlantılar kartın altında küçük bağlantı olarak çıkar.</p>
                          ) : col.style === 'CTA' ? (
                            <p className="text-xs text-muted">Bağlantılar buton olarak gösterilir (ilki kırmızı). İlk bağlantının açıklaması butonun üstünde yazar.</p>
                          ) : col.style === 'LABS_PRODUCT' || col.style === 'LABS_EDTECH' ? (
                            <p className="text-xs text-muted">
                              Bu gruptaki Labs projelerinden “LABS mega menüsünde göster” işaretli olanlar otomatik listelenir (<a href="/yonetim/koleksiyonlar/labs_project">Koleksiyonlar → Labs projeleri</a>). Buraya eklediğiniz bağlantılar onların altına gelir. Menünün altında “Tüm Labs projeleri” bağlantısı çıkar.
                            </p>
                          ) : null}
                          <TargetFields value={col} pages={pageList} optional onChange={(t) => setCol(i, c, t)} />
                          <ul className="grid gap-2">
                            {col.items.map((x, l) => (
                              <li key={l} className="grid gap-2 border-t border-line pt-2">
                                <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                                  <Input aria-label="Bağlantı adı" placeholder="Bağlantı adı" value={x.label} onChange={(e) => setLink(i, c, l, { label: e.target.value })} />
                                  <RowTools i={l} n={col.items.length} onMove={(d) => setCol(i, c, { items: move(col.items, l, d) })} onRemove={() => setCol(i, c, { items: col.items.filter((_, k) => k !== l) })} />
                                </div>
                                <TargetFields value={x} pages={pageList} onChange={(t) => setLink(i, c, l, t)} />
                                {x.style !== 'MUTED' ? (
                                  <Input aria-label="Kısa açıklama" placeholder="Kısa açıklama (isteğe bağlı)" maxLength={160} value={x.description ?? ''} onChange={(e) => setLink(i, c, l, { description: e.target.value })} />
                                ) : null}
                                <label className="flex items-center gap-2 text-xs text-muted">
                                  <Checkbox checked={x.style === 'MUTED'} onChange={(e) => setLink(i, c, l, { style: e.target.checked ? 'MUTED' : 'DEFAULT' })} />
                                  Küçük “tümünü gör” bağlantısı olarak göster
                                </label>
                              </li>
                            ))}
                          </ul>
                          <div>
                            <Button type="button" variant="ghost" size="sm" onClick={() => setCol(i, c, { items: [...col.items, { ...blank(), description: '', style: 'DEFAULT' }] })}>
                              <Plus /> Bağlantı
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                    {it.columns.length < 4 ? (
                      <div>
                        <Button type="button" variant="outline" size="sm" onClick={() => setTop(i, { columns: [...it.columns, { ...blank(), url: null, style: 'LINKS' as NavColumnStyle, items: [] }] })}>
                          <Columns3 /> Sütun ekle
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ) : allowColumns ? (
                  <div>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setTop(i, { columns: [{ ...blank(), url: null, style: 'LINKS' as NavColumnStyle, items: [] }] })}>
                      <LayoutPanelTop /> Mega menüye dönüştür
                    </Button>
                  </div>
                ) : null}
              </div>
            );
          })}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setItems([...items, { ...blank(), columns: [] }])}>
              <Plus /> Bağlantı ekle
            </Button>
            {canEdit ? (
              <Button type="button" size="sm" loading={save.isPending} onClick={() => save.mutate()}>
                Menüyü kaydet
              </Button>
            ) : null}
          </div>
        </fieldset>
      </CardBody>
    </Card>
  );
}
