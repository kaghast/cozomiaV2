import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, createUser, type Harness, mobileLogin } from './harness.js';

let h: Harness;
const t: Record<string, string> = {};
const ids: Record<string, string> = {};
const auth = (k: string) => ({ authorization: `Bearer ${t[k]}` });

interface QView {
  id: string;
  type: string;
  prompt: string;
  options: { id: string; label: string; isCorrect?: boolean }[];
}

/** Answers every question of an attempt; `right` = which ones to get right. */
function answersFor(questions: QView[], right: (q: QView) => boolean, correct: Record<string, string[]>) {
  return questions.map((q) => {
    if (q.type === 'LONG_TEXT') return { questionId: q.id, text: 'Grafiği okuyucuya göre seçerim.' };
    if (q.type === 'SHORT_TEXT') return { questionId: q.id, text: right(q) ? 'Pasta Grafiği' : 'bilmiyorum' };
    if (q.type === 'RATING' || q.type === 'LIKERT') return { questionId: q.id, numberValue: 4 };
    const ok = correct[q.prompt]!;
    const chosen = right(q) ? q.options.filter((o) => ok.includes(o.label)) : q.options.filter((o) => !ok.includes(o.label)).slice(0, 1);
    return { questionId: q.id, optionIds: chosen.map((o) => o.id) };
  });
}

const TEMPLATE = {
  title: 'Görselleştirme temelleri',
  questions: [
    { type: 'SINGLE', prompt: 'Zaman serisi için en uygun grafik?', points: 2, outcomeTag: 'grafik-secimi', pairKey: 'q1', options: [{ label: 'Çizgi', isCorrect: true }, { label: 'Pasta' }, { label: 'Radar' }] },
    { type: 'MULTI', prompt: 'Hangileri renk erişilebilirliğine yardımcı olur?', points: 2, outcomeTag: 'renk', pairKey: 'q2', options: [{ label: 'Doku', isCorrect: true }, { label: 'Etiket', isCorrect: true }, { label: 'Kırmızı-yeşil' }] },
    { type: 'SHORT_TEXT', prompt: 'Parça-bütün ilişkisini gösteren grafik?', points: 1, outcomeTag: 'grafik-secimi', acceptedAnswers: ['pasta grafiği', 'pasta'] },
    { type: 'LONG_TEXT', prompt: 'Bir grafik seçerken nelere dikkat edersiniz?', points: 5, outcomeTag: 'yorum' },
  ],
};
const CORRECT = { 'Zaman serisi için en uygun grafik?': ['Çizgi'], 'Hangileri renk erişilebilirliğine yardımcı olur?': ['Doku', 'Etiket'] };

beforeAll(async () => {
  h = await createHarness();
  await createUser(h, 'admin@example.com', ['ADMIN']);
  ids.instructor = (await createUser(h, 'egitmen@example.com', ['INSTRUCTOR'])).id;
  await createUser(h, 'ece@example.com', ['STUDENT']);
  await createUser(h, 'mert@example.com', ['STUDENT']);
  for (const [k, e] of [
    ['admin', 'admin@example.com'],
    ['instructor', 'egitmen@example.com'],
    ['ece', 'ece@example.com'],
    ['mert', 'mert@example.com'],
  ] as const)
    t[k] = (await mobileLogin(h, e)).accessToken;

  const p = (await h.http().post('/api/v1/admin/programs').set(auth('admin')).send({ title: 'Veri Hikâyeciliği', slug: 'veri-hikayeciligi', status: 'PUBLISHED', sku: 'VH-1' }).expect(201)).body.data;
  ids.program = p.id;
  ids.cohort = (await h.http().post(`/api/v1/admin/programs/${p.id}/cohorts`).set(auth('admin')).send({ name: 'Şubat' }).expect(201)).body.data.id;
  await h.http().post(`/api/v1/lms/programs/${p.id}/instructors`).set(auth('admin')).send({ userId: ids.instructor }).expect(201);
  const base = `/api/v1/lms/programs/${p.id}`;
  const m = (await h.http().post(`${base}/modules`).set(auth('instructor')).send({ title: 'Modül' }).expect(201)).body.data.id;
  ids.reading = (await h.http().post(`${base}/lessons`).set(auth('instructor')).send({ moduleId: m, title: 'Okuma', status: 'PUBLISHED' }).expect(201)).body.data.id;
  ids.quizLesson = (await h.http().post(`${base}/lessons`).set(auth('instructor')).send({ moduleId: m, title: 'Kısa test', type: 'QUIZ', status: 'PUBLISHED' }).expect(201)).body.data.id;
  ids.homework = (await h.http().post(`${base}/lessons`).set(auth('instructor')).send({ moduleId: m, title: 'Proje ödevi', type: 'ASSIGNMENT', status: 'PUBLISHED' }).expect(201)).body.data.id;
  for (const email of ['ece@example.com', 'mert@example.com']) await h.http().post(`${base}/learners`).set(auth('admin')).send({ email, cohortId: ids.cohort }).expect(201);
});
afterAll(async () => {
  await h.close();
});

