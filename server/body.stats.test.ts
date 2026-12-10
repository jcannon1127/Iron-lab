import { describe, expect, it } from "vitest";
import { addDays, diffDays, proteinProgress, saltEffect, weekSummary, weightProgress, type BodyLog } from "../shared/body";

function day(date: string, fields: Partial<BodyLog> = {}): BodyLog {
  return {
    date,
    weight: null,
    steps: null,
    sleepHours: null,
    saltyMeals: 0,
    dietSodas: 0,
    strength: false,
    notes: null,
    ...fields,
  };
}

describe("date helpers", () => {
  it("crosses month, year and daylight-saving boundaries by calendar day", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2026-03-08", 1)).toBe("2026-03-09"); // US clocks change
    expect(diffDays("2026-11-01", "2026-11-02")).toBe(1); // US clocks change
    expect(diffDays("2026-12-07", "2026-12-01")).toBe(-6);
  });
});

describe("weightProgress", () => {
  it("measures loss toward a lower goal", () => {
    const logs = [day("2026-12-09", { weight: 219.5 }), day("2026-12-07", { weight: 222 }), day("2026-12-08")];
    const p = weightProgress(logs, 222, 200);
    expect(p.latest).toEqual({ date: "2026-12-09", weight: 219.5 });
    expect(p.change).toBeCloseTo(-2.5);
    expect(p.toGo).toBeCloseTo(19.5);
    expect(p.percent).toBeCloseTo((2.5 / 22) * 100);
    expect(p.sevenDayAverage).toBeCloseTo((222 + 219.5) / 2);
  });

  it("falls back to the first weigh-in when no start weight is saved", () => {
    const p = weightProgress([day("2026-12-07", { weight: 222 }), day("2026-12-10", { weight: 220 })], null, 200);
    expect(p.start).toBe(222);
    expect(p.change).toBeCloseTo(-2);
  });

  it("shows the starting point before any weigh-in", () => {
    const p = weightProgress([], 222, 200);
    expect(p.latest).toBeNull();
    expect(p.change).toBeNull();
    expect(p.toGo).toBe(22);
    expect(p.percent).toBe(0);
    expect(p.sevenDayAverage).toBeNull();
  });

  it("clamps at the goal and above the start", () => {
    expect(weightProgress([day("2026-12-07", { weight: 198 })], 222, 200)).toMatchObject({ toGo: 0, percent: 100 });
    expect(weightProgress([day("2026-12-07", { weight: 225 })], 222, 200)).toMatchObject({ toGo: 25, percent: 0 });
  });

  it("supports a goal above the start (gaining)", () => {
    const p = weightProgress([day("2026-12-07", { weight: 165 })], 160, 170);
    expect(p.toGo).toBe(5);
    expect(p.percent).toBeCloseTo(50);
  });

  it("leaves goal figures empty when no goal is set", () => {
    const p = weightProgress([day("2026-12-07", { weight: 222 })], null, null);
    expect(p.toGo).toBeNull();
    expect(p.percent).toBeNull();
  });

  it("averages only the 7 days ending at the latest weigh-in", () => {
    const logs = [
      day("2026-12-01", { weight: 230 }), // 8 days before the latest: excluded
      day("2026-12-03", { weight: 224 }),
      day("2026-12-09", { weight: 220 }),
    ];
    expect(weightProgress(logs, null, null).sevenDayAverage).toBeCloseTo(222);
  });
});

describe("weekSummary", () => {
  it("totals the 7 days ending today and ignores older days", () => {
    const logs = [
      day("2026-12-09", { steps: 9000, sleepHours: 7, saltyMeals: 1, dietSodas: 2, strength: true }),
      day("2026-12-08", { steps: 7000, sleepHours: 6.5, saltyMeals: 2 }),
      day("2026-12-03", { steps: 5000, dietSodas: 1 }),
      day("2026-12-02", { steps: 20000, saltyMeals: 5, dietSodas: 5, strength: true }), // outside the week
    ];
    const w = weekSummary(logs, "2026-12-09");
    expect(w.averageSteps).toBeCloseTo(7000);
    expect(w.averageSleep).toBeCloseTo(6.75);
    expect(w.saltyMeals).toBe(3);
    expect(w.dietSodas).toBe(3);
    expect(w.trainingDays).toBe(1);
  });

  it("counts a bench or swim session as a training day, once per day", () => {
    const logs = [day("2026-12-09", { strength: true }), day("2026-12-07")];
    const w = weekSummary(logs, "2026-12-09", ["2026-12-09", "2026-12-07", "2026-12-05", "2026-11-20"]);
    expect(w.trainingDays).toBe(3);
  });

  it("returns empty averages with no data", () => {
    expect(weekSummary([], "2026-12-09")).toEqual({
      averageSteps: null,
      averageSleep: null,
      averageProtein: null,
      proteinDays: 0,
      saltyMeals: 0,
      dietSodas: 0,
      trainingDays: 0,
    });
  });
});

describe("saltEffect", () => {
  it("compares next-morning change after salty days with other days", () => {
    const logs = [
      day("2026-12-01", { weight: 220, saltyMeals: 3 }),
      day("2026-12-02", { weight: 221.5, saltyMeals: 0 }),
      day("2026-12-03", { weight: 220.5, saltyMeals: 2 }),
      day("2026-12-04", { weight: 221, saltyMeals: 1 }),
      day("2026-12-05", { weight: 220.4 }),
    ];
    const s = saltEffect(logs);
    expect(s.salty.days).toBe(2);
    expect(s.salty.averageChange).toBeCloseTo((1.5 + 0.5) / 2);
    expect(s.other.days).toBe(2);
    expect(s.other.averageChange).toBeCloseTo((-1 + -0.6) / 2);
    expect(s.ready).toBe(true);
  });

  it("skips days without a weigh-in the next calendar day", () => {
    const logs = [
      day("2026-12-01", { weight: 220, saltyMeals: 3 }),
      day("2026-12-03", { weight: 222 }), // gap: not back-to-back
      day("2026-12-04"), // no weight
      day("2026-12-05", { weight: 221 }),
    ];
    const s = saltEffect(logs);
    expect(s.salty.days).toBe(0);
    expect(s.other.days).toBe(0);
    expect(s.ready).toBe(false);
    expect(s.salty.averageChange).toBeNull();
  });
});

describe("protein", () => {
  it("averages protein over only the days that have an entry", () => {
    const logs = [
      day("2026-12-09", { protein: 190 }),
      day("2026-12-08", { protein: 150 }),
      day("2026-12-07"), // nothing logged: not counted as a zero
      day("2026-12-01", { protein: 40 }), // outside the week
    ];
    const w = weekSummary(logs, "2026-12-09");
    expect(w.averageProtein).toBeCloseTo(170);
    expect(w.proteinDays).toBe(2);
  });

  it("tracks progress toward the daily goal", () => {
    expect(proteinProgress(85, 200)).toEqual({ eaten: 85, goal: 200, toGo: 115, percent: 42.5, met: false });
    expect(proteinProgress(160, 160)).toMatchObject({ toGo: 0, percent: 100, met: true });
    expect(proteinProgress(230, 200)).toMatchObject({ toGo: 0, percent: 100, met: true });
    expect(proteinProgress(null, 200)).toMatchObject({ eaten: 0, toGo: 200, percent: 0, met: false });
  });

  it("shows the total with no goal set", () => {
    expect(proteinProgress(85, null)).toEqual({ eaten: 85, goal: null, toGo: null, percent: null, met: false });
  });
});
