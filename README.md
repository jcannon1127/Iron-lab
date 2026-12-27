# Iron Lab

A focused training log for **lifts** (bench press, strict press, squat, hack squat, leg press, pull-ups, push-ups) and **lap swimming**, with a private daily log for body weight and habits.
Live at [ironlab.thisisus.ai](https://ironlab.thisisus.ai); iPhone build in preparation for the App Store.

I built it for my own training by directing AI agents, then kept going until it was a real,
multi-user product: accounts, a leaderboard, Apple Health, and an iOS app.

## What it does

**Lifts**
- One tab with a lift picker: Bench, Strict Press, Squat, Hack Squat, Leg Press. Each lift keeps its own sessions, rep goal, templates, volume chart and personal records
- Pull-Ups and Push-Ups are bodyweight lifts: counted in reps, with optional added weight. They show best set and reps per session where weighted lifts show volume
- Log sets (weight × reps) live with a rest timer, or enter a finished workout afterwards
- Session volume, a configurable rep goal (default 100) and a progress bar
- Personal records detected automatically: max weight, best volume, best reps at a weight
- Inline editing; PRs are recomputed on the server when a set is edited or deleted
- Saved workout templates, weekly volume chart, shareable session summary

**Swimming**
- Warm-up, intervals, main set and cool-down; stroke, pool length, yardage and pace

**Body**
- Daily log: morning weight, steps, sleep, salty or restaurant meals, diet sodas, other strength work, notes
- 75 Hard: the five daily rules as a checklist with a water counter and a day count that resets on a missed day
- Protein: a daily goal, quick-add buttons and a running total for the day
- Optional AI protein estimate: describe a meal in plain words or add a photo of the plate or label, review the itemized estimate, then add it (needs `ANTHROPIC_API_KEY`; hidden without it)
- Progress toward a goal weight, weight chart, 7-day summary
- Salt check: how the scale moves the morning after salty days versus other days
- Lift and swim sessions show up on each day automatically; body data is private and never on the leaderboard

**Social and platform**
- Opt-in leaderboard (best of the day and all-time) with display names
- Email/password, Google and Sign in with Apple
- Optional Apple Health: bench sessions save as strength workouts, swims as swimming workouts
- Installable PWA with offline support, plus a native iOS wrapper (Capacitor)
- Account deletion, privacy policy and terms (App Store requirements)

## Stack

| Layer | Tech |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind, Radix UI, TanStack Query |
| API | tRPC on Express |
| Data | Postgres with Drizzle ORM |
| Auth | JWT + bcrypt, Google OAuth, Apple Sign In, rate-limited auth routes |
| Mobile | Capacitor iOS, custom Swift HealthKit plugin |
| Deploy | Docker Compose behind Caddy on a Linux VPS |

## How it was built

Most of the code was written by AI agents working from my instructions; I set the product
direction, tested it on my own workouts, and caught what was wrong. The history in
[`todo.md`](todo.md) reads like a product log. A few things it shows:

- **Data-integrity bugs found from real use.** Date-only session lookups let bench sets land in
  a same-day swim session; the fix scoped every read and write path to the right sport and added
  regression tests.
- **Timezones.** A UTC-versus-local-day bug duplicated the active session card and created empty
  next-day sessions.
- **Security review before launch.** OAuth state moved into an httpOnly cookie (CSRF), Google
  accounts link only on a verified email, the server refuses to start without a JWT secret, and
  auth routes are rate-limited.

## Running it locally

```bash
pnpm install
cp .env.example .env    # DATABASE_URL, JWT_SECRET, and OAuth values if you want them
pnpm db:push            # create the Postgres schema
pnpm dev                # http://localhost:3000
pnpm test               # runs without any real secrets
```

iOS: `pnpm build && npx cap sync ios`, then open `ios/App/App.xcodeproj` in Xcode.
See [`APP_STORE_SUBMISSION.md`](APP_STORE_SUBMISSION.md) for the release checklist.

Part of a larger body of work running a company with AI agents:
[yoga-democracy-ai-store](https://github.com/jcannon1127/yoga-democracy-ai-store).