describe('Scenario 11 — pre-test', () => {
  it('serves questions without answers, enforces required answers, auto-scores and leaves free text to staff', async () => {
    await h.http().post('/api/v1/lms/assessment-templates').set(auth('ece')).send(TEMPLATE).expect(403);
    const bad = await h.http().post('/api/v1/lms/assessment-templates').set(auth('instructor')).send({ title: 'x', questions: [{ type: 'SINGLE', prompt: 'S?', options: [{ label: 'a' }, { label: 'b' }] }] }).expect(422);
    expect(bad.body.errors[0].message).toContain('Doğru seçeneği');
    ids.template = (await h.http().post('/api/v1/lms/assessment-templates').set(auth('instructor')).send(TEMPLATE).expect(201)).body.data.id;
    ids.pre = (await h.http().post(`/api/v1/lms/programs/${ids.program}/assessments`).set(auth('instructor')).send({ templateId: ids.template, purpose: 'PRE_TEST', title: 'Ön test', isPublished: true }).expect(201)).body.data.id;

    const list = (await h.http().get(`/api/v1/learn/programs/${ids.program}/assessments`).set(auth('ece')).expect(200)).body.data;
    expect(list[0]).toMatchObject({ title: 'Ön test', purpose: 'PRE_TEST', canStart: true, attemptsUsed: 0 });

    const attempt = (await h.http().post(`/api/v1/learn/assessments/${ids.pre}/attempts`).set(auth('ece')).expect(201)).body.data;
    expect(JSON.stringify(attempt.questions)).not.toContain('isCorrect');
    expect(JSON.stringify(attempt.questions)).not.toContain('acceptedAnswers');
    const again = (await h.http().post(`/api/v1/learn/assessments/${ids.pre}/attempts`).set(auth('ece')).expect(201)).body.data;
    expect(again.id).toBe(attempt.id); // resume, not a second attempt

    const missing = await h.http().post(`/api/v1/learn/attempts/${attempt.id}/submit`).set(auth('ece')).expect(422);
    expect(missing.body.title).toContain('zorunlu');
    await h.http().put(`/api/v1/learn/attempts/${attempt.id}/answers`).set(auth('mert')).send({ answers: [] }).expect(404); // not his attempt
    // Ece: gets the single-choice right only.
    await h.http().put(`/api/v1/learn/attempts/${attempt.id}/answers`).set(auth('ece')).send({ answers: answersFor(attempt.questions, (q) => q.type === 'SINGLE', CORRECT) }).expect(200);
    const submitted = (await h.http().post(`/api/v1/learn/attempts/${attempt.id}/submit`).set(auth('ece')).expect(201)).body.data;
    expect(submitted.status).toBe('SUBMITTED'); // long answer waits for staff
    expect(submitted.result).toBeNull();
    await h.http().post(`/api/v1/learn/assessments/${ids.pre}/attempts`).set(auth('ece')).expect(409); // 1 attempt

    // Staff grade the long answer → GRADED: (2 + 0 + 0 + 1) / 10 = 30 %.
    const queue = (await h.http().get(`/api/v1/lms/programs/${ids.program}/attempts?status=SUBMITTED`).set(auth('instructor')).expect(200)).body.data;
    expect(queue.map((a: { id: string }) => a.id)).toContain(attempt.id);
    const detail = (await h.http().get(`/api/v1/lms/programs/${ids.program}/attempts/${attempt.id}`).set(auth('instructor')).expect(200)).body.data;
    const longQ = detail.questions.find((q: QView) => q.type === 'LONG_TEXT');
    await h.http().put(`/api/v1/lms/programs/${ids.program}/attempts/${attempt.id}/grade`).set(auth('instructor')).send({ grades: [{ questionId: longQ.id, score: 9 }] }).expect(400); // > points
    // An unlisted short answer ("bilmiyorum") is also left to staff rather than marked wrong.
    const shortQ = detail.questions.find((q: QView) => q.type === 'SHORT_TEXT');
    const partial = (await h.http().put(`/api/v1/lms/programs/${ids.program}/attempts/${attempt.id}/grade`).set(auth('instructor')).send({ grades: [{ questionId: longQ.id, score: 1 }] }).expect(200)).body.data;
    expect(partial.status).toBe('SUBMITTED');
    const graded = (await h.http().put(`/api/v1/lms/programs/${ids.program}/attempts/${attempt.id}/grade`).set(auth('instructor')).send({ grades: [{ questionId: shortQ.id, score: 0 }] }).expect(200)).body.data;
    expect(graded).toMatchObject({ status: 'GRADED', finalScore: 3, maxScore: 10, scorePct: 30 });

    // Mert takes it too (all right except the long answer, graded 4) → 90 %.
    const m = (await h.http().post(`/api/v1/learn/assessments/${ids.pre}/attempts`).set(auth('mert')).expect(201)).body.data;
    await h.http().put(`/api/v1/learn/attempts/${m.id}/answers`).set(auth('mert')).send({ answers: answersFor(m.questions, () => true, CORRECT) }).expect(200);
    await h.http().post(`/api/v1/learn/attempts/${m.id}/submit`).set(auth('mert')).expect(201);
    await h.http().put(`/api/v1/lms/programs/${ids.program}/attempts/${m.id}/grade`).set(auth('instructor')).send({ grades: [{ questionId: longQ.id, score: 4 }] }).expect(200);
  });

  it('locks a used template and versions it instead of editing', async () => {
    const tpl = (await h.http().get(`/api/v1/lms/assessment-templates/${ids.template}`).set(auth('instructor')).expect(200)).body.data;
    expect(tpl.isLocked).toBe(true);
    await h.http().put(`/api/v1/lms/assessment-templates/${ids.template}`).set(auth('instructor')).send(TEMPLATE).expect(409);
    const v2 = (await h.http().post(`/api/v1/lms/assessment-templates/${ids.template}/versions`).set(auth('instructor')).expect(201)).body.data;
    expect(v2).toMatchObject({ version: 2, rootId: ids.template, isLocked: false });
    expect(v2.questions).toHaveLength(4);
    ids.templateV2 = v2.id;
    const library = (await h.http().get('/api/v1/lms/assessment-templates').set(auth('instructor')).expect(200)).body.data;
    expect(library.map((x: { id: string }) => x.id)).toEqual([v2.id]); // newest version only
  });
});

