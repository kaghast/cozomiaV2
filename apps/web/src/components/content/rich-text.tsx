import { type RichNode } from '@cozomia/validation';
import Link from 'next/link';
import { type ReactNode } from 'react';

/**
 * Renders TipTap JSON through an allow-list. Unknown node types render their children only;
 * attributes other than heading level and link href are ignored, so stored content can't
 * inject markup, styles or scripts.
 */
export function RichText({ doc, className }: { doc: unknown; className?: string }) {
  const content = (doc as { content?: RichNode[] } | null)?.content ?? [];
  return <div className={className ?? 'cz-prose'}>{content.map((n, i) => renderNode(n, i))}</div>;
}

function safeHref(href: unknown): string | null {
  if (typeof href !== 'string') return null;
  return /^(https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i.test(href) ? href : null;
}

function renderText(node: RichNode, key: number): ReactNode {
  let out: ReactNode = node.text ?? '';
  for (const mark of node.marks ?? []) {
    switch (mark.type) {
      case 'bold':
        out = <strong>{out}</strong>;
        break;
      case 'italic':
        out = <em>{out}</em>;
        break;
      case 'underline':
        out = <u>{out}</u>;
        break;
      case 'strike':
        out = <s>{out}</s>;
        break;
      case 'code':
        out = <code>{out}</code>;
        break;
      case 'link': {
        const href = safeHref(mark.attrs?.href);
        if (!href) break;
        const external = /^https?:\/\//.test(href);
        out = external ? (
          <a href={href} rel="noopener noreferrer" target="_blank">
            {out}
          </a>
        ) : (
          <Link href={href}>{out}</Link>
        );
        break;
      }
    }
  }
  return <span key={key}>{out}</span>;
}

function renderNode(node: RichNode, key: number): ReactNode {
  const children = node.content?.map((c, i) => renderNode(c, i));
  switch (node.type) {
    case 'text':
      return renderText(node, key);
    case 'paragraph':
      return <p key={key}>{children}</p>;
    case 'heading': {
      const level = Number(node.attrs?.level);
      // Page titles are h1; content headings start at h2.
      return level >= 4 ? <h4 key={key}>{children}</h4> : level === 3 ? <h3 key={key}>{children}</h3> : <h2 key={key}>{children}</h2>;
    }
    case 'bulletList':
      return <ul key={key}>{children}</ul>;
    case 'orderedList':
      return <ol key={key}>{children}</ol>;
    case 'listItem':
      return <li key={key}>{children}</li>;
    case 'blockquote':
      return <blockquote key={key}>{children}</blockquote>;
    case 'hardBreak':
      return <br key={key} />;
    case 'horizontalRule':
      return <hr key={key} />;
    default:
      return <span key={key}>{children}</span>;
  }
}
