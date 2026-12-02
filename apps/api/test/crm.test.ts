import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, createUser, type Harness, mobileLogin, PASSWORD, tokenFromMail, webLogin } from './harness.js';

let h: Harness;
let crm: string; // CRM_MANAGER
let content: string; // CONTENT_MANAGER
let support: string; // SUPPORT_AGENT
let crmUserId: string;

const auth = (t: string) => ({ authorization: `Bearer ${t}` });

/** Run outbox dispatch + queued jobs to completion (inline mode). */
async function settle() {
  await h.jobs.drain();
  const outbox = h.app.get((await import('../src/modules/system/outbox.service.js')).OutboxService);
  while ((await outbox.dispatchBatch()) > 0) {
    /* drain */
  }
  await h.jobs.drain();
}

beforeAll(async () => {
  h = await createHarness();
  crmUserId = (await createUser(h, 'crm@example.com', ['CRM_MANAGER'])).id;
  await createUser(h, 'content@example.com', ['CONTENT_MANAGER']);
  await createUser(h, 'support@example.com', ['SUPPORT_AGENT']);
  crm = (await mobileLogin(h, 'crm@example.com')).accessToken;
  content = (await mobileLogin(h, 'content@example.com')).accessToken;
  support = (await mobileLogin(h, 'support@example.com')).accessToken;
});
afterAll(async () => {
  await h.close();
});

describe('CRM permissions', () => {
  it('keeps CRM data away from non-CRM roles', async () => {
    await h.http().get('/api/v1/crm/contacts').expect(401);
    await h.http().get('/api/v1/crm/contacts').set(auth(content)).expect(403);
    await h.http().get('/api/v1/crm/contacts').set(auth(support)).expect(200);
    // Support agents may read and update, but not create, delete or export.
    await h.http().post('/api/v1/crm/contacts').set(auth(support)).send({ firstName: 'X' }).expect(403);
    await h.http().get('/api/v1/crm/contacts/export').set(auth(support)).expect(403);
    await h.http().post('/api/v1/crm/leads').set(auth(support)).send({}).expect(403);
  });
});

