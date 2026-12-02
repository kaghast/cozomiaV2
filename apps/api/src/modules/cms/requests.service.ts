import { Prisma } from '@cozomia/database';
import { REQUEST_FORM_KEY } from '@cozomia/validation';
import { Inject, Injectable } from '@nestjs/common';
import { AppException } from '../../common/http/app-exception.js';
import { escapeMailHtml as esc, mailShell } from '../../common/mail/layout.js';
import { MailJobs, type MailMessage } from '../../common/mail/mail.service.js';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service.js';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { type AuthUser } from '../identity/index.js';
import { AuditService, OutboxService } from '../system/index.js';

const FORM_DEFAULTS = {
  title: 'Müşteri talebi',
  successMessage:
    'Talebiniz alındı. Yanıtımızı Hesabım → Taleplerim sayfasından takip edebilirsiniz.',
};

const threadInclude = {
  replies: {
    orderBy: { createdAt: 'asc' },
    include: { author: { select: { profile: { select: { firstName: true, lastName: true } } } } },
  },
} satisfies Prisma.FormSubmissionInclude;

type Thread = Prisma.FormSubmissionGetPayload<{ include: typeof threadInclude }>;

/**
 * Customer requests (Hesabım → Taleplerim, ADR-057). A request is a form submission of the
 * `support-request` form, so it lands in Yönetim → Formlar and the CRM like every other form,
 * plus a status (Cevap bekliyor → Cevaplandı → Çözüldü), a message thread and the customer's rating.
 */
