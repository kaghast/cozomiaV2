'use client';

import { BLOCK_DESCRIPTORS, type BlockType, type FieldDescriptor } from '@cozomia/validation';
import { Badge, Button, cn, Input, Label, Select, Textarea } from '@cozomia/ui';
import { ArrowDown, ArrowUp, ChevronDown, Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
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

export function newBlock(type: BlockType): EditorBlock {
  const d = descriptorFor(type)!;
  return { key: crypto.randomUUID(), type, isVisible: true, data: structuredClone(d.defaults) };
}

/**
 * Page builder. Every block's form is generated from its descriptor in @cozomia/validation;
 * API validation errors (paths like `blocks.2.data.items.0.title`) are shown next to the field.
 */
export function BlockEditor({
  blocks,
  onChange,
  errors,
  media,
  onMedia,
}: {
  blocks: EditorBlock[];
  onChange: (blocks: EditorBlock[]) => void;
  errors: Errors;
  media: Record<string, MediaDto>;
  onMedia: (m: MediaDto) => void;
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [adding, setAdding] = useState<BlockType>('RICH_TEXT');
  const sortable = useSortable(blocks, onChange);

  const update = (i: number, patch: Partial<EditorBlock>) => onChange(blocks.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  const move = (i: number, dir: -1 | 1) => {
    const next = [...blocks];
    const [b] = next.splice(i, 1);
    next.splice(i + dir, 0, b!);
    onChange(next);
  };

  return (
    <div className="grid gap-4">
      {blocks.length === 0 ? <p className="rounded-md border border-dashed border-line-strong p-6 text-center text-sm text-muted">Bu sayfada henüz blok yok. Aşağıdan ilk bloğu ekleyin.</p> : null}
      {blocks.map((block, i) => {
        const d = descriptorFor(block.type);
        const prefix = `blocks.${i}.data`;
        const blockErrors = Object.keys(errors).filter((k) => k.startsWith(`blocks.${i}.`)).length;
        const isCollapsed = collapsed[block.key] ?? false;
        const summary = (block.data.title ?? block.data.heading ?? '') as string;
        return (
          <section
            key={block.key}
            data-sortable-item
            aria-label={`${i + 1}. blok: ${d?.label ?? block.type}`}
            {...sortable.itemProps(i)}
            className={cn('rounded-lg border bg-surface', blockErrors ? 'border-danger' : 'border-line', !block.isVisible && 'opacity-70', sortable.itemProps(i).className)}
          >
            <header className="flex flex-wrap items-center gap-2 border-b border-line py-2.5 pl-2 pr-4">
              <DragHandle {...sortable.handleProps(i)} />
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
                aria-expanded={!isCollapsed}
                onClick={() => setCollapsed((c) => ({ ...c, [block.key]: !isCollapsed }))}
              >
                <ChevronDown className={cn('size-4 shrink-0 text-muted transition-transform', isCollapsed && '-rotate-90')} aria-hidden="true" />
                <span className="font-mono text-xs text-subtle">{String(i + 1).padStart(2, '0')}</span>
                <span className="font-medium">{d?.label ?? block.type}</span>
                {summary ? <span className="truncate text-sm text-muted">— {summary}</span> : null}
                {!block.isVisible ? <Badge>Gizli</Badge> : null}
                {blockErrors ? <Badge tone="danger">{blockErrors} hata</Badge> : null}
              </button>
              <div className="flex gap-0.5">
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
                  label="Bloğu sil"
                  onClick={() => {
                    if (window.confirm(`"${d?.label ?? block.type}" bloğu silinsin mi?`)) onChange(blocks.filter((_, j) => j !== i));
                  }}
                >
                  <Trash2 />
                </IconButton>
              </div>
            </header>
            {!isCollapsed ? (
              <div className="grid gap-4 p-4">
                {d ? <p className="text-xs text-muted">{d.description}</p> : null}
                {d?.fields.map((f) => (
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
                ))}
              </div>
            ) : null}
          </section>
        );
      })}
      <div className="flex flex-wrap items-end gap-2 rounded-lg border border-dashed border-line-strong p-4">
        <div className="grid min-w-60 flex-1 gap-1.5">
          <Label htmlFor="add-block">Blok ekle</Label>
          <Select id="add-block" value={adding} onChange={(e) => setAdding(e.target.value as BlockType)}>
            {BLOCK_DESCRIPTORS.map((d) => (
              <option key={d.type} value={d.type}>
                {d.label} — {d.description}
              </option>
            ))}
          </Select>
        </div>
        <Button type="button" variant="outline" onClick={() => onChange([...blocks, newBlock(adding)])}>
          <Plus /> Ekle
        </Button>
      </div>
    </div>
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
    case 'list': {
      const items = (Array.isArray(value) ? value : []) as Record<string, unknown>[];
      const setItems = (next: Record<string, unknown>[]) => onChange(next);
      return (
        <fieldset className="grid gap-3">
          <legend className="mb-1 text-sm font-medium">
            {field.label} <span className="font-normal text-muted">({items.length}/{field.max})</span>
          </legend>
          {errors[path] ? (
            <p className="text-xs text-danger" role="alert">
              {errors[path]}
            </p>
          ) : null}
          {items.map((item, j) => (
            <div key={j} className="grid gap-3 rounded-md border border-line bg-paper p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wide text-muted">
                  {field.itemLabel} {j + 1}
                </span>
                <div className="flex gap-0.5">
                  <IconButton label="Yukarı" disabled={j === 0} onClick={() => setItems(swap(items, j, j - 1))}>
                    <ArrowUp />
                  </IconButton>
                  <IconButton label="Aşağı" disabled={j === items.length - 1} onClick={() => setItems(swap(items, j, j + 1))}>
                    <ArrowDown />
                  </IconButton>
                  <IconButton label={`${field.itemLabel} sil`} onClick={() => setItems(items.filter((_, k) => k !== j))}>
                    <Trash2 />
                  </IconButton>
                </div>
              </div>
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
          ))}
          {items.length < field.max ? (
            <div>
              <Button type="button" variant="outline" size="sm" onClick={() => setItems([...items, {}])}>
                <Plus /> {field.itemLabel} ekle
              </Button>
            </div>
          ) : null}
        </fieldset>
      );
    }
  }
}

function swap<T>(arr: T[], a: number, b: number): T[] {
  const next = [...arr];
  [next[a], next[b]] = [next[b]!, next[a]!];
  return next;
}
