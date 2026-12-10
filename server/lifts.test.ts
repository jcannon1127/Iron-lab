import { beforeEach, describe, expect, it, vi } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { LIFTS, bodyweightLoadLabel, computeRecords, defaultRepGoal, isBodyweightLift, isLift } from "../shared/lifts";

// Mock the db module so tests don't need a real database
vi.mock("./db", () => ({
  getUserSessions: vi.fn().mockResolvedValue([]),
  getSessionsByDateAndSport: vi.fn().mockResolvedValue(undefined),
  getSessionSets: vi.fn().mockResolvedValue([]),
  createSession: vi.fn(async (data: Record<string, unknown>) => ({
    id: 7,
    totalYards: 0,
    swimYardsGoal: 1500,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...data,
  })),
  updateSessionTotals: vi.fn().mockResolvedValue(undefined),
  updateSessionGoal: vi.fn().mockResolvedValue(undefined),
  deleteSession: vi.fn().mockResolvedValue(undefined),
  addSet: vi.fn(async (data: Record<string, unknown>) => ({ id: 31, createdAt: new Date(), ...data })),
  deleteSet: vi.fn().mockResolvedValue(undefined),
  editSet: vi.fn().mockResolvedValue(undefined),
  getUserTemplates: vi.fn().mockResolvedValue([]),
  createTemplate: vi.fn().mockResolvedValue({ id: 1, name: "Test", sets: [] }),
  deleteTemplate: vi.fn().mockResolvedValue(undefined),
  getUserPRs: vi.fn().mockResolvedValue([]),
  checkAndUpdatePR: vi.fn().mockResolvedValue(true),
  recomputePRsForUser: vi.fn().mockResolvedValue(undefined),
  getLiftDays: vi.fn().mockResolvedValue([{ date: "2026-12-09", lift: "squat" }]),
}));

import * as db from "./db";

function createCaller(userId = 1) {
  const ctx = {
    user: {
      id: userId,
      openId: "test-user",
      email: "lifter@example.com",
      name: "Test Lifter",
      loginMethod: "email",
      role: "user",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    },
    req: { protocol: "https", headers: {} },
    res: { clearCookie: vi.fn() },
  } as unknown as TrpcContext;
  return appRouter.createCaller(ctx);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(db.getSessionsByDateAndSport).mockResolvedValue(undefined);
  vi.mocked(db.getSessionSets).mockResolvedValue([]);
});

describe("lift list", () => {
  it("has the seven lifts, bench first, and never swimming", () => {
    expect(LIFTS).toEqual(["bench_press", "strict_press", "squat", "hack_squat", "leg_press", "pull_up", "push_up"]);
    expect(LIFTS.filter(isBodyweightLift)).toEqual(["pull_up", "push_up"]);
    expect(defaultRepGoal("pull_up")).toBe(30);
    expect(defaultRepGoal("push_up")).toBe(60);
    expect(isLift("swimming")).toBe(false);
    expect(isLift("squat")).toBe(true);
    expect(defaultRepGoal("bench_press")).toBe(100);
  });
});