describe('Contacts, companies, notes, tasks', () => {
  it('creates a contact with company, tag and owner; rejects duplicate e-mails', async () => {
    const company = (await h.http().post('/api/v1/crm/companies').set(auth(crm)).send({ name: 'Örnek Veri A.Ş.', taxNumber: '1234567890' }).expect(201)).body.data;
    const tag = (await h.http().post('/api/v1/crm/tags').set(auth(crm)).send({ name: 'VIP', color: 'accent' }).expect(201)).body.data;
    const res = await h
      .http()
      .post('/api/v1/crm/contacts')
      .set(auth(crm))
      .send({ firstName: 'Elif', lastName: 'Kaya', email: 'Elif@Ornek.com', phone: '+90 (555) 111 22 33', companyId: company.id, tagIds: [tag.id], ownerId: crmUserId, type: 'CORPORATE' })
      .expect(201);
    const c = res.body.data;
    expect(c.email).toBe('elif@ornek.com');
    expect(c.phone).toBe('+905551112233');
    expect(c.company.name).toBe('Örnek Veri A.Ş.');
    expect(c.tags.map((t: { name: string }) => t.name)).toEqual(['VIP']);

    const dup = await h.http().post('/api/v1/crm/contacts').set(auth(crm)).send({ firstName: 'Başka', email: 'elif@ornek.com' }).expect(409);
    expect(dup.body.title).toContain('e-posta');

    // A student cannot be made owner of CRM records.
    const student = await createUser(h, 'stu@example.com');
    await h.http().put(`/api/v1/crm/contacts/${c.id}`).set(auth(crm)).send({ firstName: 'Elif', ownerId: student.id }).expect(400);

    const list = await h.http().get('/api/v1/crm/contacts?q=örnek').set(auth(crm)).expect(200);
    expect(list.body.data.map((x: { id: string }) => x.id)).toContain(c.id);
    const byTag = await h.http().get(`/api/v1/crm/contacts?tagId=${tag.id}`).set(auth(crm)).expect(200);
    expect(byTag.body.meta.total).toBe(1);
  });

  it('adds notes and completes tasks, both visible on the timeline', async () => {
    const c = (await h.http().post('/api/v1/crm/contacts').set(auth(crm)).send({ firstName: 'Can', email: 'can@example.com' }).expect(201)).body.data;
    await h.http().post('/api/v1/crm/notes').set(auth(support)).send({ contactId: c.id, body: 'Telefonla görüşüldü.' }).expect(201);
    const task = (await h.http().post('/api/v1/crm/tasks').set(auth(crm)).send({ title: 'Teklif gönder', contactId: c.id, dueAt: new Date(Date.now() - 3600_000).toISOString() }).expect(201)).body.data;
    expect(task.assigneeId).toBe(crmUserId);

    const overdue = await h.http().get('/api/v1/crm/tasks?assignee=me&due=overdue').set(auth(crm)).expect(200);
    expect(overdue.body.data.map((t: { id: string }) => t.id)).toContain(task.id);
    await h.http().patch(`/api/v1/crm/tasks/${task.id}/status`).set(auth(crm)).send({ status: 'DONE' }).expect(200);

    const tl = await h.http().get(`/api/v1/crm/contacts/${c.id}/timeline`).set(auth(crm)).expect(200);
    expect(tl.body.data.items.map((i: { type: string }) => i.type)).toEqual(expect.arrayContaining(['CONTACT_CREATED', 'NOTE_ADDED', 'TASK_COMPLETED']));

    // Notes can only be edited by their author.
    const profile = await h.http().get(`/api/v1/crm/contacts/${c.id}`).set(auth(crm)).expect(200);
    await h.http().put(`/api/v1/crm/notes/${profile.body.data.notes[0].id}`).set(auth(crm)).send({ body: 'değiştirildi', isPinned: false }).expect(403);
  });

  it('exports contacts as CSV and XLSX with audit, neutralizing formula injection', async () => {
    // Names are letters only now; free-text fields can still carry a formula, so the export must neutralize it.
    await h.http().post('/api/v1/crm/contacts').set(auth(crm)).send({ firstName: '=HYPERLINK("http://evil")', email: 'formula@example.com' }).expect(422);
    await h.http().post('/api/v1/crm/contacts').set(auth(crm)).send({ firstName: 'Formül', jobTitle: '=HYPERLINK("http://evil")', email: 'formula@example.com' }).expect(201);
    const csv = await h.http().get('/api/v1/crm/contacts/export?format=csv').set(auth(crm)).expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text.charCodeAt(0)).toBe(0xfeff);
    expect(csv.text).toContain(`"'=HYPERLINK(""http://evil"")"`);
    const xlsx = await h.http().get('/api/v1/crm/contacts/export?format=xlsx').set(auth(crm)).buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (d: Buffer) => chunks.push(d));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    }).expect(200);
    expect((xlsx.body as Buffer).subarray(0, 2).toString()).toBe('PK');
    expect(await h.prisma.auditLog.count({ where: { action: 'crm.export' } })).toBe(2);
  });
});

