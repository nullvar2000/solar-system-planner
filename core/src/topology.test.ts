import { describe, expect, it } from 'vitest'
import {
  batteriesForInverter,
  canConnect,
  convertersFeedingTerminal,
  findCircuitWarnings,
  findShorts,
  findStrings,
  isTerminalWired,
  terminalWireCount
} from './topology'
import { panelMap } from './electrical'
import type { Connection, Inverter, Panel, PlacedDevice } from './types'

let connSeq = 0
const conn = (
  fromDeviceId: string,
  fromTerminal: string,
  toDeviceId: string,
  toTerminal: string
): Connection => ({ id: `c${connSeq++}`, fromDeviceId, fromTerminal, toDeviceId, toTerminal })

const panel = (id: string, refId = 1): PlacedDevice => ({
  id,
  kind: 'panel',
  refId,
  x: 0,
  y: 0,
  width: 40,
  height: 40
})
const inverter = (id: string, refId = 1): PlacedDevice => ({
  id,
  kind: 'inverter',
  refId,
  x: 0,
  y: 0,
  width: 140,
  height: 100
})
const breaker = (id: string): PlacedDevice => ({
  id,
  kind: 'breaker',
  refId: null,
  x: 0,
  y: 0,
  width: 48,
  height: 64
})
const busbar = (id: string): PlacedDevice => ({
  id,
  kind: 'busbar',
  refId: null,
  x: 0,
  y: 0,
  width: 220,
  height: 48
})
const combiner = (id: string, inputs = 4): PlacedDevice => ({
  id,
  kind: 'combiner',
  refId: null,
  x: 0,
  y: 0,
  width: 30 * inputs + 30,
  height: 90,
  combinerInputs: inputs
})

const battery = (id: string, refId = 1, series?: number, parallel?: number): PlacedDevice => ({
  id,
  kind: 'battery',
  refId,
  x: 0,
  y: 0,
  width: 110,
  height: 80,
  batterySeries: series,
  batteryParallel: parallel
})

const catalogPanel = (id: number, over: Partial<Panel> = {}): Panel => ({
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
  price: 200,
  ...over
})

const catalogInverter = (id: number, over: Partial<Inverter> = {}): Inverter => ({
  id,
  manufacturer: 'M',
  model: `I${id}`,
  mppt_min_v: 20,
  mppt_max_v: 100,
  max_input_a: 25,
  max_power_w: 1500,
  max_pv_inputs: 2,
  battery_voltage: 0,
  price: 600,
  ...over
})

const sortedIds = (ids: string[]) => [...ids].sort()

const controller = (id: string, refId = 1): PlacedDevice => ({
  id,
  kind: 'charge-controller',
  refId,
  x: 0,
  y: 0,
  width: 110,
  height: 80
})

