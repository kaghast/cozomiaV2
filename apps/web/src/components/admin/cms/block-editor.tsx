'use client';

import { BLOCK_DESCRIPTORS, type BlockType, type FieldDescriptor } from '@cozomia/validation';
import { Badge, Button, cn, Input, Label, Select, Textarea } from '@cozomia/ui';
import { ArrowDown, ArrowUp, ChevronDown, ChevronsDownUp, Copy, Eye, EyeOff, Plus, Search, Settings2, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { type MediaDto } from '@/lib/cms-types';
import { MediaPicker } from './media-picker';
import { DragHandle, useSortable } from './sortable';
import { RichTextEditor } from './rich-text-editor';

export interface EditorBlock {
  key: string;
  id?: string;
  type: string;
  isVisible: boolean;
  data: Record<string, unknown>;
}

type Errors = Record<string, string>;

const descriptorFor = (type: string) => BLOCK_DESCRIPTORS.find((d) => d.type === type);

/** Block picker groups (editor only; every block type not listed falls under "Diğer"). */
const BLOCK_GROUPS: { label: string; types: string[] }[] = [
  { label: 'Giriş ve metin', types: ['HERO', 'RICH_TEXT', 'TEXT_IMAGE', 'MARQUEE'] },
  { label: 'Kartlar ve listeler', types: ['FEATURE_CARDS', 'FEATURE_LIST', 'METHOD', 'STEPS', 'STATS', 'FAQ', 'TESTIMONIALS'] },
  { label: 'Eğitim', types: ['PROGRAM_SPOTLIGHT', 'AGENDA', 'MODULES', 'ENROLL', 'GIFT_SHOWCASE', 'CONTENT_UPDATES', 'COLLECTION_LIST'] },
  { label: 'Medya, çağrı ve iletişim', types: ['GALLERY', 'VIDEO', 'CTA', 'CONTACT_FORM'] },
];

/** Layout and linking fields: shown under "Görünüm ve bağlantı" so the content fields come first. */
const SETTING_FIELDS = new Set(['background', 'anchor', 'tone', 'layout', 'imagePosition', 'span', 'showMeta', 'showCompany', 'limit']);

export function newBlock(type: BlockType): EditorBlock {
  const d = descriptorFor(type)!;
  return { key: crypto.randomUUID(), type, isVisible: true, data: structuredClone(d.defaults) };
}

const plain = (v: unknown) => (typeof v === 'string' ? v.replace(/[*|]/g, ' ').replace(/\s+/g, ' ').trim() : '');

/** One line that tells blocks of the same type apart: their heading, title or first text. */
export function blockSummary(block: EditorBlock): string {
  const d = block.data;
  const direct = plain(d.heading) || plain(d.title) || plain(d.eyebrow) || plain(d.word) || plain(d.question);
  if (direct) return direct;
  const desc = descriptorFor(block.type);
  for (const f of desc?.fields ?? []) {
    if (f.kind === 'text' || f.kind === 'textarea') {
      const v = plain(d[f.name]);
      if (v) return v;
    }
    if (f.kind === 'list' && Array.isArray(d[f.name]) && (d[f.name] as unknown[]).length) return `${(d[f.name] as unknown[]).length} ${f.itemLabel.toLocaleLowerCase('tr')}`;
  }
  return '';
}

/**
 * Page builder. Sections are folded to one line each and only one is open at a time, so a long
 * landing page stays easy to scan; the outline (BlockOutline) jumps to any section. Every block's
 * form is generated from its descriptor in @cozomia/validation; API validation errors (paths like
 * `blocks.2.data.items.0.title`) are shown next to the field and open the block they belong to.
 */
export function BlockEditor({
  blocks,
  onChange,
  errors,
  media,
  onMedia,
  openKey,
  onOpen,
}: {
  blocks: EditorBlock[];
  onChange: (blocks: EditorBlock[]) => void;
  errors: Errors;
  media: Record<string, MediaDto>;
  onMedia: (m: MediaDto) => void;
  /** The one expanded block (null = all folded). */
  openKey: string | null;
  onOpen: (key: string | null) => void;
}) {
  const [insertAt, setInsertAt] = useState<number | null>(null);
  const sortable = useSortable(blocks, onChange);
  const update = (i: number, patch: Partial<EditorBlock>) => onChange(blocks.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  const move = (i: number, dir: -1 | 1) => {
    const next = [...blocks];
    const [b] = next.splice(i, 1);
    next.splice(i + dir, 0, b!);
    onChange(next);
  };
  const insert = (at: number, type: BlockType) => {
    const b = newBlock(type);
    onChange([...blocks.slice(0, at), b, ...blocks.slice(at)]);
    setInsertAt(null);
    onOpen(b.key);
  };

  // A failed save opens the first block with errors.
  useEffect(() => {
    const first = Object.keys(errors)
      .map((k) => /^blocks\.(\d+)\./.exec(k)?.[1])
      .filter((x): x is string => x !== undefined)
      .map(Number)
      .sort((a, b) => a - b)[0];
    if (first !== undefined && blocks[first]) onOpen(blocks[first].key);
  }, [errors]);

  // Bring the opened block's header into view (the one folded above it may have shrunk the page).
  useEffect(() => {
    if (!openKey) return;
    const el = document.getElementById(`block-${openKey}`);
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    if (top < 0 || top > window.innerHeight * 0.6) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [openKey]);

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <span>
          {blocks.length} bölüm · bir bölümü açmak için başlığına tıklayın
        </span>
        {openKey ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => onOpen(null)}>
            <ChevronsDownUp /> Tümünü kapat
          </Button>
        ) : null}
      </div>
      {blocks.length === 0 ? <p className="rounded-md border border-dashed border-line-strong p-6 text-center text-sm text-muted">Bu sayfada henüz bölüm yok. Aşağıdan ilk bölümü ekleyin.</p> : null}
      {blocks.map((block, i) => {
        const d = descriptorFor(block.type);
        const prefix = `blocks.${i}.data`;
        const blockErrors = Object.keys(errors).filter((k) => k.startsWith(`blocks.${i}.`)).length;
        const isOpen = openKey === block.key;
        const summary = blockSummary(block);
        const main = d?.fields.filter((f) => !SETTING_FIELDS.has(f.name)) ?? [];
        const settings = d?.fields.filter((f) => SETTING_FIELDS.has(f.name)) ?? [];
        const field = (f: FieldDescriptor) => (
          <FieldInput
            key={f.name}
            field={f}
            idBase={`${block.key}-${f.name}`}
            path={`${prefix}.${f.name}`}
            value={block.data[f.name]}
            onChange={(v) => update(i, { data: { ...block.data, [f.name]: v } })}
            errors={errors}
            media={media}
            onMedia={onMedia}
          />
        );
        return (
          <div key={block.key} className="grid gap-2">
            <section
              id={`block-${block.key}`}
              data-sortable-item
              aria-label={`${i + 1}. bölüm: ${d?.label ?? block.type}`}
              {...sortable.itemProps(i)}
              className={cn(
                'scroll-mt-4 rounded-lg border bg-surface',
                blockErrors ? 'border-danger' : isOpen ? 'border-ink/40 shadow-sm' : 'border-line',
                !block.isVisible && 'opacity-70',
                sortable.itemProps(i).className,
              )}
            >
              <header className={cn('flex items-center gap-2 py-1.5 pl-2 pr-2', isOpen && 'border-b border-line')}>
                <DragHandle {...sortable.handleProps(i)} />
                <button type="button" className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left" aria-expanded={isOpen} onClick={() => onOpen(isOpen ? null : block.key)}>
                  <ChevronDown className={cn('size-4 shrink-0 text-muted transition-transform', !isOpen && '-rotate-90')} aria-hidden="true" />
                  <span className="font-mono text-xs text-subtle">{String(i + 1).padStart(2, '0')}</span>
                  <span className="shrink-0 font-medium">{d?.label ?? block.type}</span>
                  {summary ? <span className="truncate text-sm text-muted">— {summary}</span> : null}
                  {!block.isVisible ? <Badge>Gizli</Badge> : null}
                  {blockErrors ? <Badge tone="danger">{blockErrors} hata</Badge> : null}
                </button>
                <div className="flex shrink-0 gap-0.5">
                  <IconButton label="Yukarı taşı" disabled={i === 0} onClick={() => move(i, -1)}>
                    <ArrowUp />
                  </IconButton>
                  <IconButton label="Aşağı taşı" disabled={i === blocks.length - 1} onClick={() => move(i, 1)}>
                    <ArrowDown />
                  </IconButton>
                  <IconButton label={block.isVisible ? 'Gizle' : 'Göster'} onClick={() => update(i, { isVisible: !block.isVisible })}>
                    {block.isVisible ? <Eye /> : <EyeOff />}
                  </IconButton>
                  <IconButton
                    label="Kopyasını altına ekle"
                    onClick={() => {
                      const copy = { ...structuredClone(block), key: crypto.randomUUID(), id: undefined };
                      onChange([...blocks.slice(0, i + 1), copy, ...blocks.slice(i + 1)]);
                      onOpen(copy.key);
                    }}
                  >
                    <Copy />
                  </IconButton>
                  <IconButton label="Altına bölüm ekle" onClick={() => setInsertAt(insertAt === i + 1 ? null : i + 1)}>
                    <Plus />
                  </IconButton>
                  <IconButton
                    label="Bölümü sil"
                    onClick={() => {
                      if (window.confirm(`"${d?.label ?? block.type}${summary ? ` — ${summary}` : ''}" bölümü silinsin mi?`)) onChange(blocks.filter((_, j) => j !== i));
                    }}
                  >
                    <Trash2 />
                  </IconButton>
                </div>
              </header>
              {isOpen ? (
                <div className="grid gap-4 p-4">
                  {d ? <p className="text-xs text-muted">{d.description}</p> : null}
                  {main.map(field)}
                  {settings.length ? (
                    <details className="group rounded-md border border-line" open={settings.some((f) => Object.keys(errors).some((k) => k.startsWith(`${prefix}.${f.name}`)))}>
                      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-medium">
                        <Settings2 className="size-4 text-muted" aria-hidden="true" />
                        Görünüm ve bağlantı
                        <span className="truncate font-normal text-muted">{settingsSummary(settings, block.data)}</span>
                        <ChevronDown className="ml-auto size-4 text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
                      </summary>
                      <div className="grid gap-4 border-t border-line p-3 sm:grid-cols-2">{settings.map(field)}</div>
                    </details>
                  ) : null}
                </div>
              ) : null}
            </section>
            {insertAt === i + 1 ? <BlockPicker onPick={(t) => insert(i + 1, t)} onClose={() => setInsertAt(null)} title={`${i + 1}. bölümün altına ekle`} /> : null}
          </div>
        );
      })}
      {insertAt === blocks.length || blocks.length === 0 ? (
        <BlockPicker onPick={(t) => insert(blocks.length, t)} onClose={blocks.length ? () => setInsertAt(null) : undefined} title="Sayfanın sonuna ekle" />
      ) : (
        <button type="button" className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-line-strong p-3 text-sm font-medium text-muted hover:border-ink hover:text-ink" onClick={() => setInsertAt(blocks.length)}>
          <Plus className="size-4" aria-hidden="true" /> Bölüm ekle
        </button>
      )}
    </div>
  );
}

