import { and, desc, eq, gt, gte, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import {
  users,
  workoutSessions,
  workoutSets,
  workoutTemplates,
  workoutTemplateSets,
  userProfiles,
  personalRecords,
  passwordResetTokens,
  dailyLogs,
  challengeDays,
  type ChallengeDayRow,
  type DailyLog,
  type InsertUser,
  type InsertWorkoutSession,
  type InsertWorkoutSet,
  type WorkoutSession,
  type WorkoutSet,
  type WorkoutTemplate,
  type WorkoutTemplateSet,
  type UserProfile,
  type PersonalRecord,
  type InsertPasswordResetToken,
} from "../drizzle/schema";
import { computeRecords, isLift, type Lift } from "../shared/lifts";

type Sport = WorkoutSession["sport"];

let _db: ReturnType<typeof drizzle> | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      const pool = new Pool({ connectionString: process.env.DATABASE_URL });
      _db = drizzle(pool);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

// ─── Auth / User helpers ──────────────────────────────────────────────────────

export async function getUserByEmail(email: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.email, email)).limit(1);
  return result[0];
}

export async function getUserByGoogleId(googleId: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.googleId, googleId)).limit(1);
  return result[0];
}

export async function getUserByAppleId(appleId: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.appleId, appleId)).limit(1);
  return result[0];
}

export async function getUserById(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return result[0];
}

export async function createUser(data: InsertUser) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.insert(users).values({ ...data, lastSignedIn: new Date() }).returning();
  if (!result[0]) throw new Error("Failed to create user");
  return result[0];
}

export async function touchLastSignedIn(userId: number) {
  const db = await getDb();
  if (!db) return;
  await db.update(users).set({ lastSignedIn: new Date() }).where(eq(users.id, userId));
}

// ─── Workout Session helpers ──────────────────────────────────────────────────

export async function getUserSessions(userId: number): Promise<WorkoutSession[]> {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(workoutSessions)
    .where(eq(workoutSessions.userId, userId))
    .orderBy(desc(workoutSessions.date));
}

export async function getSessionByDate(
  userId: number,
  date: string
): Promise<WorkoutSession | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db
    .select()
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.date, date)))
    .limit(1);
  return result[0];
}

export async function createSession(data: InsertWorkoutSession): Promise<WorkoutSession> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.insert(workoutSessions).values(data).returning();
  if (!result[0]) throw new Error("Failed to create session");
  return result[0];
}

export async function updateSessionTotals(
  sessionId: number,
  totalReps: number,
  totalVolume: number,
  goal: number
): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db
    .update(workoutSessions)
    .set({ totalReps, totalVolume, completed: totalReps >= goal, updatedAt: new Date() })
    .where(eq(workoutSessions.id, sessionId));
}

export async function updateSessionGoal(
  sessionId: number,
  goal: number,
  totalReps: number
): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db
    .update(workoutSessions)
    .set({ goal, completed: totalReps >= goal, updatedAt: new Date() })
    .where(eq(workoutSessions.id, sessionId));
}

export async function deleteSession(sessionId: number, userId: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete(workoutSets).where(and(eq(workoutSets.sessionId, sessionId), eq(workoutSets.userId, userId)));
  await db.delete(workoutSessions).where(and(eq(workoutSessions.id, sessionId), eq(workoutSessions.userId, userId)));
}

// ─── Workout Set helpers ──────────────────────────────────────────────────────

export async function getSessionSets(sessionId: number): Promise<WorkoutSet[]> {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(workoutSets)
    .where(eq(workoutSets.sessionId, sessionId))
    .orderBy(workoutSets.performedAt);
}

export async function addSet(data: InsertWorkoutSet): Promise<WorkoutSet> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.insert(workoutSets).values(data).returning();
  if (!result[0]) throw new Error("Failed to insert set");
  return result[0];
}

export async function deleteSet(setId: number, userId: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete(workoutSets).where(and(eq(workoutSets.id, setId), eq(workoutSets.userId, userId)));
}

export async function editSet(
  setId: number,
  userId: number,
  weight: number,
  reps: number
): Promise<WorkoutSet | undefined> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const volume = weight * reps;
  const result = await db
    .update(workoutSets)
    .set({ weight, reps, volume })
    .where(and(eq(workoutSets.id, setId), eq(workoutSets.userId, userId)))
    .returning();
  return result[0];
}