describe('findStrings', () => {
  it('returns a single-panel group for a standalone panel', () => {
    const groups = findStrings([panel('p1')], [])
    expect(groups).toHaveLength(1)
    expect(groups[0].seriesCount).toBe(1)
    expect(groups[0].parallelCount).toBe(1)
    expect(groups[0].totalPanels).toBe(1)
    expect(groups[0].destination).toBeNull()
    expect(groups[0].ends?.map((e) => e.kind)).toEqual(['open', 'open'])
  })

  it('detects a series pair', () => {
    const devices = [panel('p1'), panel('p2')]
    const connections = [conn('p1', '-', 'p2', '+')]
    const groups = findStrings(devices, connections)
    expect(groups).toHaveLength(1)
    expect(sortedIds(groups[0].panelIds)).toEqual(['p1', 'p2'])
    expect(groups[0].seriesCount).toBe(2)
    expect(groups[0].parallelCount).toBe(1)
  })

  it('detects a parallel pair (ring of two)', () => {
    const devices = [panel('p1'), panel('p2')]
    const connections = [conn('p1', '+', 'p2', '+'), conn('p1', '-', 'p2', '-')]
    const groups = findStrings(devices, connections)
    expect(groups).toHaveLength(1)
    expect(sortedIds(groups[0].panelIds)).toEqual(['p1', 'p2'])
    expect(groups[0].seriesCount).toBe(1)
    expect(groups[0].parallelCount).toBe(2)
    expect(groups[0].ends).toBeNull()
  })

  it('detects a 2S x 2P ring', () => {
    const devices = [panel('a1'), panel('a2'), panel('b1'), panel('b2')]
    const connections = [
      conn('a1', '-', 'a2', '+'),
      conn('b1', '-', 'b2', '+'),
      conn('a1', '+', 'b1', '+'),
      conn('a2', '-', 'b2', '-')
    ]
    const groups = findStrings(devices, connections)
    expect(groups).toHaveLength(1)
    expect(groups[0].totalPanels).toBe(4)
    expect(groups[0].seriesCount).toBe(2)
    expect(groups[0].parallelCount).toBe(2)
  })

  it('is independent of device placement order', () => {
    const devicesA = [panel('a1'), panel('a2'), panel('b1'), panel('b2')]
    const devicesB = [panel('b2'), panel('a1'), panel('b1'), panel('a2')]
    const connections = [
      conn('a1', '-', 'a2', '+'),
      conn('b1', '-', 'b2', '+'),
      conn('a1', '+', 'b1', '+'),
      conn('a2', '-', 'b2', '-')
    ]
    const ga = findStrings(devicesA, connections)
    const gb = findStrings(devicesB, connections)
    expect(ga).toHaveLength(gb.length)
    expect(sortedIds(ga[0].panelIds)).toEqual(sortedIds(gb[0].panelIds))
    expect(ga[0].seriesCount).toBe(gb[0].seriesCount)
    expect(ga[0].parallelCount).toBe(gb[0].parallelCount)
    expect(sortedIds(ga[0].seriesStrings.flat())).toEqual(sortedIds(gb[0].seriesStrings.flat()))
  })

  it('follows breaker pass-throughs in a series string', () => {
    const devices = [panel('p1'), breaker('brk'), panel('p2')]
    const connections = [conn('p1', '-', 'brk', 'in'), conn('brk', 'out', 'p2', '+')]
    const groups = findStrings(devices, connections)
    expect(groups).toHaveLength(1)
    expect(sortedIds(groups[0].panelIds)).toEqual(['p1', 'p2'])
    expect(groups[0].seriesCount).toBe(2)
  })

  it('resolves the inverter destination of a directly wired string', () => {
    const devices = [panel('p1'), inverter('inv1')]
    const connections = [conn('p1', '+', 'inv1', 'pv0+'), conn('p1', '-', 'inv1', 'pv0-')]
    const groups = findStrings(devices, connections)
    expect(groups).toHaveLength(1)
    expect(groups[0].destination).toEqual({ deviceId: 'inv1', input: 0 })
  })

  it('merges combiner-fed strings into one group with the inverter destination', () => {
    const devices = [panel('p1'), panel('p2'), combiner('cb', 2), inverter('inv1')]
    const connections = [
      conn('p1', '+', 'cb', 'in0+'),
      conn('p2', '+', 'cb', 'in1+'),
      conn('cb', 'out+', 'inv1', 'pv0+'),
      conn('cb', 'out-', 'inv1', 'pv0-')
    ]
    const groups = findStrings(devices, connections)
    expect(groups).toHaveLength(1)
    expect(sortedIds(groups[0].panelIds)).toEqual(['p1', 'p2'])
    expect(groups[0].seriesCount).toBe(1)
    expect(groups[0].parallelCount).toBe(2)
    expect(groups[0].destination).toEqual({ deviceId: 'inv1', input: 0 })
  })

  it('merges busbar-fed strings into one group with the inverter destination', () => {
    const devices = [panel('p1'), panel('p2'), busbar('bus'), inverter('inv1')]
    const connections = [
      conn('p1', '+', 'bus', 'bus+'),
      conn('p2', '+', 'bus', 'bus+'),
      conn('bus', 'bus+', 'inv1', 'pv0+'),
      conn('bus', 'bus-', 'inv1', 'pv0-')
    ]
    const groups = findStrings(devices, connections)
    expect(groups).toHaveLength(1)
    expect(sortedIds(groups[0].panelIds)).toEqual(['p1', 'p2'])
    expect(groups[0].parallelCount).toBe(2)
    expect(groups[0].destination).toEqual({ deviceId: 'inv1', input: 0 })
  })

  it('resolves the destination through a breaker between busbar and inverter', () => {
    const devices = [panel('p1'), busbar('bus'), breaker('brk'), inverter('inv1')]
    const connections = [
      conn('p1', '+', 'bus', 'bus+'),
      conn('bus', 'bus+', 'brk', 'in'),
      conn('brk', 'out', 'inv1', 'pv0+'),
      conn('bus', 'bus-', 'inv1', 'pv0-')
    ]
    const groups = findStrings(devices, connections)
    expect(groups).toHaveLength(1)
    expect(groups[0].destination).toEqual({ deviceId: 'inv1', input: 0 })
  })

  it('keeps two strings on the same inverter but different inputs separate', () => {
    const devices = [panel('p1'), panel('p2'), inverter('inv1')]
    const connections = [
      conn('p1', '+', 'inv1', 'pv0+'),
      conn('p1', '-', 'inv1', 'pv0-'),
      conn('p2', '+', 'inv1', 'pv1+'),
      conn('p2', '-', 'inv1', 'pv1-')
    ]
    const groups = findStrings(devices, connections)
    expect(groups).toHaveLength(2)
    const dests = groups
      .map((g) => g.destination)
      .sort((a, b) => (a?.input ?? 0) - (b?.input ?? 0))
    expect(dests).toEqual([
      { deviceId: 'inv1', input: 0 },
      { deviceId: 'inv1', input: 1 }
    ])
  })
})

