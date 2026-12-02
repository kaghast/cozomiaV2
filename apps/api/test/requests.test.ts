import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, createUser, type Harness, mobileLogin } from './harness.js';

let h: Harness;
let customer: string;
let other: string;
let admin: string;

const auth = (t: string) => ({ authorization: `Bearer ${t}` });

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
  await createUser(h, 'musteri@example.com');
  await createUser(h, 'baska@example.com');
  await createUser(h, 'admin@example.com', ['ADMIN']);
  customer = (await mobileLogin(h, 'musteri@example.com')).accessToken;
  other = (await mobileLogin(h, 'baska@example.com')).accessToken;
  admin = (await mobileLogin(h, 'admin@example.com')).accessToken;
  await h.prisma.setting.upsert({
    where: { key: 'site' },
    create: {
      key: 'site',
      value: {
        siteName: 'Cozomia',
        contactEmail: 'bilgi@cozomia.com',
        contactPhone: '0532 682 07 17',
        social: { instagram: 'https://instagram.com/cozomia', linkedin: '', youtube: '', x: '' },
      },
    },
    update: {
      value: {
        siteName: 'Cozomia',
        contactEmail: 'bilgi@cozomia.com',
        contactPhone: '0532 682 07 17',
        social: { instagram: 'https://instagram.com/cozomia', linkedin: '', youtube: '', x: '' },
      },
    },
  });
});
afterAll(async () => {
  await h.close();
});

