import { beforeEach, describe, expect, it, vi } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { GALLON_OZ, challengeStatus, isDayComplete, rulesDone, type ChallengeDay } from "../shared/challenge";

vi.mock("./db", () => ({
  getUserProfile: vi.fn().mockResolvedValue(null),
  getChallengeDays: vi.fn().mockResolvedValue([]),
  setChallengeTask: vi.fn(async (userId: number, date: string, task: string, done: boolean) => ({ id: 1, userId, date, [task]: done })),
  addChallengeWater: vi.fn(async (userId: number, date: string, oz: number) => ({ id: 1, userId, date, waterOz: Math.max(0, oz) })),
  updateChallenge: vi.fn(async (userId: number, challengeStart: string | null, challengeLength: number | null) => ({
    id: 1, userId, challengeStart, challengeLength,
  })),
}));

import * as db from "./db";

function caller(userId: number | null = 7) {
  const ctx = {
    user: userId == null ? null : {
      id: userId, openId: "test-user", email: "lifter@example.com", name: "Test Lifter", loginMethod: "email",
      role: "user", createdAt: new Date(), updatedAt: new Date(), lastSignedIn: new Date(),
    },
    req: { protocol: "https", headers: {} },
    res: { clearCookie: vi.fn() },
  } as unknown as TrpcContext;
  return appRouter.createCaller(ctx);
}

/** A fully complete day, or one with some parts changed. */
function day(date: string, change: Partial<ChallengeDay> = {}): ChallengeDay {
  return { date, diet: true, workoutOne: true, workoutTwo: true, waterOz: GALLON_OZ, reading: true, photo: true, ...change };
}
function completeDays(from: string, count: number): ChallengeDay[] {
  const out: ChallengeDay[] = [];
  const start = Date.parse(from + "T00:00:00Z");
  for (let i = 0; i < count; i++) out.push(day(new Date(start + i * 86_400_000).toISOString().slice(0, 10)));
  return out;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(db.getUserProfile).mockResolvedValue(null as never);
});

describe("a day's rules", () => {
  it("needs all five rules, with both workouts and a full gallon", () => {
    expect(isDayComplete(day("2027-01-01"))).toBe(true);
    expect(rulesDone(day("2027-01-01"))).toBe(5);
    expect(isDayComplete(day("2027-01-01", { workoutTwo: false }))).toBe(false);
    expect(rulesDone(day("2027-01-01", { workoutTwo: false }))).toBe(4);
    expect(isDayComplete(day("2027-01-01", { waterOz: GALLON_OZ - 1 }))).toBe(false);
    expect(isDayComplete(day("2027-01-01", { diet: false }))).toBe(false);
    expect(isDayComplete(day("2027-01-01", { reading: false }))).toBe(false);
    expect(isDayComplete(day("2027-01-01", { photo: false }))).toBe(false);
    expect(rulesDone(undefined)).toBe(0);
  });
});

describe("challengeStatus", () => {
  it("is none without a start date and upcoming before it", () => {
    expect(challengeStatus(null, null, [], "2027-01-01")).toEqual({ state: "none" });
    expect(challengeStatus("2027-01-04", 75, [], "2027-01-01")).toEqual({
      state: "upcoming", start: "2027-01-04", length: 75, startsInDays: 3,
    });
  });

  it("is day 1 on the start date, whether or not today is done yet", () => {
    expect(challengeStatus("2027-01-01", 75, [], "2027-01-01")).toMatchObject({ state: "active", dayNumber: 1, streak: 0, todayComplete: false });
    expect(challengeStatus("2027-01-01", 75, [day("2027-01-01")], "2027-01-01")).toMatchObject({ dayNumber: 1, streak: 0, todayComplete: true });
  });

  it("counts complete days in a row and does not punish today for being unfinished", () => {
    const days = [...completeDays("2027-01-01", 9), day("2027-01-10", { reading: false })];
    expect(challengeStatus("2027-01-01", 75, days, "2027-01-10")).toMatchObject({
      state: "active", dayNumber: 10, streak: 9, todayComplete: false, countingFrom: "2027-01-01", lastMissed: null,
    });
  });

  it("goes back to day 1 after a missed day, and names the day", () => {
    const days = [...completeDays("2027-01-01", 5), day("2027-01-06", { waterOz: 100 }), day("2027-01-07"), day("2027-01-08")];
    expect(challengeStatus("2027-01-01", 75, days, "2027-01-09")).toMatchObject({
      state: "active", dayNumber: 3, streak: 2, countingFrom: "2027-01-07", lastMissed: "2027-01-06",
    });
  });

  it("treats a day with nothing logged as missed", () => {
    const days = [day("2027-01-01"), day("2027-01-03")];
    expect(challengeStatus("2027-01-01", 75, days, "2027-01-04")).toMatchObject({ dayNumber: 2, lastMissed: "2027-01-02", countingFrom: "2027-01-03" });
  });

  it("puts the count right again once a forgotten day is filled in", () => {
    const days = completeDays("2027-01-01", 8);
    expect(challengeStatus("2027-01-01", 75, days, "2027-01-09")).toMatchObject({ dayNumber: 9, lastMissed: null });
  });

  it("finishes on the day the target is reached, and stays finished afterwards", () => {
    const days = completeDays("2027-01-01", 30);
    expect(challengeStatus("2027-01-01", 30, days, "2027-01-30")).toEqual({ state: "finished", start: "2027-01-01", length: 30, finishedOn: "2027-01-30" });
    expect(challengeStatus("2027-01-01", 30, days, "2027-03-15")).toMatchObject({ state: "finished", finishedOn: "2027-01-30" });
    // one day short is still active on day 30
    expect(challengeStatus("2027-01-01", 30, days.slice(0, 29), "2027-01-30")).toMatchObject({ state: "active", dayNumber: 30 });
  });

  it("carries the count on when 30 days is extended to 75", () => {
    const days = completeDays("2027-01-01", 30);
    expect(challengeStatus("2027-01-01", 75, days, "2027-01-31")).toMatchObject({ state: "active", dayNumber: 31, streak: 30 });
  });

  it("only finishes on an unbroken run, not on total days", () => {
    const days = [...completeDays("2027-01-01", 20), ...completeDays("2027-01-22", 20)];
    expect(challengeStatus("2027-01-01", 30, days, "2027-02-11")).toMatchObject({ state: "active", dayNumber: 21, lastMissed: "2027-01-21" });
  });

  it("ignores days logged before the start date", () => {
    const days = [...completeDays("2026-12-20", 5), day("2027-01-01")];
    expect(challengeStatus("2027-01-01", 75, days, "2027-01-02")).toMatchObject({ dayNumber: 2, streak: 1 });
  });
});