@Injectable()
export class RequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailJobs,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private origin() {
    return this.config.WEB_ORIGIN.replace(/\/$/, '');
  }

  /** The request form type (also created by the migration and the seed). */
  private form(tx: Tx = this.prisma) {
    return tx.formDefinition.upsert({
      where: { key: REQUEST_FORM_KEY },
      update: {},
      create: { key: REQUEST_FORM_KEY, ...FORM_DEFAULTS },
    });
  }

  /* ───────────── customer ───────────── */

  async create(actor: AuthUser, input: { subject: string; message: string }) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: actor.id },
      include: { profile: true },
    });
    const policy = await this.prisma.setting.findUnique({
      where: { key: 'privacy.policyVersion' },
    });
    const name =
      `${user.profile?.firstName ?? ''} ${user.profile?.lastName ?? ''}`.trim() || user.email;
    const row = await this.prisma.$transaction(async (tx) => {
      const form = await this.form(tx);
      const r = await tx.formSubmission.create({
        data: {
          formId: form.id,
          userId: user.id,
          requestStatus: 'AWAITING_REPLY',
          name: name.slice(0, 160),
          email: user.email,
          phone: user.profile?.phone ?? null,
          subject: input.subject,
          message: input.message,
          pagePath: '/hesabim/taleplerim',
          policyVersion: typeof policy?.value === 'string' ? policy.value : 'unversioned',
        },
        include: { form: true },
      });
      // Same path as every site form: CRM contact, lead and timeline entry (CrmSyncService).
      await this.outbox.add(tx, {
        aggregateType: 'form_submission',
        aggregateId: r.id,
        type: 'cms.form.submitted',
        payload: { submissionId: r.id },
      });
      return r;
    });
    await this.outbox.kick();
    await this.notifyStaff(
      row.form.notifyEmail,
      `Yeni talep: ${input.subject}`,
      `${name} yeni bir talep oluşturdu.`,
      input.message,
      row.id,
    );
    return this.mine(actor.id, row.id);
  }

  async listMine(userId: string) {
    const rows = await this.prisma.formSubmission.findMany({
      where: { userId, form: { key: REQUEST_FORM_KEY } },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        subject: true,
        requestStatus: true,
        createdAt: true,
        updatedAt: true,
        rating: true,
        _count: { select: { replies: true } },
      },
    });
    return rows.map(({ _count, ...r }) => ({ ...r, replies: _count.replies }));
  }

  async mine(userId: string, id: string) {
    const row = await this.prisma.formSubmission.findFirst({
      where: { id, userId, form: { key: REQUEST_FORM_KEY } },
      include: threadInclude,
    });
    if (!row) throw AppException.notFound('Talep bulunamadı.');
    return this.view(row, false);
  }

  async replyMine(userId: string, id: string, body: string) {
    const row = await this.prisma.formSubmission.findFirst({
      where: { id, userId, form: { key: REQUEST_FORM_KEY } },
      include: { form: true },
    });
    if (!row) throw AppException.notFound('Talep bulunamadı.');
    if (row.requestStatus === 'RESOLVED')
      throw AppException.conflict(
        'Bu talep çözüldü olarak kapatıldı. Yeni bir talep oluşturabilirsiniz.',
      );
    await this.prisma.$transaction([
      this.prisma.formSubmissionReply.create({
        data: { submissionId: id, authorId: userId, fromStaff: false, body },
      }),
      this.prisma.formSubmission.update({
        where: { id },
        data: {
          requestStatus: 'AWAITING_REPLY',
          ...(row.status === 'DONE' ? { status: 'IN_PROGRESS' } : {}),
        },
      }),
    ]);
    await this.notifyStaff(
      row.form.notifyEmail,
      `Talebe yeni mesaj: ${row.subject ?? row.form.title}`,
      `${row.name} talebine yeni bir mesaj yazdı.`,
      body,
      id,
    );
    return this.mine(userId, id);
  }

  /** The customer marks the answered request resolved and rates the answer. */
  async resolveMine(userId: string, id: string, input: { rating: number; comment?: string }) {
    const row = await this.prisma.formSubmission.findFirst({
      where: { id, userId, form: { key: REQUEST_FORM_KEY } },
    });
    if (!row) throw AppException.notFound('Talep bulunamadı.');
    if (row.requestStatus === 'RESOLVED') throw AppException.conflict('Bu talep zaten çözüldü.');
    if (row.requestStatus !== 'ANSWERED')
      throw AppException.conflict(
        'Talebiniz henüz yanıtlanmadı; yanıt geldikten sonra çözüldü olarak işaretleyebilirsiniz.',
      );
    await this.prisma.formSubmission.update({
      where: { id },
      data: {
        requestStatus: 'RESOLVED',
        resolvedAt: new Date(),
        rating: input.rating,
        ratingComment: input.comment ?? null,
        status: 'DONE',
      },
    });
    await this.audit.record({
      actorUserId: userId,
      action: 'request.resolve',
      entityType: 'form_submission',
      entityId: id,
      after: { rating: input.rating },
    });
    return this.mine(userId, id);
  }

  /* ───────────── staff ───────────── */

  /** Staff answer: added to the thread, status Cevaplandı, the customer is e-mailed. */
  async staffReply(id: string, body: string, actor: AuthUser) {
    const row = await this.staffRow(id);
    if (row.requestStatus === 'RESOLVED')
      throw AppException.conflict('Çözülen talebe yanıt yazılamaz.');
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.formSubmissionReply.create({
        data: { submissionId: id, authorId: actor.id, fromStaff: true, body },
      }),
      this.prisma.formSubmission.update({
        where: { id },
        data: {
          requestStatus: 'ANSWERED',
          answeredAt: now,
          handledById: actor.id,
          ...(row.status === 'NEW' ? { status: 'IN_PROGRESS' } : {}),
        },
      }),
    ]);
    await this.audit.record({
      actorUserId: actor.id,
      action: 'request.reply',
      entityType: 'form_submission',
      entityId: id,
    });
    const first = row.name.split(/\s+/)[0] ?? '';
    await this.mail.queue(
      requestAnsweredMail(
        row.email,
        first,
        row.subject ?? row.form.title,
        body,
        `${this.origin()}/hesabim/taleplerim/${id}`,
      ),
    );
  }

  /** Staff marks the request answered (e.g. answered by phone) or back to awaiting a reply. */
  async staffSetStatus(id: string, status: 'AWAITING_REPLY' | 'ANSWERED', actor: AuthUser) {
    const row = await this.staffRow(id);
    if (row.requestStatus === 'RESOLVED')
      throw AppException.conflict('Çözülen talebin durumu değiştirilemez.');
    await this.prisma.formSubmission.update({
      where: { id },
      data: {
        requestStatus: status,
        handledById: actor.id,
        ...(status === 'ANSWERED' ? { answeredAt: new Date() } : {}),
      },
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'request.status',
      entityType: 'form_submission',
      entityId: id,
      before: { status: row.requestStatus },
      after: { status },
    });
  }

  /** Thread for the admin detail page (null for ordinary form submissions). */
  async staffThread(id: string) {
    const row = await this.prisma.formSubmission.findUnique({
      where: { id },
      include: threadInclude,
    });
    return row?.requestStatus ? this.view(row, true) : null;
  }

  private async staffRow(id: string) {
    const row = await this.prisma.formSubmission.findUnique({
      where: { id },
      include: { form: true },
    });
    if (!row?.requestStatus) throw AppException.notFound('Talep bulunamadı.');
    return row;
  }

  private view(row: Thread, staff: boolean) {
    const person = (a: Thread['replies'][number]['author']) =>
      a?.profile
        ? staff
          ? `${a.profile.firstName} ${a.profile.lastName}`.trim()
          : a.profile.firstName
        : null;
    return {
      id: row.id,
      subject: row.subject,
      status: row.requestStatus!,
      createdAt: row.createdAt,
      answeredAt: row.answeredAt,
      resolvedAt: row.resolvedAt,
      rating: row.rating,
      ratingComment: row.ratingComment,
      messages: [
        {
          id: `${row.id}-0`,
          fromStaff: false,
          author: staff ? row.name : null,
          body: row.message,
          createdAt: row.createdAt,
        },
        ...row.replies.map((r) => ({
          id: r.id,
          fromStaff: r.fromStaff,
          author: r.fromStaff ? (person(r.author) ?? 'Cozomia ekibi') : staff ? row.name : null,
          body: r.body,
          createdAt: r.createdAt,
        })),
      ],
    };
  }

  private async notifyStaff(
    to: string | null,
    title: string,
    lead: string,
    body: string,
    id: string,
  ) {
    if (!to) return;
    const link = `${this.origin()}/yonetim/formlar/${id}`;
    await this.mail.queue({
      to,
      subject: title,
      html: mailShell(
        title,
        `<p>${esc(lead)}</p><p style="white-space:pre-line;border-left:3px solid #b22b25;padding-left:12px">${esc(body.slice(0, 2000))}</p><p><a href="${esc(link)}" style="color:#b22b25">Yönetim panelinde aç</a></p>`,
        'Bu e-postayı form bildirimlerinin alıcısı olduğunuz için aldınız.',
      ),
      text: `${lead}\n\n${body}\n\n${link}`,
    });
  }
}

