import { describe, expect, it } from 'vitest';
import { missingRequired, normalizeAnswer, scoreAnswer, scoreAttempt, type ScoreQuestion } from './scoring.js';

const q = (id: string, type: ScoreQuestion['type'], points = 1, options: [string, boolean][] = [], config: unknown = null): ScoreQuestion => ({
  id,
  type,
  points,
  required: true,
  config,
  options: options.map(([oid, isCorrect]) => ({ id: oid, isCorrect })),
});
const a = (questionId: string, optionIds: string[] = [], text: string | null = null, numberValue: number | null = null) => ({ questionId, optionIds, text, numberValue });

describe('assessment scoring', () => {
  it('scores single, true/false and multi (all-or-nothing)', () => {
    expect(scoreAnswer(q('1', 'SINGLE', 2, [['a', true], ['b', false]]), a('1', ['a'])).score).toBe(2);
    expect(scoreAnswer(q('1', 'SINGLE', 2, [['a', true], ['b', false]]), a('1', ['b'])).score).toBe(0);
    expect(scoreAnswer(q('2', 'TRUE_FALSE', 1, [['t', false], ['f', true]]), a('2', ['f'])).score).toBe(1);
    const multi = q('3', 'MULTI', 3, [['x', true], ['y', true], ['z', false]]);
    expect(scoreAnswer(multi, a('3', ['y', 'x'])).score).toBe(3);
    expect(scoreAnswer(multi, a('3', ['x'])).score).toBe(0);
    expect(scoreAnswer(multi, a('3', ['x', 'y', 'z'])).score).toBe(0);
  });

  it('auto-scores short answers Turkish-aware, otherwise leaves them to staff', () => {
    const short = q('4', 'SHORT_TEXT', 2, [], { acceptedAnswers: ['Işık', 'pasta grafiği'] });
    expect(scoreAnswer(short, a('4', [], '  IŞIK ')).score).toBe(2);
    expect(scoreAnswer(short, a('4', [], 'Pasta   Grafiği')).score).toBe(2);
    expect(scoreAnswer(short, a('4', [], 'daire grafiği'))).toMatchObject({ score: null, needsGrading: true });
    expect(scoreAnswer(q('5', 'LONG_TEXT', 5), a('5', [], 'Uzun cevap'))).toMatchObject({ score: null, needsGrading: true });
    expect(scoreAnswer(q('5', 'LONG_TEXT', 5), a('5', [], '  '))).toMatchObject({ score: 0, needsGrading: false });
    expect(normalizeAnswer('İSTANBUL')).toBe('istanbul');
  });

  it('never scores rating scales and totals only scorable points', () => {
    const qs = [q('1', 'SINGLE', 2, [['a', true]]), q('r', 'RATING', 0), q('l', 'LONG_TEXT', 3)];
    const t = scoreAttempt(qs, [a('1', ['a']), a('r', [], null, 4), a('l', [], 'metin')]);
    expect(t).toMatchObject({ autoScore: 2, maxScore: 5, pending: 1 });
    expect(t.scored.find((s) => s.questionId === 'r')).toMatchObject({ score: null, needsGrading: false });
  });

  it('reports missing required answers by type', () => {
    const qs = [q('1', 'SINGLE'), q('2', 'LONG_TEXT'), q('3', 'RATING')];
    expect(missingRequired(qs, [a('1', ['x']), a('2', [], ' '), a('3', [], null, null)])).toEqual(['2', '3']);
  });
});
