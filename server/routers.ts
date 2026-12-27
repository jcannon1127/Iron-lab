import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { clearSessionCookie } from "./auth";
import { EstimateError, MEAL_PHOTO_MAX_CHARS, MEAL_PHOTO_TYPES, MEAL_TEXT_MAX, estimateProtein, isEstimateConfigured } from "./proteinEstimate";
import { systemRouter } from "./_core/systemRouter";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import {
  getUserSessions,
  getSessionByDate,
  getSessionSets,
  createSession,
  updateSessionTotals,
  updateSessionGoal,
  deleteSession,
  addSet,
  deleteSet,
  editSet,
  getUserTemplates,
  createTemplate,
  deleteTemplate,
  getUserProfile,
  upsertUserProfile,
  getUserPRs,
  checkAndUpdatePR,
  recomputePRsForUser,
  getDailyLeaderboard,
  getAllTimeLeaderboard,
  deleteUser,
  getSessionsByDateAndSport,
  updateSwimSessionTotals,
  markSwimSessionComplete,
  updatePoolLengthAndGoal,
  getSwimLeaderboard,
  getDailyLogs,
  upsertDailyLog,
  deleteDailyLog,
  updateBodyGoals,
  addDailyProtein,
  setDailyProtein,
  updateProteinGoal,
  getChallengeDays,
  setChallengeTask,
  addChallengeWater,
  updateChallenge,
  getLiftDays,
} from "./db";
import { CHALLENGE_TASKS, DEFAULT_CHALLENGE_LENGTH, type ChallengeDay } from "../shared/challenge";
import { LIFTS, defaultRepGoal, isBodyweightLift, liftLabel, type Lift } from "../shared/lifts";

/** Which lift a call is about. Left out, it means bench press, so older app builds keep working. */
const liftInput = z.enum(LIFTS).default("bench_press");

/** Barbell and machine sets need a weight above 0. Bodyweight sets may be 0 (no added weight). */
const setWeight = z.number().min(0).max(2000);
function assertWeightFits(lift: Lift, weight: number): void {
  if (weight <= 0 && !isBodyweightLift(lift)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a weight above 0." });
  }
}

/** A real calendar day as YYYY-MM-DD (rejects 2026-02-31 and the like). */
const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(s + "T00:00:00Z");
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, "Not a valid date");

