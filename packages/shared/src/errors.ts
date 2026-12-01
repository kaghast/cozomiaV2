/**
 * Stable machine-readable error codes returned in RFC 9457 problem responses (`code` field).
 * Clients (web, future mobile) switch on these, never on the localized message.
 */
export const ERROR_CODES = {
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL: 'INTERNAL',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  EMAIL_NOT_VERIFIED: 'EMAIL_NOT_VERIFIED',
  EMAIL_TAKEN: 'EMAIL_TAKEN',
  ACCOUNT_SUSPENDED: 'ACCOUNT_SUSPENDED',
  TOKEN_INVALID: 'TOKEN_INVALID',
  SESSION_REVOKED: 'SESSION_REVOKED',
  CSRF_FAILED: 'CSRF_FAILED',
  CART_EMPTY: 'CART_EMPTY',
  CAPACITY_FULL: 'CAPACITY_FULL',
  NOT_PURCHASABLE: 'NOT_PURCHASABLE',
  COUPON_INVALID: 'COUPON_INVALID',
  LEGAL_VERSION_MISMATCH: 'LEGAL_VERSION_MISMATCH',
  ORDER_NOT_PAYABLE: 'ORDER_NOT_PAYABLE',
  PAYMENT_PROVIDER_ERROR: 'PAYMENT_PROVIDER_ERROR',
  REFUND_INVALID: 'REFUND_INVALID',
  WHATSAPP_WINDOW_CLOSED: 'WHATSAPP_WINDOW_CLOSED',
  CONSENT_REQUIRED: 'CONSENT_REQUIRED',
  MFA_REQUIRED: 'MFA_REQUIRED',
  MFA_INVALID: 'MFA_INVALID',
  /** Page import: a page with the same slug exists; resend with overwrite to replace its draft. */
  PAGE_EXISTS: 'PAGE_EXISTS',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  code: ErrorCode | string;
  detail?: string;
  errors?: { path: string; message: string }[];
  requestId?: string;
}

export interface ApiSuccess<T, M = Record<string, unknown>> {
  data: T;
  meta?: M;
}

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}