describe('Pipelines and leads', () => {
  it('provides default pipelines, moves leads with history and requires a lost reason', async () => {
    const pipelines = (await h.http().get('/api/v1/crm/pipelines').set(auth(crm)).expect(200)).body.data;
    expect(pipelines.map((p: { kind: string }) => p.kind).sort()).toEqual(['CORPORATE', 'INDIVIDUAL']);
    const individual = pipelines.find((p: { kind: string }) => p.kind === 'INDIVIDUAL');
    const won = individual.stages.find((s: { category: string }) => s.category === 'WON');
    const lost = individual.stages.find((s: { category: string }) => s.category === 'LOST');

    const contact = (await h.http().post('/api/v1/crm/contacts').set(auth(crm)).send({ firstName: 'Deniz', email: 'deniz@example.com' }).expect(201)).body.data;
    const lead = (await h.http().post('/api/v1/crm/leads').set(auth(crm)).send({ title: 'Veri görselleştirme atölyesi', contactId: contact.id, pipelineId: individual.id, value: 12500.5 }).expect(201)).body.data;
    expect(lead.stage.category).toBe('OPEN');
    expect(lead.value).toBe(12500.5);

    const noReason = await h.http().post(`/api/v1/crm/leads/${lead.id}/move`).set(auth(crm)).send({ stageId: lost.id }).expect(400);
    expect(noReason.body.title).toContain('neden');
    await h.http().post(`/api/v1/crm/leads/${lead.id}/move`).set(auth(crm)).send({ stageId: won.id }).expect(200);

    const after = (await h.http().get(`/api/v1/crm/leads/${lead.id}`).set(auth(crm)).expect(200)).body.data;
    expect(after.closedAt).toBeTruthy();
    expect(after.history.map((x: { to: string }) => x.to)).toEqual(['Kazanıldı', 'Yeni']);
    const c = (await h.http().get(`/api/v1/crm/contacts/${contact.id}`).set(auth(crm)).expect(200)).body.data;
    expect(c.lifecycle).toBe('CUSTOMER');

    const board = (await h.http().get(`/api/v1/crm/pipelines/${individual.id}/board`).set(auth(crm)).expect(200)).body.data;
    expect(board.stages.find((s: { id: string }) => s.id === won.id).total).toBe(12500.5);
  });

  it('edits stages but refuses to delete a stage that still has leads', async () => {
    const p = (await h.http().get('/api/v1/crm/pipelines').set(auth(crm)).expect(200)).body.data.find((x: { kind: string }) => x.kind === 'INDIVIDUAL');
    const stages = p.stages.map((s: { id: string; name: string; category: string; probability: number }) => ({ id: s.id, name: s.name, category: s.category, probability: s.probability }));
    const renamed = [{ ...stages[0], name: 'Gelen talep' }, ...stages.slice(1)];
    const ok = await h.http().put(`/api/v1/crm/pipelines/${p.id}`).set(auth(crm)).send({ name: p.name, kind: p.kind, stages: renamed }).expect(200);
    expect(ok.body.data.stages[0].name).toBe('Gelen talep');

    const withoutWon = renamed.filter((s: { category: string }) => s.category !== 'WON');
    await h.http().put(`/api/v1/crm/pipelines/${p.id}`).set(auth(crm)).send({ name: p.name, kind: p.kind, stages: withoutWon }).expect(422);
  });
});

