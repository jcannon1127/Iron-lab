/**
 * The barbell and machine lifts tracked on the Lifts tab.
 * Each lift is a value of the `sport` enum; swimming is the only sport that is not a lift.
 */

export const LIFTS = ["bench_press", "strict_press", "squat", "hack_squat", "leg_press"] as const;

export type Lift = (typeof LIFTS)[number];

export const DEFAULT_LIFT: Lift = "bench_press";

type LiftInfo = {
  /** Full name, for headings. */
  label: string;
  /** Short name, for chips and the picker. */
  short: string;
  /** Rep goal a new session starts with. */
  defaultRepGoal: number;
};

export const LIFT_INFO: Record<Lift, LiftInfo> = {
  bench_press: { label: "Bench Press", short: "Bench", defaultRepGoal: 100 },
  strict_press: { label: "Strict Press", short: "Press", defaultRepGoal: 50 },
  squat: { label: "Squat", short: "Squat", defaultRepGoal: 50 },
  hack_squat: { label: "Hack Squat", short: "Hack Squat", defaultRepGoal: 50 },
  leg_press: { label: "Leg Press", short: "Leg Press", defaultRepGoal: 50 },
};

export function isLift(value: unknown): value is Lift {
  return typeof value === "string" && (LIFTS as readonly string[]).includes(value);
}

export function liftLabel(lift: Lift): string {
  return LIFT_INFO[lift].label;
}

export function defaultRepGoal(lift: Lift): number {
  return LIFT_INFO[lift].defaultRepGoal;
}

type SetLike = { id: number; weight: number | null; reps: number | null };
type SessionLike<S extends SetLike> = { date: string; sport: string; totalVolume: number; sets: S[] };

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
    for (const s of session.sets) {
      if (s.weight == null || s.reps == null) continue;
      offer({ lift, recordType: "maxWeight", value: s.weight, atWeight: null, setOnDate: session.date, setId: s.id });
      offer({ lift, recordType: "bestRepsAtWeight", value: s.reps, atWeight: s.weight, setOnDate: session.date, setId: s.id });
    }
    const anchor = session.sets[0];
    if (session.totalVolume > 0 && anchor) {
      offer({ lift, recordType: "bestSession", value: session.totalVolume, atWeight: null, setOnDate: session.date, setId: anchor.id });
    }
  }
  return Array.from(best.values());
}