function formatDateLabel(iso: string): string {
  const d = new Date(iso + "T12:00:00");
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query((opts) => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      clearSessionCookie(ctx.res);
      return { success: true } as const;
    }),
    deleteAccount: protectedProcedure.mutation(async ({ ctx }) => {
      const userId = ctx.user.id;
      // Clear session cookie first so the client is immediately logged out
      clearSessionCookie(ctx.res);
      // Cascade-delete all user data (sessions, sets, templates, PRs, tokens, profile)
      await deleteUser(userId);
      return { success: true } as const;
    }),
  }),

  workout: router({
    /** Get all sessions for the current user with their sets (newest first) */
    getSessions: protectedProcedure
      .input(z.object({ lift: liftInput }).optional())
      .query(async ({ ctx, input }) => {
      const lift = input?.lift ?? "bench_press";
      const sessions = (await getUserSessions(ctx.user.id)).filter((session) => session.sport === lift);
      const withSets = await Promise.all(
        sessions.map(async (session) => {
          const sets = await getSessionSets(session.id);
          return { ...session, sets };
        })
      );
      return withSets;
    }),

    /** Every day with at least one rep of any lift (for the Body tab) */
    getLiftDays: protectedProcedure.query(async ({ ctx }) => getLiftDays(ctx.user.id)),

    /** Get or create today's session */
    getTodaySession: protectedProcedure
      .input(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), lift: liftInput }).optional())
      .query(async ({ ctx, input }) => {
        const lift = input?.lift ?? "bench_press";
        const REP_GOAL = defaultRepGoal(lift);
        const today = input?.date ?? new Date().toISOString().slice(0, 10);
        const isToday = today === new Date().toISOString().slice(0, 10);
        let session = await getSessionsByDateAndSport(ctx.user.id, today, lift);
        // Only auto-create session for today, not for past dates
        if (!session && isToday) {
          session = await createSession({
            userId: ctx.user.id,
            date: today,
            label: formatDateLabel(today),
            goal: REP_GOAL,
            totalReps: 0,
            totalVolume: 0,
            completed: false,
            sport: lift,
          });
        }
        if (!session) return { id: 0, date: today, label: formatDateLabel(today), goal: REP_GOAL, totalReps: 0, totalVolume: 0, completed: false, sets: [], userId: ctx.user.id, createdAt: new Date(), updatedAt: new Date(), sport: lift, totalYards: 0, swimYardsGoal: 1500 };
        const sets = await getSessionSets(session.id);
        return { ...session, sets };
      }),

    /** Add a set to today's session */
    addSet: protectedProcedure
      .input(z.object({
        weight: setWeight,
        reps: z.number().int().positive(),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        lift: liftInput,
      }))
      .mutation(async ({ ctx, input }) => {
        assertWeightFits(input.lift, input.weight);
        const lift = input.lift;
        const REP_GOAL = defaultRepGoal(lift);
        const today = input.date ?? new Date().toISOString().slice(0, 10);
        let session = await getSessionsByDateAndSport(ctx.user.id, today, lift);
        if (!session) {
          session = await createSession({
            userId: ctx.user.id,
            date: today,
            label: formatDateLabel(today),
            goal: REP_GOAL,
            totalReps: 0,
            totalVolume: 0,
            completed: false,
            sport: lift,
          });
        }
        const volume = input.weight * input.reps;
        const newSet = await addSet({
          sessionId: session.id,
          userId: ctx.user.id,
          weight: input.weight,
          reps: input.reps,
          volume,
          sport: lift,
          performedAt: Date.now(),
        });
        const allSets = await getSessionSets(session.id);
        const totalReps = allSets.reduce((sum, s) => sum + (s.reps ?? 0), 0);
        const totalVolume = allSets.reduce((sum, s) => sum + (s.volume ?? 0), 0);
        await updateSessionTotals(session.id, totalReps, totalVolume, session.goal);
        return { set: newSet, sessionId: session.id, totalReps, totalVolume, completed: totalReps >= session.goal };
      }),

    /** Delete a set and recalculate totals */
    deleteSet: protectedProcedure
      .input(z.object({ setId: z.number().int().positive(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), lift: liftInput }))
      .mutation(async ({ ctx, input }) => {
        const today = input.date ?? new Date().toISOString().slice(0, 10);
        const session = await getSessionsByDateAndSport(ctx.user.id, today, input.lift);
        if (!session) throw new Error("No session found for today");
        await deleteSet(input.setId, ctx.user.id);
        const allSets = await getSessionSets(session.id);
        const totalReps = allSets.reduce((sum, s) => sum + (s.reps ?? 0), 0);
        const totalVolume = allSets.reduce((sum, s) => sum + (s.volume ?? 0), 0);
        await updateSessionTotals(session.id, totalReps, totalVolume, session.goal);
        await recomputePRsForUser(ctx.user.id);
        return { totalReps, totalVolume, completed: totalReps >= session.goal };
      }),

    /** Edit a set's weight and reps, recalculate session totals */
    editSet: protectedProcedure
      .input(z.object({ setId: z.number().int().positive(), weight: setWeight, reps: z.number().int().positive(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), lift: liftInput }))
      .mutation(async ({ ctx, input }) => {
        assertWeightFits(input.lift, input.weight);
        const today = input.date ?? new Date().toISOString().slice(0, 10);
        const session = await getSessionsByDateAndSport(ctx.user.id, today, input.lift);
        if (!session) throw new Error("No session found for today");
        await editSet(input.setId, ctx.user.id, input.weight, input.reps);
        const allSets = await getSessionSets(session.id);
        const totalReps = allSets.reduce((sum, s) => sum + (s.reps ?? 0), 0);
        const totalVolume = allSets.reduce((sum, s) => sum + (s.volume ?? 0), 0);
        await updateSessionTotals(session.id, totalReps, totalVolume, session.goal);
        await recomputePRsForUser(ctx.user.id);
        return { totalReps, totalVolume, completed: totalReps >= session.goal };
      }),

    /** Update the rep goal for today's session */
    updateGoal: protectedProcedure
      .input(z.object({ goal: z.number().int().min(1).max(1000), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), lift: liftInput }))
      .mutation(async ({ ctx, input }) => {
        const lift = input.lift;
        const today = input.date ?? new Date().toISOString().slice(0, 10);
        let session = await getSessionsByDateAndSport(ctx.user.id, today, lift);
        if (!session) {
          session = await createSession({
            userId: ctx.user.id,
            date: today,
            label: formatDateLabel(today),
            goal: input.goal,
            totalReps: 0,
            totalVolume: 0,
            completed: false,
            sport: lift,
          });
        } else {
          // Persist the goal column AND recompute completed flag
          await updateSessionGoal(session.id, input.goal, session.totalReps);
        }
        return { goal: input.goal };
      }),

    /** Templates: list, create, delete */
    getTemplates: protectedProcedure
      .input(z.object({ lift: liftInput }).optional())
      .query(async ({ ctx, input }) => {
      return getUserTemplates(ctx.user.id, input?.lift ?? "bench_press");
    }),

    createTemplate: protectedProcedure
      .input(z.object({
        name: z.string().min(1).max(64),
        sets: z.array(z.object({ weight: z.number().positive(), reps: z.number().int().positive() })).min(1).max(20),
        lift: liftInput,
      }))
      .mutation(async ({ ctx, input }) => {
        return createTemplate(ctx.user.id, input.name, input.sets, input.lift);
      }),

    deleteTemplate: protectedProcedure
      .input(z.object({ templateId: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
        await deleteTemplate(input.templateId, ctx.user.id);
        return { success: true };
      }),

    /** Reset (delete) the selected session */
    resetToday: protectedProcedure
      .input(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), lift: liftInput }).optional())
      .mutation(async ({ ctx, input }) => {
      const today = input?.date ?? new Date().toISOString().slice(0, 10);
      const session = await getSessionsByDateAndSport(ctx.user.id, today, input?.lift ?? "bench_press");
      if (session) await deleteSession(session.id, ctx.user.id);
      await recomputePRsForUser(ctx.user.id);
      return { success: true };
      }),

    /** Get user's personal records */
    getPRs: protectedProcedure
      .input(z.object({ lift: liftInput }).optional())
      .query(async ({ ctx, input }) => {
      return getUserPRs(ctx.user.id, input?.lift ?? "bench_press");
    }),

    /** Check PRs after adding a set — called client-side after addSet */
    checkPRs: protectedProcedure
      .input(z.object({
        setId: z.number().int().positive(),
        weight: setWeight,
        reps: z.number().int().positive(),
        sessionVolume: z.number().int().nonnegative(),
        /** Total reps in the session so far; the session record for bodyweight lifts. */
        sessionReps: z.number().int().nonnegative().optional(),
        sessionDate: z.string(),
        lift: liftInput,
      }))
      .mutation(async ({ ctx, input }) => {
        const lift = input.lift;
        assertWeightFits(lift, input.weight);
        const name = lift === "bench_press" ? "" : `${liftLabel(lift)}: `;
        const newPRs: string[] = [];

        if (isBodyweightLift(lift)) {
          // Counted in reps: weight is added weight, and 0 means plain bodyweight.
          if (input.weight > 0) {
            const isMaxWeight = await checkAndUpdatePR(ctx.user.id, "maxWeight", input.weight, input.sessionDate, input.setId, undefined, lift);
            if (isMaxWeight) newPRs.push(`${name}New max added weight: ${input.weight} lbs!`);
          }
          if (input.sessionReps != null && input.sessionReps > 0) {
            const isBestSession = await checkAndUpdatePR(ctx.user.id, "bestSession", input.sessionReps, input.sessionDate, input.setId, undefined, lift);
            if (isBestSession) newPRs.push(`${name}New best session: ${input.sessionReps} reps!`);
          }
          const isBestReps = await checkAndUpdatePR(ctx.user.id, "bestRepsAtWeight", input.reps, input.sessionDate, input.setId, input.weight, lift);
          if (isBestReps) {
            newPRs.push(input.weight > 0
              ? `${name}New best set with +${input.weight} lbs: ${input.reps} reps!`
              : `${name}New best set: ${input.reps} reps!`);
          }
          return { newPRs };
        }

        // Max weight PR
        const isMaxWeight = await checkAndUpdatePR(ctx.user.id, "maxWeight", input.weight, input.sessionDate, input.setId, undefined, lift);
        if (isMaxWeight) newPRs.push(`${name}New max weight: ${input.weight} lbs!`);
        // Best session volume PR
        const isBestSession = await checkAndUpdatePR(ctx.user.id, "bestSession", input.sessionVolume, input.sessionDate, input.setId, undefined, lift);
        if (isBestSession) newPRs.push(`${name}New best session volume: ${input.sessionVolume.toLocaleString()} lbs!`);
        // Best reps at this weight PR
        const isBestReps = await checkAndUpdatePR(ctx.user.id, "bestRepsAtWeight", input.reps, input.sessionDate, input.setId, input.weight, lift);
        if (isBestReps) newPRs.push(`${name}New best reps at ${input.weight} lbs: ${input.reps} reps!`);
        return { newPRs };
      }),
  }),

  profile: router({
    /** Get current user's profile */
    get: protectedProcedure.query(async ({ ctx }) => {
      return getUserProfile(ctx.user.id);
    }),

    /** Update display name and/or leaderboard opt-in */
    update: protectedProcedure
      .input(z.object({
        displayName: z.string().min(1).max(32).optional(),
        leaderboardOptIn: z.boolean().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        return upsertUserProfile(ctx.user.id, input);
      }),

    /** Update pool length and swim yards goal */
    updateSwimSettings: protectedProcedure
      .input(z.object({
        poolLength: z.enum(["25yd", "25m", "50m"]),
        swimYardsGoal: z.number().int().min(100).max(20000),
      }))
      .mutation(async ({ ctx, input }) => {
        return updatePoolLengthAndGoal(ctx.user.id, input.poolLength, input.swimYardsGoal);
      }),
  }),

  swim: router({
    /** Get or create today's swim session (or load a past date's session) */
    getTodaySession: protectedProcedure
      .input(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).optional())
      .query(async ({ ctx, input }) => {
        const today = input?.date ?? new Date().toISOString().slice(0, 10);
        const isToday = today === new Date().toISOString().slice(0, 10);
        let session = await getSessionsByDateAndSport(ctx.user.id, today, "swimming");
        // Only auto-create session for today, not for past dates
        if (!session && isToday) {
          session = await createSession({
            userId: ctx.user.id,
            date: today,
            label: formatDateLabel(today),
            goal: 0,
            totalReps: 0,
            totalVolume: 0,
            completed: false,
            sport: "swimming",
            totalYards: 0,
          });
        }
        if (!session) return { id: 0, date: today, label: formatDateLabel(today), goal: 0, totalReps: 0, totalVolume: 0, completed: false, sets: [], userId: ctx.user.id, createdAt: new Date(), updatedAt: new Date(), sport: 'swimming' as const, totalYards: 0, swimYardsGoal: 1500 };
        const sets = await getSessionSets(session.id);
        return { ...session, sets };
      }),

    /** Add a swim block (e.g. 12 × 25 on 0:40) */
    addBlock: protectedProcedure
      .input(z.object({
        distanceYards: z.number().int().positive(),
        repCount: z.number().int().positive(),
        swimTimeSeconds: z.number().int().positive().optional(),
        intervalSeconds: z.number().int().positive().optional(),
        stroke: z.enum(["freestyle", "breaststroke", "backstroke", "butterfly", "mixed"]).default("freestyle"),
        isWarmup: z.boolean().default(false),
        isCooldown: z.boolean().default(false),
        swimYardsGoal: z.number().int().min(100).max(20000).default(1500),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const today = input.date ?? new Date().toISOString().slice(0, 10);
        let session = await getSessionsByDateAndSport(ctx.user.id, today, "swimming");
        if (!session) {
          session = await createSession({
            userId: ctx.user.id,
            date: today,
            label: formatDateLabel(today),
            goal: 0,
            totalReps: 0,
            totalVolume: 0,
            completed: false,
            sport: "swimming",
            totalYards: 0,
          });
        }
        const blockYards = input.distanceYards * input.repCount;
        const newSet = await addSet({
          sessionId: session.id,
          userId: ctx.user.id,
          sport: "swimming",
          distanceYards: input.distanceYards,
          repCount: input.repCount,
          swimTimeSeconds: input.swimTimeSeconds,
          intervalSeconds: input.intervalSeconds,
          stroke: input.stroke,
          isWarmup: input.isWarmup,
          isCooldown: input.isCooldown,
          performedAt: Date.now(),
        });
        const allSets = await getSessionSets(session.id);
        const totalYards = allSets.reduce((sum, s) => sum + (s.distanceYards ?? 0) * (s.repCount ?? 1), 0);
        await updateSwimSessionTotals(session.id, totalYards, input.swimYardsGoal);
        return { set: newSet, sessionId: session.id, totalYards, blockYards, completed: totalYards >= input.swimYardsGoal };
      }),

    /** Delete a swim block */
    deleteBlock: protectedProcedure
      .input(z.object({ setId: z.number().int().positive(), swimYardsGoal: z.number().int().min(100).max(20000).default(1500) }))
      .mutation(async ({ ctx, input }) => {
        const today = new Date().toISOString().slice(0, 10);
        const session = await getSessionsByDateAndSport(ctx.user.id, today, "swimming");
        if (!session) throw new Error("No swim session found for today");
        await deleteSet(input.setId, ctx.user.id);
        const allSets = await getSessionSets(session.id);
        const totalYards = allSets.reduce((sum, s) => sum + (s.distanceYards ?? 0) * (s.repCount ?? 1), 0);
        await updateSwimSessionTotals(session.id, totalYards, input.swimYardsGoal);
        return { totalYards, completed: totalYards >= input.swimYardsGoal };
      }),

    /** Reset today's swim session */
    resetToday: protectedProcedure.mutation(async ({ ctx }) => {
      const today = new Date().toISOString().slice(0, 10);
      const session = await getSessionsByDateAndSport(ctx.user.id, today, "swimming");
      if (session) await deleteSession(session.id, ctx.user.id);
      return { success: true };
    }),

    /** Get all swim sessions for history/chart */
    getSessions: protectedProcedure.query(async ({ ctx }) => {
      const sessions = await getUserSessions(ctx.user.id);
      const swimSessions = sessions.filter((s) => s.sport === "swimming");
      const withSets = await Promise.all(
        swimSessions.map(async (session) => {
          const sets = await getSessionSets(session.id);
          return { ...session, sets };
        })
      );
      return withSets;
    }),

    /** Mark today's swim session as complete */
    completeSession: protectedProcedure.mutation(async ({ ctx }) => {
      const today = new Date().toISOString().slice(0, 10);
      const session = await getSessionsByDateAndSport(ctx.user.id, today, "swimming");
      if (!session) throw new Error("No swim session found for today");
      await markSwimSessionComplete(session.id);
      return { success: true };
    }),

    /** Daily swim leaderboard */
    leaderboard: protectedProcedure
      .input(z.object({ date: z.string().optional() }))
      .query(async ({ input }) => {
        const date = input.date ?? new Date().toISOString().slice(0, 10);
        return getSwimLeaderboard(date);
      }),
  }),

  body: router({
    /** All of the current user's daily logs (newest first) plus their weight goals */
    getLogs: protectedProcedure.query(async ({ ctx }) => {
      const [logs, profile] = await Promise.all([getDailyLogs(ctx.user.id), getUserProfile(ctx.user.id)]);
      return {
        logs,
        startWeight: profile?.startWeight ?? null,
        goalWeight: profile?.goalWeight ?? null,
        proteinGoal: profile?.proteinGoal ?? null,
        estimateAvailable: isEstimateConfigured(),
      };
    }),

    /** Save one day. The date always comes from the client so it is the user's local day. */
    saveLog: protectedProcedure
      .input(z.object({
        date: dateString,
        weight: z.number().min(50).max(700).nullable(),
        steps: z.number().int().min(0).max(200000).nullable(),
        sleepHours: z.number().min(0).max(24).nullable(),
        saltyMeals: z.number().int().min(0).max(20),
        dietSodas: z.number().int().min(0).max(20),
        strength: z.boolean(),
        notes: z.string().max(1000).nullable(),
      }))
      .mutation(async ({ ctx, input }) => {
        const notes = input.notes?.trim() ? input.notes.trim() : null;
        const weight = input.weight == null ? null : Math.round(input.weight * 10) / 10;
        return upsertDailyLog(ctx.user.id, { ...input, weight, notes });
      }),

    /** Delete one day */
    deleteLog: protectedProcedure
      .input(z.object({ date: dateString }))
      .mutation(async ({ ctx, input }) => {
        await deleteDailyLog(ctx.user.id, input.date);
        return { success: true } as const;
      }),

    /** Add grams of protein to a day's running total (negative takes some back off) */
    addProtein: protectedProcedure
      .input(z.object({
        date: dateString,
        grams: z.number().int().min(-500).max(500).refine((g) => g !== 0, "Enter an amount"),
      }))
      .mutation(async ({ ctx, input }) => {
        const log = await addDailyProtein(ctx.user.id, input.date, input.grams);
        return { date: log.date, protein: log.protein };
      }),

    /**
     * Estimate the protein in a meal from a description, a photo, or both. Saves nothing:
     * the client shows the result and the user adds it with addProtein.
     */
    estimateProtein: protectedProcedure
      .input(z.object({
        text: z.string().trim().max(MEAL_TEXT_MAX).default(""),
        photo: z.object({
          mediaType: z.enum(MEAL_PHOTO_TYPES),
          data: z.string().min(100).max(MEAL_PHOTO_MAX_CHARS, "That photo is too large").regex(/^[A-Za-z0-9+/]+={0,2}$/, "That photo could not be read"),
        }).optional(),
      }).refine((v) => v.photo != null || v.text.length >= 3, "Describe what you ate, or add a photo"))
      .mutation(async ({ ctx, input }) => {
        try {
          return await estimateProtein(ctx.user.id, input.text, input.photo);
        } catch (err) {
          if (err instanceof EstimateError) {
            const code = err.code === "limit" ? "TOO_MANY_REQUESTS"
              : err.code === "not_food" ? "BAD_REQUEST"
              : err.code === "not_configured" ? "PRECONDITION_FAILED"
              : "INTERNAL_SERVER_ERROR";
            throw new TRPCError({ code, message: err.message });
          }
          throw err;
        }
      }),

    /** Set a day's protein total outright; null clears it */
    setProtein: protectedProcedure
      .input(z.object({
        date: dateString,
        protein: z.number().int().min(0).max(1000).nullable(),
      }))
      .mutation(async ({ ctx, input }) => {
        const log = await setDailyProtein(ctx.user.id, input.date, input.protein);
        return { date: log.date, protein: log.protein };
      }),

    /** Set the daily protein target in grams; null removes it */
    setProteinGoal: protectedProcedure
      .input(z.object({ proteinGoal: z.number().int().min(10).max(500).nullable() }))
      .mutation(async ({ ctx, input }) => {
        const profile = await updateProteinGoal(ctx.user.id, input.proteinGoal);
        return { proteinGoal: profile.proteinGoal };
      }),

    /** 75 Hard: the challenge settings and every checklist day since it started */
    getChallenge: protectedProcedure.query(async ({ ctx }): Promise<{ start: string | null; length: number | null; days: ChallengeDay[] }> => {
      const profile = await getUserProfile(ctx.user.id);
      const start = profile?.challengeStart ?? null;
      if (!start) return { start: null, length: null, days: [] };
      const rows = await getChallengeDays(ctx.user.id, start);
      return {
        start,
        length: profile?.challengeLength ?? DEFAULT_CHALLENGE_LENGTH,
        days: rows.map((r) => ({
          date: r.date,
          diet: r.diet,
          workoutOne: r.workoutOne,
          workoutTwo: r.workoutTwo,
          waterOz: r.waterOz,
          reading: r.reading,
          photo: r.photo,
        })),
      };
    }),

    /** Start the challenge (or restart it from a new date). Earlier checklist days are kept. */
    startChallenge: protectedProcedure
      .input(z.object({ startDate: dateString, length: z.number().int().min(1).max(365) }))
      .mutation(async ({ ctx, input }) => {
        const profile = await updateChallenge(ctx.user.id, input.startDate, input.length);
        return { start: profile.challengeStart, length: profile.challengeLength };
      }),

    /** Change how many days the running challenge lasts, for example 30 up to 75 */
    setChallengeLength: protectedProcedure
      .input(z.object({ length: z.number().int().min(1).max(365) }))
      .mutation(async ({ ctx, input }) => {
        const current = await getUserProfile(ctx.user.id);
        if (!current?.challengeStart) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Start the challenge first." });
        }
        const profile = await updateChallenge(ctx.user.id, current.challengeStart, input.length);
        return { start: profile.challengeStart, length: profile.challengeLength };
      }),

    /** Stop tracking the challenge. Checklist days already logged are kept. */
    endChallenge: protectedProcedure.mutation(async ({ ctx }) => {
      await updateChallenge(ctx.user.id, null, null);
      return { success: true } as const;
    }),

    /** Tick or untick one task for one day */
    setChallengeTask: protectedProcedure
      .input(z.object({ date: dateString, task: z.enum(CHALLENGE_TASKS), done: z.boolean() }))
      .mutation(async ({ ctx, input }) => {
        const row = await setChallengeTask(ctx.user.id, input.date, input.task, input.done);
        return { date: row.date, [input.task]: row[input.task] };
      }),

    /** Add ounces of water to a day (negative takes some back off) */
    addChallengeWater: protectedProcedure
      .input(z.object({
        date: dateString,
        oz: z.number().int().min(-512).max(512).refine((n) => n !== 0, "Enter an amount"),
      }))
      .mutation(async ({ ctx, input }) => {
        const row = await addChallengeWater(ctx.user.id, input.date, input.oz);
        return { date: row.date, waterOz: row.waterOz };
      }),

    /** Set starting and goal body weight (lbs) */
    setGoals: protectedProcedure
      .input(z.object({
        startWeight: z.number().min(50).max(700).nullable(),
        goalWeight: z.number().min(50).max(700).nullable(),
      }))
      .mutation(async ({ ctx, input }) => {
        const profile = await updateBodyGoals(ctx.user.id, input.startWeight, input.goalWeight);
        return { startWeight: profile.startWeight, goalWeight: profile.goalWeight };
      }),
  }),

  leaderboard: router({
    /** Daily leaderboard for a given date (defaults to today) */
    daily: protectedProcedure
      .input(z.object({ date: z.string().optional() }))
      .query(async ({ input }) => {
        const date = input.date ?? new Date().toISOString().slice(0, 10);
        return getDailyLeaderboard(date);
      }),

    /** All-time leaderboard */
    allTime: protectedProcedure.query(async () => {
      return getAllTimeLeaderboard();
    }),
  }),
});

export type AppRouter = typeof appRouter;
