import { Fragment } from 'react';

/**
 * Heading micro-markup from CMS text fields: `*word*` → brand-red accent, `|` → line break.
 * Plain text only (no HTML), so editors cannot inject markup.
 */
export function Accent({ text }: { text: string }) {
  const lines = text.split('|');
  return (
    <>
      {lines.map((line, li) => (
        <Fragment key={li}>
          {li ? <br /> : null}
          {line.split(/(\*[^*]+\*)/g).map((part, i) =>
            part.startsWith('*') && part.endsWith('*') && part.length > 2 ? (
              <span key={i} className="cz-accent">
                {part.slice(1, -1)}
              </span>
            ) : (
              <Fragment key={i}>{part}</Fragment>
            ),
          )}
        </Fragment>
      ))}
    </>
  );
}

/** The same text without markup (metadata, aria labels). */
export const plainText = (text: string) => text.replace(/\*([^*]+)\*/g, '$1').replace(/\s*\|\s*/g, ' ');
