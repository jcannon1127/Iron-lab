import {
  boolean,
  integer,
  pgEnum,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  varchar,
  bigint,
  unique,
} from "drizzle-orm/pg-core";

// ─── Enums ────────────────────────────────────────────────────────────────────

export const roleEnum = pgEnum("role", ["user", "admin"]);
// "swimming" plus one value per lift on the Lifts tab (see shared/lifts.ts)
export const sportEnum = pgEnum("sport", ["bench_press", "swimming", "strict_press", "squat", "hack_squat", "leg_press", "pull_up", "push_up"]);
export const strokeEnum = pgEnum("stroke", ["freestyle", "breaststroke", "backstroke", "butterfly", "mixed"]);
export const poolLengthEnum = pgEnum("pool_length", ["25yd", "25m", "50m"]);

// ─── Users ────────────────────────────────────────────────────────────────────

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  openId: varchar("openId", { length: 64 }).unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }).unique(),
  passwordHash: varchar("passwordHash", { length: 255 }),
  googleId: varchar("googleId", { length: 128 }).unique(),
  appleId: varchar("appleId", { length: 128 }).unique(),
  loginMethod: varchar("loginMethod", { length: 64 }),
  emailVerified: boolean("emailVerified").notNull().default(false),
  role: roleEnum("role").default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

// ─── Workout Sessions ─────────────────────────────────────────────────────────

export const workoutSessions = pgTable("workout_sessions", {
  id: serial("id").primaryKey(),
  userId: integer("userId").notNull(),
  date: varchar("date", { length: 10 }).notNull(),
  label: varchar("label", { length: 64 }).notNull(),
  goal: integer("goal").notNull().default(100),
  totalReps: integer("totalReps").notNull().default(0),
  totalVolume: integer("totalVolume").notNull().default(0),
  completed: boolean("completed").notNull().default(false),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  // Swimming additions
  sport: sportEnum("sport").notNull().default("bench_press"),
  totalYards: integer("totalYards").default(0),
  swimYardsGoal: integer("swimYardsGoal").notNull().default(1500),
});

export type WorkoutSession = typeof workoutSessions.$inferSelect;
export type InsertWorkoutSession = typeof workoutSessions.$inferInsert;

// ─── Workout Sets ─────────────────────────────────────────────────────────────

export const workoutSets = pgTable("workout_sets", {
  id: serial("id").primaryKey(),
  sessionId: integer("sessionId").notNull(),
  userId: integer("userId").notNull(),
  weight: real("weight"),
  reps: integer("reps"),
  volume: real("volume"),
  performedAt: bigint("performedAt", { mode: "number" }).default(0),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  setNumber: integer("setNumber").default(0),
  // Swimming additions
  sport: sportEnum("sport").notNull().default("bench_press"),
  distanceYards: integer("distanceYards"),
  repCount: integer("repCount"),
  swimTimeSeconds: integer("swimTimeSeconds"),
  intervalSeconds: integer("intervalSeconds"),
  stroke: strokeEnum("stroke"),
  isWarmup: boolean("isWarmup").notNull().default(false),
  isCooldown: boolean("isCooldown").notNull().default(false),
});

export type WorkoutSet = typeof workoutSets.$inferSelect;
export type InsertWorkoutSet = typeof workoutSets.$inferInsert;

// ─── Workout Templates ────────────────────────────────────────────────────────

