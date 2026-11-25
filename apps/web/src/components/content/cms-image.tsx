import { cn } from '@cozomia/ui';
import { type MediaDto } from '@/lib/cms';

/**
 * Responsive image from the media library's WebP renditions (sm/md/lg) with intrinsic
 * dimensions to avoid layout shift. The original is the fallback `src`.
 */
export function CmsImage({
  media,
  sizes = '100vw',
  className,
  priority = false,
  alt,
}: {
  media: MediaDto | undefined | null;
  sizes?: string;
  className?: string;
  priority?: boolean;
  alt?: string;
}) {
  if (!media || media.kind !== 'IMAGE') return null;
  const variants = Object.values(media.variants).sort((a, b) => a.width - b.width);
  const srcSet = variants.map((v) => `${v.url} ${v.width}w`).join(', ');
  const fallback = variants.at(-1)?.url ?? media.url;
  return (
    <img
      src={fallback}
      srcSet={srcSet || undefined}
      sizes={srcSet ? sizes : undefined}
      width={media.width ?? undefined}
      height={media.height ?? undefined}
      alt={alt ?? media.alt ?? ''}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : undefined}
      decoding="async"
      className={cn('h-auto w-full', className)}
    />
  );
}
