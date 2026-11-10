import {
  balanceProblem,
  type DiningDollars,
  formatDollars,
  parseCents,
  purchaseProblem,
  semesterEndProblem,
  summarize,
} from '@/lib/dining-dollars';

const at = (day: number, hours = 12) => new Date(2026, 10, day, hours);

// $280 set on Nov 1 (the day clocks fall back), with the semester ending Saturday, Nov 28:
// four weeks from Nov 1.
const base: DiningDollars = { startCents: 280_00, semesterEnd: '2026-11-28', purchases: [] };
const bought = (day: number, cents: number) => ({
  id: `p${day}-${cents}`,
  at: at(day).toISOString(),
  cents,
  place: '',
});

describe('parseCents', () => {
  it('reads dollars and cents without rounding mistakes', () => {
    expect(parseCents('212.40')).toBe(212_40);
    expect(parseCents('$6.5')).toBe(6_50);
    expect(parseCents('0.10')).toBe(10);
    expect(parseCents('7')).toBe(7_00);
    expect(parseCents('six')).toBeNull();
    expect(parseCents('-5')).toBeNull();
    expect(formatDollars(0.1 * 100 + 0.2 * 100)).toBe('$0.30');
  });
});

describe('summarize', () => {
  it('spreads the balance evenly over the weeks left', () => {
    const summary = summarize(base, at(1));
    expect(summary.leftCents).toBe(280_00);
    expect(summary.weeksLeft).toBe(4);
    expect(summary.weeklyPaceCents).toBe(70_00);
    expect(summary.overPace).toBe(false);
  });

  it("is over pace when the last 7 days' spending beats the weekly pace", () => {
    // Two weeks left with $120, plus the $160 spent this week: $140 a week, so $160 is over.
    const spent = { ...base, purchases: [bought(13, 100_00), bought(14, 60_00)] };
    const summary = summarize(spent, at(15));
    expect(summary.leftCents).toBe(120_00);
    expect(summary.weeklyPaceCents).toBe(140_00);
    expect(summary.spentThisWeekCents).toBe(160_00);
    expect(summary.overPace).toBe(true);
  });

  it("doesn't count spending from more than a week ago", () => {
    const spent = { ...base, purchases: [bought(2, 90_00)] };
    expect(summarize(spent, at(15)).spentThisWeekCents).toBe(0);
  });

  it('says the semester is over after its last day', () => {
    expect(summarize(base, at(28)).semesterOver).toBe(false);
    const over = summarize(base, at(29));
    expect(over.semesterOver).toBe(true);
    expect(over.overPace).toBe(false);
  });
});

describe('checking what was typed', () => {
  it('needs a balance from $0 to $5,000', () => {
    expect(balanceProblem('')).toBe('Enter your balance.');
    expect(balanceProblem('-3')).toBe('Enter an amount like 212.40.');
    expect(balanceProblem('6000')).toMatch(/more than \$5,000/);
    expect(balanceProblem('212.40')).toBeNull();
  });

  it('needs a semester end after today', () => {
    expect(semesterEndProblem(at(1), at(1, 20))).toBe('Pick a day after today.');
    expect(semesterEndProblem(at(2), at(1))).toBeNull();
  });

  it('needs a purchase over $0 and no more than the balance', () => {
    expect(purchaseProblem('', 100_00)).toBe('Enter how much you spent.');
    expect(purchaseProblem('0', 100_00)).toMatch(/over \$0/);
    expect(purchaseProblem('120', 100_00)).toBe("That's more than the $100.00 left.");
    expect(purchaseProblem('6.50', 100_00)).toBeNull();
  });
});
