'use client';

import { parseVideoUrl } from '@cozomia/validation';
import { Play } from 'lucide-react';
import { useState } from 'react';

/**
 * Click-to-load embed: nothing is requested from YouTube/Vimeo (no cookies, no tracking)
 * until the visitor chooses to play. YouTube uses the privacy-enhanced nocookie domain.
 */
export function VideoEmbed({ url, title }: { url: string; title: string }) {
  const [active, setActive] = useState(false);
  const video = parseVideoUrl(url);
  if (!video) return null;
  const src =
    video.provider === 'youtube'
      ? `https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&rel=0`
      : `https://player.vimeo.com/video/${video.id}?autoplay=1&dnt=1`;

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-ink">
      {active ? (
        <iframe
          src={src}
          title={title}
          className="absolute inset-0 size-full"
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : (
        <button
          type="button"
          onClick={() => setActive(true)}
          className="group absolute inset-0 grid place-items-center text-paper"
          aria-label={`Videoyu oynat: ${title}`}
        >
          <span className="grid size-16 place-items-center rounded-full bg-paper/15 ring-1 ring-paper/40 transition group-hover:bg-paper/25">
            <Play className="size-7 translate-x-0.5" aria-hidden="true" />
          </span>
          <span className="absolute bottom-3 left-4 right-4 text-left text-xs text-paper/70">
            Oynattığınızda video {video.provider === 'youtube' ? 'YouTube' : 'Vimeo'} üzerinden yüklenir.
          </span>
        </button>
      )}
    </div>
  );
}