export async function getSetById(setId: number, userId: number): Promise<WorkoutSet | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db
    .select()
    .from(workoutSets)
    .where(and(eq(workoutSets.id, setId), eq(workoutSets.userId, userId)))
    .limit(1);
  return result[0];
}

// ─── Template helpers ─────────────────────────────────────────────────────────

export async function getUserTemplates(userId: number, lift: Lift = "bench_press"): Promise<(WorkoutTemplate & { sets: WorkoutTemplateSet[] })[]> {
  const db = await getDb();
  if (!db) return [];
  const templates = await db.select().from(workoutTemplates)
    .where(and(eq(workoutTemplates.userId, userId), eq(workoutTemplates.sport, lift)))
    .orderBy(workoutTemplates.createdAt);
  return Promise.all(templates.map(async (t) => {
    const sets = await db!.select().from(workoutTemplateSets)
      .where(eq(workoutTemplateSets.templateId, t.id))
      .orderBy(workoutTemplateSets.position);
    return { ...t, sets };
  }));
}

export async function createTemplate(
  userId: number,
  name: string,
  sets: { weight: number; reps: number }[],
  lift: Lift = "bench_press"
): Promise<WorkoutTemplate & { sets: WorkoutTemplateSet[] }> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const templateResult = await db.insert(workoutTemplates).values({ userId, name, sport: lift }).returning();
  const template = templateResult[0];
  if (!template) throw new Error("Failed to create template");
  if (sets.length > 0) {
    await db.insert(workoutTemplateSets).values(
      sets.map((s, i) => ({ templateId: template.id, userId, weight: s.weight, reps: s.reps, position: i }))
    );
  }
  const savedSets = await db.select().from(workoutTemplateSets)
    .where(eq(workoutTemplateSets.templateId, template.id))
    .orderBy(workoutTemplateSets.position);
  return { ...template, sets: savedSets };
}

export async function deleteTemplate(templateId: number, userId: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete(workoutTemplateSets).where(and(eq(workoutTemplateSets.templateId, templateId), eq(workoutTemplateSets.userId, userId)));
  await db.delete(workoutTemplates).where(and(eq(workoutTemplates.id, templateId), eq(workoutTemplates.userId, userId)));
}

// ─── User Profile helpers ─────────────────────────────────────────────────────

export async function getUserProfile(userId: number): Promise<UserProfile | null> {
  const db = await getDb();
  if (!db) return null;
  const rows = await db.select().from(userProfiles).where(eq(userProfiles.userId, userId)).limit(1);
  return rows[0] ?? null;
}

export async function upsertUserProfile(
  userId: number,
  data: { displayName?: string; leaderboardOptIn?: boolean }
): Promise<UserProfile> {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const result = await db
    .insert(userProfiles)
    .values({ userId, ...data, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: userProfiles.userId,
      set: { ...data, updatedAt: new Date() },
    })
    .returning();
  return result[0]!;
}

// ─── Personal Records helpers ─────────────────────────────────────────────────

export async function getUserPRs(userId: number, lift: Lift = "bench_press"): Promise<PersonalRecord[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(personalRecords)
    .where(and(eq(personalRecords.userId, userId), eq(personalRecords.sport, lift)));
}

export async function checkAndUpdatePR(
  userId: number,
  recordType: string,
  value: number,
  setOnDate: string,
  setId: number,
  atWeight?: number,
  lift: Lift = "bench_press"
): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  const conditions = [
    eq(personalRecords.userId, userId),
    eq(personalRecords.recordType, recordType),
    eq(personalRecords.sport, lift),
  ];
  if (atWeight != null) conditions.push(eq(personalRecords.atWeight, atWeight));

  const existing = await db
    .select()
    .from(personalRecords)
    .where(and(...conditions))
    .limit(1);

  if (existing.length === 0 || value > existing[0]!.value) {
    if (existing.length === 0) {
      await db.insert(personalRecords).values({
        userId,
        recordType,
        value,
        setOnDate,
        setId,
        atWeight: atWeight ?? null,
        sport: lift,
      });
    } else {
      await db.update(personalRecords)
        .set({ value, setOnDate, setId, atWeight: atWeight ?? null, updatedAt: new Date() })
        .where(eq(personalRecords.id, existing[0]!.id));
    }
    return true;
  }
  return false;
}

