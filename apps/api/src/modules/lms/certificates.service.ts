import { NotificationsService } from '../communication/notifications.service.js';
import fontkit from '@pdf-lib/fontkit';
import { Inject, Injectable } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import { randomInt } from 'node:crypto';
import { PDFDocument, rgb } from 'pdf-lib';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { AppException } from '../../common/http/app-exception.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { ActivityService } from '../crm/activity.service.js';
import { AuditService } from '../system/index.js';
import { certificateMail } from './lms.mails.js';

export interface CertificateRule {
  minProgressPct: number;
  minPostTestPct: number | null;
  minAttendancePct: number | null;
}

const SERIAL_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I
const fmt = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'long', timeZone: 'Europe/Istanbul' });
let fontCache: Buffer | null = null;

/**
 * Certificates (ADR-032): issued automatically when an enrollment meets the program's rule
 * (progress, best post-test score, live-session attendance), or manually by staff. Never
 * deleted — only revoked. Publicly verifiable by serial.
 */
@Injectable()
export class CertificatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly activity: ActivityService,
    private readonly notifications: NotificationsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  rule(program: { certificateRule: unknown }): CertificateRule {
    const r = (program.certificateRule ?? {}) as Partial<CertificateRule>;
    return { minProgressPct: r.minProgressPct ?? 100, minPostTestPct: r.minPostTestPct ?? null, minAttendancePct: r.minAttendancePct ?? null };
  }

  async settings(programId: string) {
    const p = await this.prisma.program.findUniqueOrThrow({ where: { id: programId }, select: { certificateEnabled: true, certificateRule: true, certificateHours: true } });
    return { certificateEnabled: p.certificateEnabled, certificateHours: p.certificateHours, ...this.rule(p) };
  }

  async saveSettings(programId: string, input: { certificateEnabled: boolean; minProgressPct: number; minPostTestPct: number | null; minAttendancePct: number | null; certificateHours: number | null }, actorId: string) {
    const { certificateEnabled, certificateHours, ...rule } = input;
    await this.prisma.program.update({ where: { id: programId }, data: { certificateEnabled, certificateHours, certificateRule: rule } });
    await this.audit.record({ actorUserId: actorId, action: 'lms.certificate.settings', entityType: 'program', entityId: programId, after: input });
    // Learners who already qualify get their certificate now.
    if (certificateEnabled) {
      const live = await this.prisma.enrollment.findMany({ where: { programId, status: { in: ['ACTIVE', 'COMPLETED'] }, certificate: null }, select: { id: true } });
      for (const e of live) await this.evaluate(e.id);
    }
    return this.settings(programId);
  }

  /** Per-condition status for one enrollment (learner and staff views). */
  async check(enrollmentId: string) {
    const e = await this.prisma.enrollment.findUniqueOrThrow({ where: { id: enrollmentId }, include: { program: true } });
    const rule = this.rule(e.program);
    const now = new Date();
    let postPct: number | null = null;
    if (rule.minPostTestPct !== null) {
      const best = await this.prisma.assessmentAttempt.aggregate({
        where: { enrollmentId, status: 'GRADED', assessment: { purpose: 'POST_TEST', isPublished: true, programId: e.programId } },
        _max: { scorePct: true },
      });
      postPct = best._max.scorePct ?? null;
    }
    let attendancePct: number | null = null;
    if (rule.minAttendancePct !== null && e.cohortId) {
      const held = await this.prisma.liveSession.findMany({ where: { cohortId: e.cohortId, status: { not: 'CANCELLED' }, endsAt: { lt: now } }, select: { id: true } });
      if (held.length) {
        const present = await this.prisma.attendance.count({ where: { enrollmentId, liveSessionId: { in: held.map((h) => h.id) }, status: { in: ['PRESENT', 'LATE'] } } });
        attendancePct = Math.round((present / held.length) * 100);
      } else attendancePct = 100;
    }
    const conditions = [
      { key: 'progress', label: `Derslerin %${rule.minProgressPct} kadarını tamamla`, met: e.progressPct >= rule.minProgressPct, value: e.progressPct },
      ...(rule.minPostTestPct !== null ? [{ key: 'postTest', label: `Son testten en az %${rule.minPostTestPct} al`, met: postPct !== null && postPct >= rule.minPostTestPct, value: postPct }] : []),
      ...(rule.minAttendancePct !== null ? [{ key: 'attendance', label: `Canlı derslerin en az %${rule.minAttendancePct} kadarına katıl`, met: attendancePct !== null && attendancePct >= rule.minAttendancePct, value: attendancePct }] : []),
    ];
    return { enabled: e.program.certificateEnabled, conditions, eligible: e.program.certificateEnabled && ['ACTIVE', 'COMPLETED'].includes(e.status) && conditions.every((c) => c.met) };
  }

  /** Issues the certificate if the enrollment now qualifies. Idempotent; never re-issues a revoked one. */
  async evaluate(enrollmentId: string): Promise<boolean> {
    if (await this.prisma.certificate.count({ where: { enrollmentId } })) return false;
    const c = await this.check(enrollmentId);
    if (!c.eligible) return false;
    await this.issue(enrollmentId, null);
    return true;
  }

  async issue(enrollmentId: string, actorId: string | null) {
    const e = await this.prisma.enrollment.findUniqueOrThrow({ where: { id: enrollmentId }, include: { program: true, user: { include: { profile: true } } } });
    if (await this.prisma.certificate.count({ where: { enrollmentId } })) throw AppException.conflict('Bu kayıt için sertifika zaten var.');
    const name = `${e.user.profile?.firstName ?? ''} ${e.user.profile?.lastName ?? ''}`.trim() || e.user.email;
    let cert = null;
    for (let i = 0; i < 5 && !cert; i++) {
      try {
        cert = await this.prisma.certificate.create({
          data: { enrollmentId, serial: this.serial(), recipientName: name, programTitle: e.program.title, hours: e.program.certificateHours, issuedById: actorId },
        });
      } catch (err) {
        if ((err as { code?: string }).code !== 'P2002') throw err; // serial collision → retry
      }
    }
    if (!cert) throw new Error('Could not allocate a certificate serial');
    await this.audit.record({ actorUserId: actorId, action: 'lms.certificate.issue', entityType: 'certificate', entityId: cert.id, after: { enrollmentId, serial: cert.serial, automatic: !actorId } });
    if (e.contactId) await this.activity.record({ contactId: e.contactId, type: 'CERTIFICATE_ISSUED', channel: 'PORTAL', subjectType: 'certificate', subjectId: cert.id, metadata: { program: e.program.title, serial: cert.serial } });
    await this.notifications.notify({ userId: e.userId, event: 'CERTIFICATE_ISSUED', title: `Sertifikanız hazır: ${e.program.title}`, body: `Sertifika no: ${cert.serial}`, link: '/hesabim/egitimlerim', mail: certificateMail(e.user.email, name, e.program.title, `${this.config.WEB_ORIGIN}/hesabim/egitimlerim`, this.verifyUrl(cert.serial)) });
    return cert;
  }

  async revoke(id: string, reason: string, actorId: string) {
    const c = await this.prisma.certificate.findUnique({ where: { id } });
    if (!c) throw AppException.notFound('Sertifika bulunamadı.');
    if (c.revokedAt) return c;
    const r = await this.prisma.certificate.update({ where: { id }, data: { revokedAt: new Date(), revokeReason: reason } });
    await this.audit.record({ actorUserId: actorId, action: 'lms.certificate.revoke', entityType: 'certificate', entityId: id, after: { reason } });
    return r;
  }

  async listForProgram(programId: string) {
    const rows = await this.prisma.enrollment.findMany({
      where: { programId, status: { in: ['ACTIVE', 'COMPLETED'] } },
      include: { certificate: true, user: { select: { email: true, profile: { select: { firstName: true, lastName: true } } } } },
      orderBy: { activatedAt: 'asc' },
    });
    return Promise.all(
      rows.map(async (e) => ({
        enrollmentId: e.id,
        name: `${e.user.profile?.firstName ?? ''} ${e.user.profile?.lastName ?? ''}`.trim() || e.user.email,
        email: e.user.email,
        progressPct: e.progressPct,
        certificate: e.certificate,
        check: e.certificate ? null : await this.check(e.id),
      })),
    );
  }

  async mine(userId: string) {
    return this.prisma.certificate.findMany({ where: { enrollment: { userId }, revokedAt: null }, orderBy: { issuedAt: 'desc' }, select: { id: true, serial: true, programTitle: true, issuedAt: true, hours: true } });
  }

  async publicVerify(serial: string) {
    const c = await this.prisma.certificate.findUnique({ where: { serial } });
    if (!c) return null;
    return { serial: c.serial, recipientName: c.recipientName, programTitle: c.programTitle, hours: c.hours, issuedAt: c.issuedAt, valid: !c.revokedAt, revokedAt: c.revokedAt };
  }

  /** A4 landscape PDF with Turkish-capable embedded font; the verification URL is printed on it. */
  async pdf(id: string, userId: string | null): Promise<{ bytes: Uint8Array; serial: string }> {
    const c = await this.prisma.certificate.findUnique({ where: { id }, include: { enrollment: { select: { userId: true } } } });
    if (!c || (userId && c.enrollment.userId !== userId)) throw AppException.notFound('Sertifika bulunamadı.');
    if (c.revokedAt) throw AppException.conflict('Bu sertifika iptal edildi.');
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    fontCache ??= await readFile(new URL('../../../assets/fonts/Geist-Regular.ttf', import.meta.url));
    const font = await doc.embedFont(fontCache, { subset: true });
    doc.setTitle(`Sertifika — ${c.programTitle}`);
    doc.setAuthor('Cozomia');
    const page = doc.addPage([841.89, 595.28]);
    const { width, height } = page.getSize();
    const ink = rgb(0.11, 0.11, 0.11);
    const muted = rgb(0.42, 0.42, 0.42);
    const accent = rgb(0.31, 0.27, 0.9);
    const center = (text: string, y: number, size: number, color = ink) => page.drawText(text, { x: (width - font.widthOfTextAtSize(text, size)) / 2, y, size, font, color });
    const fit = (text: string, max: number, size: number) => {
      let s = size;
      while (s > 12 && font.widthOfTextAtSize(text, s) > max) s -= 1;
      return s;
    };
    page.drawRectangle({ x: 24, y: 24, width: width - 48, height: height - 48, borderColor: rgb(0.85, 0.85, 0.83), borderWidth: 1.5 });
    page.drawRectangle({ x: (width - 120) / 2, y: height - 96, width: 120, height: 5, color: accent });
    center('Cozomia', height - 80, 20);
    center('KATILIM SERTİFİKASI', height - 150, 14, muted);
    center(c.recipientName, height - 230, fit(c.recipientName, width - 160, 44));
    center('aşağıdaki programı başarıyla tamamlamıştır:', height - 275, 14, muted);
    center(c.programTitle, height - 320, fit(c.programTitle, width - 160, 26));
    if (c.hours) center(`${c.hours} saat`, height - 352, 13, muted);
    center(fmt.format(c.issuedAt), 120, 13);
    center(`Doğrulama: ${this.verifyUrl(c.serial)}`, 72, 10, muted);
    center(`Sertifika no: ${c.serial}`, 56, 10, muted);
    return { bytes: await doc.save(), serial: c.serial };
  }

  private verifyUrl(serial: string) {
    return `${this.config.WEB_ORIGIN}/sertifika/${serial}`;
  }

  private serial() {
    const part = () => Array.from({ length: 4 }, () => SERIAL_ALPHABET[randomInt(SERIAL_ALPHABET.length)]).join('');
    return `CZ-${part()}-${part()}`;
  }
}