describe('Scenario 16 — CRM activity timeline from platform events', () => {
  it('registration, verification, login and logout land on the contact timeline', async () => {
    await h.http().post('/api/v1/auth/register').send({ firstName: 'Zeynep', lastName: 'Ak', email: 'zeynep@example.com', password: PASSWORD, acceptPrivacyNotice: true, marketingEmailConsent: true , phone: '0532 682 07 17' }).expect(202);
    await settle();
    await h.http().post('/api/v1/auth/verify-email').send({ token: tokenFromMail(h, 'zeynep@example.com') }).expect(200);
    const { cookie, csrf } = await webLogin(h, 'zeynep@example.com');
    await h.http().post('/api/v1/auth/logout').set('cookie', cookie).set('x-csrf-token', csrf).send({}).expect(200);
    await settle();

    const contact = await h.prisma.contact.findFirstOrThrow({ where: { email: 'zeynep@example.com' } });
    expect(contact.userId).not.toBeNull();
    expect(contact.leadSource).toBe('registration');
    const tl = (await h.http().get(`/api/v1/crm/contacts/${contact.id}/timeline`).set(auth(crm)).expect(200)).body.data.items;
    expect(tl.map((i: { type: string }) => i.type)).toEqual(['LOGOUT', 'LOGIN', 'EMAIL_VERIFIED', 'ACCOUNT_REGISTERED']);

    // Re-dispatching the same events must not duplicate timeline rows (idempotent consumers).
    await h.prisma.outboxEvent.updateMany({ data: { dispatchedAt: null } });
    await settle();
    expect(await h.prisma.crmActivity.count({ where: { contactId: contact.id } })).toBe(4);

    const profile = (await h.http().get(`/api/v1/crm/contacts/${contact.id}`).set(auth(crm)).expect(200)).body.data;
    expect(profile.consents.find((c: { purpose: string }) => c.purpose === 'COMMUNICATION_EMAIL').granted).toBe(true);
  });

  it('a corporate form submission creates contact, company, lead and consent evidence', async () => {
    await h
      .http()
      .post('/api/v1/public/forms/corporate-training/submissions')
      .send({ name: 'Mert Demir', email: 'mert@kurum.com', company: 'Kurum Holding', message: 'Ekibimiz için veri görselleştirme eğitimi istiyoruz.', privacyAck: true, marketingConsent: false, phone: '0533 111 22 33' })
      .expect(201);
    await settle();
    const contact = await h.prisma.contact.findFirstOrThrow({ where: { email: 'mert@kurum.com' }, include: { company: true, leads: { include: { pipeline: true } } } });
    expect(contact.firstName).toBe('Mert');
    expect(contact.company?.name).toBe('Kurum Holding');
    expect(contact.leads[0]?.pipeline.kind).toBe('CORPORATE');
    const consent = await h.prisma.consentRecord.findFirstOrThrow({ where: { contactId: contact.id } });
    expect(consent.granted).toBe(false);
    const tl = (await h.http().get(`/api/v1/crm/contacts/${contact.id}/timeline`).set(auth(crm)).expect(200)).body.data.items as { type: string }[];
    expect(tl.map((x) => x.type)).toEqual(expect.arrayContaining(['FORM_SUBMITTED', 'WELCOME_EMAIL_SENT']));
    // ADR-056: a welcome e-mail goes out once per contact, also on a second submission.
    expect(h.mail.outbox.filter((m) => m.to === 'mert@kurum.com' && m.subject.includes('hoş geldiniz'))).toHaveLength(1);
    await h
      .http()
      .post('/api/v1/public/forms/corporate-training/submissions')
      .send({ name: 'Mert Demir', email: 'mert@kurum.com', company: 'Kurum Holding', message: 'Bir sorum daha var, dönüş bekliyorum.', privacyAck: true, marketingConsent: false, phone: '0533 111 22 33' })
      .expect(201);
    await settle();
    expect(h.mail.outbox.filter((m) => m.to === 'mert@kurum.com' && m.subject.includes('hoş geldiniz'))).toHaveLength(1);
  });
});

