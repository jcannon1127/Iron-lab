/**
 * The lifts tracked on the Lifts tab: barbell, machine and bodyweight.
 * Each lift is a value of the `sport` enum; swimming is the only sport that is not a lift.
 *
 * Bodyweight lifts (pull-ups, push-ups) are counted in reps. A set's weight is the weight
 * ADDED to the body (a vest or belt), so 0 means plain bodyweight and volume is not shown.
 */

export const LIFTS = ["bench_press", "strict_press", "squat", "hack_squat", "leg_press", "pull_up", "push_up"] as const;

export type Lift = (typeof LIFTS)[number];

export const DEFAULT_LIFT: Lift = "bench_press";

type LiftInfo = {
  /** Full name, for headings. */
  label: string;
  /** Short name, for chips and the picker. */
  short: string;
  /** Rep goal a new session starts with. */
  defaultRepGoal: number;
  /** Counted in reps; weight is optional added weight. */
  bodyweight?: boolean;
};

export const LIFT_INFO: Record<Lift, LiftInfo> = {
  bench_press: { label: "Bench Press", short: "Bench", defaultRepGoal: 100 },
  strict_press: { label: "Strict Press", short: "Press", defaultRepGoal: 50 },
  squat: { label: "Squat", short: "Squat", defaultRepGoal: 50 },
  hack_squat: { label: "Hack Squat", short: "Hack Squat", defaultRepGoal: 50 },
  leg_press: { label: "Leg Press", short: "Leg Press", defaultRepGoal: 50 },
  pull_up: { label: "Pull-Ups", short: "Pull-Ups", defaultRepGoal: 30, bodyweight: true },
  push_up: { label: "Push-Ups", short: "Push-Ups", defaultRepGoal: 60, bodyweight: true },
};

export function isLift(value: unknown): value is Lift {
  return typeof value === "string" && (LIFTS as readonly string[]).includes(value);
}

export function isBodyweightLift(lift: Lift): boolean {
  return LIFT_INFO[lift].bodyweight === true;
}

/** "BW" for plain bodyweight, "BW +25" with added weight. */
export function bodyweightLoadLabel(addedWeight: number): string {
  return addedWeight > 0 ? `BW +${addedWeight}` : "BW";
}

export function liftLabel(lift: Lift): string {
  return LIFT_INFO[lift].label;
}

export function defaultRepGoal(lift: Lift): number {
  return LIFT_INFO[lift].defaultRepGoal;
}

type SetLike = { id: number; weight: number | null; reps: number | null };
type SessionLike<S extends SetLike> = { date: string; sport: string; totalVolume: number; totalReps?: number | null; sets: S[] };

export type ComputedRecord = {
  lift: Lift;
  recordType: "maxWeight" | "bestRepsAtWeight" | "bestSession";
  value: number;
  atWeight: number | null;
  setOnDate: string;
  setId: number;
};

/**
 * Personal records from scratch, one set of records per lift.
 * A later set only replaces a record when it is strictly better, so the earliest best wins.
 *
 * Bodyweight lifts differ in two ways: the best session is the one with the most reps
 * (volume is 0 without added weight), and "max weight" only counts added weight above 0.
 */
export function computeRecords<S extends SetLike>(sessions: SessionLike<S>[]): ComputedRecord[] {
  const best = new Map<string, ComputedRecord>();
  const offer = (r: ComputedRecord) => {
    const key = `${r.lift}|${r.recordType}|${r.atWeight ?? ""}`;
    const current = best.get(key);
    if (!current || r.value > current.value) best.set(key, r);
  };

  const ordered = [...sessions].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  for (const session of ordered) {
    if (!isLift(session.sport)) continue;
    const lift = session.sport;
    const bodyweight = isBodyweightLift(lift);
    for (const s of session.sets) {
      if (s.weight == null || s.reps == null) continue;
      if (!bodyweight || s.weight > 0) {
        offer({ lift, recordType: "maxWeight", value: s.weight, atWeight: null, setOnDate: session.date, setId: s.id });
      }
      offer({ lift, recordType: "bestRepsAtWeight", value: s.reps, atWeight: s.weight, setOnDate: session.date, setId: s.id });
    }
    const anchor = session.sets[0];
    const sessionValue = bodyweight
      ? session.totalReps ?? session.sets.reduce((sum, s) => sum + (s.reps ?? 0), 0)
      : session.totalVolume;
    if (sessionValue > 0 && anchor) {
      offer({ lift, recordType: "bestSession", value: sessionValue, atWeight: null, setOnDate: session.date, setId: anchor.id });
    }
  }
  return Array.from(best.values());
}
