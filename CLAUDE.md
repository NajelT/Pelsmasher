# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Pelsmasher is a mobile-first strength-training log: dark sci-fi comic visual
style, fast workout logging flow (pick muscle group → pick training option →
live workout with set logging and rest timer → backend-calculated analytics).
Full product/flow spec lives in [docs/product-notes.md](docs/product-notes.md)
— read it before changing user-facing flow or terminology, it defines the
exact screen/term vocabulary (e.g. "training option" vs "exercise", "logged
set" vs "workout session") that the code follows.

Stack: React 19 + Vite 6 + TypeScript frontend, Spring Boot 3 (Java 21) +
PostgreSQL + Flyway backend, Gradle build.

## Process

Tickets and the board live in the Obsidian vault
(`~/Vaults/obsidian-personal-vault/Projects/Pelsmasher/`, rules in its
`README.md`). Read the board and have a ticket **before** changing code. Every
commit subject starts with the ticket id (`PLS-39: fix: ...`);
`.githooks/commit-msg` enforces it. After a fresh clone:
`git config core.hooksPath .githooks`.

## Commands

Frontend (run from repo root):

```bash
npm install
npm run dev         # vite dev server, http://localhost:5173, proxies /api -> :8080
npm run typecheck   # tsc --noEmit
npm test            # vitest run (all tests)
npm test -- App.exercises     # run a single test file by name match
npm run build        # production build
```

Backend (run from `backend/`):

```bash
docker compose up -d        # local Postgres on 127.0.0.1:5432 (db/user/pass: pelsmasher)
./gradlew bootRun           # API on http://127.0.0.1:8080/api
./gradlew test              # all backend tests (JUnit, H2 in-memory)
./gradlew test --tests "com.pelsmasher.api.WorkoutSessionAnalyticsTests"   # single test class
```

IntelliJ: use the `Pelsmasher Backend` / `Pelsmasher Frontend` run configs, not
"Current File" — the bundled Gradle in IDEA can conflict with Java 26, so the
backend must run via `./gradlew bootRun`. Fallback: double-click
`run-backend.command` / `run-frontend.command`.

Full local/API/db reference (curl examples, table list, env var overrides):
[backend/README.md](backend/README.md).

## Architecture

### Frontend is one file on purpose (for now)

Almost the entire frontend lives in [src/App.tsx](src/App.tsx) (~5k lines) —
all screens, state, and local-storage persistence logic in one component tree.
There is no router and no component-per-file split yet. When working in it:

- Find the relevant section by searching for the screen/term name from
  `docs/product-notes.md` (e.g. "Active workout", "Exercise recorder",
  "Selected option pop-up") rather than trying to read the file top to bottom.
- Pure/mappable logic (API-shape mapping, analytics building, formatting,
  localStorage read/write helpers) is factored out as top-level functions
  above the component — those are what's unit-tested directly from
  `App.*.test.ts(x)` files (one test file per feature area, e.g.
  `App.supersetTracker.test.tsx`, `App.progress.test.ts`).
- [src/api.ts](src/api.ts) is the only HTTP boundary: typed `Api*` request/
  response shapes plus `apiRequest()` (adds bearer token, parses backend error
  JSON). Frontend domain types in `App.tsx` are distinct from — and mapped
  to/from — the `Api*` wire types; don't conflate them.

### Local-first fallback is deliberate, not legacy cruft

The frontend still reads/writes a fair amount of state to `localStorage`
(auth token, active workout draft, custom muscle groups, settings, and a
legacy offline catalog fallback) — see `read*`/`save*` helpers in `App.tsx`.
This is intentional: per `docs/product-notes.md`, if the backend is offline
the UI still works from local data so the prototype stays usable. Don't
"clean up" localStorage usage into a pure-backend model without checking
whether it's covering that fallback case.

### Backend: exercises outlive training options

The analytics model is built around **exercises**, not training options.
Training options (`training_options` + `training_option_exercises`) are just
named templates for "what to do today" — they are not the unit of history.
Exercise identity must survive when an exercise is removed from one training
option and reused in another, so history stays attached to the exercise, not
the option. See "Analytics Model" in `docs/product-notes.md` before changing
anything in `WorkoutSessionService` or the history endpoints.

Layering: `api/*Controller` → `service/*Service` → `repository/*Repository`
(Spring Data JPA) → `domain/*Entity`. `ApiExceptionHandler` centralizes error
→ HTTP mapping (`NotFoundException`, `AuthenticationFailedException`).
Schema changes go through a new `db/migration/V{n}__*.sql` Flyway migration
in `backend/src/main/resources/db/migration/` — never edit an already-applied
migration file.

Auth: email/password, BCrypt-hashed, opaque bearer token stored hashed in
`auth_tokens`. MVP still falls back to a single `local-user` for
unauthenticated requests (`LocalUserService`) — this is existing, deliberate
MVP behavior, not a bug to fix unprompted.

### CORS

Allowed origins are an explicit list in `backend/src/main/resources/
application.yml` (`app.cors.allowed-origins`) — update it there (plus
`CorsConfig`) if a new frontend origin needs backend access; it does not
default-allow.

## Deploy

Deploy is manual and deliberate: GitHub Actions `Deploy` workflow
(`workflow_dispatch` only, never on push) runs `deploy/deploy.sh`, which
executes `npm run typecheck`, `npm test`, and `./gradlew clean test bootJar`
before touching the server (`set -euo pipefail` — one red test aborts before
any deploy step). Production is `https://pelsmasher.fit`. Don't add
auto-deploy-on-push; that's an explicit standing decision, not an oversight.
