import { describe, expect, it } from 'vitest'
import {
  bezierLengthFt,
  effectiveLengthFt,
  hasManualLength,
  wireContext
} from './wireGeometry'
import { findStrings } from './topology'
import { panelMap } from './electrical'
import type { Battery, Connection, Panel, PlacedDevice } from '../types'

let connSeq = 0
const conn = (
  fromDeviceId: string,
  fromTerminal: string,
  toDeviceId: string,
  toTerminal: string,
  lengthFt?: number | null
): Connection => ({
  id: `c${connSeq++}`,
  fromDeviceId,
  fromTerminal,
  toDeviceId,
  toTerminal,
  lengthFt
})

const panel = (id: string, x = 0, y = 0, refId = 1): PlacedDevice => ({
  id,
  kind: 'panel',
  refId,
  x,
  y,
  width: 40,
  height: 40
})
const inverter = (id: string): PlacedDevice => ({
  id,
  kind: 'inverter',
  refId: 1,
  x: 200,
  y: 0,
  width: 140,
  height: 100
})
const battery = (id: string, series?: number): PlacedDevice => ({
  id,
  kind: 'battery',
  refId: 1,
  x: 0,
  y: 200,
  width: 110,
  height: 80,
  batterySeries: series
})
const breaker = (id: string): PlacedDevice => ({
  id,
  kind: 'breaker',
  refId: null,
  x: 100,
  y: 100,
  width: 48,
  height: 64
})
const controller = (id: string): PlacedDevice => ({
  id,
  kind: 'charge-controller',
  refId: 1,
  x: 200,
  y: 0,
  width: 110,
  height: 80
})

const catalogPanel = (id: number): Panel => ({
  id,
  manufacturer: 'M',
  model: `P${id}`,
  vmp: 37,
  imp: 5.4,
  voc: 44,
  isc: 5.8,
  pmax: 200,
  temp_coeff_v: -0.003,
  temp_coeff_i: 0.003,
  width: 40,
  height: 40,
  price: 200
})

const catalogBattery = (id: number): Battery => ({
  id,
  manufacturer: 'M',
  model: `B${id}`,
  chemistry: 'LiFePO4',
  nominal_v: 12.8,
  capacity_ah: 100,
  price: 800
})

describe('bezierLengthFt', () => {
  it('measures the drawn curve between two panel terminals', () => {
    const devices = [panel('p1', 0, 0), panel('p2', 100, 0)]
    const c = conn('p1', '-', 'p2', '+')
    // p1 '-' is at (35, 50), p2 '+' at (105, 50): 70 px straight; the curve
    // sags below, so the length must be a bit more than 7 ft at 10 px/ft.
    const ft = bezierLengthFt(c, devices, [], 10)
    expect(ft).not.toBeNull()
    expect(ft!).toBeGreaterThan(7)
    expect(ft!).toBeLessThan(9)
  })

  it('scales inversely with pxPerFt', () => {
    const devices = [panel('p1', 0, 0), panel('p2', 100, 0)]
    const c = conn('p1', '-', 'p2', '+')
    expect(bezierLengthFt(c, devices, [], 5)).toBeCloseTo(
      bezierLengthFt(c, devices, [], 10)! * 2
    )
  })

  it('returns null for a broken scale or missing devices', () => {
    const devices = [panel('p1')]
    const c = conn('p1', '-', 'p2', '+')
    expect(bezierLengthFt(c, devices, [], 0)).toBeNull()
    expect(bezierLengthFt(c, devices, [], 10)).toBeNull()
  })
})

describe('effectiveLengthFt', () => {
  const devices = [panel('p1', 0, 0), panel('p2', 100, 0)]

  it('uses the manual override when set', () => {
    const c = conn('p1', '-', 'p2', '+', 12)
    expect(effectiveLengthFt(c, devices, [], 10)).toBe(12)
  })

  it('falls back to the curve when the override is null or invalid', () => {
    const auto = bezierLengthFt(conn('p1', '-', 'p2', '+'), devices, [], 10)
    expect(effectiveLengthFt(conn('p1', '-', 'p2', '+', null), devices, [], 10)).toBe(auto)
    expect(effectiveLengthFt(conn('p1', '-', 'p2', '+', 0), devices, [], 10)).toBe(auto)
    expect(effectiveLengthFt(conn('p1', '-', 'p2', '+'), devices, [], 10)).toBe(auto)
  })

  it('tracks manual vs auto state', () => {
    expect(hasManualLength(conn('p1', '-', 'p2', '+', 12))).toBe(true)
    expect(hasManualLength(conn('p1', '-', 'p2', '+', null))).toBe(false)
    expect(hasManualLength(conn('p1', '-', 'p2', '+'))).toBe(false)
  })
})

