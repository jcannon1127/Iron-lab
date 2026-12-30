/**
 * Iron Lab — 75 Hard card (Body tab)
 * The five daily rules as a checklist, a water counter, and the day count.
 * The day number is worked out from the logged days, so a missed day resets it
 * and filling in a forgotten day puts it right again.
 */

import { useState, type ReactNode } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { BookOpen, Camera, Check, Droplets, Dumbbell, Flame, Sun, Trophy, Undo2, Utensils, X } from "lucide-react";
import { addDays } from "@shared/body";
import {
  CHALLENGE_LENGTHS,
  DEFAULT_CHALLENGE_LENGTH,
  GALLON_OZ,
  challengeStatus,
  isDayComplete,
  rulesDone,
  type ChallengeDay,
  type ChallengeTask,
} from "@shared/challenge";

const WATER_QUICK_ADDS = [8, 16, 24, 32];

function dayLabel(date: string): string {
  return new Date(date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

function emptyDay(date: string): ChallengeDay {
  return { date, diet: false, workoutOne: false, workoutTwo: false, waterOz: 0, reading: false, photo: false };
}

function TaskRow({
  icon,
  title,
  detail,
  done,
  disabled,
  onToggle,
}: {
  icon: ReactNode;
  title: string;
  detail?: string;
  done: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={title}
      disabled={disabled}
      onClick={onToggle}
      className={`w-full flex items-center gap-3 rounded-md border px-3 py-2.5 text-left transition-colors disabled:opacity-60 ${
        done ? "border-green-500/40 bg-green-500/10" : "border-border bg-background hover:border-primary/50"
      }`}
    >
      <span
        className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border ${
          done ? "border-green-500 bg-green-500 text-black" : "border-muted-foreground/40 text-transparent"
        }`}
      >
        <Check className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-sm font-medium text-foreground">
          <span className="text-muted-foreground">{icon}</span>
          {title}
        </span>
        {detail && <span className="block text-xs text-muted-foreground mt-0.5">{detail}</span>}
      </span>
    </button>
  );
}

export default function ChallengeCard({
  date,
  todayStr,
  onPickDate,
  trainedOnDate = [],
}: {
  /** The day shown in the Body tab's date box. */
  date: string;
  todayStr: string;
  onPickDate: (date: string) => void;
  /** Lifts or swims already logged for this day, as a hint beside the workouts. */
  trainedOnDate?: string[];
}) {
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.body.getChallenge.useQuery(undefined);

  const [setupOpen, setSetupOpen] = useState(false);
  const [startDate, setStartDate] = useState(todayStr);
  const [length, setLength] = useState<number>(DEFAULT_CHALLENGE_LENGTH);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [lastWater, setLastWater] = useState<{ date: string; oz: number } | null>(null);

  const refresh = () => utils.body.getChallenge.invalidate();
  /** Show a change at once, then let the server's answer replace it. */
  const patchDay = (day: string, change: Partial<ChallengeDay>) => {
    utils.body.getChallenge.setData(undefined, (old) => {
      if (!old) return old;
      const existing = old.days.find((d) => d.date === day) ?? emptyDay(day);
      const next = { ...existing, ...change };
      const days = [...old.days.filter((d) => d.date !== day), next].sort((a, b) => (a.date < b.date ? -1 : 1));
      return { ...old, days };
    });
  };

  const startMutation = trpc.body.startChallenge.useMutation({
    onSuccess: () => {
      setSetupOpen(false);
      refresh();
      toast.success("75 Hard started");
    },
    onError: (e) => toast.error(e.message),
  });
  const lengthMutation = trpc.body.setChallengeLength.useMutation({ onSuccess: refresh, onError: (e) => toast.error(e.message) });
  const endMutation = trpc.body.endChallenge.useMutation({
    onSuccess: () => {
      setConfirmEnd(false);
      refresh();
      toast.info("Challenge ended. Your logged days are kept.");
    },
    onError: (e) => toast.error(e.message),
  });
  const taskMutation = trpc.body.setChallengeTask.useMutation({
    onMutate: (vars) => patchDay(vars.date, { [vars.task]: vars.done }),
    onError: (e) => toast.error(e.message),
    onSettled: refresh,
  });
  const waterMutation = trpc.body.addChallengeWater.useMutation({
    onSuccess: (row, vars) => {
      patchDay(row.date, { waterOz: row.waterOz });
      setLastWater(vars.oz > 0 ? { date: vars.date, oz: vars.oz } : null);
    },
    onError: (e) => toast.error(e.message),
    onSettled: refresh,
  });

  if (isLoading || !data) return null;

  const days = data.days;
  const status = challengeStatus(data.start, data.length, days, todayStr);

  // ── Not started: one quiet line, opening into a short setup ──
  if (status.state === "none") {
    return (
      <div className="rounded-lg border border-border bg-card p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Flame className="w-4 h-4 text-primary flex-shrink-0" />
            <div className="min-w-0">
              <h3 className="font-display text-sm font-semibold text-foreground uppercase tracking-wide">75 Hard</h3>
              <p className="text-xs text-muted-foreground">Five rules a day: diet, two workouts, a gallon of water, 10 pages, a photo.</p>
            </div>
          </div>
          {!setupOpen && (
            <Button variant="outline" onClick={() => setSetupOpen(true)} className="font-display font-semibold uppercase tracking-wide flex-shrink-0">
              Set up
            </Button>
          )}
        </div>
        {setupOpen && (
          <form
            className="mt-4 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!startDate) return toast.error("Pick a start date.");
              startMutation.mutate({ startDate, length });
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="challenge-start" className="text-xs text-muted-foreground mb-1.5 block">Day 1</label>
                <input id="challenge-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)}
                  className="w-full h-10 rounded-md border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:border-primary" />
              </div>
              <div>
                <div className="text-xs text-muted-foreground mb-1.5">Length</div>
                <div className="flex gap-2" role="radiogroup" aria-label="Challenge length">
                  {CHALLENGE_LENGTHS.map((n) => (
                    <button key={n} type="button" role="radio" aria-checked={length === n} onClick={() => setLength(n)}
                      className={`flex-1 h-10 rounded-md border font-display text-sm font-semibold transition-colors ${
                        length === n ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}>
                      {n} days
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">Miss any rule on any day and the count goes back to day 1. You can extend 30 days to 75 later without losing your count.</p>
            <div className="flex items-center gap-3">
              <Button type="submit" disabled={startMutation.isPending} className="font-display font-semibold uppercase tracking-wide">Start</Button>
              <button type="button" onClick={() => setSetupOpen(false)} className="text-xs text-muted-foreground hover:text-foreground">Cancel</button>
            </div>
          </form>
        )}
      </div>
    );
  }

  const endButton = (
    <button type="button" disabled={endMutation.isPending}
      onClick={() => (confirmEnd ? endMutation.mutate() : setConfirmEnd(true))}
      className="text-xs text-muted-foreground hover:text-destructive transition-colors">
      {confirmEnd ? "Tap again to end the challenge" : "End challenge"}
    </button>
  );

  // ── Starts on a later date ──
  if (status.state === "upcoming") {
    return (
      <div className="rounded-lg border border-border bg-card p-4">
        <div className="flex items-center gap-2">
          <Flame className="w-4 h-4 text-primary" />
          <h3 className="font-display text-sm font-semibold text-foreground uppercase tracking-wide">75 Hard</h3>
        </div>
        <p className="text-sm text-foreground mt-2">
          Day 1 is {dayLabel(status.start)}, {status.startsInDays === 1 ? "tomorrow" : `in ${status.startsInDays} days`}. {status.length} days.
        </p>
        <div className="mt-3">{endButton}</div>
      </div>
    );
  }

  // ── Finished ──
  if (status.state === "finished") {
    return (
      <div className="rounded-lg border border-yellow-500/40 bg-card p-4">
        <div className="flex items-center gap-2">
          <Trophy className="w-4 h-4 text-yellow-400" />
          <h3 className="font-display text-sm font-semibold text-foreground uppercase tracking-wide">
            {status.length} days complete
          </h3>
        </div>
        <p className="text-sm text-foreground mt-2">
          You finished all {status.length} days on {dayLabel(status.finishedOn)}, without a miss.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-4">
          {status.length < 75 && (
            <Button variant="outline" disabled={lengthMutation.isPending} onClick={() => lengthMutation.mutate({ length: 75 })}
              className="font-display font-semibold uppercase tracking-wide">
              Keep going to 75
            </Button>
          )}
          {endButton}
        </div>
      </div>
    );
  }

  // ── Active ──
  const beforeStart = date < status.start;
  const day = days.find((d) => d.date === date) ?? emptyDay(date);
  const done = rulesDone(day);
  const dayComplete = isDayComplete(day);
  const busy = waterMutation.isPending;
  const waterPct = Math.min(100, (day.waterOz / GALLON_OZ) * 100);
  const waterLeft = Math.max(0, GALLON_OZ - day.waterOz);
  const undoOz = lastWater && lastWater.date === date ? lastWater.oz : null;
  const toggle = (task: ChallengeTask) => taskMutation.mutate({ date, task, done: !day[task] });
  const daysDone = status.streak + (status.todayComplete ? 1 : 0);
  const week = Array.from({ length: 7 }, (_, i) => addDays(todayStr, i - 6));

  return (
    <div className={`rounded-lg border bg-card p-4 space-y-3 ${dayComplete ? "border-green-500/40" : "border-primary/40"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <Flame className="w-4 h-4 text-primary" />
          <h3 className="font-display text-sm font-semibold text-foreground uppercase tracking-wide">75 Hard</h3>
        </div>
        <div className="text-right">
          <div className="font-display font-bold text-foreground leading-none">
            <span className="text-xs font-normal text-muted-foreground mr-1.5">DAY</span>
            <span className="text-3xl tabular-nums" data-testid="challenge-day">{status.dayNumber}</span>
            <span className="text-sm text-muted-foreground"> / {status.length}</span>
          </div>
        </div>
      </div>

      <div className="h-2 rounded-full bg-border overflow-hidden" aria-hidden="true">
        <div className="h-full rounded-full transition-all duration-500"
          style={{ width: `${Math.min(100, (daysDone / status.length) * 100)}%`, background: "linear-gradient(90deg, oklch(0.65 0.18 45), oklch(0.72 0.18 45))" }} />
      </div>

      {/* Last 7 days: tap a day to open it */}
      <div className="flex items-center justify-between gap-1">
        {week.map((d) => {
          const inChallenge = d >= status.start;
          const complete = isDayComplete(days.find((x) => x.date === d));
          const isToday = d === todayStr;
          return (
            <button key={d} type="button" onClick={() => onPickDate(d)} disabled={!inChallenge}
              aria-label={`${dayLabel(d)}: ${!inChallenge ? "before the start" : complete ? "complete" : isToday ? "in progress" : "missed"}`}
              className={`flex-1 rounded-md border py-1 text-center transition-colors disabled:opacity-30 ${d === date ? "border-primary" : "border-transparent hover:border-border"}`}>
              <span className="block text-[10px] uppercase text-muted-foreground">{new Date(d + "T12:00:00").toLocaleDateString("en-US", { weekday: "narrow" })}</span>
              <span className={`mx-auto mt-0.5 flex h-5 w-5 items-center justify-center rounded-full text-[10px] ${
                !inChallenge ? "bg-border/40 text-transparent" : complete ? "bg-green-500 text-black" : isToday ? "border border-primary text-primary" : "bg-red-500/80 text-white"
              }`}>
                {inChallenge && (complete ? <Check className="h-3 w-3" /> : isToday ? "" : <X className="h-3 w-3" />)}
              </span>
            </button>
          );
        })}
      </div>

      {status.lastMissed && (
        <div className="rounded-md border border-yellow-500/40 bg-yellow-500/10 px-3 py-2 text-xs text-yellow-300">
          The count restarted after {dayLabel(status.lastMissed)}, which wasn't fully ticked off. If you did everything that day,{" "}
          <button type="button" onClick={() => onPickDate(status.lastMissed as string)} className="underline font-medium">open it and finish the checklist</button>.
        </div>
      )}

      <div className="flex items-baseline justify-between">
        <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
          {date === todayStr ? "Today" : dayLabel(date)}
        </span>
        <span className={`text-sm font-display font-semibold ${dayComplete ? "text-green-400" : "text-muted-foreground"}`} data-testid="challenge-rules-done">
          {dayComplete ? "All 5 done" : `${done} of 5 done`}
        </span>
      </div>

      {beforeStart ? (
        <p className="text-sm text-muted-foreground">This day is before the challenge started on {dayLabel(status.start)}.</p>
      ) : (
        <div className="space-y-2">
          <TaskRow icon={<Utensils className="w-3.5 h-3.5" />} title="Followed my diet" detail="No alcohol, no cheat meals"
            done={day.diet} disabled={taskMutation.isPending} onToggle={() => toggle("diet")} />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <TaskRow icon={<Dumbbell className="w-3.5 h-3.5" />} title="Workout 1" detail="45 minutes"
              done={day.workoutOne} disabled={taskMutation.isPending} onToggle={() => toggle("workoutOne")} />
            <TaskRow icon={<Sun className="w-3.5 h-3.5" />} title="Workout 2, outdoors" detail="45 minutes, outside"
              done={day.workoutTwo} disabled={taskMutation.isPending} onToggle={() => toggle("workoutTwo")} />
          </div>
          {trainedOnDate.length > 0 && !(day.workoutOne && day.workoutTwo) && (
            <p className="text-xs text-muted-foreground -mt-0.5">Logged this day: {trainedOnDate.join(", ")}.</p>
          )}

          {/* Water */}
          <div className={`rounded-md border px-3 py-2.5 ${day.waterOz >= GALLON_OZ ? "border-green-500/40 bg-green-500/10" : "border-border bg-background"}`}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                <Droplets className="w-3.5 h-3.5 text-muted-foreground" /> Gallon of water
              </span>
              <span className="font-display text-sm font-semibold tabular-nums text-foreground">
                <span data-testid="challenge-water">{day.waterOz}</span>
                <span className="text-muted-foreground font-normal"> / {GALLON_OZ} oz</span>
              </span>
            </div>
            <div className="mt-2 h-1.5 rounded-full bg-border overflow-hidden" aria-hidden="true">
              <div className="h-full rounded-full transition-all duration-300"
                style={{ width: `${waterPct}%`, background: day.waterOz >= GALLON_OZ ? "oklch(0.68 0.18 145)" : "oklch(0.7 0.13 230)" }} />
            </div>
            <div className="mt-2.5 grid grid-cols-4 gap-2">
              {WATER_QUICK_ADDS.map((oz) => (
                <button key={oz} type="button" disabled={busy} onClick={() => waterMutation.mutate({ date, oz })}
                  aria-label={`Add ${oz} ounces of water`}
                  className="h-9 rounded-md border border-border bg-card font-display text-sm font-semibold text-primary hover:border-primary/60 disabled:opacity-50 transition-colors tabular-nums">
                  +{oz}
                </button>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>{waterLeft > 0 ? `${waterLeft} oz to go` : "Gallon done"}</span>
              {waterLeft > 0 && (
                <button type="button" disabled={busy} onClick={() => waterMutation.mutate({ date, oz: waterLeft })} className="hover:text-foreground transition-colors">
                  Mark the whole gallon
                </button>
              )}
              {undoOz != null && (
                <button type="button" disabled={busy} onClick={() => waterMutation.mutate({ date, oz: -undoOz })}
                  className="flex items-center gap-1 hover:text-foreground transition-colors">
                  <Undo2 className="w-3 h-3" /> Undo +{undoOz}
                </button>
              )}
              {undoOz == null && day.waterOz > 0 && (
                <button type="button" disabled={busy} onClick={() => waterMutation.mutate({ date, oz: -day.waterOz })} className="hover:text-foreground transition-colors">
                  Reset to 0
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <TaskRow icon={<BookOpen className="w-3.5 h-3.5" />} title="Read 10 pages" detail="Nonfiction"
              done={day.reading} disabled={taskMutation.isPending} onToggle={() => toggle("reading")} />
            <TaskRow icon={<Camera className="w-3.5 h-3.5" />} title="Progress photo" detail="Taken on your phone; not stored here"
              done={day.photo} disabled={taskMutation.isPending} onToggle={() => toggle("photo")} />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1">
        {status.length < 75 && (
          <button type="button" disabled={lengthMutation.isPending} onClick={() => lengthMutation.mutate({ length: 75 })}
            className="text-xs text-muted-foreground hover:text-primary transition-colors">
            Extend to 75 days
          </button>
        )}
        {endButton}
      </div>
    </div>
  );
}
