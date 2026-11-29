/** CMS response shapes shared by server components and client (admin) components. */
import { type SiteSettings } from '@cozomia/validation';

export interface MediaDto {
  id: string;
  kind: 'IMAGE' | 'DOCUMENT';
  url: string;
  width: number | null;
  height: number | null;
  alt: string | null;
  caption: string | null;
  mime: string;
  size: number;
  originalName: string;
  focalX?: number;
  focalY?: number;
  folderId?: string | null;
  variants: Record<string, { url: string; width: number; height: number }>;
}

export interface BlockDto {
  type: string;
  data: Record<string, unknown>;
  isVisible?: boolean;
}

export interface PublicPage {
  title: string;
  slug: string;
  template: 'DEFAULT' | 'LANDING' | 'LEGAL';
  seoTitle: string | null;
  seoDescription: string | null;
  ogImageId: string | null;
  noindex: boolean;
  blocks: BlockDto[];
  isHome: boolean;
  path: string;
  publishedAt: string | null;
  updatedAt: string;
  media: Record<string, MediaDto>;
  /** Set when the page is a published programme's landing page (served at /egitimler/{slug}). */
  programSlug?: string | null;
}

export interface PostSummary {
  title: string;
  slug: string;
  path: string;
  excerpt: string;
  readingMinutes: number;
  isFeatured: boolean;
  author: { name: string } | null;
  categories: { id: string; name: string; slug: string }[];
  cover: MediaDto | null;
  publishedAt: string;
}

export interface PublicPost extends Omit<PostSummary, 'cover'> {
  body: unknown;
  coverMediaId: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  noindex: boolean;
  tags: { id: string; name: string; slug: string }[];
  updatedAt: string;
  media: Record<string, MediaDto>;
}

export interface NavLink {
  label: string;
  /** '' for a mega-menu item without its own overview page. */
  href: string;
  external: boolean;
  openInNewTab: boolean;
  /** Mega-menu links only. */
  description?: string | null;
  style?: 'DEFAULT' | 'MUTED';
  /** Top-level HEADER items with columns open a mega menu (ADR-038). */
  columns?: NavColumn[];
}

export interface NavColumn {
  label: string;
  href: string | null;
  /** LINKS | NEXT_PROGRAM (soonest upcoming programme, filled by the site) | CTA (buttons). */
  style?: 'LINKS' | 'NEXT_PROGRAM' | 'CTA';
  items: NavLink[];
}

/** The soonest upcoming published cohort, shown in NEXT_PROGRAM mega-menu columns. */
export interface NextProgram {
  title: string;
  slug: string;
  summary: string | null;
  kindLabel: string;
  deliveryLabel: string;
  startsAt: string;
  cohortName: string;
  seatsLeft: number | null;
  priceMinor: number | null;
}

export interface SiteData {
  settings: SiteSettings & { defaultOgImage: MediaDto | null };
  navigation: { HEADER: NavLink[]; HEADER_CTA: NavLink[]; EDUCATION: NavLink[]; FOOTER: NavLink[] };
}

