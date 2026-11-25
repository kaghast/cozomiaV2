'use client';

import { Checkbox, Field, Input, Label, Textarea } from '@cozomia/ui';
import { type MediaDto } from '@/lib/cms-types';
import { MediaPicker } from './media-picker';

export interface SeoValue {
  seoTitle: string;
  seoDescription: string;
  noindex: boolean;
  ogImageId?: string | null;
}

export function SeoFields({
  value,
  onChange,
  errors,
  media,
  onMedia,
  withOgImage = true,
  fallbackTitle,
}: {
  value: SeoValue;
  onChange: (v: SeoValue) => void;
  errors: Record<string, string>;
  media: Record<string, MediaDto>;
  onMedia: (m: MediaDto) => void;
  withOgImage?: boolean;
  fallbackTitle: string;
}) {
  const len = value.seoDescription.length;
  return (
    <div className="grid gap-4">
      <Field id="seoTitle" label="SEO başlığı" hint={`Boş bırakılırsa "${fallbackTitle || 'başlık'}" kullanılır. 60 karakter civarı idealdir.`} error={errors.seoTitle}>
        <Input value={value.seoTitle} maxLength={200} onChange={(e) => onChange({ ...value, seoTitle: e.target.value })} />
      </Field>
      <Field id="seoDescription" label="Arama sonucu açıklaması" hint={`${len}/320 — 150–160 karakter idealdir.`} error={errors.seoDescription}>
        <Textarea rows={3} maxLength={320} value={value.seoDescription} onChange={(e) => onChange({ ...value, seoDescription: e.target.value })} />
      </Field>
      {withOgImage ? (
        <div className="grid gap-1.5">
          <Label htmlFor="ogImage">Paylaşım görseli (Open Graph)</Label>
          <MediaPicker
            id="ogImage"
            value={value.ogImageId}
            media={media}
            onChange={(id, dto) => {
              if (dto) onMedia(dto);
              onChange({ ...value, ogImageId: id });
            }}
          />
          <p className="text-xs text-muted">Boş bırakılırsa site ayarlarındaki varsayılan görsel kullanılır.</p>
        </div>
      ) : null}
      <label className="flex gap-3 text-sm">
        <Checkbox checked={value.noindex} onChange={(e) => onChange({ ...value, noindex: e.target.checked })} />
        <span>Arama motorlarında gösterme (noindex, site haritasına eklenmez)</span>
      </label>
    </div>
  );
}
