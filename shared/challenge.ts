/**
 * 75 Hard: the daily checklist and the day count.
 *
 * Five rules, every day, no partial credit:
 *   1. Follow your diet (no alcohol, no cheat meals)
 *   2. Two 45-minute workouts, one of them outdoors
 *   3. Drink a gallon of water
 *   4. Read 10 pages of a nonfiction book
 *   5. Take a progress photo
 *
 * A missed day sends the count back to day 1. Nothing here stores a day number:
 * it is worked out from the logged days, so fixing a day you forgot to tick
 * puts the count right again.
 */

import { addDays, diffDays } from "./body";

export const GALLON_OZ = 128;
export const CHALLENGE_LENGTHS = [30, 75] as const;
export const DEFAULT_CHALLENGE_LENGTH = 75;

/** The yes/no parts of a day. Water is counted in ounces alongside these. */
export const CHALLENGE_TASKS = ["diet", "workoutOne", "workoutTwo", "reading", "photo"] as const;
export type ChallengeTask = (typeof CHALLENGE_TASKS)[number];

export type ChallengeDay = {
  date: string;
  diet: boolean;
  workoutOne: boolean;
  workoutTwo: boolean;
  waterOz: number;
  reading: boolean;
  photo: boolean;
};

/** How many of the five rules are done. The two workouts are one rule. */
export function rulesDone(day: ChallengeDay | undefined): number {
  if (!day) return 0;
  return (
    Number(day.diet) +
    Number(day.workoutOne && day.workoutTwo) +
    Number(day.waterOz >= GALLON_OZ) +
    Number(day.reading) +
    Number(day.photo)
  );
}

export function isDayComplete(day: ChallengeDay | undefined): boolean {
  return rulesDone(day) === 5;
}

export type ChallengeStatus =
  | { state: "none" }
  | { state: "upcoming"; start: string; length: number; startsInDays: number }
  | {
      state: "active";
      start: string;
      length: number;
      /** The day you are on today, counting from the last restart. */
      dayNumber: number;
      /** Complete days in a row before today. */
      streak: number;
      todayComplete: boolean;
      /** Where the current count began: the start date, or the day after the last miss. */
      countingFrom: string;
      /** The most recent missed day that reset the count, if any. */
      lastMissed: string | null;
    }
  | { state: "finished"; start: string; length: number; finishedOn: string };

/**
 * Work out where a challenge stands today.
 * Days before `start` are ignored. Today never counts as missed: it is still in progress.
 */
export function challengeStatus(
  start: string | null,
  length: number | null,
  days: ChallengeDay[],
  today: string
): ChallengeStatus {
  if (!start) return { state: "none" };
  const target = length && length > 0 ? length : DEFAULT_CHALLENGE_LENGTH;
  if (today < start) return { state: "upcoming", start, length: target, startsInDays: diffDays(today, start) };

  const byDate = new Map(days.map((d) => [d.date, d]));
  let run = 0;
  let countingFrom = start;
  let lastMissed: string | null = null;

  const span = diffDays(start, today);
  for (let i = 0; i <= span; i++) {
    const date = addDays(start, i);
    const complete = isDayComplete(byDate.get(date));
    if (complete) {
      run += 1;
      if (run >= target) return { state: "finished", start, length: target, finishedOn: date };
    } else if (date !== today) {
      run = 0;
      lastMissed = date;
      countingFrom = addDays(date, 1);
    }
  }

  const todayComplete = isDayComplete(byDate.get(today));
  const streak = todayComplete ? run - 1 : run;
  return {
    state: "active",
    start,
    length: target,
    dayNumber: streak + 1,
    streak,
    todayComplete,
    countingFrom,
    lastMissed,
  };
}
