import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DeliveryService } from '../src/modules/lms/delivery.service.js';
import { createHarness, createUser, type Harness, mobileLogin } from './harness.js';

let h: Harness;
const t: Record<string, string> = {};
const ids: Record<string, string> = {};
const auth = (k: string) => ({ authorization: `Bearer ${t[k]}` });
const HOUR = 3600_000;

async function settleMail() {
  await h.jobs.drain();
}

beforeAll(async () => {
  h = await createHarness();
  await createUser(h, 'admin@example.com', ['ADMIN']);
  ids.instructor = (await createUser(h, 'egitmen@example.com', ['INSTRUCTOR'])).id;
  await createUser(h, 'baska-egitmen@example.com', ['INSTRUCTOR']);
  await createUser(h, 'ogrenci@example.com', ['STUDENT']);
  await createUser(h, 'yabanci@example.com', ['STUDENT']);
  for (const [k, e] of [
    ['admin', 'admin@example.com'],
    ['instructor', 'egitmen@example.com'],
    ['other', 'baska-egitmen@example.com'],
    ['student', 'ogrenci@example.com'],
    ['stranger', 'yabanci@example.com'],
  ] as const)
    t[k] = (await mobileLogin(h, e)).accessToken;

  const p = (await h.http().post('/api/v1/admin/programs').set(auth('admin')).send({ title: 'Veri Görselleştirme', slug: 'veri-gorsellestirme', status: 'PUBLISHED', sku: 'VG-1' }).expect(201)).body.data;
  ids.program = p.id;
  ids.cohort = (await h.http().post(`/api/v1/admin/programs/${p.id}/cohorts`).set(auth('admin')).send({ name: 'Ocak', startsAt: new Date(Date.now() + 86400_000).toISOString() }).expect(201)).body.data.id;
});
afterAll(async () => {
  await h.close();
});

