import Link from 'next/link';

export function PreviewBar({ editHref }: { editHref: string }) {
  return (
    <div role="status" className="sticky top-0 z-40 bg-warning text-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-2 text-sm">
        <span>
          <strong>Önizleme</strong> — kaydedilmiş taslak gösteriliyor; ziyaretçiler bu sürümü henüz görmüyor.
        </span>
        <Link href={editHref} className="font-medium underline underline-offset-4">
          Düzenlemeye dön
        </Link>
      </div>
    </div>
  );
}