describe('canConnect', () => {
  const devices = [panel('p1'), panel('p2'), inverter('inv1'), breaker('brk'), busbar('bus')]

  it('connects matching polarities', () => {
    expect(canConnect({ deviceId: 'p1', terminal: '+' }, { deviceId: 'p2', terminal: '+' }, devices, [])).toBe(true)
    expect(canConnect({ deviceId: 'p1', terminal: '-' }, { deviceId: 'p2', terminal: '-' }, devices, [])).toBe(true)
  })

  it('allows series wiring (positive to negative)', () => {
    expect(canConnect({ deviceId: 'p1', terminal: '+' }, { deviceId: 'p2', terminal: '-' }, devices, [])).toBe(true)
  })

  it('rejects a terminal wired to its own device', () => {
    expect(canConnect({ deviceId: 'p1', terminal: '+' }, { deviceId: 'p1', terminal: '-' }, devices, [])).toBe(false)
  })

  it('enforces single-wire capacity on normal terminals', () => {
    const existing = [conn('p1', '+', 'p2', '+')]
    expect(
      canConnect({ deviceId: 'p1', terminal: '+' }, { deviceId: 'brk', terminal: 'in' }, devices, existing)
    ).toBe(false)
    expect(
      canConnect({ deviceId: 'p1', terminal: '-' }, { deviceId: 'brk', terminal: 'out' }, devices, existing)
    ).toBe(true)
  })

  it('allows multiple wires on busbar rails', () => {
    const existing = [conn('p1', '+', 'bus', 'bus+')]
    expect(canConnect({ deviceId: 'p2', terminal: '+' }, { deviceId: 'bus', terminal: 'bus+' }, devices, existing)).toBe(true)
  })

  it('treats breaker terminals as polarity-agnostic', () => {
    expect(canConnect({ deviceId: 'p1', terminal: '+' }, { deviceId: 'brk', terminal: 'in' }, devices, [])).toBe(true)
    expect(canConnect({ deviceId: 'p1', terminal: '-' }, { deviceId: 'brk', terminal: 'in' }, devices, [])).toBe(true)
  })

  it('rejects PV wires to AC terminals', () => {
    expect(canConnect({ deviceId: 'p1', terminal: '+' }, { deviceId: 'inv1', terminal: 'ac' }, devices, [])).toBe(false)
    expect(canConnect({ deviceId: 'p1', terminal: '+' }, { deviceId: 'inv1', terminal: 'pv0+' }, devices, [])).toBe(true)
  })
})

describe('terminal helpers', () => {
  const connections = [conn('p1', '+', 'p2', '+'), conn('p1', '+', 'p3', '+')]

  it('counts wires per terminal', () => {
    expect(terminalWireCount('p1', '+', connections)).toBe(2)
    expect(terminalWireCount('p1', '-', connections)).toBe(0)
  })

  it('reports whether a terminal is wired', () => {
    expect(isTerminalWired('p1', '+', connections)).toBe(true)
    expect(isTerminalWired('p1', '-', connections)).toBe(false)
  })
})