/** Rebuild every personal record for a user from their sets, one set of records per lift. */
export async function recomputePRsForUser(userId: number): Promise<void> {
  const db = await getDb();
  if (!db) return;

  const sessions = await db
    .select()
    .from(workoutSessions)
    .where(eq(workoutSessions.userId, userId));
  const allSets = await db
    .select()
    .from(workoutSets)
    .where(eq(workoutSets.userId, userId))
    .orderBy(workoutSets.performedAt);

  const records = computeRecords(
    sessions.map((session) => ({ ...session, sets: allSets.filter((s) => s.sessionId === session.id) }))
  );

  await db.delete(personalRecords).where(eq(personalRecords.userId, userId));
  if (records.length > 0) {
    await db.insert(personalRecords).values(
      records.map((r) => ({
        userId,
        recordType: r.recordType,
        value: r.value,
        atWeight: r.atWeight,
        setOnDate: r.setOnDate,
        setId: r.setId,
        sport: r.lift,
      }))
    );
  }
}

/** Every day the user logged at least one rep of a lift, for the Body tab's session chips. */
export async function getLiftDays(userId: number): Promise<{ date: string; lift: Lift }[]> {
  const db = await getDb();
  if (!db) return [];
  const rows = await db
    .select({ date: workoutSessions.date, sport: workoutSessions.sport })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, userId), gt(workoutSessions.totalReps, 0)));
  return rows.flatMap((r) => (isLift(r.sport) ? [{ date: r.date, lift: r.sport }] : []));
}

// ─── Leaderboard helpers ──────────────────────────────────────────────────────

export async function getDailyLeaderboard(date: string): Promise<
  { userId: number; displayName: string | null; totalVolume: number; totalReps: number }[]
> {
  const db = await getDb();
  if (!db) return [];
  return db
    .select({
      userId: workoutSessions.userId,
      displayName: userProfiles.displayName,
      totalVolume: workoutSessions.totalVolume,
      totalReps: workoutSessions.totalReps,
    })
    .from(workoutSessions)
    .innerJoin(
      userProfiles,
      and(eq(userProfiles.userId, workoutSessions.userId), eq(userProfiles.leaderboardOptIn, true))
    )
    .where(and(
      eq(workoutSessions.date, date),
      eq(workoutSessions.sport, "bench_press"),
      gt(workoutSessions.totalVolume, 0),
    ))
    .orderBy(desc(workoutSessions.totalVolume));
}

export async function getAllTimeLeaderboard(): Promise<
  { userId: number; displayName: string | null; bestVolume: number; maxWeight: number }[]
> {
  const db = await getDb();
  if (!db) return [];
  const rows = await db
    .select({
      userId: personalRecords.userId,
      displayName: userProfiles.displayName,
      recordType: personalRecords.recordType,
      value: personalRecords.value,
    })
    .from(personalRecords)
    .innerJoin(
      userProfiles,
      and(eq(userProfiles.userId, personalRecords.userId), eq(userProfiles.leaderboardOptIn, true))
    )
    // The leaderboard is bench press only
    .where(eq(personalRecords.sport, "bench_press"));

  const map = new Map<number, { displayName: string | null; bestVolume: number; maxWeight: number }>();
  for (const r of rows) {
    const entry = map.get(r.userId) ?? { displayName: r.displayName, bestVolume: 0, maxWeight: 0 };
    if (r.recordType === "bestSession") entry.bestVolume = Math.max(entry.bestVolume, r.value);
    if (r.recordType === "maxWeight") entry.maxWeight = Math.max(entry.maxWeight, r.value);
    map.set(r.userId, entry);
  }
  return Array.from(map.entries()).map(([userId, v]) => ({ userId, ...v }));
}

// ─── Password Reset Token helpers ─────────────────────────────────────────────

export async function createPasswordResetToken(data: InsertPasswordResetToken) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  // Invalidate any existing tokens for this user first
  await db.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, data.userId));
  const result = await db.insert(passwordResetTokens).values(data).returning();
  if (!result[0]) throw new Error("Failed to create reset token");
  return result[0];
}

