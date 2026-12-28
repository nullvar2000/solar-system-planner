// Pure design-document operations shared by the MCP project tools. Everything
// here mutates nothing outside its arguments: it takes a parsed ProjectConfig
// plus the catalog context and returns the new document (or errors). The
// client's own canvas store defines the id/size conventions mirrored here
// (`dev-1`, `conn-1`, panel size = catalog inches x SCALE, battery/combiner
// defaults) so a project written by the MCP rehydrates cleanly via restoreState.
import {
  Battery,
  ChargeController,
  Connection,
  DeviceKind,
  DcConverter,
  Inverter,
  Panel,
  PlacedDevice,
  ProjectConfig,
  SCALE,
  DEVICE_SIZES,
  batteriesForInverter,
  buildInverterInputs,
  canConnect,
  combinerWidth,
  deviceShortLabel,
  deviceSize,
  findCircuitWarnings,
  findShorts,
  findStrings,
  getTerminals,
  panelMap,
  terminalCapacity,
  terminalWireCount,
  validatePlacedController,
  validatePlacedDcConverter,
  validatePlacedInverter
} from '@solar/core'

export interface DesignContext {
  panels: Panel[]
  inverters: Inverter[]
  controllers: ChargeController[]
  converters: DcConverter[]
  batteries: Battery[]
}

export interface TerminalRef2 {
  deviceId: string
  terminal: string
}

const MARGIN = 40
const GAP = 24
const ROW_WRAP_X = 1760

const idNum = (id: string, prefix: string) => Number(id.slice(prefix.length)) || 0

export function nextDeviceId(devices: PlacedDevice[]): string {
  return `dev-${Math.max(0, ...devices.map((d) => idNum(d.id, 'dev-')), 0) + 1}`
}

export function nextConnId(connections: Connection[]): string {
  return `conn-${Math.max(0, ...connections.map((c) => idNum(c.id, 'conn-')), 0) + 1}`
}

function sizeOf(kind: DeviceKind, refId: number | null, ctx: DesignContext): { width: number; height: number } {
  switch (kind) {
    case 'panel': {
      const p = ctx.panels.find((x) => x.id === refId)!
      return { width: p.width * SCALE, height: p.height * SCALE }
    }
    case 'combiner':
      return { width: combinerWidth(4), height: DEVICE_SIZES.combiner.height }
    default:
      return DEVICE_SIZES[kind]
  }
}

export function autoPosition(
  devices: PlacedDevice[],
  width: number,
  _height: number
): { x: number; y: number } {
  if (devices.length === 0) return { x: MARGIN, y: MARGIN }
  const sorted = [...devices].sort((a, b) => a.y - b.y || a.x - b.x)
  // Treat every existing device as one flowing row: rightmost edge + gap,
  // wrapping below the lowest bottom when the next slot would overflow.
  let right = MARGIN
  let bottom = MARGIN
  let topY = sorted[0].y
  for (const d of sorted) {
    const s = deviceSize(d.kind, d)
    right = Math.max(right, d.x + s.width)
    bottom = Math.max(bottom, d.y + s.height)
    topY = Math.min(topY, d.y)
  }
  const x = right + GAP
  if (x + width <= ROW_WRAP_X) return { x, y: topY }
  return { x: MARGIN, y: bottom + GAP }
}

function terminalsOf(device: PlacedDevice, ctx: DesignContext): string[] {
  const inv = device.kind === 'inverter' ? ctx.inverters.find((i) => i.id === device.refId) ?? null : null
  return getTerminals(device, inv).map((t) => t.id)
}

function resultError(errors: string[]): { ok: false; errors: string[] } {
  return { ok: false, errors }
}