describe('findCircuitWarnings', () => {
  const catalog = [catalogPanel(1), catalogPanel(2, { model: 'Q2', vmp: 41 })]

  it('warns about open panel terminals', () => {
    const devices = [panel('p1')]
    const warnings = findCircuitWarnings(devices, [], panelMap(devices, catalog))
    expect(warnings.filter((w) => w.includes('open terminal')).length).toBeGreaterThanOrEqual(1)
  })

  it('warns about a breaker with a dangling side', () => {
    const devices = [panel('p1'), breaker('brk')]
    const connections = [conn('p1', '-', 'brk', 'in')]
    const warnings = findCircuitWarnings(devices, connections, panelMap(devices, catalog))
    expect(warnings.some((w) => w.includes('dangling side'))).toBe(true)
  })

  it('warns about different panel models in one series string', () => {
    const devices = [panel('p1', 1), panel('p2', 2)]
    const connections = [conn('p1', '-', 'p2', '+')]
    const warnings = findCircuitWarnings(devices, connections, panelMap(devices, catalog))
    expect(warnings.some((w) => w.includes('different panel models'))).toBe(true)
  })

  it('warns about mismatched parallel string voltages', () => {
    const devices = [panel('a1', 1), panel('b1', 2)]
    const connections = [conn('a1', '+', 'b1', '+'), conn('a1', '-', 'b1', '-')]
    const warnings = findCircuitWarnings(devices, connections, panelMap(devices, catalog))
    expect(warnings.some((w) => w.includes('mismatched voltages'))).toBe(true)
  })

  it('warns when a combiner is not connected to an inverter', () => {
    const devices = [panel('p1'), combiner('cb', 2)]
    const connections = [conn('p1', '+', 'cb', 'in0+')]
    const warnings = findCircuitWarnings(devices, connections, panelMap(devices, catalog))
    expect(warnings.some((w) => w.includes('not connected to an inverter'))).toBe(true)
  })

  it('is quiet for a clean two-panel series string into an inverter', () => {
    const devices = [panel('p1'), panel('p2'), inverter('inv1')]
    const connections = [
      conn('p1', '-', 'p2', '+'),
      conn('p2', '-', 'inv1', 'pv0-'),
      conn('p1', '+', 'inv1', 'pv0+')
    ]
    const warnings = findCircuitWarnings(devices, connections, panelMap(devices, catalog))
    expect(warnings).toEqual([])
  })

  it('warns about an unconnected battery', () => {
    const devices = [battery('b1')]
    const warnings = findCircuitWarnings(devices, [], panelMap(devices, catalog))
    expect(warnings.some((w) => w.includes('battery is not connected'))).toBe(true)
  })

  it('does not warn for a wired battery pair', () => {
    const devices = [battery('b1'), battery('b2')]
    const connections = [conn('b1', '+', 'b2', '+'), conn('b1', '-', 'b2', '-')]
    const warnings = findCircuitWarnings(devices, connections, panelMap(devices, catalog))
    expect(warnings.some((w) => w.includes('battery is not connected'))).toBe(false)
    expect(warnings.some((w) => w.includes('battery short'))).toBe(false)
  })

  it('warns about an unconnected inverter PV input', () => {
    const devices = [panel('p1'), inverter('inv1')]
    const connections = [conn('p1', '+', 'inv1', 'pv0+'), conn('p1', '-', 'inv1', 'pv0-')]
    const warnings = findCircuitWarnings(devices, connections, panelMap(devices, catalog), {
      inverters: [catalogInverter(1, { max_pv_inputs: 2 })]
    })
    expect(warnings.filter((w) => w.includes('input not connected'))).toEqual([
      'INV-1 MPPT 2 input not connected'
    ])
  })

  it('warns about a battery short', () => {
    const devices = [battery('b1'), inverter('inv1')]
    const connections = [
      conn('b1', '+', 'inv1', 'bat+'),
      conn('b1', '-', 'inv1', 'bat-'),
      conn('b1', '+', 'b1', '-') // illegal wiring, but the graph must catch the short
    ]
    const warnings = findCircuitWarnings(devices, connections, panelMap(devices, catalog))
    expect(warnings.some((w) => w.includes('battery short'))).toBe(true)
  })
})

