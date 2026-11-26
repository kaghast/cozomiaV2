/**
 * Assessment scoring (pure; unit-tested).
 * - SINGLE / TRUE_FALSE: full points when the chosen option is correct.
 * - MULTI: all-or-nothing — the chosen set must equal the correct set.
 * - SHORT_TEXT: auto-scored against accepted answers (Turkish-aware, whitespace and case
 *   insensitive) when the question has them; otherwise graded by staff.
 * - LONG_TEXT: always graded by staff.
 * - RATING / LIKERT: never scored (surveys, self-assessment).
 */

export type QType = 'SINGLE' | 'MULTI' | 'TRUE_FALSE' | 'SHORT_TEXT' | 'LONG_TEXT' | 'RATING' | 'LIKERT';

export interface ScoreQuestion {
  id: string;
  type: QType;
  points: number;
  required: boolean;
  config: unknown;
  options: { id: string; isCorrect: boolean }[];
}

export interface ScoreAnswer {
  questionId: string;
  optionIds: string[];
  text: string | null;
  numberValue: number | null;
}

export interface ScoredAnswer {
  questionId: string;
  /** null = needs a human, or not scorable. */
  score: number | null;
  needsGrading: boolean;
}

export const normalizeAnswer = (s: string) => s.toLocaleLowerCase('tr').normalize('NFC').replace(/\s+/g, ' ').trim();

export function isScorable(q: Pick<ScoreQuestion, 'type' | 'points'>): boolean {
  return q.points > 0 && q.type !== 'RATING' && q.type !== 'LIKERT';
}

export function scoreAnswer(q: ScoreQuestion, a: ScoreAnswer | undefined): ScoredAnswer {
  if (!isScorable(q)) return { questionId: q.id, score: null, needsGrading: false };
  const correct = new Set(q.options.filter((o) => o.isCorrect).map((o) => o.id));
  switch (q.type) {
    case 'SINGLE':
    case 'TRUE_FALSE':
      return { questionId: q.id, score: a?.optionIds.length === 1 && correct.has(a.optionIds[0]!) ? q.points : 0, needsGrading: false };
    case 'MULTI': {
      const chosen = new Set(a?.optionIds ?? []);
      const exact = chosen.size === correct.size && [...chosen].every((id) => correct.has(id));
      return { questionId: q.id, score: exact ? q.points : 0, needsGrading: false };
    }
    case 'SHORT_TEXT': {
      const accepted = ((q.config as { acceptedAnswers?: string[] } | null)?.acceptedAnswers ?? []).map(normalizeAnswer);
      if (!a?.text?.trim()) return { questionId: q.id, score: 0, needsGrading: false };
      if (!accepted.length) return { questionId: q.id, score: null, needsGrading: true };
      // An answer not in the list may still be right in other words: let staff decide.
      return accepted.includes(normalizeAnswer(a.text)) ? { questionId: q.id, score: q.points, needsGrading: false } : { questionId: q.id, score: null, needsGrading: true };
    }
    case 'LONG_TEXT':
      return a?.text?.trim() ? { questionId: q.id, score: null, needsGrading: true } : { questionId: q.id, score: 0, needsGrading: false };
    default:
      return { questionId: q.id, score: null, needsGrading: false };
  }
}

export interface AttemptTotals {
  autoScore: number;
  maxScore: number;
  pending: number;
  scored: ScoredAnswer[];
}

export function scoreAttempt(questions: ScoreQuestion[], answers: ScoreAnswer[]): AttemptTotals {
  const byQ = new Map(answers.map((a) => [a.questionId, a]));
  const scored = questions.map((q) => scoreAnswer(q, byQ.get(q.id)));
  return {
    scored,
    autoScore: scored.reduce((s, x) => s + (x.score ?? 0), 0),
    maxScore: questions.filter(isScorable).reduce((s, q) => s + q.points, 0),
    pending: scored.filter((x) => x.needsGrading).length,
  };
}

/** Missing required answers (by question id). */
export function missingRequired(questions: Pick<ScoreQuestion, 'id' | 'type' | 'required'>[], answers: ScoreAnswer[]): string[] {
  const byQ = new Map(answers.map((a) => [a.questionId, a]));
  return questions
    .filter((q) => q.required)
    .filter((q) => {
      const a = byQ.get(q.id);
      if (!a) return true;
      if (q.type === 'SHORT_TEXT' || q.type === 'LONG_TEXT') return !a.text?.trim();
      if (q.type === 'RATING' || q.type === 'LIKERT') return a.numberValue === null || a.numberValue === undefined;
      return a.optionIds.length === 0;
    })
    .map((q) => q.id);
}
