import {
  describeEstimate,
  estimateFor,
  kindFromKeywords,
  splitIntoSessions,
} from '@/lib/estimates';
import { guessWorkloadWithGemini } from '@/lib/gemini';
import type { TodoItem } from '@/lib/todos';

let nextId = 0;
function todo(title: string, extra: Partial<TodoItem> = {}): TodoItem {
  nextId += 1;
  return {
    id: `todo-${nextId}`,
    title,
    dueAt: new Date(2026, 9, nextId).toISOString(),
    done: false,
    createdAt: new Date(2026, 8, 1).toISOString(),
    ...extra,
  };
}

describe('kindFromKeywords', () => {
  it('sorts common Canvas titles', () => {
    expect(
      ['MP3: Hangman', 'Reading Response 4', 'Lab Report 2', 'HW 5', 'Quiz 3', 'Club dues'].map(
        kindFromKeywords,
      ),
    ).toEqual(['mp', 'reading', 'lab', 'homework', 'quiz', 'other']);
  });
});

describe('estimateFor', () => {
  it("starts from Gemini's guess, or the usual time for the kind", () => {
    const fromGemini = todo('MP4', { course: 'CS 124', workKind: 'mp', guessMinutes: 240 });
    const usual = todo('MP4: Hangman');
    expect(estimateFor(fromGemini, [fromGemini])).toMatchObject({ minutes: 240, basis: 'guess' });
    expect(describeEstimate(estimateFor(fromGemini, [fromGemini]), fromGemini)).toBe(
      'Gemini’s guess',
    );
    expect(estimateFor(usual, [usual]).minutes).toBe(180);
  });

  it('learns from a logged time: an MP that took 2 h instead of 3 brings the next guess down', () => {
    const mp3 = todo('MP3', { course: 'CS 124', guessMinutes: 180, done: true, minutesTaken: 120 });
    const mp4 = todo('MP4', { course: 'CS 124', guessMinutes: 180 });
    const estimate = estimateFor(mp4, [mp3, mp4]);
    expect(estimate).toMatchObject({ minutes: 150, basis: 'course', samples: 1 });
    expect(describeEstimate(estimate, mp4)).toBe('learned from 1 CS 124 MP');
  });

  it('scales by how much longer or shorter than the guess you really take', () => {
    // Took twice as long as guessed, so a 1-hour guess is planned at 1.5 h (halfway to 2x).
    const hw1 = todo('HW 1', {
      course: 'MATH 241',
      guessMinutes: 60,
      done: true,
      minutesTaken: 120,
    });
    const hw2 = todo('HW 2', { course: 'MATH 241', guessMinutes: 60 });
    expect(estimateFor(hw2, [hw1, hw2]).minutes).toBe(90);
  });

  it('uses the same course first, and other courses only when that course has no times', () => {
    const cs = todo('HW 1', { course: 'CS 124', guessMinutes: 60, done: true, minutesTaken: 30 });
    const math = todo('HW 1', {
      course: 'MATH 241',
      guessMinutes: 60,
      done: true,
      minutesTaken: 120,
    });
    const nextMath = todo('HW 2', { course: 'MATH 241', guessMinutes: 60 });
    const physics = todo('HW 1', { course: 'PHYS 211', guessMinutes: 60 });
    expect(estimateFor(nextMath, [cs, math, nextMath])).toMatchObject({ minutes: 90, samples: 1 });
    expect(estimateFor(physics, [cs, math, physics])).toMatchObject({
      basis: 'kind',
      samples: 2,
    });
  });

  it('ignores logged times for other kinds of work', () => {
    const reading = todo('Reading 1', { guessMinutes: 60, done: true, minutesTaken: 240 });
    const mp = todo('MP5', { guessMinutes: 180 });
    expect(estimateFor(mp, [reading, mp])).toMatchObject({ minutes: 180, basis: 'guess' });
  });
});

describe('exam study time', () => {
  it('guesses by how big the exam sounds until Gemini answers', () => {
    const guesses = ['CS 124 Final Exam', 'MATH 241 Midterm 2', 'CHEM 102 Quiz 5'].map((title) => {
      const exam = todo(title, { kind: 'exam', workKind: 'quiz' });
      return [estimateFor(exam, [exam]).kind, estimateFor(exam, [exam]).minutes];
    });
    expect(guesses).toEqual([
      ['exam', 600],
      ['exam', 360],
      ['exam', 120],
    ]);
  });

  it('learns from how long you studied for earlier exams in the course', () => {
    const mt1 = todo('Midterm 1', {
      kind: 'exam',
      course: 'CS 124',
      guessMinutes: 360,
      done: true,
      minutesTaken: 240,
    });
    const mt2 = todo('Midterm 2', { kind: 'exam', course: 'CS 124', guessMinutes: 360 });
    expect(estimateFor(mt2, [mt1, mt2])).toMatchObject({ minutes: 300, basis: 'course' });
  });
});

describe('splitIntoSessions', () => {
  it('splits into sittings of up to 2 hours without tiny leftovers', () => {
    expect([180, 90, 300, 135].map(splitIntoSessions)).toEqual([
      [120, 60],
      [90],
      [120, 120, 60],
      [135],
    ]);
  });
});

describe('guessWorkloadWithGemini', () => {
  afterEach(() => jest.restoreAllMocks());

  it("reads Gemini's answer, keeps guesses in range, and drops unknown items", async () => {
    const answer = {
      todos: [
        { index: 0, kind: 'mp', minutes: 200 },
        { index: 1, kind: 'project', minutes: 5000 },
        { index: 7, kind: 'reading', minutes: 30 },
      ],
    };
    jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        steps: [
          { type: 'model_output', content: [{ type: 'text', text: JSON.stringify(answer) }] },
        ],
      }),
    } as Response);
    const mp = todo('MP3', { course: 'CS 124' });
    const project = todo('Final Project', { course: 'CS 124' });
    expect(await guessWorkloadWithGemini([mp, project], 'test-key')).toEqual([
      { id: mp.id, kind: 'mp', minutes: 200 },
      { id: project.id, kind: 'project', minutes: 600 },
    ]);
  });
});