describe("workout routes with a lift", () => {
  it("logs a squat set into a squat session, not the bench one", async () => {
    const result = await createCaller().workout.addSet({ weight: 95, reps: 8, date: "2026-12-09", lift: "squat" });

    expect(db.getSessionsByDateAndSport).toHaveBeenCalledWith(1, "2026-12-09", "squat");
    expect(db.createSession).toHaveBeenCalledWith(
      expect.objectContaining({ sport: "squat", date: "2026-12-09", goal: defaultRepGoal("squat") })
    );
    expect(db.addSet).toHaveBeenCalledWith(expect.objectContaining({ sport: "squat", weight: 95, reps: 8, volume: 760 }));
    expect(result.sessionId).toBe(7);
  });

  it("treats a call with no lift as bench press, so older app builds keep working", async () => {
    await createCaller().workout.addSet({ weight: 135, reps: 10, date: "2026-12-09" });
    expect(db.getSessionsByDateAndSport).toHaveBeenCalledWith(1, "2026-12-09", "bench_press");
    expect(db.addSet).toHaveBeenCalledWith(expect.objectContaining({ sport: "bench_press" }));

    await createCaller().workout.getPRs();
    expect(db.getUserPRs).toHaveBeenCalledWith(1, "bench_press");
  });

  it("measures the goal against the session's own goal, not a fixed 100", async () => {
    vi.mocked(db.getSessionsByDateAndSport).mockResolvedValue({
      id: 9, userId: 1, date: "2026-12-09", label: "Wed, Dec 9", goal: 20, totalReps: 0, totalVolume: 0,
      completed: false, sport: "strict_press", totalYards: 0, swimYardsGoal: 1500, createdAt: new Date(), updatedAt: new Date(),
    });
    vi.mocked(db.getSessionSets).mockResolvedValue([
      { id: 1, weight: 65, reps: 10, volume: 650 },
      { id: 2, weight: 65, reps: 10, volume: 650 },
    ] as never);

    const result = await createCaller().workout.addSet({ weight: 65, reps: 10, date: "2026-12-09", lift: "strict_press" });

    expect(result.completed).toBe(true);
    expect(db.updateSessionTotals).toHaveBeenCalledWith(9, 20, 1300, 20);
  });

  it("returns only the chosen lift's sessions", async () => {
    vi.mocked(db.getUserSessions).mockResolvedValue([
      { id: 1, sport: "bench_press", date: "2026-12-07" },
      { id: 2, sport: "squat", date: "2026-12-09" },
      { id: 3, sport: "swimming", date: "2026-12-09" },
    ] as never);

    const squat = await createCaller().workout.getSessions({ lift: "squat" });
    expect(squat.map((s) => s.id)).toEqual([2]);
    const bench = await createCaller().workout.getSessions();
    expect(bench.map((s) => s.id)).toEqual([1]);
  });

  it("keeps records and templates per lift", async () => {
    await createCaller().workout.checkPRs({ setId: 31, weight: 155, reps: 1, sessionVolume: 155, sessionDate: "2026-12-09", lift: "strict_press" });
    for (const call of vi.mocked(db.checkAndUpdatePR).mock.calls) expect(call[6]).toBe("strict_press");
    expect(vi.mocked(db.checkAndUpdatePR)).toHaveBeenCalledTimes(3);

    await createCaller().workout.getTemplates({ lift: "leg_press" });
    expect(db.getUserTemplates).toHaveBeenCalledWith(1, "leg_press");
    await createCaller().workout.createTemplate({ name: "Legs", sets: [{ weight: 90, reps: 10 }], lift: "leg_press" });
    expect(db.createTemplate).toHaveBeenCalledWith(1, "Legs", [{ weight: 90, reps: 10 }], "leg_press");
  });

  it("names the lift in a record message, except for bench", async () => {
    const press = await createCaller().workout.checkPRs({ setId: 31, weight: 155, reps: 1, sessionVolume: 155, sessionDate: "2026-12-09", lift: "strict_press" });
    expect(press.newPRs[0]).toBe("Strict Press: New max weight: 155 lbs!");
    const bench = await createCaller().workout.checkPRs({ setId: 31, weight: 245, reps: 1, sessionVolume: 245, sessionDate: "2026-12-07" });
    expect(bench.newPRs[0]).toBe("New max weight: 245 lbs!");
  });

  it("rejects a lift that does not exist", async () => {
    await expect(
      createCaller().workout.addSet({ weight: 100, reps: 5, lift: "swimming" as never })
    ).rejects.toThrow();
  });

  it("lists lift days for the signed-in user only", async () => {
    const days = await createCaller(42).workout.getLiftDays();
    expect(db.getLiftDays).toHaveBeenCalledWith(42);
    expect(days).toEqual([{ date: "2026-12-09", lift: "squat" }]);
  });
});

describe("computeRecords", () => {
  const sessions = [
    {
      date: "2026-12-07", sport: "bench_press", totalVolume: 2470,
      sets: [{ id: 1, weight: 225, reps: 10 }, { id: 2, weight: 220, reps: 1 }],
    },
    {
      date: "2026-12-09", sport: "strict_press", totalVolume: 805,
      sets: [{ id: 3, weight: 65, reps: 10 }, { id: 4, weight: 155, reps: 1 }],
    },
    { date: "2026-12-09", sport: "swimming", totalVolume: 0, sets: [{ id: 5, weight: null, reps: null }] },
    {
      date: "2026-12-10", sport: "bench_press", totalVolume: 2250,
      sets: [{ id: 6, weight: 225, reps: 10 }],
    },
  ];
  const records = computeRecords(sessions);
  const find = (lift: string, type: string, atWeight: number | null = null) =>
    records.find((r) => r.lift === lift && r.recordType === type && r.atWeight === atWeight);

  it("keeps a bench max and a press max side by side", () => {
    expect(find("bench_press", "maxWeight")?.value).toBe(225);
    expect(find("strict_press", "maxWeight")?.value).toBe(155);
  });

  it("tracks best reps at each weight and best session per lift", () => {
    expect(find("strict_press", "bestRepsAtWeight", 65)?.value).toBe(10);
    expect(find("strict_press", "bestSession")?.value).toBe(805);
    expect(find("bench_press", "bestSession")).toMatchObject({ value: 2470, setOnDate: "2026-12-07", setId: 1 });
  });

  it("keeps the earliest date when a later set only ties", () => {
    expect(find("bench_press", "bestRepsAtWeight", 225)).toMatchObject({ value: 10, setOnDate: "2026-12-07", setId: 1 });
  });

  it("ignores swimming", () => {
    expect(records.every((r) => isLift(r.lift))).toBe(true);
    expect(records.some((r) => r.setId === 5)).toBe(false);
  });
});

