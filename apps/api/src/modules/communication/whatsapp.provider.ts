import { randomUUID } from 'node:crypto';
import { type Logger } from 'pino';
import { type AppConfig } from '../../config/env.js';

export const WHATSAPP_PROVIDER = Symbol('WHATSAPP_PROVIDER');

export interface WhatsappTemplateDef {
  externalId: string | null;
  name: string;
  language: string;
  category: string;
  status: string;
  components: unknown[];
}

/** A send that failed. `retryable` = network/5xx/rate limit; everything else is final. */
export class WhatsappSendError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly code?: number,
  ) {
    super(message);
  }
}

export interface WhatsappProvider {
  readonly kind: 'cloud' | 'fake' | 'disabled';
  sendText(to: string, body: string): Promise<{ externalId: string }>;
  sendTemplate(to: string, name: string, language: string, params: string[]): Promise<{ externalId: string }>;
  listTemplates(): Promise<WhatsappTemplateDef[]>;
}

export interface SentRecord {
  to: string;
  type: 'text' | 'template';
  body?: string;
  template?: { name: string; language: string; params: string[] };
  externalId: string;
}

/**
 * Local adapter (dev/test, refused in production): records sends instead of calling Meta and
 * returns two sample approved templates. Webhooks still go through the real signature check.
 * `failNext` lets tests simulate a provider rejection.
 */
export class FakeWhatsappProvider implements WhatsappProvider {
  readonly kind = 'fake' as const;
  readonly sent: SentRecord[] = [];
  failNext: WhatsappSendError | null = null;

  constructor(private readonly logger: Logger) {}

  async sendText(to: string, body: string) {
    return this.record({ to, type: 'text', body });
  }

  async sendTemplate(to: string, name: string, language: string, params: string[]) {
    return this.record({ to, type: 'template', template: { name, language, params } });
  }

  async listTemplates(): Promise<WhatsappTemplateDef[]> {
    return [
      {
        externalId: 'fake-tpl-1',
        name: 'gorusme_hatirlatma',
        language: 'tr',
        category: 'UTILITY',
        status: 'APPROVED',
        components: [{ type: 'BODY', text: 'Merhaba {{1}}, {{2}} için size ulaşmak istedik. Bu mesaja yanıt vererek görüşmeye devam edebilirsiniz.' }],
      },
      {
        externalId: 'fake-tpl-2',
        name: 'yeni_program_duyurusu',
        language: 'tr',
        category: 'MARKETING',
        status: 'APPROVED',
        components: [{ type: 'BODY', text: 'Merhaba {{1}}, {{2}} programımızın kayıtları açıldı. Ayrıntılar için yanıt verebilirsiniz.' }, { type: 'FOOTER', text: 'Almak istemiyorsanız DUR yazın.' }],
      },
      { externalId: 'fake-tpl-3', name: 'taslak_sablon', language: 'tr', category: 'UTILITY', status: 'PENDING', components: [{ type: 'BODY', text: 'Onay bekliyor.' }] },
    ];
  }

  private async record(r: Omit<SentRecord, 'externalId'>) {
    if (this.failNext) {
      const err = this.failNext;
      this.failNext = null;
      throw err;
    }
    const externalId = `wamid.fake.${randomUUID()}`;
    this.sent.push({ ...r, externalId });
    this.logger.info({ to: r.to.replace(/\d{4}$/, '****'), type: r.type }, 'WhatsApp (fake) message sent');
    return { externalId };
  }
}

export class DisabledWhatsappProvider implements WhatsappProvider {
  readonly kind = 'disabled' as const;
  private fail(): never {
    throw new WhatsappSendError('WhatsApp entegrasyonu kapalı.', false);
  }
  async sendText(): Promise<{ externalId: string }> {
    this.fail();
  }
  async sendTemplate(): Promise<{ externalId: string }> {
    this.fail();
  }
  async listTemplates(): Promise<WhatsappTemplateDef[]> {
    this.fail();
  }
}

/** Meta WhatsApp Cloud API (Graph). Token = System User permanent token with whatsapp_business_messaging. */
export class CloudWhatsappProvider implements WhatsappProvider {
  readonly kind = 'cloud' as const;

  constructor(private readonly config: AppConfig) {}

  async sendText(to: string, body: string) {
    return this.send({ to, type: 'text', text: { preview_url: false, body } });
  }

  async sendTemplate(to: string, name: string, language: string, params: string[]) {
    const components = params.length ? [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text })) }] : [];
    return this.send({ to, type: 'template', template: { name, language: { code: language }, components } });
  }

  async listTemplates(): Promise<WhatsappTemplateDef[]> {
    const out: WhatsappTemplateDef[] = [];
    let url: string | null = `${this.config.WHATSAPP_GRAPH_URL}/${this.config.WHATSAPP_WABA_ID}/message_templates?fields=id,name,language,status,category,components&limit=100`;
    for (let page = 0; url && page < 20; page++) {
      const res = await this.fetch(url, { method: 'GET' });
      const json = (await res.json()) as { data?: { id: string; name: string; language: string; status: string; category: string; components?: unknown[] }[]; paging?: { next?: string } };
      for (const t of json.data ?? []) out.push({ externalId: t.id, name: t.name, language: t.language, category: t.category, status: t.status, components: t.components ?? [] });
      url = json.paging?.next ?? null;
    }
    return out;
  }

  private async send(payload: Record<string, unknown>) {
    const res = await this.fetch(`${this.config.WHATSAPP_GRAPH_URL}/${this.config.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: 'POST',
      body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', ...payload }),
    });
    const json = (await res.json()) as { messages?: { id: string }[] };
    const id = json.messages?.[0]?.id;
    if (!id) throw new WhatsappSendError('WhatsApp yanıtında mesaj kimliği yok.', true);
    return { externalId: id };
  }

  private async fetch(url: string, init: RequestInit): Promise<Response> {
    let res: Response;
    try {
      res = await fetch(url, {
        ...init,
        headers: { authorization: `Bearer ${this.config.WHATSAPP_ACCESS_TOKEN}`, 'content-type': 'application/json' },
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      throw new WhatsappSendError(`WhatsApp'a ulaşılamadı: ${(err as Error).message}`, true);
    }
    if (res.ok) return res;
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: number; error_data?: { details?: string } } };
    const code = body.error?.code;
    const message = body.error?.error_data?.details ?? body.error?.message ?? `HTTP ${res.status}`;
    // 429 / 5xx / throttling codes (4, 80007, 130429, 131048, 131056) are worth retrying.
    const retryable = res.status >= 500 || res.status === 429 || [4, 80007, 130429, 131048, 131056].includes(code ?? 0);
    throw new WhatsappSendError(message.slice(0, 480), retryable, code);
  }
}

export function createWhatsappProvider(config: AppConfig, logger: Logger): WhatsappProvider {
  if (config.WHATSAPP_PROVIDER === 'cloud') return new CloudWhatsappProvider(config);
  if (config.WHATSAPP_PROVIDER === 'fake') return new FakeWhatsappProvider(logger);
  return new DisabledWhatsappProvider();
}

/** Job: deliver one QUEUED outbound WhatsApp message. */
export const WHATSAPP_SEND_JOB = 'whatsapp.send';
