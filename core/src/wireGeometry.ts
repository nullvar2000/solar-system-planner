import { Battery, Connection, DcConverter, Inverter, Panel, PlacedDevice } from './types'
import { GroupInfo, batteriesForInverter } from './topology'
import { Electricals, computeGroupElectricals, transformThroughConverters } from './electrical'
import { getTerminalPosition } from './terminals'

// Same sampling as ConnectionLine so the drawn curve and the computed
// length agree: quadratic Bézier through 25 points.
const STEPS = 24

interface Endpoint {
  device: PlacedDevice
  terminal: string
  x: number
  y: number
}

function endpointRefs(
  connection: Connection,
  devices: PlacedDevice[]
): Array<{ device: PlacedDevice; terminal: string }> | null {
  const deviceById = new Map(devices.map((d) => [d.id, d]))
  const fromDevice = deviceById.get(connection.fromDeviceId)
  const toDevice = deviceById.get(connection.toDeviceId)
  if (!fromDevice || !toDevice) return null
  return [
    { device: fromDevice, terminal: connection.fromTerminal },
    { device: toDevice, terminal: connection.toTerminal }
  ]
}

function wireEndpoints(
  connection: Connection,
  devices: PlacedDevice[],
  inverters: Inverter[]
): [Endpoint, Endpoint] | null {
  const refs = endpointRefs(connection, devices)
  if (!refs) return null
  const resolved = refs.map(({ device, terminal }) => {
    const catalog =
      device.kind === 'inverter' && device.refId !== null
        ? inverters.find((i) => i.id === device.refId) ?? null
        : null
    const pos = getTerminalPosition(device, terminal, catalog)
    return pos ? { device, terminal, x: pos.x, y: pos.y } : null
  })
  return resolved[0] && resolved[1] ? (resolved as [Endpoint, Endpoint]) : null
}

// Length of the drawn catenary curve in feet: sum the 25-point Bézier
// segments in world px, divided by the canvas px-per-ft scale.
export function bezierLengthFt(
  connection: Connection,
  devices: PlacedDevice[],
  inverters: Inverter[],
  pxPerFt: number
): number | null {
  if (pxPerFt <= 0) return null
  const endpoints = wireEndpoints(connection, devices, inverters)
  if (!endpoints) return null
  const [from, to] = endpoints

  const sag = Math.max(from.y, to.y) + 25 + Math.abs(to.x - from.x) * 0.08
  const cx = (from.x + to.x) / 2

  let lengthPx = 0
  let px = from.x
  let py = from.y
  for (let i = 1; i <= STEPS; i++) {
    const t = i / STEPS
    const mt = 1 - t
    const x = mt * mt * from.x + 2 * mt * t * cx + t * t * to.x
    const y = mt * mt * from.y + 2 * mt * t * sag + t * t * to.y
    lengthPx += Math.hypot(x - px, y - py)
    px = x
    py = y
  }
  return lengthPx / pxPerFt
}

// A wire has a manual length when lengthFt is a positive number.
export function hasManualLength(connection: Connection): boolean {
  return typeof connection.lengthFt === 'number' && connection.lengthFt > 0
}

// Manual override wins; otherwise measure the drawn curve.
export function effectiveLengthFt(
  connection: Connection,
  devices: PlacedDevice[],
  inverters: Inverter[],
  pxPerFt: number
): number | null {
  if (hasManualLength(connection)) return connection.lengthFt as number
  return bezierLengthFt(connection, devices, inverters, pxPerFt)
}

export interface WireContext {
  kind: 'pv' | 'battery' | null
  voltageV: number | null
  currentA: number | null
}