describe('findShorts', () => {
  it('detects a direct + to − wire', () => {
    const devices = [battery('b1')]
    const connections = [conn('b1', '+', 'b1', '-')]
    expect(findShorts(devices, connections).map((d) => d.id)).toEqual(['b1'])
  })

  it('detects a short through a shared busbar rail', () => {
    const devices = [battery('b1'), busbar('bus')]
    const connections = [
      conn('b1', '+', 'bus', 'bus+'),
      conn('b1', '-', 'bus', 'bus+'),
      conn('b1', '+', 'bus', 'bus-'),
      conn('b1', '-', 'bus', 'bus-')
    ]
    expect(findShorts(devices, connections).map((d) => d.id)).toEqual(['b1'])
  })

  it('detects a short through a closed breaker across the rails', () => {
    const devices = [battery('b1'), busbar('bus'), breaker('brk')]
    const connections = [
      conn('b1', '+', 'bus', 'bus+'),
      conn('b1', '-', 'bus', 'bus-'),
      conn('bus', 'bus+', 'brk', 'in'),
      conn('brk', 'out', 'bus', 'bus-')
    ]
    expect(findShorts(devices, connections).map((d) => d.id)).toEqual(['b1'])
  })

  it('is not triggered by the charging path through an inverter', () => {
    const devices = [battery('b1'), inverter('inv1')]
    const connections = [conn('b1', '+', 'inv1', 'bat+'), conn('b1', '-', 'inv1', 'bat-')]
    expect(findShorts(devices, connections)).toEqual([])
  })

  it('is not triggered by parallel batteries', () => {
    const devices = [battery('b1'), battery('b2')]
    const connections = [conn('b1', '+', 'b2', '+'), conn('b1', '-', 'b2', '-')]
    expect(findShorts(devices, connections)).toEqual([])
  })

  it('is not triggered by series batteries', () => {
    const devices = [battery('b1'), battery('b2')]
    const connections = [conn('b1', '-', 'b2', '+')]
    expect(findShorts(devices, connections)).toEqual([])
  })
})

describe('batteriesForInverter', () => {
  it('finds a battery wired directly to the BAT terminals', () => {
    const devices = [battery('b1'), inverter('inv1')]
    const connections = [conn('b1', '+', 'inv1', 'bat+'), conn('b1', '-', 'inv1', 'bat-')]
    expect(batteriesForInverter('inv1', devices, connections).map((d) => d.id)).toEqual(['b1'])
  })

  it('finds a battery on the other side of a breaker', () => {
    const devices = [battery('b1'), breaker('brk'), inverter('inv1')]
    const connections = [
      conn('b1', '-', 'brk', 'in'),
      conn('brk', 'out', 'inv1', 'bat-'),
      conn('b1', '+', 'inv1', 'bat+')
    ]
    expect(batteriesForInverter('inv1', devices, connections).map((d) => d.id)).toEqual(['b1'])
  })

  it('does not cross into another inverter to borrow its battery', () => {
    const devices = [battery('b1'), inverter('inv1'), inverter('inv2')]
    const connections = [
      conn('b1', '+', 'inv1', 'bat+'),
      conn('b1', '-', 'inv1', 'bat-'),
      conn('inv1', 'ac', 'inv2', 'ac')
    ]
    expect(batteriesForInverter('inv2', devices, connections)).toEqual([])
  })

  it('ignores batteries on the PV side', () => {
    const devices = [battery('b1'), inverter('inv1')]
    const connections = [conn('b1', '+', 'inv1', 'pv0+')]
    expect(batteriesForInverter('inv1', devices, connections)).toEqual([])
  })
})