describe('Customer requests (ADR-057)', () => {
  let id = '';

  it('a signed-in customer opens a request; it lands in Formlar as "Cevap bekliyor"', async () => {
    await h
      .http()
      .post('/api/v1/me/requests')
      .send({ subject: 'Fatura', message: 'Faturamı göremiyorum, yardımcı olur musunuz?' })
      .expect(401);
    await h
      .http()
      .post('/api/v1/me/requests')
      .set(auth(customer))
      .send({ subject: 'Fa', message: 'kısa' })
      .expect(422);
    const created = (
      await h
        .http()
        .post('/api/v1/me/requests')
        .set(auth(customer))
        .send({ subject: 'Fatura', message: 'Faturamı göremiyorum, yardımcı olur musunuz?' })
        .expect(201)
    ).body.data;
    id = created.id;
    expect(created).toMatchObject({ subject: 'Fatura', status: 'AWAITING_REPLY', rating: null });
    expect(created.messages).toHaveLength(1);

    const mine = (await h.http().get('/api/v1/me/requests').set(auth(customer)).expect(200)).body
      .data;
    expect(mine.map((r: { id: string; requestStatus: string }) => [r.id, r.requestStatus])).toEqual(
      [[id, 'AWAITING_REPLY']],
    );
    expect(
      (await h.http().get('/api/v1/me/requests').set(auth(other)).expect(200)).body.data,
    ).toEqual([]);
    await h.http().get(`/api/v1/me/requests/${id}`).set(auth(other)).expect(404);

    const list = (
      await h
        .http()
        .get('/api/v1/cms/form-submissions?formKey=support-request&requestStatus=AWAITING_REPLY')
        .set(auth(admin))
        .expect(200)
    ).body.data;
    expect(
      list.map((r: { id: string; requestStatus: string; form: { key: string } }) => [
        r.id,
        r.requestStatus,
        r.form.key,
      ]),
    ).toEqual([[id, 'AWAITING_REPLY', 'support-request']]);

    // CRM: the customer's contact gets the timeline entry, but no sales lead.
    await settle();
    const contact = await h.prisma.contact.findFirstOrThrow({
      where: { email: 'musteri@example.com' },
      include: { leads: true },
    });
    expect(contact.leads).toEqual([]);
    expect(
      await h.prisma.crmActivity.count({
        where: { contactId: contact.id, type: 'FORM_SUBMITTED' },
      }),
    ).toBe(1);
  });

  it('cannot be resolved before an answer; staff reply marks it answered and e-mails the customer', async () => {
    await h
      .http()
      .post(`/api/v1/me/requests/${id}/resolve`)
      .set(auth(customer))
      .send({ rating: 5 })
      .expect(409);
    h.mail.outbox.length = 0;
    await h
      .http()
      .post(`/api/v1/cms/form-submissions/${id}/replies`)
      .set(auth(customer))
      .send({ body: 'x' })
      .expect(403);
    const res = (
      await h
        .http()
        .post(`/api/v1/cms/form-submissions/${id}/replies`)
        .set(auth(admin))
        .send({ body: 'Faturanız Siparişlerim sayfasında, PDF olarak indirebilirsiniz.' })
        .expect(201)
    ).body.data;
    expect(res.request).toMatchObject({ status: 'ANSWERED' });
    expect(res.request.messages.map((m: { fromStaff: boolean }) => m.fromStaff)).toEqual([
      false,
      true,
    ]);
    await h.jobs.drain();
    const mail = h.mail.outbox.find((m) => m.to === 'musteri@example.com');
    expect(mail?.subject).toBe('Talebinize yanıt verildi: Fatura');
    // Branded frame (ADR-057): logo in the header, contact channels in the footer.
    expect(mail?.html).toContain('/brand/cozomia-logo-email.png');
    expect(mail?.html).toContain('mailto:bilgi@cozomia.com');
    expect(mail?.html).toContain('https://instagram.com/cozomia');
    expect(mail?.text).toContain('Telefon: 0532 682 07 17');
    expect(mail?.html).not.toContain('<!--cz:mail');
  });

  it('a follow-up puts it back to "Cevap bekliyor"; staff can mark it answered without writing', async () => {
    const r = (
      await h
        .http()
        .post(`/api/v1/me/requests/${id}/replies`)
        .set(auth(customer))
        .send({ body: 'Bulamadım, tekrar bakar mısınız?' })
        .expect(201)
    ).body.data;
    expect(r.status).toBe('AWAITING_REPLY');
    const s = (
      await h
        .http()
        .put(`/api/v1/cms/form-submissions/${id}/request-status`)
        .set(auth(admin))
        .send({ status: 'ANSWERED' })
        .expect(200)
    ).body.data;
    expect(s.request.status).toBe('ANSWERED');
  });

  it('the customer resolves it by rating the answer; a resolved request is closed', async () => {
    await h
      .http()
      .post(`/api/v1/me/requests/${id}/resolve`)
      .set(auth(customer))
      .send({ rating: 7 })
      .expect(422);
    await h
      .http()
      .post(`/api/v1/me/requests/${id}/resolve`)
      .set(auth(other))
      .send({ rating: 5 })
      .expect(404);
    const done = (
      await h
        .http()
        .post(`/api/v1/me/requests/${id}/resolve`)
        .set(auth(customer))
        .send({ rating: 4, comment: 'Hızlı yanıt için teşekkürler.' })
        .expect(201)
    ).body.data;
    expect(done).toMatchObject({
      status: 'RESOLVED',
      rating: 4,
      ratingComment: 'Hızlı yanıt için teşekkürler.',
    });
    expect((await h.prisma.formSubmission.findUniqueOrThrow({ where: { id } })).status).toBe(
      'DONE',
    );
    await h
      .http()
      .post(`/api/v1/me/requests/${id}/replies`)
      .set(auth(customer))
      .send({ body: 'Bir şey daha' })
      .expect(409);
    await h
      .http()
      .post(`/api/v1/cms/form-submissions/${id}/replies`)
      .set(auth(admin))
      .send({ body: 'Ek bilgi' })
      .expect(409);
    await h
      .http()
      .put(`/api/v1/cms/form-submissions/${id}/request-status`)
      .set(auth(admin))
      .send({ status: 'AWAITING_REPLY' })
      .expect(409);
  });

  it('ordinary form submissions have no request thread', async () => {
    const sub = await h.prisma.formSubmission.findFirst({ where: { requestStatus: null } });
    if (sub)
      expect(
        (await h.http().get(`/api/v1/cms/form-submissions/${sub.id}`).set(auth(admin)).expect(200))
          .body.data.request,
      ).toBeNull();
    await h
      .http()
      .put(`/api/v1/cms/form-submissions/0190a0a0-0000-7000-8000-000000000099/request-status`)
      .set(auth(admin))
      .send({ status: 'ANSWERED' })
      .expect(404);
  });
});
