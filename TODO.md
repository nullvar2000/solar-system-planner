# TODO — ideas backlog

Living backlog of ideas **not yet scheduled** (the 10-phase + circuit-layout roadmap in
`PLAN.md` is complete; see its §"Open Items" for defaults already in effect).
Seed collected 2026-12-28 while validating the deployed cluster: cataloging real
gear (Seraphim SRP-450-BTE-BG, ECO-WORTHY ECOM195W, Bluetti Apex 300/200) and
building all-in-one demos (projects "Apex 300 + Seraphim 450", "Apex 300 + 5×
ECO-WORTHY 195W", "Apex 200 — 4S Seraphim + 2S ECO-WORTHY").

## Electrical model gaps

1. **Per-input MPPT ratings** — **done in 0.3.0**: `Inverter.mppt_inputs` is a
   positional `(MpptInputRating | null)[]` (`name`/`min_v`/`max_v`/`max_a`/`max_w?`);
   null/absent inherits the global fields. `resolveMpptSpec` feeds
   `validatePlacedInverter`, check labels name the physical input
   ("MPPT 1 (MC4)"), per-input watt caps are checked as "String power".
   Server stores JSON in a nullable TEXT column via the new `addColumn()`
   best-effort ALTER (no DB reset); MCP `catalog.add/update` accept it; the
   inverter editor has per-input override rows (blank = inherit).
2. **DC-DC converter / PV optimizer device kind** — **done in 0.4.0**: new
   `dc-converter` kind + `dc_converters` catalog (`in±`/`out±` terminals, no internal
   bond — a wall like a charge controller). `DcConverter` = input window + amps,
   regulated output window + amps, `max_power_w`, `efficiency`. Strings may
   terminate at `in±` (destination `{deviceId, input: 0}`); `convertersFeedingTerminal`
   walks backwards from an inverter MPPT through breakers/busbars/combiners to find
   the chain, and `transformThroughConverters` presents the array to downstream
   devices as the regulated output (MPPT on the input side), so high-Voc roof arrays
   can be retrofitted onto power-station PV inputs. Full CRUD/UI/MCP/BOM support.
3. **All-in-one units are simulatable today** (documented recipe: inverter row with
   MPPT-shaped PV input + `battery_voltage` bus, plus a $0 built-in battery row on
   `bat±`; expansion packs are just parallel batteries). But nothing groups the two
   placed devices as one product — consider a `unit` tag on `PlacedDevice` for
   BOM/canvas grouping instead of a new DeviceKind (the fusion buys no extra
   validation fidelity).
4. **AC sources are not modeled** — the inverter `ac` terminal is decorative
   (PLAN §Open Items). Power stations want AC-input charging, generator input,
   grid/UPS bypass; loads currently live in a panel, not on the canvas.

## Catalog & data

- **Component flag for catalog rows**: all-in-one built-in batteries are priced $0
  so unit prices stay honest; a real "component of <parent>" relation would be
  cleaner in BOM.
- **Model disambiguation convention**: vendors reuse one part number across
  incompatible generations — ECO-WORTHY "ECOM195W" exists as 24.5 V/20.2 V and
  21.6 V/18.0 V variants in different body sizes (added row uses
  `ECOM195W (2024 label)` from the physical nameplate). Decide a suffix convention.
- **Nameplate-first policy**: label photos beat vendor pages/datasheets (both were
  wrong for the user's ECOM195W); `catalog.find_similar` near-matches (same bus
  chemistry/size family, e.g. Apex 300 built-in vs B300K) still deserve new rows —
  the guard is a prompt to decide, not a veto.

## UI

- **Show validation failures on the canvas**, not only in SystemStatus: color the
  offending MPPT terminal red/amber on `DeviceNode` and surface the `issues` there.
- Hover tooltips on failing/warn checks: **done** in 0.2.0
  (`MpptCheck.issues`, MCP `projects.validate` passes them through since 0.2.1).

## Ops (cluster, not app code)

- Releasing: bump the 5 `package.json` versions → merge → `git tag vX.Y.Z` → CI
  publishes semver images. The Flux `ImageUpdateAutomation` for solar opens a PR on
  branch `fluxcd-solar-image-update` in `nullvar2000/kubernetes`; that PR (or a
  manual image bump there + force-reconcile) is what actually deploys. Force-reconcile
  on the ImageRepository did *not* visibly speed the 24 h scan — consider shortening
  its interval.