export function applyPlacement(
  doc: ProjectConfig,
  kind: DeviceKind,
  refId: number | null,
  ctx: DesignContext,
  opts: { x?: number; y?: number; combinerInputs?: number } = {}
): { ok: true; device: PlacedDevice } | { ok: false; errors: string[] } {
  if (kind === 'panel' || kind === 'inverter' || kind === 'charge-controller' || kind === 'dc-converter') {
    const pool =
      kind === 'panel' ? ctx.panels
      : kind === 'inverter' ? ctx.inverters
      : kind === 'charge-controller' ? ctx.controllers
      : ctx.converters
    if (!pool.some((c) => c.id === refId)) {
      return resultError([`refId ${refId} is not a known ${kind} catalog id — pick one from catalog.list first`])
    }
  }
  const { width, height } = sizeOf(kind, refId, ctx)
  const pos = opts.x !== undefined && opts.y !== undefined ? { x: opts.x, y: opts.y } : autoPosition(doc.devices, width, height)

  const device: PlacedDevice = {
    id: nextDeviceId(doc.devices),
    kind,
    refId,
    x: pos.x,
    y: pos.y,
    width,
    height
  }
  if (kind === 'battery') {
    device.batterySeries = 1
    device.batteryParallel = 1
  }
  if (kind === 'combiner') {
    device.combinerInputs = opts.combinerInputs ?? 4
    device.width = combinerWidth(device.combinerInputs)
  }
  doc.devices.push(device)
  return { ok: true, device }
}

export function applyWire(
  doc: ProjectConfig,
  from: TerminalRef2,
  to: TerminalRef2,
  ctx: DesignContext
): { ok: true; connection: Connection } | { ok: false; errors: string[] } {
  const errors: string[] = []
  const a = doc.devices.find((d) => d.id === from.deviceId)
  const b = doc.devices.find((d) => d.id === to.deviceId)
  if (!a) errors.push(`no device ${from.deviceId} in this project`)
  if (!b) errors.push(`no device ${to.deviceId} in this project`)
  if (a && !terminalsOf(a, ctx).includes(from.terminal)) {
    errors.push(`${a.id} has no terminal "${from.terminal}" (valid: ${terminalsOf(a, ctx).join(', ')})`)
  }
  if (b && !terminalsOf(b, ctx).includes(to.terminal)) {
    errors.push(`${b.id} has no terminal "${to.terminal}" (valid: ${terminalsOf(b, ctx).join(', ')})`)
  }
  const dupe = doc.connections.find(
    (c) =>
      (c.fromDeviceId === from.deviceId && c.fromTerminal === from.terminal && c.toDeviceId === to.deviceId && c.toTerminal === to.terminal) ||
      (c.fromDeviceId === to.deviceId && c.fromTerminal === to.terminal && c.toDeviceId === from.deviceId && c.toTerminal === from.terminal)
  )
  if (dupe) errors.push(`a wire already connects those terminals (${dupe.id})`)
  if (errors.length === 0 && !canConnect(from, to, doc.devices, doc.connections)) {
    const capA = terminalCapacity(a!, from.terminal)
    if (terminalWireCount(from.deviceId, from.terminal, doc.connections) >= capA) {
      errors.push(`${from.deviceId}:${from.terminal} already carries its max of ${capA} wire(s)`)
    }
    if (terminalWireCount(to.deviceId, to.terminal, doc.connections) >= terminalCapacity(b!, to.terminal)) {
      errors.push(`${to.deviceId}:${to.terminal} already carries its max of ${terminalCapacity(b!, to.terminal)} wire(s)`)
    }
    if (errors.length === 0) errors.push('polarity rule violated (AC terminals only pair with AC/any)')
  }
  if (errors.length) return resultError(errors)

  const connection: Connection = {
    id: nextConnId(doc.connections),
    fromDeviceId: from.deviceId,
    fromTerminal: from.terminal,
    toDeviceId: to.deviceId,
    toTerminal: to.terminal,
    lengthFt: null
  }
  doc.connections.push(connection)
  return { ok: true, connection }
}

export function applyUnwire(doc: ProjectConfig, connectionId: string): { ok: true } | { ok: false; errors: string[] } {
  const idx = doc.connections.findIndex((c) => c.id === connectionId)
  if (idx < 0) return resultError([`no wire ${connectionId} in this project`])
  doc.connections.splice(idx, 1)
  return { ok: true }
}

export function applyRemoveDevice(doc: ProjectConfig, deviceId: string): { ok: true; removedWires: string[] } | { ok: false; errors: string[] } {
  if (!doc.devices.some((d) => d.id === deviceId)) return resultError([`no device ${deviceId} in this project`])
  const removedWires = doc.connections.filter((c) => c.fromDeviceId === deviceId || c.toDeviceId === deviceId).map((c) => c.id)
  doc.devices = doc.devices.filter((d) => d.id !== deviceId)
  doc.connections = doc.connections.filter((c) => c.fromDeviceId !== deviceId && c.toDeviceId !== deviceId)
  return { ok: true, removedWires }
}