describe('Scenario 17 — anonymous to authenticated identity linking', () => {
  const visitorId = crypto.randomUUID();
  const session1 = crypto.randomUUID();
  const view = (path: string, extra: Record<string, unknown> = {}) => ({ id: crypto.randomUUID(), type: 'page_view', path, ts: new Date().toISOString(), title: path, ...extra });

  it('collects anonymous page views, then links them to the contact after login', async () => {
    const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
    const first = view('/egitimler?utm=x&email=gizli@example.com', { referrer: 'https://www.google.com/search?q=cozomia', utm: { source: 'google', medium: 'organic' } });
    await h.http().post('/api/v1/collect').set('user-agent', ua).send({ visitorId, sessionId: session1, consent: true, events: [first] }).expect(202);
    await h.http().post('/api/v1/collect').set('user-agent', ua).send({ visitorId, sessionId: session1, consent: true, events: [{ id: crypto.randomUUID(), type: 'page_leave', path: '/egitimler', ts: new Date().toISOString(), refId: first.id, durationMs: 42_000 }, view('/hakkimizda')] }).expect(202);
    await settle();

    const stored = await h.prisma.analyticsEvent.findUniqueOrThrow({ where: { id: first.id } });
    expect(stored.path).toBe('/egitimler'); // query string (possible PII) dropped
    expect(stored.durationMs).toBe(42_000);
    const session = await h.prisma.visitorSession.findUniqueOrThrow({ where: { id: session1 } });
    expect(session).toMatchObject({ pageViews: 2, device: 'DESKTOP', browser: 'Chrome', referrerHost: 'google.com', utmSource: 'google', exitPath: '/hakkimizda' });

    // The visitor registers and logs in; the next tracked page view carries the session cookie.
    await h.http().post('/api/v1/auth/register').send({ firstName: 'Ece', lastName: 'Yıldız', email: 'ece@example.com', password: PASSWORD, acceptPrivacyNotice: true , phone: '0532 682 07 17' }).expect(202);
    await settle();
    await h.http().post('/api/v1/auth/verify-email').send({ token: tokenFromMail(h, 'ece@example.com') }).expect(200);
    const { cookie } = await webLogin(h, 'ece@example.com');
    await h.http().post('/api/v1/collect').set('cookie', cookie).set('user-agent', ua).send({ visitorId, sessionId: crypto.randomUUID(), consent: true, events: [view('/hesabim')] }).expect(202);
    await settle();

    const contact = await h.prisma.contact.findFirstOrThrow({ where: { email: 'ece@example.com' } });
    const visitor = await h.prisma.visitor.findUniqueOrThrow({ where: { id: visitorId } });
    expect(visitor.contactId).toBe(contact.id);

    // Timeline now includes the pre-login anonymous browsing.
    const tl = (await h.http().get(`/api/v1/crm/contacts/${contact.id}/timeline`).set(auth(crm)).expect(200)).body.data.items;
    const paths = tl.filter((i: { source: string }) => i.source === 'web').map((i: { pageUrl: string }) => i.pageUrl);
    expect(paths).toEqual(expect.arrayContaining(['/egitimler', '/hakkimizda', '/hesabim']));
    expect(tl.map((i: { type: string }) => i.type)).toContain('VISITOR_LINKED');
    const profile = (await h.http().get(`/api/v1/crm/contacts/${contact.id}`).set(auth(crm)).expect(200)).body.data;
    expect(profile.web).toMatchObject({ sessions: 2, pageViews: 3 });
  });

  it('rejects payloads without consent or with non-allow-listed fields, and ignores bots', async () => {
    await h.http().post('/api/v1/collect').send({ visitorId, sessionId: session1, consent: false, events: [view('/x')] }).expect(422);
    await h.http().post('/api/v1/collect').send({ visitorId, sessionId: session1, consent: true, events: [{ ...view('/x'), type: 'keypress' }] }).expect(422);
    const before = await h.prisma.analyticsEvent.count();
    await h.http().post('/api/v1/collect').set('user-agent', 'Googlebot/2.1').send({ visitorId: crypto.randomUUID(), sessionId: crypto.randomUUID(), consent: true, events: [view('/bot')] }).expect(202);
    await settle();
    expect(await h.prisma.analyticsEvent.count()).toBe(before);
  });

  it('reports traffic to analytics.read holders only', async () => {
    const from = new Date(Date.now() - 86400_000).toISOString();
    const to = new Date(Date.now() + 60_000).toISOString();
    await h.http().get(`/api/v1/analytics/traffic?from=${from}&to=${to}`).set(auth(content)).expect(403);
    const r = (await h.http().get(`/api/v1/analytics/traffic?from=${from}&to=${to}`).set(auth(crm)).expect(200)).body.data;
    expect(r.totals).toMatchObject({ visitors: 1, sessions: 2, pageViews: 3 });
    expect(r.pages[0]).toMatchObject({ path: '/egitimler', views: 1, avgTimeMs: 42000 });
    expect(r.sources.map((s: { source: string }) => s.source)).toContain('google');
  });

  it('builds a conversion funnel from conversion markers, filterable by source and device', async () => {
    await h.http().post('/api/v1/collect').send({ visitorId, sessionId: session1, consent: true, events: [{ id: crypto.randomUUID(), type: 'form_submit', path: '/iletisim', ts: new Date().toISOString(), label: 'contact' }] }).expect(202);
    await settle();
    const range = `from=${new Date(Date.now() - 86400_000).toISOString()}&to=${new Date(Date.now() + 60_000).toISOString()}`;
    await h.http().get(`/api/v1/analytics/funnel?${range}`).set(auth(content)).expect(403);
    const all = (await h.http().get(`/api/v1/analytics/funnel?${range}`).set(auth(crm)).expect(200)).body.data;
    const counts = Object.fromEntries(all.steps.map((s: { key: string; count: number }) => [s.key, s.count]));
    expect(counts).toEqual({ session: 2, engaged: 1, cta: 0, form: 1, signup: 0 });
    expect(all.bySource).toEqual(expect.arrayContaining([{ source: 'google', sessions: 1, forms: 1, signups: 0 }]));
    const direct = (await h.http().get(`/api/v1/analytics/funnel?${range}&source=${encodeURIComponent('(doğrudan)')}&device=DESKTOP`).set(auth(crm)).expect(200)).body.data;
    expect(direct.steps[0].count).toBe(1);
    expect(direct.steps[3].count).toBe(0);

    // Conversion markers feed funnels only; the timeline already has the CRM FORM_SUBMITTED entry.
    const contact = await h.prisma.contact.findFirstOrThrow({ where: { email: 'ece@example.com' } });
    const tl = (await h.http().get(`/api/v1/crm/contacts/${contact.id}/timeline`).set(auth(crm)).expect(200)).body.data.items;
    expect(tl.map((i: { type: string }) => i.type)).not.toContain('form_submit');
  });
});