describe('wireContext', () => {
  const catalog = [catalogPanel(1)]

  it('resolves a panel-to-panel wire to its string group', () => {
    const devices = [panel('p1', 0, 0), panel('p2', 100, 0)]
    const connections = [conn('p1', '-', 'p2', '+')]
    const groups = findStrings(devices, connections)
    const ctx = wireContext(
      connections[0],
      devices,
      connections,
      groups,
      panelMap(devices, catalog),
      new Map()
    )
    expect(ctx.kind).toBe('pv')
    expect(ctx.voltageV).toBeCloseTo(74)
    expect(ctx.currentA).toBeCloseTo(5.4)
  })

  it('resolves a wire at the inverter end via the string destination', () => {
    const devices = [panel('p1', 0, 0), panel('p2', 100, 0), inverter('inv1')]
    const connections = [
      conn('p1', '-', 'p2', '+'),
      conn('p2', '-', 'inv1', 'pv0-'),
      conn('p1', '+', 'inv1', 'pv0+')
    ]
    const groups = findStrings(devices, connections)
    const ctx = wireContext(
      connections[1],
      devices,
      connections,
      groups,
      panelMap(devices, catalog),
      new Map()
    )
    expect(ctx.kind).toBe('pv')
    expect(ctx.voltageV).toBeCloseTo(74)
  })

  it('resolves a battery lead to the bank voltage', () => {
    const devices = [battery('b1', 4), inverter('inv1')]
    const connections = [conn('b1', '+', 'inv1', 'bat+')]
    const ctx = wireContext(
      connections[0],
      devices,
      connections,
      [],
      new Map(),
      new Map([['b1', catalogBattery(1)]])
    )
    expect(ctx.kind).toBe('battery')
    expect(ctx.voltageV).toBeCloseTo(51.2)
    expect(ctx.currentA).toBeNull()
  })

  it('has no context for a wire with no resolved string', () => {
    const devices = [breaker('brk1'), breaker('brk2')]
    const connections = [conn('brk1', 'out', 'brk2', 'in')]
    const ctx = wireContext(connections[0], devices, connections, [], new Map(), new Map())
    expect(ctx.kind).toBeNull()
    expect(ctx.voltageV).toBeNull()
  })

  it('resolves a wire at a controller PV input via the string destination', () => {
    const devices = [panel('p1', 0, 0), panel('p2', 100, 0), controller('cc1')]
    const connections = [
      conn('p1', '-', 'p2', '+'),
      conn('p2', '-', 'cc1', 'pv-'),
      conn('p1', '+', 'cc1', 'pv+')
    ]
    const groups = findStrings(devices, connections)
    const ctx = wireContext(
      connections[1],
      devices,
      connections,
      groups,
      panelMap(devices, catalog),
      new Map()
    )
    expect(ctx.kind).toBe('pv')
    expect(ctx.voltageV).toBeCloseTo(74)
  })

  it('resolves a wire at a controller battery output to the bank voltage', () => {
    const devices = [battery('b1', 4), controller('cc1'), breaker('brk1')]
    const connections = [
      conn('b1', '+', 'cc1', 'bat+'),
      conn('cc1', 'bat-', 'brk1', 'in')
    ]
    // the controller side of the second wire has no battery endpoint, only the
    // reachable bank through the controller's other terminal
    const ctx = wireContext(
      connections[1],
      devices,
      connections,
      [],
      new Map(),
      new Map([['b1', catalogBattery(1)]])
    )
    expect(ctx.kind).toBe('battery')
    expect(ctx.voltageV).toBeCloseTo(51.2)
  })
})