describe('charge controllers', () => {
  it('a string wired to a controller PV input gets that controller as destination', () => {
    const devices = [panel('p1'), panel('p2'), controller('cc1')]
    const connections = [
      conn('p1', '-', 'p2', '+'),
      conn('p2', '-', 'cc1', 'pv-'),
      conn('p1', '+', 'cc1', 'pv+')
    ]
    const groups = findStrings(devices, connections)
    expect(groups).toHaveLength(1)
    expect(groups[0].seriesCount).toBe(2)
    expect(groups[0].destination).toEqual({ deviceId: 'cc1', input: 0 })
  })

  it('resolves a controller destination through a busbar', () => {
    const devices = [panel('p1'), busbar('bus'), controller('cc1')]
    const connections = [
      conn('p1', '+', 'bus', 'bus+'),
      conn('p1', '-', 'bus', 'bus-'),
      conn('bus', 'bus+', 'cc1', 'pv+'),
      conn('bus', 'bus-', 'cc1', 'pv-')
    ]
    const groups = findStrings(devices, connections)
    expect(groups[0].destination).toEqual({ deviceId: 'cc1', input: 0 })
  })

  it('two groups feeding one controller merge into one array', () => {
    const devices = [panel('p1'), panel('p2'), controller('cc1')]
    const connections = [
      conn('p1', '+', 'cc1', 'pv+'),
      conn('p1', '-', 'cc1', 'pv-'),
      conn('p2', '+', 'cc1', 'pv+'),
      conn('p2', '-', 'cc1', 'pv-')
    ]
    const groups = findStrings(devices, connections)
    expect(groups).toHaveLength(1)
    expect(groups[0].parallelCount).toBe(2)
    expect(groups[0].destination).toEqual({ deviceId: 'cc1', input: 0 })
  })

  it('is a wall: battery and PV sides never connect through it', () => {
    const devices = [battery('b1'), panel('p1'), controller('cc1')]
    const connections = [
      conn('b1', '+', 'cc1', 'bat+'),
      conn('b1', '-', 'cc1', 'bat-'),
      conn('p1', '+', 'cc1', 'pv+'),
      conn('p1', '-', 'cc1', 'pv-')
    ]
    expect(findShorts(devices, connections)).toEqual([])
    const groups = findStrings(devices, connections)
    expect(groups[0].destination).toEqual({ deviceId: 'cc1', input: 0 })
  })

  it('warns when a controller input or output is not connected', () => {
    const devices = [controller('cc1')]
    const warnings = findCircuitWarnings(devices, [], new Map())
    expect(warnings).toContain('CC-1 PV input not connected')
    expect(warnings).toContain('CC-1 battery output not connected')

    const wired = findCircuitWarnings(
      devices,
      [conn('cc1', 'pv+', 'p9', '+'), conn('cc1', 'bat+', 'b9', '+')],
      new Map()
    )
    expect(warnings.length).toBe(2)
    expect(wired).not.toContain('CC-1 PV input not connected')
    expect(wired).not.toContain('CC-1 battery output not connected')
  })

  it('warns when a string is wired to the controller battery side', () => {
    const devices = [panel('p1'), controller('cc1')]
    const connections = [
      conn('p1', '+', 'cc1', 'bat+'),
      conn('p1', '-', 'cc1', 'pv-')
    ]
    const warnings = findCircuitWarnings(devices, connections, new Map())
    expect(warnings.some((w) => w.includes('non-PV terminal') && w.includes('charge controller bat+'))).toBe(true)
  })

  it('finds batteries connected to a controller battery output', () => {
    const devices = [battery('b1'), breaker('brk'), controller('cc1')]
    const connections = [
      conn('b1', '+', 'cc1', 'bat+'),
      conn('b1', '-', 'brk', 'in'),
      conn('brk', 'out', 'cc1', 'bat-')
    ]
    expect(batteriesForInverter('cc1', devices, connections).map((d) => d.id)).toEqual(['b1'])
  })
})

const dcConverter = (id: string, refId = 1): PlacedDevice => ({
  id,
  kind: 'dc-converter',
  refId,
  x: 0,
  y: 0,
  width: 110,
  height: 70
})

