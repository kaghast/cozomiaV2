import { afterEach, describe, expect, it } from 'vitest';
import { clientIp, isTrustedServerRequest } from './throttler.guard.js';

const req = (headers: Record<string, string>, ip = '10.0.0.5') => ({ headers, ip }) as never;
const SECRET = 'x'.repeat(40);

describe('clientIp', () => {
  afterEach(() => {
    delete process.env.INTERNAL_API_TOKEN;
  });

  it('ignores x-forwarded-for from untrusted callers', () => {
    process.env.INTERNAL_API_TOKEN = SECRET;
    expect(clientIp(req({ 'x-forwarded-for': '1.2.3.4' }))).toBe('10.0.0.5');
    expect(clientIp(req({ 'x-forwarded-for': '1.2.3.4', 'x-internal-token': 'wrong' }))).toBe('10.0.0.5');
  });

  it('uses the forwarded visitor IP for the trusted web server', () => {
    process.env.INTERNAL_API_TOKEN = SECRET;
    expect(clientIp(req({ 'x-forwarded-for': '1.2.3.4, 10.0.0.1', 'x-internal-token': SECRET }))).toBe('1.2.3.4');
  });

  it('never trusts forwarding when no secret is configured', () => {
    expect(clientIp(req({ 'x-forwarded-for': '1.2.3.4', 'x-internal-token': '' }))).toBe('10.0.0.5');
  });

  it('recognizes trusted server requests only with the right token', () => {
    process.env.INTERNAL_API_TOKEN = SECRET;
    expect(isTrustedServerRequest(req({ 'x-internal-token': SECRET }))).toBe(true);
    expect(isTrustedServerRequest(req({ 'x-internal-token': 'nope' }))).toBe(false);
    expect(isTrustedServerRequest(req({}))).toBe(false);
  });
});