describe('Scenario 12 — post-test and pre/post report', () => {
  it('compares pre and post scores per learner and per learning outcome; satisfaction stays separate', async () => {
    ids.post = (await h.http().post(`/api/v1/lms/programs/${ids.program}/assessments`).set(auth('instructor')).send({ templateId: ids.templateV2, purpose: 'POST_TEST', title: 'Son test', isPublished: true, passScore: 60, maxAttempts: 2 }).expect(201)).body.data.id;
    const a = (await h.http().post(`/api/v1/learn/assessments/${ids.post}/attempts`).set(auth('ece')).expect(201)).body.data;
    await h.http().put(`/api/v1/learn/attempts/${a.id}/answers`).set(auth('ece')).send({ answers: answersFor(a.questions, () => true, CORRECT) }).expect(200);
    await h.http().post(`/api/v1/learn/attempts/${a.id}/submit`).set(auth('ece')).expect(201);
    const longQ = a.questions.find((q: QView) => q.type === 'LONG_TEXT');
    await h.http().put(`/api/v1/lms/programs/${ids.program}/attempts/${a.id}/grade`).set(auth('instructor')).send({ grades: [{ questionId: longQ.id, score: 5 }] }).expect(200);
    const view = (await h.http().get(`/api/v1/learn/attempts/${a.id}`).set(auth('ece')).expect(200)).body.data;
    expect(view.result).toMatchObject({ scorePct: 100, passed: true });
    expect(view.questions[0].options.some((o: { isCorrect?: boolean }) => o.isCorrect)).toBe(true); // revealed after grading

    const r = (await h.http().get(`/api/v1/lms/programs/${ids.program}/reports/pre-post`).set(auth('instructor')).expect(200)).body.data;
    const ece = r.learners.find((l: { email: string }) => l.email === 'ece@example.com');
    expect(ece).toMatchObject({ pre: 30, post: 100, delta: 70 });
    expect(r.summary).toMatchObject({ learners: 2, paired: 1 });
    const choice = r.outcomes.find((o: { tag: string }) => o.tag === 'grafik-secimi');
    expect(choice.postAvg).toBeGreaterThan(choice.preAvg);
    const csv = await h.http().get(`/api/v1/lms/programs/${ids.program}/reports/pre-post?format=csv`).set(auth('instructor')).expect(200);
    expect(csv.text).toContain('ece@example.com;30;100;70');
    await h.http().get(`/api/v1/lms/programs/${ids.program}/reports/pre-post`).set(auth('ece')).expect(403);

    // Anonymous satisfaction survey: averages and comments without identities, never in learning scores.
    const sTpl = (await h.http().post('/api/v1/lms/assessment-templates').set(auth('instructor')).send({ title: 'Memnuniyet', questions: [{ type: 'RATING', prompt: 'Genel memnuniyet', scaleMax: 5 }, { type: 'LIKERT', prompt: 'Tavsiye ederim' }, { type: 'LONG_TEXT', prompt: 'Önerileriniz', required: false, points: 0 }] }).expect(201)).body.data;
    const survey = (await h.http().post(`/api/v1/lms/programs/${ids.program}/assessments`).set(auth('instructor')).send({ templateId: sTpl.id, purpose: 'SATISFACTION', title: 'Memnuniyet anketi', isPublished: true, isAnonymous: true, passScore: 50 }).expect(201)).body.data;
    expect(survey.passScore).toBeNull();
    for (const [k, rating, comment] of [
      ['ece', 5, 'Harikaydı'],
      ['mert', 3, ''],
    ] as const) {
      const s = (await h.http().post(`/api/v1/learn/assessments/${survey.id}/attempts`).set(auth(k)).expect(201)).body.data;
      const [rq, lq, cq] = s.questions;
      await h.http().put(`/api/v1/learn/attempts/${s.id}/answers`).set(auth(k)).send({ answers: [{ questionId: rq.id, numberValue: rating }, { questionId: lq.id, numberValue: 4 }, { questionId: cq.id, text: comment }] }).expect(200);
      await h.http().put(`/api/v1/learn/attempts/${s.id}/answers`).set(auth(k)).send({ answers: [{ questionId: rq.id, numberValue: 9 }] }).expect(400); // out of scale
      expect((await h.http().post(`/api/v1/learn/attempts/${s.id}/submit`).set(auth(k)).expect(201)).body.data.status).toBe('GRADED');
    }
    const sat = (await h.http().get(`/api/v1/lms/programs/${ids.program}/reports/satisfaction/${survey.id}`).set(auth('instructor')).expect(200)).body.data;
    expect(sat.respondents).toBe(2);
    expect(sat.questions[0]).toMatchObject({ average: 4, distribution: [0, 0, 1, 0, 1] });
    expect(sat.questions[2].comments).toEqual([{ text: 'Harikaydı', email: null }]);
    const attempts = (await h.http().get(`/api/v1/lms/programs/${ids.program}/attempts?assessmentId=${survey.id}`).set(auth('instructor')).expect(200)).body.data;
    expect(attempts.every((x: { learner: unknown }) => x.learner === null)).toBe(true);
    const again = (await h.http().get(`/api/v1/lms/programs/${ids.program}/reports/pre-post`).set(auth('instructor')).expect(200)).body.data;
    expect(again.learners.find((l: { email: string }) => l.email === 'ece@example.com')).toMatchObject({ post: 100 }); // unaffected
  });

  it('enforces time limits by submitting late attempts automatically', async () => {
    const timed = (await h.http().post(`/api/v1/lms/programs/${ids.program}/assessments`).set(auth('instructor')).send({ templateId: ids.templateV2, purpose: 'LESSON_QUIZ', lessonId: ids.quizLesson, title: 'Hızlı test', isPublished: true, timeLimitMinutes: 1, maxAttempts: 2, passScore: 50 }).expect(201)).body.data;
    const a = (await h.http().post(`/api/v1/learn/assessments/${timed.id}/attempts`).set(auth('mert')).expect(201)).body.data;
    expect(a.deadline).not.toBeNull();
    await h.prisma.assessmentAttempt.update({ where: { id: a.id }, data: { startedAt: new Date(Date.now() - 5 * 60_000) } });
    const late = await h.http().put(`/api/v1/learn/attempts/${a.id}/answers`).set(auth('mert')).send({ answers: [] }).expect(409);
    expect(late.body.title).toContain('Süre doldu');
    expect((await h.prisma.assessmentAttempt.findUniqueOrThrow({ where: { id: a.id } })).status).not.toBe('IN_PROGRESS');

    // Second try passes the quiz → its lesson is completed automatically.
    const b = (await h.http().post(`/api/v1/learn/assessments/${timed.id}/attempts`).set(auth('mert')).expect(201)).body.data;
    expect(b.attemptNo).toBe(2);
    await h.http().put(`/api/v1/learn/attempts/${b.id}/answers`).set(auth('mert')).send({ answers: answersFor(b.questions, () => true, CORRECT) }).expect(200);
    await h.http().post(`/api/v1/learn/attempts/${b.id}/submit`).set(auth('mert')).expect(201);
    const longQ = b.questions.find((q: QView) => q.type === 'LONG_TEXT');
    await h.http().put(`/api/v1/lms/programs/${ids.program}/attempts/${b.id}/grade`).set(auth('instructor')).send({ grades: [{ questionId: longQ.id, score: 5 }] }).expect(200);
    const enrollment = await h.prisma.enrollment.findFirstOrThrow({ where: { user: { email: 'mert@example.com' } } });
    const progress = await h.prisma.lessonProgress.findUnique({ where: { enrollmentId_lessonId: { enrollmentId: enrollment.id, lessonId: ids.quizLesson! } } });
    expect(progress?.status).toBe('COMPLETED');
  });
});