export function requestAnsweredMail(
  to: string,
  firstName: string,
  subject: string,
  reply: string,
  link: string,
): MailMessage {
  const title = 'Talebinize yanıt verildi';
  return {
    to,
    subject: `${title}: ${subject}`,
    html: mailShell(
      title,
      `<p>Merhaba${firstName ? ` ${esc(firstName)}` : ''},</p><p>“${esc(subject)}” talebinize yanıt verdik:</p><p style="white-space:pre-line;border-left:3px solid #b22b25;padding-left:12px">${esc(reply.slice(0, 3000))}</p><p>Sorununuz çözüldüyse talebi Taleplerim sayfasından “Çözüldü” olarak işaretleyip yanıtımızı puanlayabilirsiniz; değilse aynı sayfadan yazmaya devam edebilirsiniz.</p><p style="margin:24px 0"><a href="${esc(link)}" style="background:#b22b25;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none;display:inline-block">Talebi görüntüle</a></p>`,
      'Bu e-postayı Cozomia hesabınızdan oluşturduğunuz talep nedeniyle aldınız.',
    ),
    text: `Merhaba${firstName ? ` ${firstName}` : ''},\n\n“${subject}” talebinize yanıt verdik:\n\n${reply}\n\nTalebi görüntüleyin, çözüldüyse puanlayın: ${link}`,
  };
}
