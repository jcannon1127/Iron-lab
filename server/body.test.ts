import { describe, expect, it, vi, beforeEach } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

// Mock the db module so tests don't need a real database
vi.mock("./db", () => ({
  getDailyLogs: vi.fn().mockResolvedValue([]),
  upsertDailyLog: vi.fn().mockImplementation(async (userId: number, data: Record<string, unknown>) => ({
    id: 1,
    userId,
    ...data,
    createdAt: new Date(),
    updatedAt: new Date(),
  })),
  deleteDailyLog: vi.fn().mockResolvedValue(undefined),
  updateBodyGoals: vi.fn().mockImplementation(async (userId: number, startWeight: number | null, goalWeight: number | null) => ({
    id: 1,
    userId,
    startWeight,
    goalWeight,
  })),
  getUserProfile: vi.fn().mockResolvedValue(null),
}));

import * as db from "./db";

type AuthenticatedUser = NonNullable<TrpcContext["user"]>;

function createContext(user: AuthenticatedUser | null): TrpcContext {
  return {
    user,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: vi.fn() } as unknown as TrpcContext["res"],
  };
}

function authedUser(id = 7): AuthenticatedUser {
  return {
    id,
    openId: "test-user",
    email: "lifter@example.com",
    name: "Test Lifter",
    loginMethod: "email",
    role: "user",
    createdAt: new Date(),
    updatedAt: new Date(),
    lastSignedIn: new Date(),
  } as AuthenticatedUser;
}

const fullDay = {
  date: "2026-12-07",
  weight: 222.04,
  steps: 8400,
  sleepHours: 7.5,
  saltyMeals: 2,
  dietSodas: 1,
  strength: true,
  notes: "  Bench day  ",
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("body.getLogs", () => {
  it("returns logs with null goals when the user has no profile", async () => {
    const caller = appRouter.createCaller(createContext(authedUser()));
    const result = await caller.body.getLogs();
    expect(result).toEqual({ logs: [], startWeight: null, goalWeight: null });
    expect(db.getDailyLogs).toHaveBeenCalledWith(7);
  });

  it("returns the saved goals from the profile", async () => {
    vi.mocked(db.getUserProfile).mockResolvedValueOnce({ startWeight: 222, goalWeight: 200 } as never);
    const caller = appRouter.createCaller(createContext(authedUser()));
    const result = await caller.body.getLogs();
    expect(result.startWeight).toBe(222);
    expect(result.goalWeight).toBe(200);
  });

  it("rejects signed-out callers", async () => {
    const caller = appRouter.createCaller(createContext(null));
    await expect(caller.body.getLogs()).rejects.toThrow();
    expect(db.getDailyLogs).not.toHaveBeenCalled();
  });
});

describe("body.saveLog", () => {
  it("saves under the signed-in user, rounds weight to 0.1 lb and trims notes", async () => {
    const caller = appRouter.createCaller(createContext(authedUser(42)));
    await caller.body.saveLog(fullDay);
    expect(db.upsertDailyLog).toHaveBeenCalledWith(42, {
      ...fullDay,
      weight: 222,
      notes: "Bench day",
    });
  });

  it("stores empty fields as null", async () => {
    const caller = appRouter.createCaller(createContext(authedUser()));
    await caller.body.saveLog({ ...fullDay, weight: null, steps: null, sleepHours: null, notes: "   " });
    expect(db.upsertDailyLog).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ weight: null, steps: null, sleepHours: null, notes: null })
    );
  });

  it("rejects impossible dates and out-of-range values", async () => {
    const caller = appRouter.createCaller(createContext(authedUser()));
    await expect(caller.body.saveLog({ ...fullDay, date: "2026-02-31" })).rejects.toThrow();
    await expect(caller.body.saveLog({ ...fullDay, date: "12/07/2026" })).rejects.toThrow();
    await expect(caller.body.saveLog({ ...fullDay, weight: 20 })).rejects.toThrow();
    await expect(caller.body.saveLog({ ...fullDay, sleepHours: 25 })).rejects.toThrow();
    await expect(caller.body.saveLog({ ...fullDay, saltyMeals: -1 })).rejects.toThrow();
    expect(db.upsertDailyLog).not.toHaveBeenCalled();
  });
});

describe("body.deleteLog", () => {
  it("deletes only the signed-in user's day", async () => {
    const caller = appRouter.createCaller(createContext(authedUser(42)));
    const result = await caller.body.deleteLog({ date: "2026-12-07" });
    expect(result).toEqual({ success: true });
    expect(db.deleteDailyLog).toHaveBeenCalledWith(42, "2026-12-07");
  });
});

describe("body.setGoals", () => {
  it("saves start and goal weight", async () => {
    const caller = appRouter.createCaller(createContext(authedUser()));
    const result = await caller.body.setGoals({ startWeight: 222, goalWeight: 200 });
    expect(result).toEqual({ startWeight: 222, goalWeight: 200 });
    expect(db.updateBodyGoals).toHaveBeenCalledWith(7, 222, 200);
  });

  it("allows clearing the goals", async () => {
    const caller = appRouter.createCaller(createContext(authedUser()));
    await caller.body.setGoals({ startWeight: null, goalWeight: null });
    expect(db.updateBodyGoals).toHaveBeenCalledWith(7, null, null);
  });
});