describe('Assignments and grading', () => {
  it('accepts allowed submission types, supports return-and-resubmit, grades and completes the lesson', async () => {
    const base = `/api/v1/lms/programs/${ids.program}`;
    ids.assignment = (await h.http().post(`${base}/assignments`).set(auth('instructor')).send({ lessonId: ids.homework, title: 'Pano tasarla', submissionTypes: ['TEXT', 'FILE'], maxScore: 20, passScore: 12, maxAttempts: 2 }).expect(201)).body.data.id;
    const mine = (await h.http().get(`/api/v1/learn/lessons/${ids.homework}/assignments`).set(auth('ece')).expect(200)).body.data;
    expect(mine[0]).toMatchObject({ title: 'Pano tasarla', canSubmit: true, attemptsLeft: 2 });

    await h.http().post(`/api/v1/learn/assignments/${ids.assignment}/submissions`).set(auth('ece')).field('link', 'https://example.com/pano').expect(400); // links not accepted
    await h.http().post(`/api/v1/learn/assignments/${ids.assignment}/submissions`).set(auth('ece')).field('text', '').expect(400); // empty
    const s1 = (await h.http().post(`/api/v1/learn/assignments/${ids.assignment}/submissions`).set(auth('ece')).field('text', 'İlk taslak').expect(201)).body.data;
    await h.http().post(`/api/v1/learn/assignments/${ids.assignment}/submissions`).set(auth('ece')).field('text', 'Tekrar').expect(409); // under review

    await h.http().put(`${base}/submissions/${s1.id}/grade`).set(auth('instructor')).send({ status: 'RETURNED', feedback: 'Eksenleri etiketle.' }).expect(200);
    await h.jobs.drain();
    expect(h.mail.outbox.at(-1)!.subject).toContain('düzeltme için geri gönderildi');
    const pdf = Buffer.from('%PDF-1.4\n%%EOF');
    const s2 = (await h.http().post(`/api/v1/learn/assignments/${ids.assignment}/submissions`).set(auth('ece')).field('text', 'Düzeltilmiş').attach('file', pdf, 'pano.pdf').expect(201)).body.data;
    expect(s2).toMatchObject({ attemptNo: 2, mime: 'application/pdf' });
    expect(s2).not.toHaveProperty('fileKey');
    expect((await h.http().get(`/api/v1/learn/submissions/${s2.id}/file`).set(auth('ece')).expect(200)).body).toBeTruthy();
    await h.http().get(`/api/v1/learn/submissions/${s2.id}/file`).set(auth('mert')).expect(404);
    await h.http().get(`${base}/submissions/${s2.id}/file`).set(auth('instructor')).expect(200);

    await h.http().put(`${base}/submissions/${s2.id}/grade`).set(auth('instructor')).send({ status: 'GRADED', score: 25 }).expect(400); // > max
    await h.http().put(`${base}/submissions/${s2.id}/grade`).set(auth('instructor')).send({ status: 'GRADED', score: 16, feedback: 'Güzel.' }).expect(200);
    const enrollment = await h.prisma.enrollment.findFirstOrThrow({ where: { user: { email: 'ece@example.com' } } });
    expect((await h.prisma.lessonProgress.findUnique({ where: { enrollmentId_lessonId: { enrollmentId: enrollment.id, lessonId: ids.homework! } } }))?.status).toBe('COMPLETED');
    const after = (await h.http().get(`/api/v1/learn/lessons/${ids.homework}/assignments`).set(auth('ece')).expect(200)).body.data[0];
    expect(after).toMatchObject({ canSubmit: false });
    expect(after.submissions[0]).toMatchObject({ status: 'GRADED', score: 16, feedback: 'Güzel.' });
  });
});

