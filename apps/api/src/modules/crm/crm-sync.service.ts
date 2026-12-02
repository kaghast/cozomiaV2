import { REQUEST_FORM_KEY } from '@cozomia/validation';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { type Logger } from 'pino';
import { LOGGER } from '../../common/logging/logger.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { OutboxService } from '../system/index.js';
import { ActivityService } from './activity.service.js';
import { ContactsService } from './contacts.service.js';
import { LeadsService } from './leads.service.js';
import { WelcomeService } from './welcome.service.js';

type Payload = Record<string, unknown>;

/**
 * Keeps the CRM in step with the rest of the platform through outbox events (at-least-once,
 * idempotent via the event id). Registered in both the api process (inline mode) and the worker.
 */
@Injectable()
export class CrmSyncService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly contacts: ContactsService,
    private readonly leads: LeadsService,
    private readonly activity: ActivityService,
    private readonly welcome: WelcomeService,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  onModuleInit() {
    this.outbox.subscribe('identity.user.registered', (e) => this.onRegistered(e.id, e.payload));
    this.outbox.subscribe('identity.user.email_verified', (e) => this.userActivity(e.id, e.payload, 'EMAIL_VERIFIED', e.createdAt));
    this.outbox.subscribe('identity.user.logged_in', (e) => this.userActivity(e.id, e.payload, 'LOGIN', e.createdAt));
    this.outbox.subscribe('identity.user.logged_out', (e) => this.userActivity(e.id, e.payload, 'LOGOUT', e.createdAt));
    this.outbox.subscribe('identity.user.password_reset', (e) => this.userActivity(e.id, e.payload, 'PASSWORD_RESET', e.createdAt));
    this.outbox.subscribe('cms.form.submitted', (e) => this.onFormSubmitted(e.id, e.payload, e.createdAt));
  }

  /** New account → CRM contact (merged with an existing lead of the same e-mail). */
  private async onRegistered(eventId: string, p: Payload) {
    const user = await this.prisma.user.findUnique({ where: { id: String(p.userId) }, include: { profile: true } });
    if (!user) return;
    await this.prisma.$transaction(async (tx) => {
      const { id } = await this.contacts.findOrCreateByEmail(
        { email: user.email, firstName: user.profile?.firstName ?? user.email, lastName: user.profile?.lastName ?? '', phone: user.profile?.phone ?? null, userId: user.id, leadSource: 'registration' },
        tx,
      );
      await this.activity.record({ contactId: id, type: 'ACCOUNT_REGISTERED', channel: 'PORTAL', subjectType: 'user', subjectId: user.id, sourceEventId: eventId, occurredAt: user.createdAt }, tx);
    });
  }

  private async userActivity(eventId: string, p: Payload, type: string, at: Date) {
    const contact = await this.prisma.contact.findFirst({ where: { userId: String(p.userId), deletedAt: null } });
    if (!contact) return; // e.g. staff accounts created before the CRM existed
    await this.activity.record({
      contactId: contact.id,
      type,
      channel: 'PORTAL',
      subjectType: 'user',
      subjectId: String(p.userId),
      metadata: p.client ? { client: p.client } : undefined,
      sourceEventId: eventId,
      occurredAt: at,
    });
  }

  /**
   * Public form → contact (created or matched by e-mail) + lead in the default pipeline of the
   * right kind + timeline entry + marketing-consent evidence tied to the contact.
   */
  private async onFormSubmitted(eventId: string, p: Payload, at: Date) {
    const submission = await this.prisma.formSubmission.findUnique({ where: { id: String(p.submissionId) }, include: { form: true } });
    if (!submission || submission.status === 'SPAM') return;
    const already = await this.prisma.crmActivity.count({ where: { sourceEventId: eventId } });
    if (already) return;

    const corporate = submission.form.key === 'corporate-training' || Boolean(submission.company);
    const [firstName, ...rest] = submission.name.trim().split(/\s+/);
    const contactId = await this.prisma.$transaction(async (tx) => {
      const { id: contactId } = await this.contacts.findOrCreateByEmail(
        { email: submission.email, firstName: firstName ?? submission.name, lastName: rest.join(' '), phone: submission.phone, leadSource: `form:${submission.form.key}`, type: corporate ? 'CORPORATE' : 'INDIVIDUAL' },
        tx,
      );
      let companyId: string | null = null;
      if (submission.company) {
        const existing = await tx.company.findFirst({ where: { name: { equals: submission.company, mode: 'insensitive' }, deletedAt: null } });
        companyId = existing?.id ?? (await tx.company.create({ data: { name: submission.company } })).id;
        await tx.contact.updateMany({ where: { id: contactId, companyId: null }, data: { companyId } });
      }
      // A customer request (Taleplerim, ADR-057) is support, not a sales opportunity: no lead.
      const request = submission.form.key === REQUEST_FORM_KEY;
      let lead: { id: string } | null = null;
      if (!request) {
        const entry = await this.leads.defaultEntry(corporate ? 'CORPORATE' : 'INDIVIDUAL', tx);
        lead = await tx.lead.create({
          data: { title: submission.subject || submission.form.title, contactId, companyId, pipelineId: entry.pipelineId, stageId: entry.stageId, source: `form:${submission.form.key}` },
        });
        await tx.leadStageHistory.create({ data: { leadId: lead.id, toStageId: entry.stageId } });
      }
      await this.activity.record(
        {
          contactId,
          type: 'FORM_SUBMITTED',
          channel: 'WEB',
          subjectType: 'form_submission',
          subjectId: submission.id,
          pageUrl: submission.pagePath ?? undefined,
          metadata: { form: submission.form.title, ...(lead ? { leadId: lead.id } : {}), ...(submission.subject ? { subject: submission.subject } : {}) },
          sourceEventId: eventId,
          occurredAt: at,
        },
        tx,
      );
      // Evidence of the e-mail marketing choice made on the form (closes debt D12); a request asks none.
      if (!request)
        await tx.consentRecord.create({
        data: { contactId, purpose: 'COMMUNICATION_EMAIL', granted: submission.marketingConsent, policyVersion: submission.policyVersion, source: 'FORM', evidence: { formSubmissionId: submission.id } },
      });
      return contactId;
    });
    // ADR-056: anyone who leaves an e-mail on a form gets a welcome (once per contact).
    await this.welcome.send(contactId, { kind: 'form', title: submission.form.title });
    this.logger.info({ submissionId: submission.id }, 'Form submission synced to CRM');
  }
}