function settingsSummary(fields: FieldDescriptor[], data: Record<string, unknown>) {
  return fields
    .map((f) => {
      const v = data[f.name];
      if (v === undefined || v === '' || v === false) return null;
      if (f.kind === 'select') return f.options.find((o) => o.value === v)?.label ?? null;
      if (f.name === 'anchor') return `#${String(v)}`;
      return v === true ? f.label : null;
    })
    .filter(Boolean)
    .join(' · ');
}

/** Searchable, grouped block picker (replaces the long select). */
function BlockPicker({ onPick, onClose, title }: { onPick: (type: BlockType) => void; onClose?: () => void; title: string }) {
  const [q, setQ] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (onClose) input.current?.focus();
  }, [onClose]);
  const groups = useMemo(() => {
    const known = new Set(BLOCK_GROUPS.flatMap((g) => g.types));
    const all = [...BLOCK_GROUPS, { label: 'Diğer', types: BLOCK_DESCRIPTORS.map((d) => d.type).filter((t) => !known.has(t)) }];
    const needle = q.trim().toLocaleLowerCase('tr');
    return all
      .map((g) => ({
        label: g.label,
        items: g.types
          .map((t) => descriptorFor(t))
          .filter((d): d is NonNullable<typeof d> => Boolean(d))
          .filter((d) => !needle || `${d.label} ${d.description}`.toLocaleLowerCase('tr').includes(needle)),
      }))
      .filter((g) => g.items.length);
  }, [q]);
  return (
    <div className="grid gap-3 rounded-lg border border-ink/30 bg-surface p-4 shadow-sm" role="group" aria-label={title}>
      <div className="flex items-center gap-2">
        <p className="text-sm font-medium">{title}</p>
        <div className="relative ml-auto w-full max-w-60">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <Input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Bölüm ara…" aria-label="Bölüm türü ara" className="pl-8" />
        </div>
        {onClose ? (
          <IconButton label="Kapat" onClick={onClose}>
            <X />
          </IconButton>
        ) : null}
      </div>
      {groups.map((g) => (
        <div key={g.label} className="grid gap-1.5">
          <p className="text-xs font-medium text-subtle">{g.label}</p>
          <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {g.items.map((d) => (
              <button key={d.type} type="button" className="grid gap-0.5 rounded-md border border-line px-3 py-2 text-left hover:border-ink hover:bg-sunken" onClick={() => onPick(d.type)}>
                <span className="text-sm font-medium">{d.label}</span>
                <span className="line-clamp-2 text-xs text-muted">{d.description}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
      {!groups.length ? <p className="text-sm text-muted">“{q}” ile eşleşen bölüm yok.</p> : null}
    </div>
  );
}

/**
 * Compact list of the page's sections for the editor's side column: click to open a section,
 * drag to reorder. Errors and hidden sections are marked.
 */
export function BlockOutline({ blocks, errors, openKey, onOpen, onChange }: { blocks: EditorBlock[]; errors: Errors; openKey: string | null; onOpen: (key: string | null) => void; onChange: (blocks: EditorBlock[]) => void }) {
  const sortable = useSortable(blocks, onChange);
  if (!blocks.length) return null;
  return (
    <nav aria-label="Bölümler" className="grid gap-1 rounded-lg border border-line bg-surface p-3 xl:sticky xl:top-4 xl:max-h-[calc(100dvh-2rem)] xl:overflow-y-auto">
      <p className="px-1 pb-1 text-sm font-semibold">Bölümler</p>
      <ol className="grid gap-0.5">
        {blocks.map((b, i) => {
          const d = descriptorFor(b.type);
          const hasErrors = Object.keys(errors).some((k) => k.startsWith(`blocks.${i}.`));
          const summary = blockSummary(b);
          return (
            <li key={b.key} data-sortable-item {...sortable.itemProps(i)} className={cn('flex items-center rounded-md', openKey === b.key && 'bg-sunken', sortable.itemProps(i).className)}>
              <DragHandle {...sortable.handleProps(i)} />
              <button type="button" className={cn('flex min-w-0 flex-1 items-center gap-2 py-1.5 pr-2 text-left text-sm', !b.isVisible && 'opacity-60')} aria-current={openKey === b.key ? 'true' : undefined} onClick={() => onOpen(b.key)}>
                <span className="font-mono text-xs text-subtle">{String(i + 1).padStart(2, '0')}</span>
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-medium">{d?.label ?? b.type}</span>
                  {summary ? <span className="text-muted"> — {summary}</span> : null}
                </span>
                {!b.isVisible ? <EyeOff className="size-3.5 shrink-0 text-muted" aria-label="Gizli" /> : null}
                {hasErrors ? <span className="size-2 shrink-0 rounded-full bg-danger" aria-label="Hata var" /> : null}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function IconButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} disabled={disabled} onClick={onClick} className="grid size-8 place-items-center rounded-sm text-muted hover:bg-sunken hover:text-ink disabled:opacity-30 [&_svg]:size-4">
      {children}
    </button>
  );
}

export function FieldInput({
  field,
  idBase,
  path,
  value,
  onChange,
  errors,
  media,
  onMedia,
}: {
  field: FieldDescriptor;
  idBase: string;
  path: string;
  value: unknown;
  onChange: (v: unknown) => void;
  errors: Errors;
  media: Record<string, MediaDto>;
  onMedia: (m: MediaDto) => void;
}) {
  const error = errors[path] ?? Object.entries(errors).find(([k]) => k.startsWith(`${path}.`) && field.kind !== 'list')?.[1];
  const errId = error ? `${idBase}-err` : undefined;
  const hintId = field.hint ? `${idBase}-hint` : undefined;
  const label = (
    <Label htmlFor={idBase}>
      {field.label}
      {'required' in field && field.required ? <span className="text-danger"> *</span> : null}
    </Label>
  );
  const foot = (
    <>
      {field.hint ? (
        <p id={hintId} className="text-xs text-muted">
          {field.hint}
        </p>
      ) : null}
      {error ? (
        <p id={errId} className="text-xs text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
  const aria = { 'aria-invalid': error ? true : undefined, 'aria-describedby': [hintId, errId].filter(Boolean).join(' ') || undefined };

  switch (field.kind) {
    case 'text':
    case 'url':
      return (
        <div className="grid gap-1.5">
          {label}
          <Input id={idBase} type={field.kind === 'url' ? 'url' : 'text'} value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value || undefined)} {...aria} />
          {foot}
        </div>
      );
    case 'datetime': {
      // Stored as ISO; edited in the browser's local time.
      const iso = typeof value === 'string' && value ? new Date(value) : null;
      const local = iso && !Number.isNaN(iso.getTime()) ? new Date(iso.getTime() - iso.getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '';
      return (
        <div className="grid gap-1.5">
          {label}
          <Input id={idBase} type="datetime-local" value={local} onChange={(e) => onChange(e.target.value ? new Date(e.target.value).toISOString() : undefined)} {...aria} />
          {foot}
        </div>
      );
    }
    case 'checkbox':
      return (
        <div className="grid gap-1.5">
          <label htmlFor={idBase} className="flex items-center gap-3 text-sm">
            <input id={idBase} type="checkbox" className="size-4 accent-[var(--cz-primary)]" checked={value === true} onChange={(e) => onChange(e.target.checked ? true : undefined)} {...aria} />
            <span>
              {field.label}
              {field.required ? <span className="text-danger"> *</span> : null}
            </span>
          </label>
          {foot}
        </div>
      );
    case 'textarea':
      return (
        <div className="grid gap-1.5">
          {label}
          <Textarea id={idBase} rows={3} value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value || undefined)} {...aria} />
          {foot}
        </div>
      );
    case 'select':
      return (
        <div className="grid gap-1.5">
          {label}
          <Select id={idBase} value={(value as string) ?? field.options[0]?.value} onChange={(e) => onChange(e.target.value)} {...aria}>
            {field.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
          {foot}
        </div>
      );
    case 'richtext':
      return (
        <div className="grid gap-1.5">
          {label}
          <RichTextEditor id={idBase} value={value ?? { type: 'doc', content: [] }} onChange={onChange} invalid={Boolean(error)} describedBy={aria['aria-describedby']} />
          {foot}
        </div>
      );
    case 'media':
      return (
        <div className="grid gap-1.5">
          {label}
          <MediaPicker
            id={idBase}
            value={value as string | undefined}
            media={media}
            invalid={Boolean(error)}
            onChange={(id, dto) => {
              if (dto) onMedia(dto);
              onChange(id ?? undefined);
            }}
          />
          {foot}
        </div>
      );
    case 'link': {
      const link = (value as { label?: string; href?: string } | undefined) ?? {};
      const set = (patch: Partial<{ label: string; href: string }>) => {
        const next = { ...link, ...patch };
        onChange(next.label || next.href ? next : undefined);
      };
      return (
        <fieldset className="grid gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">
            {field.label}
            {field.required ? <span className="text-danger"> *</span> : null}
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            <Input id={idBase} aria-label={`${field.label}: metin`} placeholder="Buton metni" value={link.label ?? ''} onChange={(e) => set({ label: e.target.value })} {...aria} />
            <Input aria-label={`${field.label}: bağlantı`} placeholder="/iletisim veya https://…" value={link.href ?? ''} onChange={(e) => set({ href: e.target.value })} aria-invalid={aria['aria-invalid']} />
          </div>
          {foot}
        </fieldset>
      );
    }
    case 'list':
      return <ListField field={field} idBase={idBase} path={path} value={value} onChange={onChange} errors={errors} media={media} onMedia={onMedia} />;
  }
}

/** Repeating items (cards, steps, FAQ…), folded to one line each; one item open at a time. */
function ListField({
  field,
  idBase,
  path,
  value,
  onChange,
  errors,
  media,
  onMedia,
}: {
  field: Extract<FieldDescriptor, { kind: 'list' }>;
  idBase: string;
  path: string;
  value: unknown;
  onChange: (v: unknown) => void;
  errors: Errors;
  media: Record<string, MediaDto>;
  onMedia: (m: MediaDto) => void;
}) {
  const items = (Array.isArray(value) ? value : []) as Record<string, unknown>[];
  const [open, setOpen] = useState<number | null>(null);
  const setItems = (next: Record<string, unknown>[]) => onChange(next);
  const itemSummary = (item: Record<string, unknown>) => {
    for (const sub of field.fields) {
      const v = item[sub.name];
      if ((sub.kind === 'text' || sub.kind === 'textarea') && plain(v)) return plain(v);
      if (sub.kind === 'link' && v && typeof v === 'object' && plain((v as { label?: string }).label)) return plain((v as { label?: string }).label);
    }
    return '';
  };
  const swapTo = (j: number, k: number) => {
    setItems(swap(items, j, k));
    if (open === j) setOpen(k);
    else if (open === k) setOpen(j);
  };
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1 text-sm font-medium">
        {field.label} <span className="font-normal text-muted">({items.length}/{field.max})</span>
      </legend>
      {errors[path] ? (
        <p className="text-xs text-danger" role="alert">
          {errors[path]}
        </p>
      ) : null}
      {items.map((item, j) => {
        const isOpen = open === j;
        const itemErrors = Object.keys(errors).some((k) => k.startsWith(`${path}.${j}.`));
        const summary = itemSummary(item);
        return (
          <div key={j} className={cn('rounded-md border bg-paper', itemErrors ? 'border-danger' : 'border-line')}>
            <div className="flex items-center gap-1 pl-2 pr-1">
              <button type="button" className="flex min-w-0 flex-1 items-center gap-2 py-2 text-left text-sm" aria-expanded={isOpen || itemErrors} onClick={() => setOpen(isOpen ? null : j)}>
                <ChevronDown className={cn('size-3.5 shrink-0 text-muted transition-transform', !(isOpen || itemErrors) && '-rotate-90')} aria-hidden="true" />
                <span className="shrink-0 text-xs font-medium text-muted">
                  {field.itemLabel} {j + 1}
                </span>
                <span className="truncate">{summary || <span className="text-muted">Boş</span>}</span>
              </button>
              <IconButton label="Yukarı" disabled={j === 0} onClick={() => swapTo(j, j - 1)}>
                <ArrowUp />
              </IconButton>
              <IconButton label="Aşağı" disabled={j === items.length - 1} onClick={() => swapTo(j, j + 1)}>
                <ArrowDown />
              </IconButton>
              <IconButton
                label={`${field.itemLabel} sil`}
                onClick={() => {
                  setItems(items.filter((_, k) => k !== j));
                  setOpen(null);
                }}
              >
                <Trash2 />
              </IconButton>
            </div>
            {isOpen || itemErrors ? (
              <div className="grid gap-3 border-t border-line p-3">
                {field.fields.map((sub) => (
                  <FieldInput
                    key={sub.name}
                    field={sub}
                    idBase={`${idBase}-${j}-${sub.name}`}
                    path={`${path}.${j}.${sub.name}`}
                    value={item[sub.name]}
                    onChange={(v) => setItems(items.map((it, k) => (k === j ? { ...it, [sub.name]: v } : it)))}
                    errors={errors}
                    media={media}
                    onMedia={onMedia}
                  />
                ))}
              </div>
            ) : null}
          </div>
        );
      })}
      {items.length < field.max ? (
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setItems([...items, {}]);
              setOpen(items.length);
            }}
          >
            <Plus /> {field.itemLabel} ekle
          </Button>
        </div>
      ) : null}
    </fieldset>
  );
}

function swap<T>(arr: T[], a: number, b: number): T[] {
  const next = [...arr];
  [next[a], next[b]] = [next[b]!, next[a]!];
  return next;
}