export const workoutTemplates = pgTable("workout_templates", {
  id: serial("id").primaryKey(),
  userId: integer("userId").notNull(),
  name: varchar("name", { length: 64 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  // Which lift the template belongs to
  sport: sportEnum("sport").notNull().default("bench_press"),
});

export const workoutTemplateSets = pgTable("workout_template_sets", {
  id: serial("id").primaryKey(),
  templateId: integer("templateId").notNull(),
  userId: integer("userId").notNull(),
  weight: real("weight").notNull(),
  reps: integer("reps").notNull(),
  position: integer("position").notNull().default(0),
});

export type WorkoutTemplate = typeof workoutTemplates.$inferSelect;
export type InsertWorkoutTemplate = typeof workoutTemplates.$inferInsert;
export type WorkoutTemplateSet = typeof workoutTemplateSets.$inferSelect;
export type InsertWorkoutTemplateSet = typeof workoutTemplateSets.$inferInsert;

// ─── User Profiles ────────────────────────────────────────────────────────────

export const userProfiles = pgTable("user_profiles", {
  id: serial("id").primaryKey(),
  userId: integer("userId").notNull().unique(),
  displayName: varchar("displayName", { length: 32 }),
  leaderboardOptIn: boolean("leaderboardOptIn").notNull().default(false),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  // Swimming additions
  poolLength: poolLengthEnum("poolLength").notNull().default("25yd"),
  swimYardsGoal: integer("swimYardsGoal").notNull().default(1500),
  // Body tracker additions (lbs)
  startWeight: real("startWeight"),
  goalWeight: real("goalWeight"),
  // Daily protein target in grams
  proteinGoal: integer("proteinGoal"),
  // 75 Hard: null start means no challenge is running
  challengeStart: varchar("challengeStart", { length: 10 }),
  challengeLength: integer("challengeLength"),
});

export type UserProfile = typeof userProfiles.$inferSelect;
export type InsertUserProfile = typeof userProfiles.$inferInsert;

// ─── Personal Records ─────────────────────────────────────────────────────────

export const personalRecords = pgTable("personal_records", {
  id: serial("id").primaryKey(),
  userId: integer("userId").notNull(),
  recordType: varchar("recordType", { length: 32 }).notNull(),
  value: real("value").notNull(),
  atWeight: real("atWeight"),
  setOnDate: varchar("setOnDate", { length: 10 }).notNull(),
  setId: integer("setId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  // Records are kept per lift
  sport: sportEnum("sport").notNull().default("bench_press"),
});

export type PersonalRecord = typeof personalRecords.$inferSelect;
export type InsertPersonalRecord = typeof personalRecords.$inferInsert;

// ─── Password Reset Tokens ────────────────────────────────────────────────────

export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: serial("id").primaryKey(),
  userId: integer("userId").notNull(),
  token: varchar("token", { length: 128 }).notNull().unique(),
  expiresAt: timestamp("expiresAt").notNull(),
  usedAt: timestamp("usedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type PasswordResetToken = typeof passwordResetTokens.$inferSelect;
export type InsertPasswordResetToken = typeof passwordResetTokens.$inferInsert;

// ─── Daily Logs (body weight and habits) ──────────────────────────────────────

export const dailyLogs = pgTable(
  "daily_logs",
  {
    id: serial("id").primaryKey(),
    userId: integer("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: varchar("date", { length: 10 }).notNull(),
    weight: real("weight"),
    steps: integer("steps"),
    sleepHours: real("sleepHours"),
    saltyMeals: integer("saltyMeals").notNull().default(0),
    dietSodas: integer("dietSodas").notNull().default(0),
    strength: boolean("strength").notNull().default(false),
    // Grams of protein eaten that day; null until the first entry
    protein: integer("protein"),
    notes: text("notes"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  (t) => [unique("daily_logs_userId_date_unique").on(t.userId, t.date)]
);

export type DailyLog = typeof dailyLogs.$inferSelect;
export type InsertDailyLog = typeof dailyLogs.$inferInsert;

// ─── Challenge Days (75 Hard daily checklist) ─────────────────────────────────

export const challengeDays = pgTable(
  "challenge_days",
  {
    id: serial("id").primaryKey(),
    userId: integer("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: varchar("date", { length: 10 }).notNull(),
    diet: boolean("diet").notNull().default(false),
    workoutOne: boolean("workoutOne").notNull().default(false),
    workoutTwo: boolean("workoutTwo").notNull().default(false),
    waterOz: integer("waterOz").notNull().default(0),
    reading: boolean("reading").notNull().default(false),
    photo: boolean("photo").notNull().default(false),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  (t) => [unique("challenge_days_userId_date_unique").on(t.userId, t.date)]
);

export type ChallengeDayRow = typeof challengeDays.$inferSelect;