export async function getPasswordResetToken(token: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db
    .select()
    .from(passwordResetTokens)
    .where(
      and(
        eq(passwordResetTokens.token, token),
        gt(passwordResetTokens.expiresAt, new Date())
      )
    )
    .limit(1);
  return result[0];
}

export async function markPasswordResetTokenUsed(tokenId: number) {
  const db = await getDb();
  if (!db) return;
  await db
    .update(passwordResetTokens)
    .set({ usedAt: new Date() })
    .where(eq(passwordResetTokens.id, tokenId));
}

export async function updateUserPassword(userId: number, passwordHash: string) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(users).set({ passwordHash, updatedAt: new Date() }).where(eq(users.id, userId));
}

// ─── Account Deletion ─────────────────────────────────────────────────────────

export async function deleteUser(userId: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  // All related rows cascade-delete via FK constraints (sessions, sets, templates, profile, PRs, tokens)
  // Daily logs are removed explicitly as well, so account deletion never leaves body data behind.
  await db.delete(dailyLogs).where(eq(dailyLogs.userId, userId));
  await db.delete(challengeDays).where(eq(challengeDays.userId, userId));
  await db.delete(users).where(eq(users.id, userId));
}

// ─── Swimming helpers ─────────────────────────────────────────────────────────

export async function getSessionsByDateAndSport(
  userId: number,
  date: string,
  sport: Sport
): Promise<WorkoutSession | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db
    .select()
    .from(workoutSessions)
    .where(
      and(
        eq(workoutSessions.userId, userId),
        eq(workoutSessions.date, date),
        eq(workoutSessions.sport, sport)
      )
    )
    .limit(1);
  return result[0];
}

export async function updateSwimSessionTotals(
  sessionId: number,
  totalYards: number,
  swimYardsGoal: number
): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db
    .update(workoutSessions)
    .set({
      totalYards,
      swimYardsGoal,
      completed: totalYards >= swimYardsGoal,
      updatedAt: new Date(),
    })
    .where(eq(workoutSessions.id, sessionId));
}

export async function updatePoolLengthAndGoal(
  userId: number,
  poolLength: "25yd" | "25m" | "50m",
  swimYardsGoal: number
): Promise<UserProfile> {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const result = await db
    .insert(userProfiles)
    .values({ userId, poolLength, swimYardsGoal, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: userProfiles.userId,
      set: { poolLength, swimYardsGoal, updatedAt: new Date() },
    })
    .returning();
  return result[0]!;
}

export async function getSwimLeaderboard(date: string): Promise<
  { userId: number; displayName: string | null; totalYards: number | null }[]
> {
  const db = await getDb();
  if (!db) return [];
  return db
    .select({
      userId: workoutSessions.userId,
      displayName: userProfiles.displayName,
      totalYards: workoutSessions.totalYards,
    })
    .from(workoutSessions)
    .innerJoin(
      userProfiles,
      and(eq(userProfiles.userId, workoutSessions.userId), eq(userProfiles.leaderboardOptIn, true))
    )
    .where(and(eq(workoutSessions.date, date), eq(workoutSessions.sport, "swimming")))
    .orderBy(desc(workoutSessions.totalYards));
}

export async function markSwimSessionComplete(sessionId: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.update(workoutSessions)
    .set({ completed: true, updatedAt: new Date() })
    .where(eq(workoutSessions.id, sessionId));
}

// ─── Body tracker helpers (daily weight and habits) ───────────────────────────

export type DailyLogInput = {
  date: string;
  weight: number | null;
  steps: number | null;
  sleepHours: number | null;
  saltyMeals: number;
  dietSodas: number;
  strength: boolean;
  notes: string | null;
};

export async function getDailyLogs(userId: number): Promise<DailyLog[]> {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(dailyLogs)
    .where(eq(dailyLogs.userId, userId))
    .orderBy(desc(dailyLogs.date));
}

/** One row per user per day: saving a day again replaces that day's values. */
export async function upsertDailyLog(userId: number, data: DailyLogInput): Promise<DailyLog> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const { date, ...values } = data;
  const result = await db
    .insert(dailyLogs)
    .values({ userId, date, ...values })
    .onConflictDoUpdate({
      target: [dailyLogs.userId, dailyLogs.date],
      set: { ...values, updatedAt: new Date() },
    })
    .returning();
  if (!result[0]) throw new Error("Failed to save daily log");
  return result[0];
}

