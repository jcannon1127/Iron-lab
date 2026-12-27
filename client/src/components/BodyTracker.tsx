/**
 * Iron Lab — Body tab
 * Daily weight and habit log: weigh-ins, steps, sleep, salty meals, diet sodas,
 * with progress toward a goal weight and a check on how salty days move the scale.
 */

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { shrinkPhoto, type ShrunkPhoto } from "@/lib/shrinkPhoto";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts";
import {
  Calendar,
  Check,
  CupSoda,
  Drumstick,
  Dumbbell,
  Footprints,
  Loader2,
  Minus,
  Moon,
  Pencil,
  Plus,
  Scale,
  Settings2,
  Target,
  Trash2,
  TrendingDown,
  Undo2,
  Sparkles,
  Camera,
  Utensils,
  Waves,
  X,
} from "lucide-react";
import {
  SALTY_DAY_MEALS,
  SALT_CHECK_MIN_DAYS,
  proteinProgress,
  saltEffect,
  weekSummary,
  weightProgress,
  type BodyLog,
} from "@shared/body";
import { LIFTS, LIFT_INFO, type Lift } from "@shared/lifts";
import ChallengeCard from "@/components/ChallengeCard";

type FormState = {
  weight: string;
  steps: string;
  sleepHours: string;
  saltyMeals: number;
  dietSodas: number;
  strength: boolean;
  notes: string;
};

const EMPTY_FORM: FormState = {
  weight: "",
  steps: "",
  sleepHours: "",
  saltyMeals: 0,
  dietSodas: 0,
  strength: false,
  notes: "",
};

function formFromLog(log: BodyLog | undefined): FormState {
  if (!log) return EMPTY_FORM;
  return {
    weight: log.weight == null ? "" : String(log.weight),
    steps: log.steps == null ? "" : String(log.steps),
    sleepHours: log.sleepHours == null ? "" : String(log.sleepHours),
    saltyMeals: log.saltyMeals,
    dietSodas: log.dietSodas,
    strength: log.strength,
    notes: log.notes ?? "",
  };
}

function dayLabel(date: string, withWeekday = true): string {
  return new Date(date + "T12:00:00").toLocaleDateString("en-US", {
    ...(withWeekday ? { weekday: "short" as const } : {}),
    month: "short",
    day: "numeric",
  });
}

/** One decimal, without a trailing ".0". */
function lbs(value: number): string {
  return (Math.round(value * 10) / 10).toFixed(1).replace(/\.0$/, "");
}

function signedLbs(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return `${rounded > 0 ? "+" : rounded < 0 ? "−" : ""}${Math.abs(rounded).toFixed(1)}`;
}

/** "" → null, a valid number → number, anything else → undefined (invalid). */
function parseOptional(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : undefined;
}

// ─── Small pieces ─────────────────────────────────────────────────────────────

