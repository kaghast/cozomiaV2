'use client';

import { QUESTION_TYPE_LABELS, QUESTION_TYPES } from '@cozomia/validation';
import { Alert, Badge, Button, Card, CardBody, CardHeader, CardTitle, Checkbox, EmptyState, Field, Input, Select, Spinner, Table, Td, Textarea, Th } from '@cozomia/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/lib/api/client';
import { ApiError, errorMessage } from '@/lib/api/errors';

type QType = (typeof QUESTION_TYPES)[number];
interface QuestionDraft {
  type: QType;
  prompt: string;
  required: boolean;
  points: number;
  outcomeTag: string;
  pairKey: string;
  options: { label: string; isCorrect: boolean }[];
  scaleMax: number;
  acceptedAnswers: string;
}
interface TemplateRow {
  id: string;
  title: string;
  description: string | null;
  version: number;
  isLocked: boolean;
  updatedAt: string;
  _count: { questions: number; assessments: number };
}
interface TemplateFull extends Omit<TemplateRow, '_count'> {
  questions: { type: QType; prompt: string; required: boolean; points: number; outcomeTag: string | null; pairKey: string | null; config: { max?: number; acceptedAnswers?: string[] } | null; options: { label: string; isCorrect: boolean }[] }[];
}

export function useTemplates() {
  return useQuery({ queryKey: ['lms', 'templates'], queryFn: () => api<{ data: TemplateRow[] }>('/lms/assessment-templates').then((r) => r.data) });
}

const blank = (type: QType = 'SINGLE'): QuestionDraft => ({
  type,
  prompt: '',
  required: true,
  points: type === 'RATING' || type === 'LIKERT' ? 0 : 1,
  outcomeTag: '',
  pairKey: '',
  options: type === 'SINGLE' || type === 'MULTI' ? [{ label: '', isCorrect: true }, { label: '', isCorrect: false }] : type === 'TRUE_FALSE' ? [{ label: 'Doğru', isCorrect: true }, { label: 'Yanlış', isCorrect: false }] : [],
  scaleMax: 5,
  acceptedAnswers: '',
});