describe('Scenarios 3–4 — program curriculum', () => {
  it('builds modules and lessons with instructor scope, ordering and prerequisite rules', async () => {
    const base = `/api/v1/lms/programs/${ids.program}`;
    await h.http().get(`${base}/curriculum`).set(auth('instructor')).expect(403); // not assigned yet
    await h.http().get(`${base}/curriculum`).set(auth('student')).expect(403);
    await h.http().post(`${base}/instructors`).set(auth('instructor')).send({ userId: ids.instructor }).expect(403); // only lms.manage assigns
    await h.http().post(`${base}/instructors`).set(auth('admin')).send({ userId: ids.instructor, role: 'LEAD' }).expect(201);
    expect((await h.http().get('/api/v1/lms/programs').set(auth('instructor')).expect(200)).body.data.map((p: { id: string }) => p.id)).toEqual([ids.program]);
    await h.http().get('/api/v1/lms/programs').set(auth('other')).expect(403);

    const m1 = (await h.http().post(`${base}/modules`).set(auth('instructor')).send({ title: 'Temeller' }).expect(201)).body.data.id;
    const m2 = (await h.http().post(`${base}/modules`).set(auth('instructor')).send({ title: 'İleri' }).expect(201)).body.data.id;
    const lesson = (moduleId: string, title: string, extra: Record<string, unknown> = {}) =>
      h.http().post(`${base}/lessons`).set(auth('instructor')).send({ moduleId, title, status: 'PUBLISHED', ...extra }).expect(201).then((r) => r.body.data.id as string);
    ids.intro = await lesson(m1, 'Giriş', { access: 'PREVIEW', type: 'VIDEO' });
    ids.charts = await lesson(m1, 'Grafik türleri', { type: 'READING', body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Çubuk ve çizgi grafikler.' }] }] } });
    ids.color = await lesson(m2, 'Renk', { prerequisiteIds: [ids.charts] });
    ids.later = await lesson(m2, 'Proje', { availableAfterDays: 7 });
    ids.draft = await lesson(m2, 'Taslak ders', { status: 'DRAFT' });
    ids.optional = await lesson(m2, 'Ek okuma', { isRequired: false });

    // A cycle (charts → color → charts) is refused.
    const cyc = await h.http().put(`/api/v1/lms/lessons/${ids.charts}`).set(auth('instructor')).send({ moduleId: m1, title: 'Grafik türleri', status: 'PUBLISHED', prerequisiteIds: [ids.color] }).expect(400);
    expect(cyc.body.title).toContain('döngü');

    // Reorder: move "Renk" before "Proje" is already true; swap modules and move "Ek okuma" into module 1.
    await h.http().put(`${base}/curriculum/order`).set(auth('instructor')).send({ modules: [{ id: m1, lessonIds: [ids.intro, ids.charts, ids.optional] }, { id: m2, lessonIds: [ids.color, ids.later, ids.draft] }] }).expect(200);
    await h.http().put(`${base}/curriculum/order`).set(auth('instructor')).send({ modules: [{ id: m1, lessonIds: [ids.intro] }] }).expect(400); // stale/incomplete
    const tree = (await h.http().get(`${base}/curriculum`).set(auth('instructor')).expect(200)).body.data;
    expect(tree.modules.map((m: { lessons: { title: string }[] }) => m.lessons.map((l) => l.title))).toEqual([
      ['Giriş', 'Grafik türleri', 'Ek okuma'],
      ['Renk', 'Proje', 'Taslak ders'],
    ]);
  });

  it('stores course files privately and validates video links', async () => {
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
    const m = (await h.http().post(`/api/v1/lms/lessons/${ids.charts}/materials/file`).set(auth('instructor')).field('title', 'Çalışma kâğıdı').attach('file', pdf, 'calisma.pdf').expect(201)).body.data;
    expect(m).toMatchObject({ kind: 'FILE', mime: 'application/pdf', title: 'Çalışma kâğıdı' });
    expect(m).not.toHaveProperty('storageKey');
    ids.material = m.id;
    const row = await h.prisma.lessonMaterial.findUniqueOrThrow({ where: { id: m.id } });
    expect(row.storageKey).toMatch(/^private\/lms\//);
    await h.http().post(`/api/v1/lms/lessons/${ids.charts}/materials/file`).set(auth('instructor')).attach('file', Buffer.from('MZ\x90\x00binary'), 'virus.exe').expect(400);
    await h.http().post(`/api/v1/lms/lessons/${ids.intro}/materials`).set(auth('instructor')).send({ kind: 'VIDEO', title: 'Tanıtım', url: 'https://example.com/video' }).expect(422);
    await h.http().post(`/api/v1/lms/lessons/${ids.intro}/materials`).set(auth('instructor')).send({ kind: 'VIDEO', title: 'Tanıtım', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }).expect(201);
  });
});

describe('Scenario 5 — enrollment and lesson access', () => {
  it('enrolls manually, then opens lessons according to preview, prerequisites, drip and drafts', async () => {
    const base = `/api/v1/lms/programs/${ids.program}`;
    await h.http().post(`${base}/learners`).set(auth('instructor')).send({ email: 'ogrenci@example.com', cohortId: ids.cohort }).expect(403); // instructors cannot enroll
    await h.http().post(`${base}/learners`).set(auth('admin')).send({ email: 'yok@example.com', cohortId: ids.cohort }).expect(404);
    await h.http().post(`${base}/learners`).set(auth('admin')).send({ email: 'ogrenci@example.com' }).expect(400); // cohort required
    ids.enrollment = (await h.http().post(`${base}/learners`).set(auth('admin')).send({ email: 'ogrenci@example.com', cohortId: ids.cohort }).expect(201)).body.data.id;
    await h.http().post(`${base}/learners`).set(auth('admin')).send({ email: 'ogrenci@example.com', cohortId: ids.cohort }).expect(409);

    const dash = (await h.http().get('/api/v1/learn/dashboard').set(auth('student')).expect(200)).body.data;
    expect(dash.programs[0]).toMatchObject({ progressPct: 0, program: { title: 'Veri Görselleştirme' } });

    const view = (await h.http().get(`/api/v1/learn/programs/${ids.program}`).set(auth('student')).expect(200)).body.data;
    const byTitle = Object.fromEntries(view.modules.flatMap((m: { lessons: { title: string; locked: boolean; reason: string | null }[] }) => m.lessons).map((l: { title: string }) => [l.title, l]));
    expect(byTitle['Giriş'].locked).toBe(false);
    expect(byTitle['Renk']).toMatchObject({ locked: true, reason: expect.stringContaining('Grafik türleri') });
    expect(byTitle['Proje']).toMatchObject({ locked: true, reason: expect.stringContaining('açılacak') });
    expect(byTitle['Taslak ders']).toBeUndefined();

    await h.http().get(`/api/v1/learn/programs/${ids.program}`).set(auth('stranger')).expect(403);
    // Free preview works without an account; a normal lesson does not.
    const preview = (await h.http().get(`/api/v1/learn/lessons/${ids.intro}`).expect(200)).body.data;
    expect(preview.materials[0]).toMatchObject({ kind: 'VIDEO', video: { provider: 'youtube', id: 'dQw4w9WgXcQ' } });
    await h.http().get(`/api/v1/learn/lessons/${ids.charts}`).expect(403);
    const locked = (await h.http().get(`/api/v1/learn/lessons/${ids.color}`).set(auth('student')).expect(200)).body.data;
    expect(locked).toMatchObject({ locked: true, body: null, materials: [] });
    await h.http().put(`/api/v1/learn/lessons/${ids.color}/progress`).set(auth('student')).send({ completed: true }).expect(403);

    // Private file: enrolled learner yes, stranger no.
    const file = await h.http().get(`/api/v1/learn/materials/${ids.material}/file`).set(auth('student')).expect(200);
    expect(file.headers['content-disposition']).toContain('attachment');
    expect(file.headers['cache-control']).toContain('no-store');
    await h.http().get(`/api/v1/learn/materials/${ids.material}/file`).set(auth('stranger')).expect(403);
  });
});

describe('Scenario 13 — progress tracking', () => {
  it('counts required published lessons and completes the enrollment at 100 %', async () => {
    const done = (id: string) => h.http().put(`/api/v1/learn/lessons/${id}/progress`).set(auth('student')).send({ completed: true }).expect(200).then((r) => r.body.data.progressPct as number);
    // Required + published: Giriş, Grafik türleri, Renk, Proje → 4 (optional and draft excluded).
    expect(await done(ids.intro!)).toBe(25);
    expect(await done(ids.charts!)).toBe(50);
    expect(await done(ids.color!)).toBe(75); // prerequisite now met
    await h.http().put(`/api/v1/learn/lessons/${ids.later}/progress`).set(auth('student')).send({ completed: true }).expect(403); // drip: day 7
    await h.prisma.enrollment.update({ where: { id: ids.enrollment }, data: { activatedAt: new Date(Date.now() - 8 * 86400_000) } });
    expect(await done(ids.later!)).toBe(100);
    const e = await h.prisma.enrollment.findUniqueOrThrow({ where: { id: ids.enrollment } });
    expect(e).toMatchObject({ status: 'COMPLETED', progressPct: 100 });
    expect(e.completedAt).not.toBeNull();
    // Video position is remembered.
    await h.http().put(`/api/v1/learn/lessons/${ids.intro}/progress`).set(auth('student')).send({ positionS: 95 }).expect(200);
    expect((await h.http().get(`/api/v1/learn/lessons/${ids.intro}`).set(auth('student')).expect(200)).body.data).toMatchObject({ completed: true, lastPositionS: 95 });
  });
});

describe('Live sessions, attendance, announcements', () => {
  it('reveals the join link only near the start, notifies on reschedule/cancel, sends reminders once and exports ICS', async () => {
    const base = `/api/v1/lms/programs/${ids.program}`;
    const start = new Date(Date.now() + 20 * HOUR);
    const s = (await h.http().post(`${base}/sessions`).set(auth('instructor')).send({ cohortId: ids.cohort, lessonId: ids.color, title: 'Renk atölyesi', startsAt: start, endsAt: new Date(start.getTime() + 2 * HOUR), joinUrl: 'https://meet.example.com/abc' }).expect(201)).body.data;
    expect(s).not.toHaveProperty('joinUrl');
    expect((await h.prisma.liveSession.findUniqueOrThrow({ where: { id: s.id } })).joinUrlEnc).not.toContain('meet.example.com');
    await h.http().post(`${base}/sessions`).set(auth('instructor')).send({ cohortId: ids.cohort, title: 'x', startsAt: start, endsAt: start, joinUrl: 'http://insecure' }).expect(422);

    let cal = (await h.http().get('/api/v1/learn/calendar').set(auth('student')).expect(200)).body.data;
    expect(cal[0]).toMatchObject({ title: 'Renk atölyesi', joinUrl: null, hasJoinUrl: true });

    // Reminders: within 24 h → one "tomorrow" mail, never twice.
    const delivery = h.app.get(DeliveryService);
    const before = h.mail.outbox.length;
    expect(await delivery.sendReminders()).toBe(1);
    expect(await delivery.sendReminders()).toBe(0);
    await settleMail();
    expect(h.mail.outbox.slice(before).map((m) => m.subject)).toEqual(['Yarın canlı dersiniz var: Renk atölyesi']);

    // Reschedule to 10 minutes from now: learners are told, and the link is now visible.
    const soon = new Date(Date.now() + 10 * 60_000);
    await h.http().put(`${base}/sessions/${s.id}`).set(auth('instructor')).send({ cohortId: ids.cohort, lessonId: ids.color, title: 'Renk atölyesi', startsAt: soon, endsAt: new Date(soon.getTime() + HOUR), joinUrl: 'https://meet.example.com/abc' }).expect(200);
    await settleMail();
    expect(h.mail.outbox.at(-1)!.subject).toBe('Ders saati değişti: Renk atölyesi');
    cal = (await h.http().get('/api/v1/learn/calendar').set(auth('student')).expect(200)).body.data;
    expect(cal[0]).toMatchObject({ joinUrl: 'https://meet.example.com/abc' });
    await h.http().get('/api/v1/learn/calendar').set(auth('stranger')).expect(200).expect((r) => expect(r.body.data).toEqual([]));

    const ics = await h.http().get(`/api/v1/learn/sessions/${s.id}/ics`).set(auth('student')).expect(200);
    expect(ics.headers['content-type']).toContain('text/calendar');
    expect(ics.text).toContain('BEGIN:VEVENT');
    expect(ics.text).toContain('SUMMARY:Renk atölyesi — Veri Görselleştirme');
    expect(ics.text).not.toContain('meet.example.com'); // links stay behind the login
    await h.http().get(`/api/v1/learn/sessions/${s.id}/ics`).set(auth('stranger')).expect(404);

    // Attendance.
    const roster = (await h.http().get(`${base}/sessions/${s.id}/attendance`).set(auth('instructor')).expect(200)).body.data;
    expect(roster).toEqual([expect.objectContaining({ enrollmentId: ids.enrollment, status: null })]);
    await h.http().put(`${base}/sessions/${s.id}/attendance`).set(auth('instructor')).send({ records: [{ enrollmentId: ids.enrollment, status: 'LATE' }] }).expect(200);
    await h.http().put(`${base}/sessions/${s.id}/attendance`).set(auth('other')).send({ records: [{ enrollmentId: ids.enrollment, status: 'PRESENT' }] }).expect(403);
    const learners = (await h.http().get(`${base}/learners`).set(auth('instructor')).expect(200)).body.data;
    expect(learners[0]).toMatchObject({ attended: 1, progressPct: 100, status: 'COMPLETED' });

    // Cancellation.
    const s2 = (await h.http().post(`${base}/sessions`).set(auth('instructor')).send({ cohortId: ids.cohort, title: 'Soru-cevap', startsAt: new Date(Date.now() + 48 * HOUR), endsAt: new Date(Date.now() + 49 * HOUR) }).expect(201)).body.data;
    await h.http().post(`${base}/sessions/${s2.id}/cancel`).set(auth('instructor')).send({ reason: 'Eğitmen hastalandı' }).expect(201);
    await settleMail();
    expect(h.mail.outbox.at(-1)!.subject).toBe('Ders iptal edildi: Soru-cevap');
    const feed = await h.http().get('/api/v1/learn/calendar.ics').set(auth('student')).expect(200);
    expect(feed.text).toContain('STATUS:CANCELLED');
  });

  it('publishes announcements to the learner dashboard and optionally by e-mail', async () => {
    const base = `/api/v1/lms/programs/${ids.program}`;
    await h.http().post(`${base}/announcements`).set(auth('instructor')).send({ title: 'Hoş geldiniz', body: 'İlk ders salı.', notify: true }).expect(201);
    await settleMail();
    // Learners who already completed the lessons are still informed.
    expect(h.mail.outbox.at(-1)).toMatchObject({ to: 'ogrenci@example.com', subject: 'Veri Görselleştirme: Hoş geldiniz' });
    const dash = (await h.http().get('/api/v1/learn/dashboard').set(auth('student')).expect(200)).body.data;
    expect(dash.announcements[0]).toMatchObject({ title: 'Hoş geldiniz', program: 'Veri Görselleştirme' });
  });
});