export interface StringArgs {
  destinationDeviceId: string
  input?: number
  panelIds?: string[]
  fromCatalog?: { refId: number; count: number }
}

// The sugar verb: wire panels in series and terminate the string at an
// inverter MPPT input, a charge controller's PV input, or a DC-DC converter's
// input. Panels are either already-placed device ids or {refId, count} to
// place first. Atomic: if any leg fails the doc is untouched.
export function applyString(
  doc: ProjectConfig,
  args: StringArgs,
  ctx: DesignContext
): { ok: true; placedIds: string[]; connectionIds: string[] } | { ok: false; errors: string[] } {
  const dest = doc.devices.find((d) => d.id === args.destinationDeviceId)
  if (!dest) return resultError([`no device ${args.destinationDeviceId} in this project`])
  if (dest.kind !== 'inverter' && dest.kind !== 'charge-controller' && dest.kind !== 'dc-converter') {
    return resultError([
      `string destination must be an inverter, charge controller or DC-DC converter, not ${dest.kind}`
    ])
  }

  const work: ProjectConfig = JSON.parse(JSON.stringify(doc))
  const placedIds: string[] = []

  if (args.fromCatalog) {
    if (args.panelIds) return resultError(['provide panelIds or fromCatalog, not both'])
    if (args.fromCatalog.count < 1 || args.fromCatalog.count > 40) return resultError(['count must be 1..40'])
    for (let i = 0; i < args.fromCatalog.count; i++) {
      const placed = applyPlacement(work, 'panel', args.fromCatalog.refId, ctx)
      if (!placed.ok) return placed
      placedIds.push(placed.device.id)
    }
  } else if (args.panelIds) {
    if (args.panelIds.length < 1) return resultError(['panelIds must list at least one placed panel'])
    for (const id of args.panelIds) {
      const p = work.devices.find((d) => d.id === id)
      if (!p) return resultError([`no device ${id} in this project`])
      if (p.kind !== 'panel') return resultError([`${id} is a ${p.kind}, not a panel`])
      placedIds.push(id)
    }
  } else {
    return resultError(['provide panelIds or fromCatalog'])
  }

  // Order the string left-to-right, top-to-bottom.
  const panels = placedIds
    .map((id) => work.devices.find((d) => d.id === id)!)
    .sort((a, b) => a.y - b.y || a.x - b.x)

  const input = args.input ?? 0
  const destSuffix =
    dest.kind === 'charge-controller' ? 'pv' : dest.kind === 'dc-converter' ? 'in' : `pv${input}`
  const destTerminals = terminalsOf(dest, ctx)
  if (!destTerminals.includes(`${destSuffix}+`) || !destTerminals.includes(`${destSuffix}-`)) {
    return resultError([
      `${dest.id} has no PV input ${input + 1} (valid: ${destTerminals.join(', ')})`
    ])
  }

  const legs: TerminalRef2[][] = []
  for (let i = 0; i + 1 < panels.length; i++) legs.push([{ deviceId: panels[i].id, terminal: '-' }, { deviceId: panels[i + 1].id, terminal: '+' }])
  legs.push([{ deviceId: panels[0].id, terminal: '+' }, { deviceId: dest.id, terminal: `${destSuffix}+` }])
  legs.push([{ deviceId: panels[panels.length - 1].id, terminal: '-' }, { deviceId: dest.id, terminal: `${destSuffix}-` }])

  const connectionIds: string[] = []
  for (const [from, to] of legs) {
    const wired = applyWire(work, from, to, ctx)
    if (!wired.ok) {
      return resultError(wired.errors.map((e) => `leg ${from.deviceId}:${from.terminal} -> ${to.deviceId}:${to.terminal}: ${e}`))
    }
    connectionIds.push(wired.connection.id)
  }

  // Commit the atomic unit.
  doc.devices = work.devices
  doc.connections = work.connections
  return { ok: true, placedIds, connectionIds }
}

export interface DesignSummary {
  devices: { id: string; label: string; kind: string; model: string | null }[]
  strings: { group: string; panels: number; series: number; parallel: number; destination: string | null }[]
  shorts: string[]
  warnings: string[]
  validations: {
    device: string
    model: string
    status: string
    checks: { label: string; status: string; detail: string; issues?: string[] }[]
  }[]
}

