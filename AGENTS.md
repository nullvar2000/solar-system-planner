# AGENTS.md

pnpm workspace monorepo: `core/` (shared domain: `@solar/core` — pure TS types + terminals/topology/electrical/wireGeometry/bom/battery logic, consumed as TS source via package exports), `server/` (Fastify + better-sqlite3, run via tsx), `client/` (Vite + React + TS + Konva/react-konva + Zustand + Tailwind), and `mcp/` (`@solar/mcp` — MCP server: tools registered transport-agnostically against the REST API; stdio + Streamable-HTTP entry points). `PLAN.md` is the 10-phase roadmap; the current phase is shown in the header label in `client/src/components/Layout/AppShell.tsx` — update it when a phase completes.

## Commands

**No Node/pnpm on the host** — everything runs inside the `solar` distrobox container
(node 22 + pnpm 11.24.0): `distrobox enter solar -- pnpm dev` etc. Commits must also go
through the container (`distrobox enter solar -- git commit …`) so the pre-commit hook
gate runs. The container mounts the home dir; `~/.local/share/pnpm` holds the content
store. Ports 3001/5173 from inside the container are reachable from the host.

- `pnpm dev` — run server (port 3001) and client (port 5173) in parallel. Also `pnpm dev:server` / `pnpm dev:client`.
- MCP server (`mcp/`): `pnpm --filter @solar/mcp start` (stdio; what OpenCode spawns via `distrobox enter solar`), `start:http` (Streamable HTTP on :3002/mcp + /healthz), `pnpm --filter @solar/mcp smoke` (end-to-end stdio smoke against the live API — needs the dev server up). Tools are catalog.* + projects.* (`mcp/src/tools.ts`; design verbs place/wire/string/unwire/remove/validate mutate saved configs through pure ops in `mcp/src/design.ts`, which mirror the canvas store's id/size conventions). `createMcpServer(api)` is transport-agnostic so Phase D can mount `/mcp` on Fastify.
- `pnpm seed` — seeds SQLite (4 panels, 2 inverters, 2 batteries). Not automatic: `server/src/index.ts` never imports `seed.ts`, so a fresh DB has no data until you run this. Skips if the `panels` table is non-empty.
- Container (Phase D): `podman build -t solar-planner .` then `podman run -p 3001:3001 -v solar-data:/data [-e SOLAR_AUTH_TOKEN=…] solar-planner` — one image serves SPA + REST + embedded MCP (`/mcp`) on `PORT` (3001), DB at `SOLAR_DB_PATH=/data/solar.db`. CI (`.github/workflows/docker.yml`) publishes to GHCR on main; manifests in `deploy/` (see `deploy/README.md`). `pnpm start` = `pnpm --filter server start` (tsx, no watch).
- `pnpm test` — run vitest in all packages (core pure-logic tests, mcp tool/similarity tests via an in-memory API fake, server route tests via `app.inject()`; client has no tests yet — `--passWithNoTests`).
- `pnpm setup:hooks` — one-time: point git at `.githooks/` so the pre-commit gate (build + test) runs on every commit.
- Reset data: delete `server/data/solar.db*` (db, -wal, -shm) then `pnpm seed`.
- Verify: `pnpm build && pnpm test` — the standard gate (core runs `tsc --noEmit`, client runs `tsc && vite build`, server runs `tsc`; vitest covers `core/src` and server routes). No linter. Core and client tsconfigs enforce `noUnusedLocals`/`noUnusedParameters` — test files in `core/src` are typechecked by the build, keep them clean.

## Workflow

The standard flow is defined in `WORKFLOW.md`: **plan → branch → write → test → commit → PR**.

- Branches: `<type>/<kebab-name>` off `main` (e.g. `feat/wire-gauge-warnings`), one feature per branch.
- Commits: Conventional Commits — `type(scope): summary`, imperative, ≤72 chars.
- Land via PR: CI (`.github/workflows/ci.yml`) must be green, then squash-merge and delete the branch.

## Gotchas

- The client talks to the API at `VITE_API_BASE`, defaulting to `http://localhost:3001/api` in dev and **same-origin `/api` in built bundles** (`client/src/lib/api.ts`) — dev still needs the server running or the UI silently shows nothing (fetch errors are caught in stores). Auth is opt-in via `SOLAR_AUTH_TOKEN` on the server: when set, `/api/*` and `/mcp` demand `Authorization: Bearer` (401 otherwise), while `/healthz` and the static bundle stay open; `mcp`'s `httpApiClient` sends the header automatically from the same env var, and the browser gets it via build-time `VITE_API_TOKEN`. Once `client/dist` exists, the server serves the SPA itself (`@fastify/static` + index.html fallback) — that's the single-image deploy path.
- Schema has no migration system: `initSchema()` in `server/src/db.ts` uses `CREATE TABLE IF NOT EXISTS`. To change the schema you must edit db.ts **and** reset the DB file, or existing rows won't get new columns.
- `seed.ts` executes `seed()` at module load (side effect on import).
- Canvas state (placed panels, wires, inverter/battery assignment, loads) lives only in the Zustand store (`client/src/store/canvas.ts`) — in-memory, lost on refresh. Project save/load serializes it via `ProjectConfig` (`core/src/types.ts`, re-exported from `@solar/core`) to `/api/projects`; `restoreState` in the canvas store is the only entry point for rehydration and bumps the id counters — keep serialized fields in sync with both. Project PUTs accept an optional `expected_updated_at` token (the row's `updated_at` read earlier): mismatch → 409. Omitting it keeps last-write-wins — the MCP design tools always send it, the browser currently doesn't.
- Wiring model: each terminal carries at most one wire, **except busbar rails (`bus+`/`bus-`) which accept unlimited taps**. Polarity rule: AC terminals only pair with AC; any DC↔DC combination is allowed (series = `+`→`−`, parallel = `+`→`+`). The topology graph walks wires *and* internal bonds (breaker `in—out`, combiner `in_i±—out±`): `core/src/topology.ts` finds strings with destinations (`findStrings`; destinations are inverter MPPT inputs **or charge-controller PV inputs**, represented as `{deviceId, input: 0}`), battery shorts (`findShorts`, `batteriesForInverter` — also works from a controller's `bat±`), and warnings (`findCircuitWarnings`); `core/src/electrical.ts` derives V/A/W per string/group/array and validates inverters (`validatePlacedInverter`, incl. `battery_voltage` bank check; inverters with `max_pv_inputs = 0` are battery-only — no PV terminals, PV-side checks skipped, pair them with an external charge controller) and controllers (`validatePlacedController`: cold Voc vs `max_pv_v`, array amps vs `max_charge_a`, `battery_v` bank check; `battery_v = 0` = auto-detect); `core/src/wireGeometry.ts` computes wire length (drawn Bézier ÷ `pxPerFt`, overridable via `Connection.lengthFt`) and the V/A context a wire carries (`wireContext` takes an explicit `connections` argument). Charge controllers have terminals `pv±`/`bat±` and **no internal bond** — they are walls between the PV side and the battery side. New device kinds must update the exhaustive `Record<DeviceKind, …>` maps in `terminals.ts`/`topology.ts` (the compiler flags every one). Keep all of them consistent if you change the model.
- Server is ESM with top-level await; the Fastify app is built in `server/src/app.ts` (routes registered with prefixes) and `server/src/index.ts` only calls `listen`. Tests import `app.ts`.
- Manufacturer is a **Tier-1 controlled vocabulary**, not an entity: `GET /api/manufacturers` (`server/src/routes/manufacturers.ts`) derives `DISTINCT manufacturer` via UNION across the 4 catalog tables (no table, no FK — auto-seeds and self-cleans). `client/src/store/manufacturers.ts` + `<ManufacturerOptions/>` datalist feed autocomplete in all 4 editors; editors `remember()` newly typed names optimistically. If vendor subtotals/metadata are ever wanted, that's when to promote it to a real entity.
- `server/src/db.ts` honors `SOLAR_DB_PATH` to override the DB location; `server/test/setup.ts` sets it to a temp file before the app is imported (the DB opens at module load).
- Don't smoke-test the MCP stdio server by piping one JSON-RPC message in and letting stdin close: the SDK transport treats EOF as client disconnect and drops the in-flight response. Real clients (and `scripts/smoke-stdio.ts`) keep stdin open — that works through `distrobox enter` from the host fine.
- SQLite artifacts are all gitignored (`*.db`, `*.db-wal`, `*.db-shm`) — don't commit anything from `server/data/`.
