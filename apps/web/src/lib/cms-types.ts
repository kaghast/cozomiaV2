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
  href: string;
  external: boolean;
  openInNewTab: boolean;
}

export interface SiteData {
  settings: SiteSettings & { defaultOgImage: MediaDto | null };
  navigation: { HEADER: NavLink[]; HEADER_CTA: NavLink[]; EDUCATION: NavLink[]; FOOTER: NavLink[] };
}