/**
 * Add (or, with a negative number, take away) grams of protein for one day.
 * Done in a single statement so two quick taps can never lose an entry, and
 * without touching the rest of that day's log. The total never goes below 0.
 */
export async function addDailyProtein(userId: number, date: string, grams: number): Promise<DailyLog> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db
    .insert(dailyLogs)
    .values({ userId, date, protein: Math.max(0, grams) })
    .onConflictDoUpdate({
      target: [dailyLogs.userId, dailyLogs.date],
      set: {
        protein: sql`GREATEST(0, COALESCE(${dailyLogs.protein}, 0) + ${grams})`,
        updatedAt: new Date(),
      },
    })
    .returning();
  if (!result[0]) throw new Error("Failed to save protein");
  return result[0];
}

/** Set one day's protein total outright (null clears it), leaving the rest of the day alone. */
export async function setDailyProtein(userId: number, date: string, protein: number | null): Promise<DailyLog> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db
    .insert(dailyLogs)
    .values({ userId, date, protein })
    .onConflictDoUpdate({
      target: [dailyLogs.userId, dailyLogs.date],
      set: { protein, updatedAt: new Date() },
    })
    .returning();
  if (!result[0]) throw new Error("Failed to save protein");
  return result[0];
}

export async function updateProteinGoal(userId: number, proteinGoal: number | null): Promise<UserProfile> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db
    .insert(userProfiles)
    .values({ userId, proteinGoal, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: userProfiles.userId,
      set: { proteinGoal, updatedAt: new Date() },
    })
    .returning();
  return result[0]!;
}

export async function deleteDailyLog(userId: number, date: string): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete(dailyLogs).where(and(eq(dailyLogs.userId, userId), eq(dailyLogs.date, date)));
}

export async function updateBodyGoals(
  userId: number,
  startWeight: number | null,
  goalWeight: number | null
): Promise<UserProfile> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db
    .insert(userProfiles)
    .values({ userId, startWeight, goalWeight, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: userProfiles.userId,
      set: { startWeight, goalWeight, updatedAt: new Date() },
    })
    .returning();
  return result[0]!;
}

// ─── 75 Hard helpers ──────────────────────────────────────────────────────────

/** Checklist days from `fromDate` on, oldest first. */
export async function getChallengeDays(userId: number, fromDate: string): Promise<ChallengeDayRow[]> {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(challengeDays)
    .where(and(eq(challengeDays.userId, userId), gte(challengeDays.date, fromDate)))
    .orderBy(challengeDays.date);
}

/** Tick or untick one task for one day, leaving the rest of that day alone. */
export async function setChallengeTask(
  userId: number,
  date: string,
  task: "diet" | "workoutOne" | "workoutTwo" | "reading" | "photo",
  done: boolean
): Promise<ChallengeDayRow> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db
    .insert(challengeDays)
    .values({ userId, date, [task]: done })
    .onConflictDoUpdate({
      target: [challengeDays.userId, challengeDays.date],
      set: { [task]: done, updatedAt: new Date() },
    })
    .returning();
  if (!result[0]) throw new Error("Failed to save the task");
  return result[0];
}

/** Add ounces of water (negative takes some back) in one statement; never below 0. */
export async function addChallengeWater(userId: number, date: string, oz: number): Promise<ChallengeDayRow> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db
    .insert(challengeDays)
    .values({ userId, date, waterOz: Math.max(0, oz) })
    .onConflictDoUpdate({
      target: [challengeDays.userId, challengeDays.date],
      set: {
        waterOz: sql`GREATEST(0, ${challengeDays.waterOz} + ${oz})`,
        updatedAt: new Date(),
      },
    })
    .returning();
  if (!result[0]) throw new Error("Failed to save water");
  return result[0];
}

/** Start, change or (with nulls) end the challenge. Logged days are kept either way. */
export async function updateChallenge(
  userId: number,
  challengeStart: string | null,
  challengeLength: number | null
): Promise<UserProfile> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db
    .insert(userProfiles)
    .values({ userId, challengeStart, challengeLength, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: userProfiles.userId,
      set: { challengeStart, challengeLength, updatedAt: new Date() },
    })
    .returning();
  return result[0]!;
}