// The voltage/current a wire carries: a PV-side wire takes its string
// group's Vmp/A, a battery lead takes the bank nominal voltage. Wires on a
// DC-DC converter's output side carry the transformed electricals.
export function wireContext(
  connection: Connection,
  devices: PlacedDevice[],
  connections: Connection[],
  groups: GroupInfo[],
  panelByPlacedId: Map<string, Panel>,
  batteryByPlacedId: Map<string, Battery>,
  converterByPlacedId: Map<string, DcConverter> = new Map()
): WireContext {
  const refs = endpointRefs(connection, devices)
  if (!refs) return { kind: null, voltageV: null, currentA: null }
  const [from, to] = refs

  for (const ep of [from, to]) {
    if (ep.device.kind === 'battery') {
      const model = batteryByPlacedId.get(ep.device.id)
      const voltageV = model ? model.nominal_v * (ep.device.batterySeries ?? 1) : null
      return { kind: 'battery', voltageV, currentA: null }
    }
    if (ep.device.kind === 'charge-controller' && /^bat[+-]$/.test(ep.terminal)) {
      // Controller battery lead: the bank wired to its BAT terminals.
      const banks = batteriesForInverter(ep.device.id, devices, connections)
        .map((b) => {
          const model = batteryByPlacedId.get(b.id)
          return model ? model.nominal_v * (b.batterySeries ?? 1) : 0
        })
        .filter((v) => v > 0)
      return { kind: 'battery', voltageV: banks.length ? Math.max(...banks) : null, currentA: null }
    }
  }

  const matched = new Set<GroupInfo>()
  const converted = new Map<GroupInfo, DcConverter>()
  for (const ep of [from, to]) {
    const d = ep.device
    if (d.kind === 'panel') {
      for (const g of groups) if (g.panelIds.includes(d.id)) matched.add(g)
    } else if (d.kind === 'inverter') {
      const m = /^pv(\d+)[+-]$/.exec(ep.terminal)
      if (m) {
        for (const g of groups) {
          if (g.destination?.deviceId === d.id && g.destination.input === Number(m[1])) {
            matched.add(g)
          }
        }
      }
    } else if (d.kind === 'charge-controller') {
      if (/^pv[+-]$/.test(ep.terminal)) {
        for (const g of groups) {
          if (g.destination?.deviceId === d.id && g.destination.input === 0) matched.add(g)
        }
      }
    } else if (d.kind === 'dc-converter') {
      if (/^in[+-]$/.test(ep.terminal)) {
        // array-side lead: the raw string electricals
        for (const g of groups) {
          if (g.destination?.deviceId === d.id && g.destination.input === 0) matched.add(g)
        }
      } else if (/^out[+-]$/.test(ep.terminal)) {
        const row = converterByPlacedId.get(d.id)
        for (const g of groups) {
          if (g.destination?.deviceId !== d.id || g.destination.input !== 0) continue
          if (row) converted.set(g, row)
          else matched.add(g)
        }
      }
    } else if (d.kind === 'combiner') {
      const slot = /^in(\d+)[+-]$/.exec(ep.terminal)
      for (const g of groups) {
        for (const end of g.ends ?? []) {
          if (end.kind !== 'combiner-slot' || end.deviceId !== d.id) continue
          if (slot ? end.slot === Number(slot[1]) : true) matched.add(g)
        }
      }
    } else if (d.kind === 'busbar') {
      for (const g of groups) {
        for (const end of g.ends ?? []) {
          if (end.kind === 'busbar-rail' && end.deviceId === d.id) matched.add(g)
        }
      }
    }
  }

  if (matched.size === 0 && converted.size === 0) return { kind: null, voltageV: null, currentA: null }
  const merged: Electricals = { v: 0, a: 0, w: 0, voc: 0, vocCold: 0 }
  const fold = (e: Electricals) => {
    merged.v = Math.max(merged.v, e.v)
    merged.a = Math.max(merged.a, e.a)
    merged.w = Math.max(merged.w, e.w)
  }
  for (const g of matched) fold(computeGroupElectricals(g, panelByPlacedId))
  for (const [g, row] of converted) fold(transformThroughConverters(computeGroupElectricals(g, panelByPlacedId), [row]))
  return { kind: 'pv', voltageV: merged.v, currentA: merged.a }
}
