/**
 * Body tracker maths: pure functions shared by the client and the tests.
 * Dates are calendar days as YYYY-MM-DD strings; weights are in lbs.
 */

export type BodyLog = {
  date: string;
  weight: number | null;
  steps: number | null;
  sleepHours: number | null;
  saltyMeals: number;
  dietSodas: number;
  strength: boolean;
  /** Grams of protein; null when nothing was logged that day. */
  protein?: number | null;
  notes: string | null;
};

/** A day counts as "salty" for the salt check at this many salty or restaurant meals. */
export const SALTY_DAY_MEALS = 2;
/** Comparisons needed on each side before the salt check shows a number. */
export const SALT_CHECK_MIN_DAYS = 2;

const DAY_MS = 86_400_000;

function toUtc(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Calendar-day arithmetic in UTC, so daylight-saving changes never shift a day. */
export function addDays(date: string, days: number): string {
  return new Date(toUtc(date) + days * DAY_MS).toISOString().slice(0, 10);
}

export function diffDays(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
}

function mean(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

function byDateAsc<T extends { date: string }>(logs: T[]): T[] {
  return [...logs].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export type WeightProgress = {
  /** Most recent weigh-in, or null if there are none. */
  latest: { date: string; weight: number } | null;
  /** Start weight: the saved one, else the first weigh-in. */
  start: number | null;
  goal: number | null;
  /** latest minus start; negative means weight lost. */
  change: number | null;
  /** Pounds still to go toward the goal (never negative). */
  toGo: number | null;
  /** 0 to 100, how far from start to goal. */
  percent: number | null;
  /** Mean of weigh-ins in the 7 days ending at the latest weigh-in. */
  sevenDayAverage: number | null;
};

export function weightProgress(
  logs: BodyLog[],
  startWeight: number | null,
  goalWeight: number | null
): WeightProgress {
  const weighIns = byDateAsc(logs).filter((l): l is BodyLog & { weight: number } => l.weight != null);
  const last = weighIns[weighIns.length - 1];
  const latest = last ? { date: last.date, weight: last.weight } : null;
  const start = startWeight ?? weighIns[0]?.weight ?? null;
  const current = latest?.weight ?? start;

  const change = latest && start != null ? latest.weight - start : null;

  let toGo: number | null = null;
  let percent: number | null = null;
  if (goalWeight != null && current != null && start != null) {
    const losing = goalWeight <= start;
    toGo = Math.max(0, losing ? current - goalWeight : goalWeight - current);
    const span = start - goalWeight;
    percent = span === 0 ? 100 : Math.max(0, Math.min(100, ((start - current) / span) * 100));
  }

  let sevenDayAverage: number | null = null;
  if (latest) {
    const from = addDays(latest.date, -6);
    sevenDayAverage = mean(weighIns.filter((l) => l.date >= from).map((l) => l.weight));
  }

  return { latest, start, goal: goalWeight, change, toGo, percent, sevenDayAverage };
}

export type WeekSummary = {
  averageSteps: number | null;
  averageSleep: number | null;
  /** Mean grams of protein across the days that have a protein entry. */
  averageProtein: number | null;
  /** Days in the week with any protein logged. */
  proteinDays: number;
  saltyMeals: number;
  dietSodas: number;
  /** Days with any training: a logged strength workout, a bench session or a swim. */
  trainingDays: number;
};

/** Totals for the 7 calendar days ending today. */
export function weekSummary(logs: BodyLog[], today: string, sessionDates: string[] = []): WeekSummary {
  const from = addDays(today, -6);
  const inWeek = (d: string) => d >= from && d <= today;
  const week = logs.filter((l) => inWeek(l.date));
  const present = (values: (number | null)[]) => values.filter((v): v is number => v != null);

  const training = new Set<string>();
  for (const l of week) if (l.strength) training.add(l.date);
  for (const d of sessionDates) if (inWeek(d)) training.add(d);

  return {
    averageSteps: mean(present(week.map((l) => l.steps))),
    averageSleep: mean(present(week.map((l) => l.sleepHours))),
    averageProtein: mean(present(week.map((l) => l.protein ?? null))),
    proteinDays: present(week.map((l) => l.protein ?? null)).length,
    saltyMeals: week.reduce((sum, l) => sum + l.saltyMeals, 0),
    dietSodas: week.reduce((sum, l) => sum + l.dietSodas, 0),
    trainingDays: training.size,
  };
}

export type SaltEffect = {
  /** Next-morning weight change after days with SALTY_DAY_MEALS or more salty meals. */
  salty: { days: number; averageChange: number | null };
  /** Next-morning weight change after every other day. */
  other: { days: number; averageChange: number | null };
  /** True once both sides have SALT_CHECK_MIN_DAYS comparisons. */
  ready: boolean;
};

/**
 * How the scale moves overnight after salty days versus other days.
 * Only back-to-back weigh-ins count: a day and the very next calendar day.
 */
export function saltEffect(logs: BodyLog[]): SaltEffect {
  const byDate = new Map(logs.map((l) => [l.date, l]));
  const salty: number[] = [];
  const other: number[] = [];
  for (const log of logs) {
    const next = byDate.get(addDays(log.date, 1));
    if (log.weight == null || next?.weight == null) continue;
    (log.saltyMeals >= SALTY_DAY_MEALS ? salty : other).push(next.weight - log.weight);
  }
  return {
    salty: { days: salty.length, averageChange: mean(salty) },
    other: { days: other.length, averageChange: mean(other) },
    ready: salty.length >= SALT_CHECK_MIN_DAYS && other.length >= SALT_CHECK_MIN_DAYS,
  };
}

export type ProteinProgress = {
  eaten: number;
  goal: number | null;
  /** Grams still to eat today (never negative); null without a goal. */
  toGo: number | null;
  /** 0 to 100; null without a goal. */
  percent: number | null;
  met: boolean;
};

export function proteinProgress(eaten: number | null | undefined, goal: number | null): ProteinProgress {
  const grams = eaten ?? 0;
  if (goal == null || goal <= 0) return { eaten: grams, goal: null, toGo: null, percent: null, met: false };
  return {
    eaten: grams,
    goal,
    toGo: Math.max(0, goal - grams),
    percent: Math.max(0, Math.min(100, (grams / goal) * 100)),
    met: grams >= goal,
  };
}