export function TemplateLibrary() {
  const qc = useQueryClient();
  const list = useTemplates();
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const version = useMutation({
    mutationFn: (id: string) => api<{ data: { id: string } }>(`/lms/assessment-templates/${id}/versions`, { method: 'POST' }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['lms', 'templates'] });
      setEditing(r.data.id);
    },
  });
  return (
    <div className="grid gap-6">
      {!editing ? (
        <div className="flex justify-end">
          <Button onClick={() => setEditing('new')}>Yeni şablon</Button>
        </div>
      ) : (
        <TemplateEditor
          key={editing}
          id={editing === 'new' ? null : editing}
          onDone={() => {
            setEditing(null);
            void qc.invalidateQueries({ queryKey: ['lms', 'templates'] });
          }}
        />
      )}
      {version.error ? <Alert tone="danger">{errorMessage(version.error)}</Alert> : null}
      <Card>
        {list.isPending ? <Spinner className="m-6 size-6" /> : null}
        {list.error ? <Alert tone="danger">{errorMessage(list.error)}</Alert> : null}
        {list.data && !list.data.length ? <EmptyState title="Henüz şablon yok">Ön test, son test, ders testi ve anketler için soru setleri burada hazırlanır.</EmptyState> : null}
        {list.data?.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Şablon</Th>
                <Th className="text-right">Soru</Th>
                <Th className="text-right">Kullanım</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {list.data.map((t) => (
                <tr key={t.id}>
                  <Td>
                    <span className="font-medium">{t.title}</span> <span className="text-xs text-muted">s{t.version}</span>
                    {t.isLocked ? (
                      <Badge tone="warning" className="ml-2">
                        Kilitli
                      </Badge>
                    ) : null}
                  </Td>
                  <Td className="text-right tabular-nums">{t._count.questions}</Td>
                  <Td className="text-right tabular-nums">{t._count.assessments}</Td>
                  <Td className="whitespace-nowrap text-right">
                    {t.isLocked ? (
                      <Button size="sm" variant="ghost" onClick={() => version.mutate(t.id)} loading={version.isPending}>
                        Yeni sürüm oluştur
                      </Button>
                    ) : (
                      <Button size="sm" variant="ghost" onClick={() => setEditing(t.id)}>
                        Düzenle
                      </Button>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : null}
      </Card>
      <p className="text-xs text-muted">Yanıt alınmış şablonlar kilitlenir; değişiklik için yeni sürüm oluşturulur. Değerlendirmeler kullandıkları sürüme bağlı kalır, böylece raporlar bozulmaz.</p>
    </div>
  );
}

function TemplateEditor({ id, onDone }: { id: string | null; onDone: () => void }) {
  const q = useQuery({ queryKey: ['lms', 'template', id], enabled: Boolean(id), queryFn: () => api<{ data: TemplateFull }>(`/lms/assessment-templates/${id}`).then((r) => r.data) });
  if (id && q.isPending) return <Spinner className="size-6" />;
  if (q.error) return <Alert tone="danger">{errorMessage(q.error)}</Alert>;
  return <TemplateForm id={id} template={q.data} onDone={onDone} />;
}

function TemplateForm({ id, template, onDone }: { id: string | null; template?: TemplateFull; onDone: () => void }) {
  const [title, setTitle] = useState(template?.title ?? '');
  const [description, setDescription] = useState(template?.description ?? '');
  const [questions, setQuestions] = useState<QuestionDraft[]>(
    template?.questions.map((x) => ({
      type: x.type,
      prompt: x.prompt,
      required: x.required,
      points: x.points,
      outcomeTag: x.outcomeTag ?? '',
      pairKey: x.pairKey ?? '',
      options: x.options.map((o) => ({ label: o.label, isCorrect: o.isCorrect })),
      scaleMax: x.config?.max ?? 5,
      acceptedAnswers: (x.config?.acceptedAnswers ?? []).join('\n'),
    })) ?? [blank()],
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: () =>
      api(id ? `/lms/assessment-templates/${id}` : '/lms/assessment-templates', {
        method: id ? 'PUT' : 'POST',
        body: {
          title,
          description,
          questions: questions.map((x) => ({
            type: x.type,
            prompt: x.prompt,
            required: x.required,
            points: x.points,
            outcomeTag: x.outcomeTag,
            pairKey: x.pairKey,
            options: x.options,
            ...(x.type === 'RATING' ? { scaleMax: x.scaleMax } : {}),
            ...(x.type === 'SHORT_TEXT' && x.acceptedAnswers.trim() ? { acceptedAnswers: x.acceptedAnswers.split('\n').map((s) => s.trim()).filter(Boolean) } : {}),
          })),
        },
      }),
    onSuccess: onDone,
    onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors : {}),
  });
  const set = (i: number, patch: Partial<QuestionDraft>) => setQuestions((qs) => qs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: -1 | 1) =>
    setQuestions((qs) => {
      const n = [...qs];
      [n[i], n[i + d]] = [n[i + d]!, n[i]!];
      return n;
    });
  const totalPoints = questions.reduce((s, x) => s + (x.type === 'RATING' || x.type === 'LIKERT' ? 0 : x.points), 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{id ? `Şablonu düzenle${template ? ` (s${template.version})` : ''}` : 'Yeni şablon'}</CardTitle>
      </CardHeader>
      <CardBody className="grid gap-5">
        {save.error ? <Alert tone="danger">{errorMessage(save.error)}</Alert> : null}
        <div className="grid gap-4 md:grid-cols-2">
          <Field id="tpl-title" label="Başlık" error={errors.title}>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field id="tpl-desc" label="Açıklama">
            <Input value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
        </div>
        <ol className="grid gap-4">
          {questions.map((x, i) => {
            const err = (k: string) => errors[`questions.${i}.${k}`];
            const choice = x.type === 'SINGLE' || x.type === 'MULTI';
            return (
              <li key={i} className="grid gap-3 rounded-lg border border-line p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-subtle">{String(i + 1).padStart(2, '0')}</span>
                  <Select aria-label={`${i + 1}. soru türü`} className="w-56" value={x.type} onChange={(e) => set(i, { ...blank(e.target.value as QType), prompt: x.prompt, outcomeTag: x.outcomeTag, pairKey: x.pairKey })}>
                    {QUESTION_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {QUESTION_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </Select>
                  <span className="ml-auto flex gap-1">
                    <button type="button" aria-label="Yukarı" disabled={i === 0} onClick={() => move(i, -1)} className="p-1 text-muted disabled:opacity-30">
                      <ArrowUp className="size-4" />
                    </button>
                    <button type="button" aria-label="Aşağı" disabled={i === questions.length - 1} onClick={() => move(i, 1)} className="p-1 text-muted disabled:opacity-30">
                      <ArrowDown className="size-4" />
                    </button>
                    <button type="button" aria-label={`${i + 1}. soruyu sil`} onClick={() => setQuestions((qs) => qs.filter((_, j) => j !== i))} className="p-1 text-muted hover:text-danger">
                      <Trash2 className="size-4" />
                    </button>
                  </span>
                </div>
                <Field id={`q-${i}-prompt`} label="Soru" error={err('prompt')}>
                  <Textarea rows={2} value={x.prompt} onChange={(e) => set(i, { prompt: e.target.value })} />
                </Field>
                {choice || x.type === 'TRUE_FALSE' ? (
                  <fieldset className="grid gap-2">
                    <legend className="mb-1 text-sm font-medium">Seçenekler (doğru olanları işaretleyin)</legend>
                    {err('options') ? <p className="text-xs text-danger">{err('options')}</p> : null}
                    {x.options.map((o, j) => (
                      <div key={j} className="flex items-center gap-2">
                        <input
                          type={x.type === 'MULTI' ? 'checkbox' : 'radio'}
                          name={`q-${i}-correct`}
                          aria-label={`${j + 1}. seçenek doğru`}
                          checked={o.isCorrect}
                          onChange={(e) => set(i, { options: x.options.map((oo, k) => ({ ...oo, isCorrect: x.type === 'MULTI' ? (k === j ? e.target.checked : oo.isCorrect) : k === j })) })}
                        />
                        <Input aria-label={`${j + 1}. seçenek`} value={o.label} disabled={x.type === 'TRUE_FALSE'} onChange={(e) => set(i, { options: x.options.map((oo, k) => (k === j ? { ...oo, label: e.target.value } : oo)) })} />
                        {choice && x.options.length > 2 ? (
                          <button type="button" aria-label={`${j + 1}. seçeneği sil`} onClick={() => set(i, { options: x.options.filter((_, k) => k !== j) })} className="p-1 text-muted hover:text-danger">
                            <Trash2 className="size-4" />
                          </button>
                        ) : null}
                      </div>
                    ))}
                    {choice ? (
                      <Button type="button" size="sm" variant="ghost" className="justify-self-start" onClick={() => set(i, { options: [...x.options, { label: '', isCorrect: false }] })}>
                        <Plus /> Seçenek
                      </Button>
                    ) : null}
                  </fieldset>
                ) : null}
                {x.type === 'SHORT_TEXT' ? (
                  <Field id={`q-${i}-accepted`} label="Kabul edilen yanıtlar (her satıra bir; boşsa eğitmen notlar)" hint="Büyük/küçük harf ve boşluk farkı yok sayılır. Listede olmayan yanıtlar eğitmene düşer.">
                    <Textarea rows={2} value={x.acceptedAnswers} onChange={(e) => set(i, { acceptedAnswers: e.target.value })} />
                  </Field>
                ) : null}
                {x.type === 'RATING' ? (
                  <Field id={`q-${i}-scale`} label="Ölçek">
                    <Select value={x.scaleMax} onChange={(e) => set(i, { scaleMax: Number(e.target.value) })}>
                      <option value={5}>1–5</option>
                      <option value={10}>1–10</option>
                    </Select>
                  </Field>
                ) : null}
                <div className="flex flex-wrap items-end gap-4">
                  {x.type !== 'RATING' && x.type !== 'LIKERT' ? (
                    <Field id={`q-${i}-points`} label="Puan">
                      <Input type="number" min={0} max={100} className="w-24" value={x.points} onChange={(e) => set(i, { points: Number(e.target.value) })} />
                    </Field>
                  ) : (
                    <span className="text-xs text-muted">Puanlanmaz (anket/öz değerlendirme)</span>
                  )}
                  <Field id={`q-${i}-outcome`} label="Öğrenme çıktısı etiketi" hint="Ön/son test karşılaştırması bu etikete göre yapılır.">
                    <Input className="w-56" value={x.outcomeTag} onChange={(e) => set(i, { outcomeTag: e.target.value })} />
                  </Field>
                  <label className="flex items-center gap-2 pb-2 text-sm">
                    <Checkbox checked={x.required} onChange={(e) => set(i, { required: e.target.checked })} /> Zorunlu
                  </label>
                </div>
              </li>
            );
          })}
        </ol>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" onClick={() => setQuestions((qs) => [...qs, blank()])}>
            <Plus /> Soru ekle
          </Button>
          <span className="text-sm text-muted">Toplam puan: {totalPoints}</span>
          <span className="ml-auto flex gap-2">
            <Button type="button" variant="ghost" onClick={onDone}>
              Vazgeç
            </Button>
            <Button type="button" onClick={() => save.mutate()} loading={save.isPending}>
              Kaydet
            </Button>
          </span>
        </div>
      </CardBody>
    </Card>
  );
}