describe('Analytics retention', () => {
  it('deletes raw analytics past the retention window and keeps recent and CRM-linked data', async () => {
    const { AnalyticsRetention } = await import('../src/modules/analytics/retention.service.js');
    const old = new Date(Date.now() - 400 * 86400_000);
    const vid = crypto.randomUUID();
    const sid = crypto.randomUUID();
    await h.prisma.visitor.create({ data: { id: vid, firstSeenAt: old, lastSeenAt: old } });
    await h.prisma.visitorSession.create({ data: { id: sid, visitorId: vid, startedAt: old, lastSeenAt: old, entryPath: '/eski' } });
    await h.prisma.analyticsEvent.create({ data: { id: crypto.randomUUID(), occurredAt: old, sessionId: sid, visitorId: vid, type: 'page_view', path: '/eski' } });
    const recent = await h.prisma.analyticsEvent.count();
    const linked = await h.prisma.visitor.count({ where: { contactId: { not: null } } });

    const result = await h.app.get(AnalyticsRetention).sweep();
    expect(result).toEqual({ sessions: 1, events: 0, visitors: 1 }); // the event cascaded with its session
    expect(await h.prisma.visitor.findUnique({ where: { id: vid } })).toBeNull();
    expect(await h.prisma.analyticsEvent.count()).toBe(recent - 1);
    expect(await h.prisma.visitor.count({ where: { contactId: { not: null } } })).toBe(linked);
  });
});

describe('Global search', () => {
  it('returns only sections the user may see', async () => {
    const asCrm = (await h.http().get('/api/v1/admin/search?q=kurum').set(auth(crm)).expect(200)).body.data;
    expect(asCrm.map((x: { type: string }) => x.type)).toContain('company');
    const asContent = (await h.http().get('/api/v1/admin/search?q=kurum').set(auth(content)).expect(200)).body.data;
    expect(asContent.filter((x: { type: string }) => ['contact', 'company', 'lead'].includes(x.type))).toEqual([]);
    const student = await mobileLogin(h, 'ece@example.com');
    await h.http().get('/api/v1/admin/search?q=kurum').set(auth(student.accessToken)).expect(403);
  });
});