describe("bodyweight lifts", () => {
  it("logs a plain bodyweight set with weight 0 and no volume", async () => {
    await createCaller().workout.addSet({ weight: 0, reps: 6, date: "2026-12-10", lift: "pull_up" });
    expect(db.createSession).toHaveBeenCalledWith(expect.objectContaining({ sport: "pull_up", goal: 30 }));
    expect(db.addSet).toHaveBeenCalledWith(expect.objectContaining({ sport: "pull_up", weight: 0, reps: 6, volume: 0 }));
  });

  it("accepts added weight on a bodyweight lift", async () => {
    await createCaller().workout.addSet({ weight: 25, reps: 4, date: "2026-12-10", lift: "pull_up" });
    expect(db.addSet).toHaveBeenCalledWith(expect.objectContaining({ weight: 25, reps: 4, volume: 100 }));
  });

  it("still refuses weight 0 on a barbell or machine lift, on add, edit and record check", async () => {
    const caller = createCaller();
    await expect(caller.workout.addSet({ weight: 0, reps: 8, lift: "squat" })).rejects.toThrow("Enter a weight above 0.");
    await expect(caller.workout.addSet({ weight: 0, reps: 8 })).rejects.toThrow("Enter a weight above 0.");
    await expect(caller.workout.editSet({ setId: 31, weight: 0, reps: 8, lift: "bench_press" })).rejects.toThrow();
    await expect(caller.workout.checkPRs({ setId: 31, weight: 0, reps: 8, sessionVolume: 0, sessionDate: "2026-12-10", lift: "leg_press" })).rejects.toThrow();
    await expect(caller.workout.addSet({ weight: -5, reps: 8, lift: "pull_up" })).rejects.toThrow();
    expect(db.addSet).not.toHaveBeenCalled();
    expect(db.editSet).not.toHaveBeenCalled();
    expect(db.checkAndUpdatePR).not.toHaveBeenCalled();
  });

  it("records best set and best session in reps, and skips max weight at bodyweight", async () => {
    const result = await createCaller().workout.checkPRs({
      setId: 31, weight: 0, reps: 6, sessionVolume: 0, sessionReps: 30, sessionDate: "2026-12-10", lift: "pull_up",
    });
    expect(result.newPRs).toEqual(["Pull-Ups: New best session: 30 reps!", "Pull-Ups: New best set: 6 reps!"]);
    const types = vi.mocked(db.checkAndUpdatePR).mock.calls.map((c) => [c[1], c[2], c[5]]);
    expect(types).toEqual([["bestSession", 30, undefined], ["bestRepsAtWeight", 6, 0]]);
  });

  it("records max added weight and a separate best set at that weight", async () => {
    const result = await createCaller().workout.checkPRs({
      setId: 31, weight: 25, reps: 4, sessionVolume: 100, sessionReps: 10, sessionDate: "2026-12-10", lift: "pull_up",
    });
    expect(result.newPRs).toEqual([
      "Pull-Ups: New max added weight: 25 lbs!",
      "Pull-Ups: New best session: 10 reps!",
      "Pull-Ups: New best set with +25 lbs: 4 reps!",
    ]);
  });

  it("rebuilds bodyweight records from sets: reps for the session, no max weight at 0", () => {
    const records = computeRecords([
      { date: "2026-12-10", sport: "pull_up", totalVolume: 0, totalReps: 30, sets: [{ id: 1, weight: 0, reps: 6 }, { id: 2, weight: 0, reps: 6 }] },
      { date: "2026-12-12", sport: "pull_up", totalVolume: 100, totalReps: 24, sets: [{ id: 3, weight: 0, reps: 8 }, { id: 4, weight: 25, reps: 4 }] },
      { date: "2026-12-10", sport: "push_up", totalVolume: 0, sets: [{ id: 5, weight: 0, reps: 12 }, { id: 6, weight: 0, reps: 12 }] },
    ]);
    const find = (lift: string, type: string, atWeight: number | null = null) =>
      records.find((r) => r.lift === lift && r.recordType === type && r.atWeight === atWeight);
    expect(find("pull_up", "bestSession")).toMatchObject({ value: 30, setOnDate: "2026-12-10" });
    expect(find("pull_up", "bestRepsAtWeight", 0)).toMatchObject({ value: 8, setId: 3 });
    expect(find("pull_up", "bestRepsAtWeight", 25)).toMatchObject({ value: 4 });
    expect(find("pull_up", "maxWeight")).toMatchObject({ value: 25, setId: 4 });
    // push-ups: session reps fall back to the sum of sets when the session has no total
    expect(find("push_up", "bestSession")).toMatchObject({ value: 24 });
    expect(find("push_up", "maxWeight")).toBeUndefined();
  });

  it("labels the load", () => {
    expect(bodyweightLoadLabel(0)).toBe("BW");
    expect(bodyweightLoadLabel(25)).toBe("BW +25");
  });
});