export function summarize(doc: ProjectConfig, ctx: DesignContext): DesignSummary {
  const { devices, connections } = doc
  const panelsById = panelMap(devices, ctx.panels)
  const groups = findStrings(devices, connections)
  const byId = new Map(devices.map((d) => [d.id, d]))

  const labelOf = (refId: number | null, kind: DeviceKind): string | null => {
    const pool: { id: number; manufacturer: string; model: string }[] =
      kind === 'panel' ? ctx.panels
      : kind === 'inverter' ? ctx.inverters
      : kind === 'charge-controller' ? ctx.controllers
      : kind === 'dc-converter' ? ctx.converters
      : kind === 'battery' ? ctx.batteries
      : []
    const row = pool.find((p) => p.id === refId)
    return row ? `${row.manufacturer} ${row.model}` : null
  }

  const destinationLabel = (g: (typeof groups)[number]): string | null => {
    if (!g.destination) return null
    const d = byId.get(g.destination.deviceId)
    if (!d) return null
    const inputLabel =
      d.kind === 'charge-controller' ? 'PV in'
      : d.kind === 'dc-converter' ? 'in'
      : `MPPT ${g.destination.input + 1}`
    return `${deviceShortLabel(d)} · ${inputLabel}`
  }

  const bankVoltagesFor = (deviceId: string): number[] => {
    return batteriesForInverter(deviceId, devices, connections)
      .map((b) => {
        const row = ctx.batteries.find((bb) => bb.id === b.refId)
        return row ? (b.batterySeries ?? 1) * row.nominal_v : 0
      })
      .filter((v) => v > 0)
  }

  const validations: DesignSummary['validations'] = []
  for (const d of devices.filter((x) => x.kind === 'inverter')) {
    const row = ctx.inverters.find((i) => i.id === d.refId)
    if (!row) continue
    const { groupsByInput, convertersByInput } = buildInverterInputs(d, row, groups, devices, connections, ctx.converters)
    const v = validatePlacedInverter(row, groupsByInput, panelsById, bankVoltagesFor(d.id), convertersByInput)
    validations.push({
      device: deviceShortLabel(d),
      model: `${row.manufacturer} ${row.model}`,
      status: v.status,
      checks: v.checks.map((c) => ({ label: c.label, status: c.status, detail: c.detail, ...(c.issues ? { issues: c.issues } : {}) }))
    })
  }
  for (const d of devices.filter((x) => x.kind === 'charge-controller')) {
    const row = ctx.controllers.find((c) => c.id === d.refId)
    if (!row) continue
    const group = groups.find((g) => g.destination?.deviceId === d.id) ?? null
    const v = validatePlacedController(row, group, panelsById, bankVoltagesFor(d.id))
    validations.push({
      device: deviceShortLabel(d),
      model: `${row.manufacturer} ${row.model}`,
      status: v.status,
      checks: v.checks.map((c) => ({ label: c.label, status: c.status, detail: c.detail, ...(c.issues ? { issues: c.issues } : {}) }))
    })
  }
  for (const d of devices.filter((x) => x.kind === 'dc-converter')) {
    const row = ctx.converters.find((c) => c.id === d.refId)
    if (!row) continue
    const group = groups.find((g) => g.destination?.deviceId === d.id) ?? null
    const v = validatePlacedDcConverter(row, group, panelsById)
    validations.push({
      device: deviceShortLabel(d),
      model: `${row.manufacturer} ${row.model}`,
      status: v.status,
      checks: v.checks.map((c) => ({ label: c.label, status: c.status, detail: c.detail, ...(c.issues ? { issues: c.issues } : {}) }))
    })
  }

  return {
    devices: devices.map((d) => ({ id: d.id, label: deviceShortLabel(d), kind: d.kind, model: labelOf(d.refId, d.kind) })),
    strings: groups.map((g, i) => ({
      group: `Group ${i + 1}`,
      panels: g.totalPanels,
      series: g.seriesCount,
      parallel: g.parallelCount,
      destination: destinationLabel(g)
    })),
    shorts: findShorts(devices, connections).map((d) => deviceShortLabel(d)),
    warnings: findCircuitWarnings(devices, connections, panelsById, { inverters: ctx.inverters }),
    validations
  }
}