describe('dc-converter topology', () => {
  it('terminates a string at the converter input', () => {
    const devices = [panel('p1'), panel('p2'), dcConverter('d1')]
    const connections = [
      conn('p1', '-', 'p2', '+'),
      conn('p1', '+', 'd1', 'in+'),
      conn('p2', '-', 'd1', 'in-')
    ]
    const groups = findStrings(devices, connections)
    expect(groups).toHaveLength(1)
    expect(groups[0].destination).toEqual({ deviceId: 'd1', input: 0 })
  })

  it('is a wall: panels on the output side never merge with the input string', () => {
    const devices = [panel('p1'), panel('p2'), dcConverter('d1')]
    const connections = [
      conn('p1', '+', 'd1', 'in+'),
      conn('p1', '-', 'd1', 'in-'),
      conn('p2', '+', 'd1', 'out+'),
      conn('p2', '-', 'd1', 'out-')
    ]
    const groups = findStrings(devices, connections)
    expect(groups).toHaveLength(2)
    const convGroup = groups.find((g) => g.panelIds.includes('p1'))!
    expect(convGroup.destination).toEqual({ deviceId: 'd1', input: 0 })
    const outGroup = groups.find((g) => g.panelIds.includes('p2'))!
    expect(outGroup.destination).toBeNull()
    const warnings = findCircuitWarnings(devices, connections, new Map())
    expect(warnings.some((w) => w.includes('non-PV terminal') && w.includes('DC-DC converter out+'))).toBe(true)
  })

  it('warns about unconnected converter sides', () => {
    const warnings = findCircuitWarnings([panel('p1'), dcConverter('d1')], [], new Map())
    expect(warnings).toContain('DCDC-1 array input not connected')
    expect(warnings).toContain('DCDC-1 converter output not connected')
  })

  it('finds a converter feeding an inverter input directly', () => {
    const devices = [inverter('inv1'), dcConverter('d1')]
    const connections = [conn('d1', 'out+', 'inv1', 'pv0+'), conn('d1', 'out-', 'inv1', 'pv0-')]
    expect(
      convertersFeedingTerminal({ deviceId: 'inv1', terminal: 'pv0+' }, devices, connections).map((d) => d.id)
    ).toEqual(['d1'])
  })

  it('finds a converter feeding through a breaker and through a combiner', () => {
    const devices = [inverter('inv1'), dcConverter('d1'), breaker('brk')]
    const connsAB = [conn('d1', 'out+', 'brk', 'in'), conn('brk', 'out', 'inv1', 'pv0+')]
    expect(
      convertersFeedingTerminal({ deviceId: 'inv1', terminal: 'pv0+' }, devices, connsAB).map((d) => d.id)
    ).toEqual(['d1'])

    const comb = [inverter('inv1'), dcConverter('d1'), combiner('cb', 4)]
    const connsCB = [conn('d1', 'out+', 'cb', 'in1+'), conn('cb', 'out+', 'inv1', 'pv0+')]
    expect(
      convertersFeedingTerminal({ deviceId: 'inv1', terminal: 'pv0+' }, comb, connsCB).map((d) => d.id)
    ).toEqual(['d1'])
  })

  it('collects chained converters closest first, without duplicates', () => {
    const devices = [inverter('inv1'), dcConverter('d1'), dcConverter('d2')]
    const connections = [
      conn('d2', 'out+', 'd1', 'in+'),
      conn('d2', 'out-', 'd1', 'in-'),
      conn('d1', 'out+', 'inv1', 'pv0+'),
      conn('d1', 'out-', 'inv1', 'pv0-')
    ]
    expect(
      convertersFeedingTerminal({ deviceId: 'inv1', terminal: 'pv0+' }, devices, connections).map((d) => d.id)
    ).toEqual(['d1', 'd2'])
  })

  it('does not walk through the converter to its array side', () => {
    // a panel string tapping the converter OUTPUT via a busbar must not
    // resolve through the wall: no destination beyond, and a warning
    const devices = [dcConverter('d1'), busbar('bus1'), panel('p1')]
    const connections = [
      conn('d1', 'out+', 'bus1', 'bus+'),
      conn('d1', 'out-', 'bus1', 'bus-'),
      conn('p1', '+', 'bus1', 'bus+'),
      conn('p1', '-', 'bus1', 'bus-')
    ]
    const groups = findStrings(devices, connections)
    expect(groups).toHaveLength(1)
    expect(groups[0].destination).toBeNull()
    const warnings = findCircuitWarnings(devices, connections, new Map())
    expect(warnings).toContain('Group 1: not connected to an inverter')
  })
})
