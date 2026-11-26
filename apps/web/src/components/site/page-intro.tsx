import { type ReactNode } from 'react';
import { Accent } from '@/components/site/accent';

/** Plain page header in the site style (pages without a HERO block, listings). */
export function PageIntro({ eyebrow, title, lead, children }: { eyebrow?: string | null; title: string; lead?: string | null; children?: ReactNode }) {
  return (
    <header className="cz-hero">
      <div className="cz-container">
        {eyebrow ? (
          <div className="cz-hero-eyebrow">
            <span className="cz-dot-red" />
            <span className="cz-label">{eyebrow}</span>
          </div>
        ) : null}
        <h1 className="cz-h1 max-w-[16em]">
          <Accent text={title} />
        </h1>
        {lead ? <p className="cz-lead">{lead}</p> : null}
        {children}
      </div>
    </header>
  );
}