function Stepper({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (next: number) => void;
}) {
  return (
    <div>
      <div className="text-xs text-muted-foreground mb-1.5">{label}</div>
      <div className="flex items-center rounded-md border border-border bg-background h-10">
        <button
          type="button"
          aria-label={`One fewer: ${label}`}
          onClick={() => onChange(Math.max(0, value - 1))}
          className="w-10 h-full flex items-center justify-center text-primary hover:bg-border/50 rounded-l-md transition-colors"
        >
          <Minus className="w-4 h-4" />
        </button>
        <output className="flex-1 text-center font-display text-xl font-bold text-foreground tabular-nums">{value}</output>
        <button
          type="button"
          aria-label={`One more: ${label}`}
          onClick={() => onChange(Math.min(20, value + 1))}
          className="w-10 h-full flex items-center justify-center text-primary hover:bg-border/50 rounded-r-md transition-colors"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

function GoalEditor({
  start,
  goal,
  saving,
  onSave,
  onClose,
}: {
  start: number | null;
  goal: number | null;
  saving: boolean;
  onSave: (start: number | null, goal: number | null) => void;
  onClose: () => void;
}) {
  const [startText, setStartText] = useState(start == null ? "" : String(start));
  const [goalText, setGoalText] = useState(goal == null ? "" : String(goal));

  const submit = () => {
    const s = parseOptional(startText);
    const g = parseOptional(goalText);
    const bad = (n: number | null | undefined) => n === undefined || (n != null && (n < 50 || n > 700));
    if (bad(s) || bad(g)) {
      toast.error("Enter weights between 50 and 700 lbs, or leave a box empty.");
      return;
    }
    onSave(s ?? null, g ?? null);
  };

  return (
    <div className="rounded-lg border border-primary/40 bg-card p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-display text-sm font-semibold text-foreground uppercase tracking-wide">Weight Goal</h3>
        <button onClick={onClose} aria-label="Close" className="text-muted-foreground hover:text-foreground">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="body-start-weight" className="text-xs text-muted-foreground mb-1.5 block">Starting weight (lbs)</label>
          <Input id="body-start-weight" type="number" inputMode="decimal" step="0.1" placeholder="e.g. 220"
            value={startText} onChange={(e) => setStartText(e.target.value)} className="font-display text-lg h-10" />
        </div>
        <div>
          <label htmlFor="body-goal-weight" className="text-xs text-muted-foreground mb-1.5 block">Goal weight (lbs)</label>
          <Input id="body-goal-weight" type="number" inputMode="decimal" step="0.1" placeholder="e.g. 200"
            value={goalText} onChange={(e) => setGoalText(e.target.value)} className="font-display text-lg h-10" />
        </div>
      </div>
      <Button onClick={submit} disabled={saving} className="mt-3 font-display font-semibold uppercase tracking-wide">
        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save Goal"}
      </Button>
    </div>
  );
}

function WeightChart({ logs, goal }: { logs: BodyLog[]; goal: number | null }) {
  const data = useMemo(
    () =>
      logs
        .filter((l) => l.weight != null)
        .sort((a, b) => (a.date < b.date ? -1 : 1))
        .slice(-60)
        .map((l) => ({ label: dayLabel(l.date, false), weight: l.weight as number })),
    [logs]
  );

  const domain = useMemo<[number, number]>(() => {
    const values = data.map((d) => d.weight);
    if (goal != null) values.push(goal);
    if (values.length === 0) return [0, 1];
    return [Math.floor((Math.min(...values) - 2) / 5) * 5, Math.ceil((Math.max(...values) + 2) / 5) * 5];
  }, [data, goal]);

  /** Round-number gridlines: every 5 lbs, or every 10 once the range is wide. */
  const ticks = useMemo(() => {
    const step = domain[1] - domain[0] > 40 ? 10 : 5;
    const out: number[] = [];
    for (let v = Math.ceil(domain[0] / step) * step; v <= domain[1]; v += step) out.push(v);
    return out;
  }, [domain]);

  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="flex items-center gap-2 mb-3">
        <TrendingDown className="w-4 h-4 text-muted-foreground" />
        <h3 className="font-display text-sm font-semibold text-foreground uppercase tracking-wide">Weight</h3>
      </div>
      {data.length === 0 ? (
        <p className="text-sm text-muted-foreground py-6 text-center">Your weigh-ins will appear here.</p>
      ) : (
        <ChartContainer config={{ weight: { label: "Weight", color: "var(--primary)" } }} className="h-44 w-full">
          <LineChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
            <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} minTickGap={24} />
            <YAxis domain={domain} ticks={ticks} interval={0} tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} />
            <ChartTooltip content={<ChartTooltipContent formatter={(v) => [`${lbs(Number(v))} lbs`, "Weight"]} />} />
            {goal != null && (
              <ReferenceLine
                y={goal}
                stroke="oklch(0.68 0.18 145)"
                strokeDasharray="5 4"
                label={{ value: `Goal ${lbs(goal)}`, position: "insideBottomRight", fontSize: 10, fill: "oklch(0.68 0.18 145)" }}
              />
            )}
            <Line type="monotone" dataKey="weight" stroke="var(--primary)" strokeWidth={2.5}
              dot={{ r: 3, fill: "var(--card)", stroke: "var(--primary)", strokeWidth: 2 }}
              activeDot={{ r: 5 }} isAnimationActive={false} />
          </LineChart>
        </ChartContainer>
      )}
    </div>
  );
}

const PROTEIN_QUICK_ADDS = [10, 20, 25, 30, 40];

/**
 * Running protein total for one day. Every tap saves straight away and only
 * changes that day's protein, so it never disturbs unsaved typing in the log form.
 */