describe('Certificates', () => {
  it('issues automatically when the rule is met, verifies publicly, renders a PDF and can be revoked', async () => {
    const base = `/api/v1/lms/programs/${ids.program}`;
    await h.http().put(`${base}/certificates/settings`).set(auth('instructor')).send({ certificateEnabled: true, minProgressPct: 100, minPostTestPct: 60 }).expect(403); // lms.manage only
    await h.http().put(`${base}/certificates/settings`).set(auth('admin')).send({ certificateEnabled: true, minProgressPct: 100, minPostTestPct: 60, certificateHours: 12 }).expect(200);

    // Ece: assignment + post test done; reading and quiz lessons left.
    let status = (await h.http().get(`/api/v1/learn/programs/${ids.program}/certificate`).set(auth('ece')).expect(200)).body.data;
    expect(status.certificate).toBeNull();
    expect(status.check.conditions.map((c: { key: string; met: boolean }) => [c.key, c.met])).toEqual([
      ['progress', false],
      ['postTest', true],
    ]);
    for (const l of [ids.reading, ids.quizLesson]) await h.http().put(`/api/v1/learn/lessons/${l}/progress`).set(auth('ece')).send({ completed: true }).expect(200);
    status = (await h.http().get(`/api/v1/learn/programs/${ids.program}/certificate`).set(auth('ece')).expect(200)).body.data;
    expect(status.certificate.serial).toMatch(/^CZ-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    await h.jobs.drain();
    expect(h.mail.outbox.some((m) => m.to === 'ece@example.com' && m.subject.startsWith('Sertifikanız hazır'))).toBe(true);

    // Mert has no post-test → no certificate even at 100 % progress.
    for (const l of [ids.reading, ids.homework]) await h.http().put(`/api/v1/learn/lessons/${l}/progress`).set(auth('mert')).send({ completed: true }).expect(200);
    expect((await h.http().get(`/api/v1/learn/programs/${ids.program}/certificate`).set(auth('mert')).expect(200)).body.data.certificate).toBeNull();

    const serial = status.certificate.serial;
    const pub = (await h.http().get(`/api/v1/public/certificates/${serial}`).expect(200)).body.data;
    expect(pub).toMatchObject({ valid: true, programTitle: 'Veri Hikâyeciliği', hours: 12, recipientName: 'Test Kullanıcı' });
    await h.http().get('/api/v1/public/certificates/CZ-XXXX-XXXX').expect(404);
    await h.http().get('/api/v1/public/certificates/bad').expect(404);

    const pdf = await h.http().get(`/api/v1/learn/certificates/${status.certificate.id}/pdf`).set(auth('ece')).buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    }).expect(200);
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    await h.http().get(`/api/v1/learn/certificates/${status.certificate.id}/pdf`).set(auth('mert')).expect(404);

    await h.http().post(`/api/v1/lms/certificates/${status.certificate.id}/revoke`).set(auth('admin')).send({ reason: 'Hatalı kayıt' }).expect(201);
    expect((await h.http().get(`/api/v1/public/certificates/${serial}`).expect(200)).body.data).toMatchObject({ valid: false });
    await expect(h.prisma.certificate.delete({ where: { id: status.certificate.id } })).rejects.toThrow(); // never deleted
  });
});
