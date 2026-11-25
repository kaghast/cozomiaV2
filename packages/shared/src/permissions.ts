/**
 * Permission catalog — single source of truth for RBAC.
 * Seeded into the `permissions` table; the API checks these keys on every privileged route.
 * Keys are `<module>.<action>`.
 */
export const PERMISSIONS = {
  // Content
  'content.read': 'İçerikleri görüntüleme',
  'content.create': 'İçerik oluşturma',
  'content.update': 'İçerik düzenleme',
  'content.publish': 'İçerik yayınlama',
  'content.delete': 'İçerik silme',
  'media.manage': 'Medya kütüphanesini yönetme',
  'seo.manage': 'SEO ve yönlendirmeleri yönetme',
  // Catalog / business
  'catalog.read': 'Program ve ürünleri görüntüleme',
  'catalog.manage': 'Program ve ürünleri yönetme',
  // Learning
  'lms.manage': 'Eğitim içeriklerini yönetme',
  'lms.teach': 'Atanan programlarda eğitmenlik',
  'enrollments.manage': 'Kayıtları yönetme',
  'assessments.manage': 'Değerlendirmeleri yönetme',
  'assessments.grade': 'Değerlendirme puanlama',
  // CRM
  'crm.read': 'CRM kayıtlarını görüntüleme',
  'crm.create': 'CRM kaydı oluşturma',
  'crm.update': 'CRM kaydı düzenleme',
  'crm.delete': 'CRM kaydı silme',
  'crm.export': 'CRM verisi dışa aktarma',
  'leads.manage': 'Fırsatları yönetme',
  // Commerce
  'orders.read': 'Siparişleri görüntüleme',
  'payments.read': 'Ödemeleri görüntüleme',
  'payments.refund': 'İade yapma',
  // Analytics
  'analytics.read': 'Analitikleri görüntüleme',
  // Communication
  'chat.handle': 'Canlı destek görüşmelerini yanıtlama',
  'chat.manage': 'Canlı destek ayarlarını yönetme',
  'whatsapp.handle': 'WhatsApp görüşmelerini yanıtlama',
  'whatsapp.manage': 'WhatsApp ayarlarını yönetme',
  'notifications.manage': 'Bildirim şablonlarını yönetme',
  // System
  'users.read': 'Kullanıcıları görüntüleme',
  'users.manage': 'Kullanıcıları yönetme',
  'roles.manage': 'Rolleri ve yetkileri yönetme',
  'settings.manage': 'Sistem ayarlarını yönetme',
  'integrations.manage': 'Entegrasyonları yönetme',
  'audit.read': 'Denetim kayıtlarını görüntüleme',
  'jobs.manage': 'Arka plan işlerini yönetme',
  'privacy.manage': 'KVKK taleplerini yönetme',
} as const;

export type PermissionKey = keyof typeof PERMISSIONS;

export const PERMISSION_KEYS = Object.keys(PERMISSIONS) as PermissionKey[];

export function permissionModule(key: PermissionKey): string {
  return key.split('.')[0]!;
}

export const SYSTEM_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'CRM_MANAGER',
  'CONTENT_MANAGER',
  'INSTRUCTOR',
  'SUPPORT_AGENT',
  'STUDENT',
] as const;

export type SystemRole = (typeof SYSTEM_ROLES)[number];

const all = PERMISSION_KEYS;
const pick = (prefixes: string[]): PermissionKey[] =>
  all.filter((k) => prefixes.some((p) => (p.endsWith('.') ? k.startsWith(p) : k === p)));

/**
 * Default permissions per system role. SUPER_ADMIN implicitly has every permission
 * (checked in the guard) but is also granted all keys for transparency in the UI.
 */
export const DEFAULT_ROLE_PERMISSIONS: Record<SystemRole, PermissionKey[]> = {
  SUPER_ADMIN: all,
  ADMIN: all.filter((k) => k !== 'roles.manage'),
  CRM_MANAGER: pick([
    'crm.',
    'leads.',
    'orders.read',
    'payments.read',
    'analytics.read',
    'chat.',
    'whatsapp.',
    'catalog.read',
    'users.read',
    'privacy.manage',
  ]),
  CONTENT_MANAGER: pick(['content.', 'media.', 'seo.', 'catalog.read']),
  INSTRUCTOR: pick(['lms.teach', 'assessments.grade', 'catalog.read']),
  SUPPORT_AGENT: pick(['crm.read', 'crm.update', 'chat.handle', 'whatsapp.handle', 'orders.read']),
  STUDENT: [],
};

export const ROLE_LABELS: Record<SystemRole, string> = {
  SUPER_ADMIN: 'Süper Yönetici',
  ADMIN: 'Yönetici',
  CRM_MANAGER: 'CRM Yöneticisi',
  CONTENT_MANAGER: 'İçerik Yöneticisi',
  INSTRUCTOR: 'Eğitmen',
  SUPPORT_AGENT: 'Destek Temsilcisi',
  STUDENT: 'Öğrenci',
};

/** Roles that may access the admin panel at all. */
export const STAFF_ROLES: SystemRole[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'CRM_MANAGER',
  'CONTENT_MANAGER',
  'INSTRUCTOR',
  'SUPPORT_AGENT',
];
