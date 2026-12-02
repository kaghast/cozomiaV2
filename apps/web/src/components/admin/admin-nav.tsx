'use client';

import { cn } from '@cozomia/ui';
import {
  Activity,
  BarChart3,
  BookOpen,
  Briefcase,
  Building2,
  ClipboardList,
  Cog,
  Contact,
  FileText,
  FlaskConical,
  FolderKanban,
  GraduationCap,
  Image as ImageIcon,
  Inbox,
  LayoutDashboard,
  type LucideIcon,
  Menu,
  Megaphone,
  MessageSquareMore,
  Package,
  Radio,
  Receipt,
  Repeat,
  ScrollText,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
  SquareCheckBig,
  Tags,
  TicketPercent,
  TrendingUp,
  UserCog,
  Users,
  Workflow,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export interface NavItem {
  href: string;
  label: string;
  group: string | null;
  show: boolean;
}

const ICONS: Record<string, LucideIcon> = {
  '/yonetim': LayoutDashboard,
  '/yonetim/sayfalar': FileText,
  '/yonetim/koleksiyonlar/labs_project': FlaskConical,
  '/yonetim/koleksiyonlar': FolderKanban,
  '/yonetim/medya': ImageIcon,
  '/yonetim/menuler': Menu,
  '/yonetim/yonlendirmeler': Repeat,
  '/yonetim/site-ayarlari': Cog,
  '/yonetim/gelen-kutusu': Inbox,
  '/yonetim/gelen-kutusu/ayarlar': SlidersHorizontal,
  '/yonetim/kisiler': Contact,
  '/yonetim/kurumlar': Building2,
  '/yonetim/firsatlar': Briefcase,
  '/yonetim/gorevler': SquareCheckBig,
  '/yonetim/etkinlikler': Activity,
  '/yonetim/formlar': MessageSquareMore,
  '/yonetim/egitim': GraduationCap,
  '/yonetim/egitim/sinav-sablonlari': ClipboardList,
  '/yonetim/programlar': BookOpen,
  '/yonetim/fiyatlandirma': Tags,
  '/yonetim/kuponlar': TicketPercent,
  '/yonetim/siparisler': Package,
  '/yonetim/yarim-kalan-odemeler': ShoppingCart,
  '/yonetim/gelir': TrendingUp,
  '/yonetim/canli': Radio,
  '/yonetim/analitik': BarChart3,
  '/yonetim/reklam-trafigi': Megaphone,
  '/yonetim/kullanicilar': Users,
  '/yonetim/roller': UserCog,
  '/yonetim/kvkk': ShieldCheck,
  '/yonetim/denetim-kayitlari': ScrollText,
  '/yonetim/arka-plan-isleri': Workflow,
};
const FALLBACK: LucideIcon = Receipt;

export function AdminNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const groups = new Map<string | null, NavItem[]>();
  for (const item of items) groups.set(item.group, [...(groups.get(item.group) ?? []), item]);

  return (
    <nav aria-label="Yönetim" className="grid gap-6 px-3 pb-6">
      {[...groups].map(([group, list]) => (
        <div key={group ?? 'root'}>
          {group ? <p className="px-2 pb-2 text-xs font-medium tracking-[0.14em] text-subtle">{group}</p> : null}
          <ul className="grid gap-0.5">
            {list.map((item) => {
              // Exact match wins over a parent prefix (Gelen kutusu vs İletişim ayarları).
              const longer = list.some((o) => o.href !== item.href && o.href.startsWith(item.href) && pathname.startsWith(o.href));
              const active = item.href === '/yonetim' ? pathname === item.href : pathname.startsWith(item.href) && !longer;
              const Icon = ICONS[item.href] ?? FALLBACK;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors',
                      active ? 'bg-sunken font-medium text-ink' : 'text-muted hover:bg-sunken hover:text-ink',
                    )}
                  >
                    <Icon className={cn('size-4 flex-none', active ? 'text-accent' : 'text-subtle')} strokeWidth={1.8} aria-hidden />
                    <span className="truncate">{item.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