function ProteinCard({ date, todayStr, eaten, goal, estimateAvailable }: { date: string; todayStr: string; eaten: number | null; goal: number | null; estimateAvailable: boolean }) {
  const utils = trpc.useUtils();
  const [custom, setCustom] = useState("");
  const [lastAdd, setLastAdd] = useState<{ date: string; grams: number } | null>(null);
  const [panel, setPanel] = useState<"none" | "goal" | "total">("none");
  const [panelText, setPanelText] = useState("");

  const refresh = () => utils.body.getLogs.invalidate();
  const addMutation = trpc.body.addProtein.useMutation({
    onSuccess: (_r, vars) => {
      setLastAdd(vars.grams > 0 ? { date: vars.date, grams: vars.grams } : null);
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });
  const totalMutation = trpc.body.setProtein.useMutation({
    onSuccess: () => {
      setLastAdd(null);
      setPanel("none");
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });
  const goalMutation = trpc.body.setProteinGoal.useMutation({
    onSuccess: () => {
      setPanel("none");
      refresh();
      toast.success("Protein goal saved");
    },
    onError: (e) => toast.error(e.message),
  });
  const busy = addMutation.isPending || totalMutation.isPending;

  // Describe-a-meal estimate. Nothing is saved until the user taps Add.
  const [meal, setMeal] = useState("");
  const [photo, setPhoto] = useState<ShrunkPhoto | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      setPhoto(await shrinkPhoto(file));
      setEstimate(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That photo could not be opened.");
    }
  };
  const [estimate, setEstimate] = useState<{ items: { name: string; grams: number }[]; fractionEaten: number; note: string } | null>(null);
  const [estimateGrams, setEstimateGrams] = useState("");
  const estimateMutation = trpc.body.estimateProtein.useMutation({
    onSuccess: (r) => {
      setEstimate(r);
      setEstimateGrams(String(r.total));
    },
    onError: (e) => toast.error(e.message),
  });
  const askEstimate = () => {
    const text = meal.trim();
    if (!photo && text.length < 3) {
      toast.error("Describe what you ate, or add a photo.");
      return;
    }
    setEstimate(null);
    estimateMutation.mutate({ text, photo: photo ? { mediaType: photo.mediaType, data: photo.data } : undefined });
  };
  const addEstimate = () => {
    const n = parseOptional(estimateGrams);
    if (n == null || !Number.isInteger(n) || n < 1 || n > 500) {
      toast.error("Enter whole grams between 1 and 500.");
      return;
    }
    addMutation.mutate({ date, grams: n }, {
      onSuccess: () => {
        setEstimate(null);
        setMeal("");
        setPhoto(null);
      },
    });
  };

  const progress = proteinProgress(eaten, goal);
  const undoable = lastAdd && lastAdd.date === date ? lastAdd.grams : null;

  const add = (grams: number) => addMutation.mutate({ date, grams });
  const addCustom = () => {
    const n = parseOptional(custom);
    if (n == null || !Number.isInteger(n) || n < 1 || n > 500) {
      toast.error("Enter whole grams between 1 and 500.");
      return;
    }
    add(n);
    setCustom("");
  };
  const openPanel = (which: "goal" | "total") => {
    setPanelText(which === "goal" ? (goal == null ? "" : String(goal)) : eaten == null ? "" : String(eaten));
    setPanel((p) => (p === which ? "none" : which));
  };
  const submitPanel = () => {
    const n = parseOptional(panelText);
    if (n === undefined || (n != null && !Number.isInteger(n))) {
      toast.error("Enter whole grams, or leave the box empty.");
      return;
    }
    if (panel === "goal") {
      if (n != null && (n < 10 || n > 500)) {
        toast.error("A daily goal should be between 10 and 500 grams.");
        return;
      }
      goalMutation.mutate({ proteinGoal: n });
    } else {
      if (n != null && (n < 0 || n > 1000)) {
        toast.error("A day's total should be between 0 and 1,000 grams.");
        return;
      }
      totalMutation.mutate({ date, protein: n });
    }
  };

  return (
    <div className="rounded-lg border border-border bg-card p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Drumstick className="w-4 h-4 text-primary" />
          <h3 className="font-display text-sm font-semibold text-foreground uppercase tracking-wide">
            Protein{date === todayStr ? " Today" : ` · ${dayLabel(date)}`}
          </h3>
        </div>
        <button type="button" onClick={() => openPanel("goal")}
          className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary transition-colors">
          <Settings2 className="w-3 h-3" />
          {goal != null ? `Goal ${goal} g` : "Set a daily goal"}
        </button>
      </div>

      <div className="flex items-baseline justify-between gap-3">
        <div className="font-display font-bold text-foreground leading-none tabular-nums">
          <span className="text-4xl" data-testid="protein-eaten">{progress.eaten}</span>
          <span className="text-lg text-muted-foreground"> {goal != null ? `/ ${goal} g` : "g"}</span>
        </div>
        {progress.toGo != null && (
          <span className={`text-sm font-display font-semibold ${progress.met ? "text-green-400" : "text-muted-foreground"}`}>
            {progress.met ? "Goal met" : `${progress.toGo} g to go`}
          </span>
        )}
      </div>

      {progress.percent != null && (
        <div className="h-2 rounded-full bg-border overflow-hidden">
          <div className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${progress.percent}%`,
              background: progress.met ? "oklch(0.68 0.18 145)" : "linear-gradient(90deg, oklch(0.65 0.18 45), oklch(0.72 0.18 45))",
            }} />
        </div>
      )}

      {panel !== "none" && (
        <form className="flex items-end gap-2 rounded-md border border-primary/40 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            submitPanel();
          }}>
          <div className="flex-1">
            <label htmlFor="protein-panel-input" className="text-xs text-muted-foreground mb-1.5 block">
              {panel === "goal" ? "Daily protein goal (grams)" : `Total for ${dayLabel(date)} (grams)`}
            </label>
            <Input id="protein-panel-input" type="number" inputMode="numeric" step="1" autoFocus
              placeholder={panel === "goal" ? "e.g. 160" : "e.g. 120"}
              value={panelText} onChange={(e) => setPanelText(e.target.value)} className="font-display text-lg h-10" />
          </div>
          <Button type="submit" disabled={goalMutation.isPending || totalMutation.isPending}
            className="h-10 font-display font-semibold uppercase tracking-wide">Save</Button>
          <button type="button" onClick={() => setPanel("none")} aria-label="Cancel"
            className="h-10 px-1 text-muted-foreground hover:text-foreground"><X className="w-4 h-4" /></button>
        </form>
      )}

      <div className="grid grid-cols-5 gap-2">
        {PROTEIN_QUICK_ADDS.map((grams) => (
          <button key={grams} type="button" disabled={busy} onClick={() => add(grams)}
            aria-label={`Add ${grams} grams of protein`}
            className="h-10 rounded-md border border-border bg-background font-display text-base font-semibold text-primary hover:border-primary/60 disabled:opacity-50 transition-colors tabular-nums">
            +{grams}
          </button>
        ))}
      </div>

      <form className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          addCustom();
        }}>
        <label htmlFor="protein-custom" className="sr-only">Other amount in grams</label>
        <Input id="protein-custom" type="number" inputMode="numeric" step="1" placeholder="Other amount (g)"
          value={custom} onChange={(e) => setCustom(e.target.value)} className="h-10 flex-1" />
        <Button type="submit" variant="outline" disabled={busy} className="h-10 font-display font-semibold uppercase tracking-wide">
          {addMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Add"}
        </Button>
      </form>

      {estimateAvailable && (
        <div className="space-y-2 border-t border-border pt-3">
          <form className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              askEstimate();
            }}>
            <label htmlFor="protein-meal" className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Sparkles className="w-3 h-3 text-primary" /> Or describe what you ate, or snap it
            </label>
            <textarea id="protein-meal" rows={3} maxLength={600} value={meal}
              onChange={(e) => setMeal(e.target.value)}
              placeholder={photo ? "Anything the photo doesn't show? e.g. ate half" : "e.g. 3 eggs scrambled with a cup of egg whites, ate half"}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring resize-none" />
            {photo && (
              <div className="flex items-center gap-3 rounded-md border border-border p-2">
                <img src={photo.previewUrl} alt="Your meal photo" className="h-14 w-14 rounded object-cover" />
                <span className="flex-1 text-xs text-muted-foreground">Photo added. It is used for this estimate only and not saved.</span>
                <button type="button" onClick={() => setPhoto(null)} aria-label="Remove photo"
                  className="h-10 px-1 text-muted-foreground hover:text-foreground"><X className="w-4 h-4" /></button>
              </div>
            )}
            <input ref={photoInput} type="file" accept="image/*" className="hidden" data-testid="protein-photo-input"
              onChange={(e) => {
                void pickPhoto(e.target.files?.[0]);
                e.target.value = "";
              }} />
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => photoInput.current?.click()}
                aria-label={photo ? "Change photo" : "Add a photo of your meal or its label"}
                className="h-10 px-3"><Camera className="w-4 h-4" /></Button>
              <Button type="submit" variant="outline" disabled={estimateMutation.isPending}
                className="h-10 flex-1 font-display font-semibold uppercase tracking-wide">
                {estimateMutation.isPending ? <><Loader2 className="w-4 h-4 animate-spin mr-2" /> Estimating</> : "Estimate protein"}
              </Button>
            </div>
          </form>

          {estimate && (
            <div className="rounded-md border border-primary/40 p-3 space-y-2" data-testid="protein-estimate">
              <ul className="space-y-1 text-sm">
                {estimate.items.map((item, i) => (
                  <li key={i} className="flex justify-between gap-3">
                    <span className="text-foreground">{item.name}</span>
                    <span className="text-muted-foreground tabular-nums whitespace-nowrap">{item.grams} g</span>
                  </li>
                ))}
              </ul>
              {estimate.fractionEaten < 1 && (
                <p className="text-xs text-muted-foreground">You ate about {Math.round(estimate.fractionEaten * 100)}% of that.</p>
              )}
              {estimate.note && <p className="text-xs text-muted-foreground">{estimate.note}</p>}
              <div className="flex items-end gap-2 pt-1">
                <div className="flex-1">
                  <label htmlFor="protein-estimate-grams" className="text-xs text-muted-foreground mb-1.5 block">Grams to add (change it if it looks off)</label>
                  <Input id="protein-estimate-grams" type="number" inputMode="numeric" step="1"
                    value={estimateGrams} onChange={(e) => setEstimateGrams(e.target.value)} className="font-display text-lg h-10" />
                </div>
                <Button type="button" disabled={busy} onClick={addEstimate}
                  className="h-10 font-display font-semibold uppercase tracking-wide">Add</Button>
                <button type="button" onClick={() => setEstimate(null)} aria-label="Discard estimate"
                  className="h-10 px-1 text-muted-foreground hover:text-foreground"><X className="w-4 h-4" /></button>
              </div>
              <p className="text-[11px] text-muted-foreground">An AI estimate, not a label. Nothing is saved until you tap Add.</p>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {undoable != null && (
          <button type="button" disabled={busy} onClick={() => add(-undoable)}
            className="flex items-center gap-1 hover:text-foreground transition-colors">
            <Undo2 className="w-3 h-3" /> Undo +{undoable}
          </button>
        )}
        <button type="button" onClick={() => openPanel("total")} className="flex items-center gap-1 hover:text-foreground transition-colors">
          <Pencil className="w-3 h-3" /> Edit total
        </button>
        <span>Read the grams off the label, or estimate: a palm of meat is about 25 g.</span>
      </div>
    </div>
  );
}

// ─── Body tab ─────────────────────────────────────────────────────────────────

export default function BodyTracker({ todayStr }: { todayStr: string }) {
  const utils = trpc.useUtils();
  const { data, isLoading, isError } = trpc.body.getLogs.useQuery(undefined);
  const { data: liftDays } = trpc.workout.getLiftDays.useQuery(undefined);
  const { data: swimSessions } = trpc.swim.getSessions.useQuery(undefined);

  const logs = useMemo<BodyLog[]>(() => data?.logs ?? [], [data]);
  const byDate = useMemo(() => new Map(logs.map((l) => [l.date, l])), [logs]);

  /** Lifts logged on each date (in picker order), and dates with swim yardage. */
  const liftsByDate = useMemo(() => {
    const map = new Map<string, Lift[]>();
    for (const lift of LIFTS) {
      for (const day of liftDays ?? []) {
        if (day.lift === lift) map.set(day.date, [...(map.get(day.date) ?? []), lift]);
      }
    }
    return map;
  }, [liftDays]);
  const swimDates = useMemo(
    () => new Set((swimSessions ?? []).filter((s) => (s.totalYards ?? 0) > 0).map((s) => s.date)),
    [swimSessions]
  );

  const [date, setDate] = useState(todayStr);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [dirty, setDirty] = useState(false);
  const [showGoalEditor, setShowGoalEditor] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const saved = byDate.get(date);
  const savedStamp = saved ? String(saved.date) + JSON.stringify(formFromLog(saved)) : "none";

  // Load the selected day into the form. Unsaved typing is kept if the data refreshes underneath.
  useEffect(() => {
    if (dirty) return;
    setForm(formFromLog(saved));
    setConfirmDelete(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, savedStamp]);

  const edit = (patch: Partial<FormState>) => {
    setForm((f) => ({ ...f, ...patch }));
    setDirty(true);
  };

  const pickDate = (next: string) => {
    if (!next || next === date) return;
    setDirty(false);
    setDate(next);
  };

  const saveMutation = trpc.body.saveLog.useMutation({
    onSuccess: (_row, vars) => {
      setDirty(false);
      utils.body.getLogs.invalidate();
      toast.success(`Saved ${dayLabel(vars.date)}`);
    },
    onError: (e) => toast.error(e.message),
  });
  const deleteMutation = trpc.body.deleteLog.useMutation({
    onSuccess: () => {
      setDirty(false);
      setConfirmDelete(false);
      utils.body.getLogs.invalidate();
      toast.info("Day deleted");
    },
    onError: (e) => toast.error(e.message),
  });
  const goalsMutation = trpc.body.setGoals.useMutation({
    onSuccess: () => {
      utils.body.getLogs.invalidate();
      setShowGoalEditor(false);
      toast.success("Goal saved");
    },
    onError: (e) => toast.error(e.message),
  });

  const save = () => {
    const weight = parseOptional(form.weight);
    const steps = parseOptional(form.steps);
    const sleepHours = parseOptional(form.sleepHours);
    if (weight === undefined || (weight != null && (weight < 50 || weight > 700))) {
      toast.error("Weight should be between 50 and 700 lbs.");
      return;
    }
    if (steps === undefined || (steps != null && (steps < 0 || steps > 200000))) {
      toast.error("Steps should be between 0 and 200,000.");
      return;
    }
    if (sleepHours === undefined || (sleepHours != null && (sleepHours < 0 || sleepHours > 24))) {
      toast.error("Sleep should be between 0 and 24 hours.");
      return;
    }
    saveMutation.mutate({
      date,
      weight,
      steps: steps == null ? null : Math.round(steps),
      sleepHours,
      saltyMeals: form.saltyMeals,
      dietSodas: form.dietSodas,
      strength: form.strength,
      notes: form.notes.trim() ? form.notes.trim().slice(0, 1000) : null,
    });
  };

  const progress = useMemo(
    () => weightProgress(logs, data?.startWeight ?? null, data?.goalWeight ?? null),
    [logs, data]
  );
  const week = useMemo(
    () => weekSummary(logs, todayStr, [...Array.from(liftsByDate.keys()), ...Array.from(swimDates)]),
    [logs, todayStr, liftsByDate, swimDates]
  );
  const salt = useMemo(() => saltEffect(logs), [logs]);

  const losing = progress.goal == null || progress.start == null || progress.goal <= progress.start;
  const changeMagnitude = progress.change == null ? null : Math.abs(progress.change);
  const movedTowardGoal = progress.change == null || progress.change === 0 ? null : losing ? progress.change < 0 : progress.change > 0;
  const goalReached = progress.percent != null && progress.percent >= 100 && progress.latest != null;

  if (isLoading) {
    return (
      <div className="container py-12 flex items-center justify-center">
        <Loader2 className="w-6 h-6 text-primary animate-spin" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="container py-12 text-center">
        <p className="text-sm text-muted-foreground">Your body log could not be loaded. Check your connection and reload the page.</p>
      </div>
    );
  }

  const history = [...logs].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 60);

  return (
    <>
      {/* ── Progress Bar ── */}
      <div className="border-b border-border bg-card/50">
        <div className="container py-3">
          <div className="flex items-center justify-between mb-1.5">
            <div className="flex items-center gap-2">
              <Target className="w-3.5 h-3.5 text-primary" />
              <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                {progress.goal != null ? `${lbs(progress.goal)} lb Goal` : "No weight goal yet"}
              </span>
              <button onClick={() => setShowGoalEditor((v) => !v)} className="text-muted-foreground hover:text-primary transition-colors" title="Set start and goal weight">
                <Settings2 className="w-3 h-3" />
              </button>
            </div>
            {progress.percent != null && (
              <span className="font-display text-sm font-semibold text-foreground">
                {Math.round(progress.percent)}%
                {progress.toGo != null && progress.toGo > 0 && (
                  <span className="text-xs font-normal text-muted-foreground ml-2">{lbs(progress.toGo)} lbs to go</span>
                )}
              </span>
            )}
          </div>
          <div className="h-2 rounded-full bg-border overflow-hidden">
            <div className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${progress.percent ?? 0}%`,
                background: goalReached ? "oklch(0.68 0.18 145)" : "linear-gradient(90deg, oklch(0.65 0.18 45), oklch(0.72 0.18 45))",
                boxShadow: goalReached ? "0 0 12px oklch(0.68 0.18 145 / 0.5)" : "0 0 12px oklch(0.72 0.18 45 / 0.4)",
              }} />
          </div>
        </div>
      </div>

      <div className="container py-6">
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-6">
          {/* ── Left: stats and the daily log ── */}
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Scale className="w-4 h-4 text-primary" />
                <h2 className="font-display text-lg font-semibold text-foreground uppercase tracking-wide">
                  {date === todayStr ? "Today's Log" : dayLabel(date)}
                </h2>
              </div>
              <input
                type="date"
                aria-label="Day to log"
                value={date}
                max={todayStr}
                onChange={(e) => pickDate(e.target.value)}
                className="text-xs bg-transparent border border-border rounded px-2 py-1 text-muted-foreground focus:outline-none focus:border-primary cursor-pointer"
              />
            </div>

            {showGoalEditor && (
              <GoalEditor
                start={data?.startWeight ?? null}
                goal={data?.goalWeight ?? null}
                saving={goalsMutation.isPending}
                onSave={(startWeight, goalWeight) => goalsMutation.mutate({ startWeight, goalWeight })}
                onClose={() => setShowGoalEditor(false)}
              />
            )}

            {/* 75 Hard checklist for the selected day */}
            <ChallengeCard
              date={date}
              todayStr={todayStr}
              onPickDate={pickDate}
              trainedOnDate={[
                ...(liftsByDate.get(date) ?? []).map((lift) => LIFT_INFO[lift].short),
                ...(swimDates.has(date) ? ["Swim"] : []),
              ]}
            />

            {/* Stats row */}
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-lg border border-border bg-card p-4">
                <div className="flex items-center gap-1.5 text-muted-foreground mb-2">
                  <Scale className="w-4 h-4" />
                  <span className="text-xs font-medium uppercase tracking-wider">Latest</span>
                </div>
                <div className="font-display text-3xl font-bold text-foreground leading-none tabular-nums">
                  {progress.latest ? lbs(progress.latest.weight) : progress.start != null ? lbs(progress.start) : "—"}
                </div>
                <div className="text-xs text-muted-foreground mt-1">
                  {progress.latest ? `lbs · ${dayLabel(progress.latest.date)}` : progress.start != null ? "lbs · starting weight" : "no weigh-ins yet"}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-card p-4">
                <div className="flex items-center gap-1.5 text-muted-foreground mb-2">
                  <TrendingDown className="w-4 h-4" />
                  <span className="text-xs font-medium uppercase tracking-wider">
                    {progress.change != null && progress.change > 0 ? "Gained" : "Lost"}
                  </span>
                </div>
                <div className={`font-display text-3xl font-bold leading-none tabular-nums ${movedTowardGoal === true ? "text-green-400" : movedTowardGoal === false ? "text-red-400" : "text-primary"}`}>
                  {changeMagnitude != null ? lbs(changeMagnitude) : "—"}
                </div>
                <div className="text-xs text-muted-foreground mt-1">
                  {progress.sevenDayAverage != null ? `lbs · 7-day avg ${lbs(progress.sevenDayAverage)}` : "lbs since start"}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-card p-4">
                <div className="flex items-center gap-1.5 text-muted-foreground mb-2">
                  <Target className="w-4 h-4" />
                  <span className="text-xs font-medium uppercase tracking-wider">To Goal</span>
                </div>
                {progress.toGo != null ? (
                  <>
                    <div className="font-display text-3xl font-bold text-foreground leading-none tabular-nums">{lbs(progress.toGo)}</div>
                    <div className="text-xs text-muted-foreground mt-1">lbs to {lbs(progress.goal as number)}</div>
                  </>
                ) : (
                  <button onClick={() => setShowGoalEditor(true)} className="text-sm text-primary hover:underline text-left">
                    Set a goal
                  </button>
                )}
              </div>
            </div>

            {/* Keyed by date: picking another day resets any half-typed amount or open editor,
                so a value typed for one day can never be saved onto another. */}
            <ProteinCard key={date} date={date} todayStr={todayStr} eaten={saved?.protein ?? null} goal={data?.proteinGoal ?? null} estimateAvailable={data?.estimateAvailable ?? false} />

            {/* Daily log form */}
            <form
              className="rounded-lg border border-border bg-card p-4 space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
            >
              <h3 className="font-display text-sm font-semibold text-foreground uppercase tracking-wide">
                {saved ? "Edit This Day" : "Log This Day"}
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="body-weight" className="text-xs text-muted-foreground mb-1.5 block">Morning weight (lbs)</label>
                  <Input id="body-weight" type="number" inputMode="decimal" step="0.1" placeholder="e.g. 220.0"
                    value={form.weight} onChange={(e) => edit({ weight: e.target.value })} className="font-display text-lg h-10" />
                </div>
                <div>
                  <label htmlFor="body-steps" className="text-xs text-muted-foreground mb-1.5 block">Steps</label>
                  <Input id="body-steps" type="number" inputMode="numeric" step="1" placeholder="e.g. 8000"
                    value={form.steps} onChange={(e) => edit({ steps: e.target.value })} className="font-display text-lg h-10" />
                </div>
                <div>
                  <label htmlFor="body-sleep" className="text-xs text-muted-foreground mb-1.5 block">Sleep (hours)</label>
                  <Input id="body-sleep" type="number" inputMode="decimal" step="0.1" placeholder="e.g. 7.5"
                    value={form.sleepHours} onChange={(e) => edit({ sleepHours: e.target.value })} className="font-display text-lg h-10" />
                </div>
                <Stepper label="Salty or restaurant meals" value={form.saltyMeals} onChange={(saltyMeals) => edit({ saltyMeals })} />
                <Stepper label="Diet sodas" value={form.dietSodas} onChange={(dietSodas) => edit({ dietSodas })} />
                <div>
                  <div className="text-xs text-muted-foreground mb-1.5">Other strength workout</div>
                  <button id="body-strength" type="button" aria-pressed={form.strength}
                    onClick={() => edit({ strength: !form.strength })}
                    className={`w-full flex items-center justify-center gap-2 rounded-md border h-10 px-3 text-sm font-display font-semibold uppercase tracking-wide transition-colors ${
                      form.strength
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-muted-foreground hover:text-foreground"
                    }`}>
                    {form.strength ? <Check className="w-4 h-4" /> : <Dumbbell className="w-4 h-4" />}
                    {form.strength ? "Done" : "Not today"}
                  </button>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Count a meal as salty if it was restaurant, takeout, fast food or mostly packaged. Lifts and swims are picked up from their own tabs.
              </p>
              <div>
                <label htmlFor="body-notes" className="text-xs text-muted-foreground mb-1.5 block">Notes</label>
                <textarea id="body-notes" rows={2} maxLength={1000} placeholder="Squats 3×8 at 135, travel day, ate late…"
                  value={form.notes} onChange={(e) => edit({ notes: e.target.value })}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary resize-y" />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={saveMutation.isPending}
                  className="font-display font-semibold uppercase tracking-wide">
                  {saveMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : saved ? "Update Day" : "Save Day"}
                </Button>
                {saved && (
                  <button type="button" disabled={deleteMutation.isPending}
                    onClick={() => (confirmDelete ? deleteMutation.mutate({ date }) : setConfirmDelete(true))}
                    className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-destructive transition-colors">
                    <Trash2 className="w-3 h-3" />
                    {confirmDelete ? `Tap again to delete ${dayLabel(date)}` : "Delete this day"}
                  </button>
                )}
                {dirty && <span className="text-xs text-muted-foreground">Unsaved changes</span>}
              </div>
            </form>
          </div>

          {/* ── Right: chart, week, salt check, history ── */}
          <div className="space-y-5">
            <WeightChart logs={logs} goal={progress.goal} />

            <div className="rounded-lg border border-border bg-card p-4">
              <div className="flex items-center gap-2 mb-3">
                <Calendar className="w-4 h-4 text-muted-foreground" />
                <h3 className="font-display text-sm font-semibold text-foreground uppercase tracking-wide">Last 7 Days</h3>
              </div>
              <div className="grid grid-cols-3 gap-x-3 gap-y-4">
                {[
                  { icon: <Footprints className="w-3.5 h-3.5" />, label: "Avg steps", value: week.averageSteps == null ? "—" : Math.round(week.averageSteps).toLocaleString() },
                  { icon: <Dumbbell className="w-3.5 h-3.5" />, label: "Training days", value: String(week.trainingDays) },
                  { icon: <Moon className="w-3.5 h-3.5" />, label: "Avg sleep (h)", value: week.averageSleep == null ? "—" : lbs(week.averageSleep) },
                  { icon: <Utensils className="w-3.5 h-3.5" />, label: "Salty meals", value: String(week.saltyMeals) },
                  { icon: <CupSoda className="w-3.5 h-3.5" />, label: "Diet sodas", value: String(week.dietSodas) },
                  { icon: <Drumstick className="w-3.5 h-3.5" />, label: "Avg protein (g)", value: week.averageProtein == null ? "—" : String(Math.round(week.averageProtein)) },
                ].map((item) => (
                  <div key={item.label}>
                    <div className="font-display text-2xl font-bold text-foreground leading-none tabular-nums">{item.value}</div>
                    <div className="flex items-center gap-1 text-xs text-muted-foreground mt-1">{item.icon}{item.label}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-border bg-card p-4">
              <div className="flex items-center gap-2 mb-2">
                <Utensils className="w-4 h-4 text-muted-foreground" />
                <h3 className="font-display text-sm font-semibold text-foreground uppercase tracking-wide">Salt Check</h3>
              </div>
              {salt.ready ? (
                <p className="text-sm text-foreground/90">
                  After days with {SALTY_DAY_MEALS} or more salty meals, the scale moved{" "}
                  <span className="font-display font-semibold text-primary">{signedLbs(salt.salty.averageChange as number)} lbs</span> by the next morning
                  ({salt.salty.days} days). After other days it moved{" "}
                  <span className="font-display font-semibold">{signedLbs(salt.other.averageChange as number)} lbs</span> ({salt.other.days} days).
                  The gap is mostly water.
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Weigh in on back-to-back mornings and this will show how much the scale moves after salty days.
                  So far: {salt.salty.days} salty-day and {salt.other.days} other-day comparisons ({SALT_CHECK_MIN_DAYS} of each needed).
                </p>
              )}
            </div>

            <div>
              <h3 className="font-display text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">History</h3>
              {history.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border p-6 text-center">
                  <Scale className="w-6 h-6 text-muted-foreground/40 mx-auto mb-2" />
                  <p className="text-sm text-muted-foreground">No days logged yet.</p>
                  <p className="text-xs text-muted-foreground/60 mt-1">Save your first day to start the chart.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {history.map((log) => (
                    <button
                      key={log.date}
                      type="button"
                      onClick={() => {
                        pickDate(log.date);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      aria-label={`Edit ${dayLabel(log.date)}`}
                      className={`w-full text-left rounded-lg border bg-card p-3 transition-colors hover:border-primary/50 ${log.date === date ? "border-primary/60" : "border-border"}`}
                    >
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-sm font-medium text-foreground">{dayLabel(log.date)}</span>
                        <span className="font-display text-lg font-bold text-foreground tabular-nums">
                          {log.weight == null ? "—" : lbs(log.weight)}
                          {log.weight != null && <span className="text-xs font-normal text-muted-foreground ml-1">lbs</span>}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 mt-1.5">
                        {(liftsByDate.get(log.date) ?? []).map((lift) => (
                          <Chip key={lift} tone="primary"><Dumbbell className="w-3 h-3" /> {LIFT_INFO[lift].short}</Chip>
                        ))}
                        {swimDates.has(log.date) && <Chip tone="swim"><Waves className="w-3 h-3" /> Swim</Chip>}
                        {log.strength && <Chip tone="primary">Strength</Chip>}
                        {log.protein != null && (
                          <Chip tone={data?.proteinGoal != null && log.protein >= data.proteinGoal ? "good" : undefined}>{log.protein} g protein</Chip>
                        )}
                        {log.steps != null && <Chip>{log.steps.toLocaleString()} steps</Chip>}
                        {log.sleepHours != null && <Chip>{lbs(log.sleepHours)} h sleep</Chip>}
                        {log.saltyMeals > 0 && <Chip tone={log.saltyMeals >= SALTY_DAY_MEALS ? "warn" : undefined}>Salty ×{log.saltyMeals}</Chip>}
                        {log.dietSodas > 0 && <Chip>Diet soda ×{log.dietSodas}</Chip>}
                      </div>
                      {log.notes && <p className="text-xs text-muted-foreground mt-1.5 break-words whitespace-pre-wrap">{log.notes}</p>}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function Chip({ tone, children }: { tone?: "primary" | "swim" | "warn" | "good"; children: ReactNode }) {
  const tones = {
    primary: "border-primary/40 text-primary",
    swim: "border-cyan-500/40 text-cyan-400",
    warn: "border-yellow-500/40 bg-yellow-500/10 text-yellow-400",
    good: "border-green-500/40 bg-green-500/10 text-green-400",
  } as const;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] leading-4 ${tone ? tones[tone] : "border-border text-muted-foreground"}`}>
      {children}
    </span>
  );
}