describe("challenge routes", () => {
  it("returns an empty challenge when none is running", async () => {
    expect(await caller().body.getChallenge()).toEqual({ start: null, length: null, days: [] });
    expect(db.getChallengeDays).not.toHaveBeenCalled();
  });

  it("returns the signed-in user's days from the start date", async () => {
    vi.mocked(db.getUserProfile).mockResolvedValue({ challengeStart: "2027-01-01", challengeLength: 30 } as never);
    vi.mocked(db.getChallengeDays).mockResolvedValueOnce([{ id: 3, userId: 42, ...day("2027-01-01"), createdAt: new Date(), updatedAt: new Date() }] as never);
    const result = await caller(42).body.getChallenge();
    expect(db.getChallengeDays).toHaveBeenCalledWith(42, "2027-01-01");
    expect(result).toEqual({ start: "2027-01-01", length: 30, days: [day("2027-01-01")] });
  });

  it("starts, resizes and ends a challenge for the signed-in user", async () => {
    expect(await caller(42).body.startChallenge({ startDate: "2027-01-01", length: 30 })).toEqual({ start: "2027-01-01", length: 30 });
    expect(db.updateChallenge).toHaveBeenLastCalledWith(42, "2027-01-01", 30);

    vi.mocked(db.getUserProfile).mockResolvedValue({ challengeStart: "2027-01-01", challengeLength: 30 } as never);
    expect(await caller(42).body.setChallengeLength({ length: 75 })).toEqual({ start: "2027-01-01", length: 75 });

    await caller(42).body.endChallenge();
    expect(db.updateChallenge).toHaveBeenLastCalledWith(42, null, null);
  });

  it("will not resize a challenge that has not started", async () => {
    await expect(caller().body.setChallengeLength({ length: 75 })).rejects.toThrow("Start the challenge first.");
    expect(db.updateChallenge).not.toHaveBeenCalled();
  });

  it("ticks one task and adds water for one day", async () => {
    expect(await caller(42).body.setChallengeTask({ date: "2027-01-02", task: "reading", done: true })).toEqual({ date: "2027-01-02", reading: true });
    expect(db.setChallengeTask).toHaveBeenCalledWith(42, "2027-01-02", "reading", true);
    expect(await caller(42).body.addChallengeWater({ date: "2027-01-02", oz: 32 })).toEqual({ date: "2027-01-02", waterOz: 32 });
    expect(db.addChallengeWater).toHaveBeenCalledWith(42, "2027-01-02", 32);
  });

  it("rejects bad input and signed-out callers", async () => {
    await expect(caller().body.setChallengeTask({ date: "2027-01-02", task: "sleep" as never, done: true })).rejects.toThrow();
    await expect(caller().body.setChallengeTask({ date: "2027-02-30", task: "diet", done: true })).rejects.toThrow();
    await expect(caller().body.addChallengeWater({ date: "2027-01-02", oz: 0 })).rejects.toThrow();
    await expect(caller().body.addChallengeWater({ date: "2027-01-02", oz: 12.5 })).rejects.toThrow();
    await expect(caller().body.startChallenge({ startDate: "2027-01-01", length: 0 })).rejects.toThrow();
    await expect(caller(null).body.getChallenge()).rejects.toThrow();
    await expect(caller(null).body.setChallengeTask({ date: "2027-01-02", task: "diet", done: true })).rejects.toThrow();
    expect(db.setChallengeTask).not.toHaveBeenCalled();
    expect(db.addChallengeWater).not.toHaveBeenCalled();
  });
});
