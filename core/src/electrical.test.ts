import { describe, expect, it } from 'vitest'
import {
  bankVoltageCheck,
  buildInverterInputs,
  calculateWireGauge,
  cellTemp,
  computeArrayElectricals,
  computeGroupElectricals,
  computeStringElectricals,
  deratingFactor,
  estimateProduction,
  panelMap,
  transformThroughConverters,
  validatePlacedController,
  validatePlacedDcConverter,
  validatePlacedInverter
} from './electrical'
import { findStrings } from './topology'
import type { GroupInfo } from './topology'
import type { ChargeController, DcConverter, Inverter, Panel, PlacedDevice } from './types'

const makePanel = (id: number, over: Partial<Panel> = {}): Panel => ({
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

const panelDevice = (id: string, refId: number): PlacedDevice => ({
  id,
  kind: 'panel',
  refId,
  x: 0,
  y: 0,
  width: 40,
  height: 40
})

const group = (runs: string[][], destination: GroupInfo['destination'] = null): GroupInfo => ({
  panelIds: runs.flat(),
  seriesStrings: runs,
  seriesCount: Math.max(...runs.map((r) => r.length)),
  parallelCount: runs.length,
  totalPanels: runs.flat().length,
  destination,
  ends: null
})

const inverter = (over: Partial<Inverter> = {}): Inverter => ({
  id: 1,
  manufacturer: 'M',
  model: 'I-1500',
  mppt_min_v: 20,
  mppt_max_v: 100,
  max_input_a: 25,
  max_power_w: 1500,
  max_pv_inputs: 2,
  battery_voltage: 0,
  price: 600,
  ...over
})

const controller = (over: Partial<ChargeController> = {}): ChargeController => ({
  id: 1,
  manufacturer: 'M',
  model: 'CC-60',
  type: 'mppt',
  max_pv_v: 150,
  max_charge_a: 60,
  battery_v: 0,
  price: 250,
  ...over
})

describe('panelMap', () => {
  it('maps placed panels to their catalog panel', () => {
    const catalog = [makePanel(1), makePanel(2)]
    const placed = [panelDevice('a', 1), panelDevice('b', 2)]
    const map = panelMap(placed, catalog)
    expect(map.get('a')).toBe(catalog[0])
    expect(map.get('b')).toBe(catalog[1])
  })

  it('skips non-panel devices and unmatched panels', () => {
    const inverterDevice: PlacedDevice = {
      id: 'inv-1',
      kind: 'inverter',
      refId: 1,
      x: 0,
      y: 0,
      width: 140,
      height: 100
    }
    const map = panelMap([panelDevice('a', 99), inverterDevice], [makePanel(1)])
    expect(map.has('a')).toBe(false)
    expect(map.has('inv-1')).toBe(false)
  })
})

describe('computeStringElectricals', () => {
  it('sums voltage and Voc, takes the lowest current', () => {
    const panels = new Map<string, Panel>([
      ['a', makePanel(1)],
      ['b', makePanel(2, { imp: 8.1 })]
    ])
    const e = computeStringElectricals(['a', 'b'], panels)
    expect(e.v).toBeCloseTo(74)
    expect(e.a).toBeCloseTo(5.4)
    expect(e.voc).toBeCloseTo(88)
    // Voc at -10C: factor 1 + (-0.003) * (-35) = 1.105
    expect(e.vocCold).toBeCloseTo(88 * 1.105)
    expect(e.w).toBeCloseTo(74 * 5.4)
  })

  it('returns zeros for an empty string', () => {
    expect(computeStringElectricals([], new Map())).toEqual({
      v: 0,
      a: 0,
      w: 0,
      voc: 0,
      vocCold: 0
    })
  })
})

describe('computeGroupElectricals', () => {
  it('takes the max voltage and sums current and power across parallel strings', () => {
    const panels = new Map<string, Panel>([['a', makePanel(1)], ['b', makePanel(2)]])
    const e = computeGroupElectricals(group([['a'], ['b']]), panels)
    expect(e.v).toBeCloseTo(37)
    expect(e.a).toBeCloseTo(10.8)
    expect(e.w).toBeCloseTo(399.6)
    expect(e.voc).toBeCloseTo(44)
    expect(e.vocCold).toBeCloseTo(44 * 1.105)
  })
})

describe('computeArrayElectricals', () => {
  it('combines groups: max voltage, summed current and power', () => {
    const panels = new Map<string, Panel>([
      ['a', makePanel(1)],
      ['b', makePanel(2)],
      ['c', makePanel(3, { vmp: 41, voc: 49, imp: 9.75 })]
    ])
    const e = computeArrayElectricals([group([['a'], ['b']]), group([['c']])], panels)
    expect(e.v).toBeCloseTo(41)
    expect(e.a).toBeCloseTo(5.4 + 5.4 + 9.75)
    expect(e.w).toBeCloseTo(399.6 + 41 * 9.75)
    expect(e.voc).toBeCloseTo(49)
  })

  it('returns zeros for no groups', () => {
    expect(computeArrayElectricals([], new Map())).toEqual({
      v: 0,
      a: 0,
      w: 0,
      voc: 0,
      vocCold: 0
    })
  })
})

describe('temperature derating', () => {
  it('offsets ambient by the cell temperature delta', () => {
    expect(cellTemp(25)).toBe(55)
  })

  it('applies the voltage temperature coefficient', () => {
    expect(deratingFactor(-0.003, 55)).toBeCloseTo(0.91)
  })
})

describe('estimateProduction', () => {
  it('estimates daily, monthly and annual energy with derating', () => {
    const catalog = [makePanel(1, { pmax: 400 })]
    const placed = [panelDevice('a', 1), panelDevice('b', 1)]
    const est = estimateProduction(placed, catalog, 5, 25)
    expect(est.cellTempC).toBe(55)
    expect(est.derating).toBeCloseTo(0.91)
    expect(est.deratedW).toBeCloseTo(728)
    expect(est.dailyKwh).toBeCloseTo(3.64)
    expect(est.monthlyKwh).toBeCloseTo(3.64 * 30.44)
    expect(est.annualKwh).toBeCloseTo(3.64 * 365)
  })

  it('ignores non-panel devices', () => {
    const catalog = [makePanel(1, { pmax: 400 })]
    const battery: PlacedDevice = {
      id: 'bat-1',
      kind: 'battery',
      refId: 1,
      x: 0,
      y: 0,
      width: 110,
      height: 80,
      batterySeries: 1,
      batteryParallel: 1
    }
    const est = estimateProduction([panelDevice('a', 1), battery], catalog, 5, 25)
    expect(est.deratedW).toBeCloseTo(364)
  })

  it('returns zeros with no panels', () => {
    const est = estimateProduction([], [makePanel(1)], 5, 25)
    expect(est.derating).toBe(0)
    expect(est.dailyKwh).toBe(0)
  })
})

describe('calculateWireGauge', () => {
  it('picks the thinnest gauge within the voltage drop budget', () => {
    const r = calculateWireGauge(5, 50, 48)
    expect(r.gauge).toBe('14 AWG')
    expect(r.dropPct).toBeCloseTo(2.625)
  })

  it('steps down to larger wire as current and distance grow', () => {
    expect(calculateWireGauge(20, 100, 48).gauge).toBe('2/0 AWG')
  })

  it('returns null when no gauge meets the budget', () => {
    const r = calculateWireGauge(1000, 1000, 12)
    expect(r.gauge).toBeNull()
    expect(r.dropPct).toBeGreaterThan(3)
  })
})

describe('validatePlacedInverter', () => {
  const singlePanelMap = () => new Map<string, Panel>([['a', makePanel(1)]])

  it('passes a well-matched string', () => {
    const v = validatePlacedInverter(inverter(), new Map([[0, group([['a']])]]), singlePanelMap())
    expect(v.status).toBe('ok')
    expect(v.checks.find((c) => c.label === 'MPPT 1')?.status).toBe('ok')
    expect(v.checks.find((c) => c.label === 'MPPT 1')?.issues).toBeUndefined()
    expect(v.checks.find((c) => c.label === 'PV inputs')?.detail).toBe('1 / 2 in use')
  })

  it('validates each input against its own group', () => {
    const panels = new Map<string, Panel>([
      ['a', makePanel(1)],
      // 23A > 0.9 * 25A trips the current warn band
      ['b', makePanel(2, { vmp: 10, voc: 12, imp: 23 })]
    ])
    const v = validatePlacedInverter(
      inverter({ mppt_min_v: 5 }),
      new Map<number, GroupInfo>([
        [0, group([['a']])],
        [1, group([['b']])]
      ]),
      panels
    )
    expect(v.checks.find((c) => c.label === 'MPPT 1')?.status).toBe('ok')
    expect(v.checks.find((c) => c.label === 'MPPT 2')?.status).toBe('warn')
    expect(v.checks.find((c) => c.label === 'MPPT 2')?.issues).toEqual([
      'Array current 23.0A is within 10% of the 25A max'
    ])
    expect(v.status).toBe('warn')
  })

  it('fails when cold Voc exceeds the MPPT max', () => {
    const panels = new Map<string, Panel>([
      ['a', makePanel(1)],
      ['b', makePanel(2)],
      ['c', makePanel(3)]
    ])
    const v = validatePlacedInverter(
      inverter(),
      new Map([[0, group([['a', 'b', 'c']])]]),
      panels
    )
    expect(v.status).toBe('fail')
    expect(v.checks.find((c) => c.label === 'MPPT 1')?.status).toBe('fail')
    expect(v.checks.find((c) => c.label === 'MPPT 1')?.issues).toEqual([
      'Cold Voc 145.9V exceeds the 100V max'
    ])
  })

  it('warns when power is within 10% of the rating', () => {
    const panels = new Map<string, Panel>([['a', makePanel(1, { vmp: 200, voc: 80, imp: 7 })]])
    const v = validatePlacedInverter(inverter(), new Map([[0, group([['a']])]]), panels)
    expect(v.status).toBe('warn')
    expect(v.checks.find((c) => c.label === 'Power')?.status).toBe('warn')
    expect(v.checks.find((c) => c.label === 'Power')?.issues).toEqual([
      'Total array power 1400.0W is within 10% of the 1500W max'
    ])
  })

  it('validates asymmetric per-input MPPT ratings by name', () => {
    const apexLike = inverter({
      mppt_min_v: 12,
      mppt_max_v: 280,
      max_input_a: 16,
      mppt_inputs: [
        { name: 'MC4', min_v: 60, max_v: 280, max_a: 16, max_w: 2000 },
        { name: 'XT60', min_v: 12, max_v: 60, max_a: 25, max_w: 1000 }
      ]
    })
    const panels = new Map<string, Panel>([['a', makePanel(1, { vmp: 30, voc: 35, imp: 20 })]])
    const v = validatePlacedInverter(
      apexLike,
      new Map<number, GroupInfo>([
        [0, group([['a']])],
        [1, group([['a']])]
      ]),
      panels
    )
    const mc4 = v.checks.find((c) => c.label === 'MPPT 1 (MC4)')!
    expect(mc4.status).toBe('fail')
    expect(mc4.issues).toEqual([
      'Vmp 30.0V is below the 60V min',
      'Array current 20.0A exceeds the 16A max'
    ])
    const xt60 = v.checks.find((c) => c.label === 'MPPT 2 (XT60)')!
    expect(xt60.status).toBe('ok')
    expect(xt60.issues).toBeUndefined()
  })

  it('checks per-input watt caps independently of the array total', () => {
    const inv = inverter({
      max_power_w: 5000,
      mppt_inputs: [{ name: 'HV', min_v: 20, max_v: 500, max_a: 25, max_w: 500 }, null]
    })
    const panels = new Map<string, Panel>([['a', makePanel(1, { vmp: 100, voc: 120, imp: 7 })]])
    const v = validatePlacedInverter(inv, new Map([[0, group([['a']])]]), panels)
    const hv = v.checks.find((c) => c.label === 'MPPT 1 (HV)')!
    expect(hv.status).toBe('fail')
    expect(hv.issues).toEqual(['String power 700.0W exceeds the 500W max'])
    expect(v.checks.find((c) => c.label === 'MPPT 2')).toBeUndefined()
  })

  it('passes with no groups', () => {
    const v = validatePlacedInverter(inverter(), new Map(), new Map())
    expect(v.status).toBe('ok')
    expect(v.checks.find((c) => c.label === 'PV inputs')?.detail).toBe('0 / 2 in use')
  })

  it('checks battery bank voltage against the inverter rating', () => {
    const v = validatePlacedInverter(
      inverter({ battery_voltage: 48 }),
      new Map(),
      new Map(),
      [51.2]
    )
    const bank = v.checks.find((c) => c.label === 'Battery bank')
    expect(bank?.status).toBe('warn')
    expect(bank?.detail).toContain('51.2V bank vs 48V inverter')
  })

  it('fails when the battery bank deviates more than 10%', () => {
    const v = validatePlacedInverter(
      inverter({ battery_voltage: 48 }),
      new Map(),
      new Map(),
      [38.4]
    )
    expect(v.checks.find((c) => c.label === 'Battery bank')?.status).toBe('fail')
    expect(v.checks.find((c) => c.label === 'Battery bank')?.issues).toEqual([
      'Battery bank 38.4V deviates 20% from the 48V rating — ±10% allowed'
    ])
    expect(v.status).toBe('fail')
  })

  it('skips the battery check for storage-free inverters', () => {
    const v = validatePlacedInverter(inverter(), new Map(), new Map(), [51.2])
    expect(v.checks.find((c) => c.label === 'Battery bank')).toBeUndefined()
    expect(v.status).toBe('ok')
  })

  it('skips all PV checks for battery-only inverters (0 PV inputs)', () => {
    const v = validatePlacedInverter(inverter({ max_pv_inputs: 0, battery_voltage: 24 }), new Map(), new Map(), [24])
    expect(v.checks.find((c) => c.label === 'PV inputs')).toBeUndefined()
    expect(v.checks.find((c) => c.label === 'Power')).toBeUndefined()
    expect(v.checks.find((c) => c.label.startsWith('MPPT'))).toBeUndefined()
    expect(v.checks.find((c) => c.label === 'Battery bank')?.status).toBe('ok')
    expect(v.status).toBe('ok')
  })
})

describe('bankVoltageCheck', () => {
  it('returns null when no bank is wired', () => {
    expect(bankVoltageCheck(48, [])).toBeNull()
  })

  it('returns null for auto-detect targets (0 V)', () => {
    expect(bankVoltageCheck(0, [48])).toBeNull()
  })

  it('is ok within 5%', () => {
    expect(bankVoltageCheck(48, [48])?.status).toBe('ok')
  })

  it('uses the largest bank when several are wired', () => {
    expect(bankVoltageCheck(48, [24, 48])?.status).toBe('ok')
  })
})

describe('validatePlacedController', () => {
  it('passes a well-matched string', () => {
    const panels = new Map<string, Panel>([
      ['a', makePanel(1)],
      ['b', makePanel(2)]
    ])
    const v = validatePlacedController(controller(), group([['a', 'b']], { deviceId: 'cc1', input: 0 }), panels)
    expect(v.status).toBe('ok')
    expect(v.checks.find((c) => c.label === 'PV input')?.status).toBe('ok')
  })

  it('warns when no string is connected', () => {
    const v = validatePlacedController(controller(), null, new Map())
    expect(v.status).toBe('warn')
    expect(v.checks.find((c) => c.label === 'PV input')?.detail).toBe('no string connected')
  })

  it('fails when cold Voc exceeds the max PV voltage', () => {
    // three 44V panels: cold Voc ≈ 145.9 > 100
    const panels = new Map<string, Panel>([
      ['a', makePanel(1)],
      ['b', makePanel(2)],
      ['c', makePanel(3)]
    ])
    const v = validatePlacedController(
      controller({ max_pv_v: 100 }),
      group([['a', 'b', 'c']], { deviceId: 'cc1', input: 0 }),
      panels
    )
    expect(v.status).toBe('fail')
    expect(v.checks.find((c) => c.label === 'Voc (cold -10°C)')?.status).toBe('fail')
  })

  it('fails when array current exceeds the rated charge current', () => {
    // three 5.4A strings in parallel: 16.2A > 10A
    const panels = new Map<string, Panel>([
      ['a', makePanel(1)],
      ['b', makePanel(2)],
      ['c', makePanel(3)]
    ])
    const v = validatePlacedController(
      controller({ max_charge_a: 10 }),
      group([['a'], ['b'], ['c']], { deviceId: 'cc1', input: 0 }),
      panels
    )
    expect(v.status).toBe('fail')
    expect(v.checks.find((c) => c.label === 'Charge current')?.status).toBe('fail')
    expect(v.checks.find((c) => c.label === 'Charge current')?.issues).toEqual([
      'Array current 16.2A exceeds the 10A max'
    ])
  })

  it('checks battery bank voltage against a fixed-voltage controller', () => {
    const v = validatePlacedController(controller({ battery_v: 24 }), null, new Map(), [48])
    expect(v.checks.find((c) => c.label === 'Battery bank')?.status).toBe('fail')
    expect(v.checks.find((c) => c.label === 'Battery bank')?.issues).toEqual([
      'Battery bank 48.0V deviates 100% from the 24V rating — ±10% allowed'
    ])
    expect(v.status).toBe('fail')
  })

  it('skips the battery check for auto-detect controllers', () => {
    const v = validatePlacedController(controller(), null, new Map(), [48])
    expect(v.checks.find((c) => c.label === 'Battery bank')).toBeUndefined()
    expect(v.status).toBe('warn') // PV input not connected
  })
})

const converter = (over: Partial<DcConverter> = {}): DcConverter => ({
  id: 1,
  manufacturer: 'M',
  model: 'Buck-60',
  min_input_v: 20,
  max_input_v: 250,
  max_input_a: 20,
  output_min_v: 55,
  output_max_v: 60,
  max_output_a: 50,
  max_power_w: 3000,
  efficiency: 0.95,
  price: 150,
  ...over
})

describe('transformThroughConverters', () => {
  const raw = { v: 200, a: 10, w: 2000, voc: 240, vocCold: 260 }

  it('collapses the array to the regulated output window with losses', () => {
    const e = transformThroughConverters(raw, [converter()])
    expect(e.v).toBe(60)
    expect(e.vocCold).toBe(60)
    expect(e.w).toBeCloseTo(1900)
    expect(e.a).toBeCloseTo(1900 / 60)
  })

  it('applies efficiency once for parallel same-model boxes, chained across models', () => {
    const parallel = transformThroughConverters(raw, [converter(), converter()])
    expect(parallel.w).toBeCloseTo(1900)
    const stacked = transformThroughConverters(raw, [converter(), converter({ id: 2, efficiency: 0.9 })])
    expect(stacked.w).toBeCloseTo(2000 * 0.95 * 0.9)
    // closest to the destination regulates the output
    expect(transformThroughConverters(raw, [converter({ id: 3, output_max_v: 48 })]).v).toBe(48)
  })

  it('is identity with no converters', () => {
    expect(transformThroughConverters(raw, [])).toBe(raw)
  })
})

describe('validatePlacedDcConverter', () => {
  const panels4S = () =>
    new Map<string, Panel>([
      ['a', makePanel(1)],
      ['b', makePanel(1)],
      ['c', makePanel(1)],
      ['d', makePanel(1)]
    ])

  it('warns when no string feeds the input', () => {
    const v = validatePlacedDcConverter(converter(), null, new Map())
    expect(v.status).toBe('warn')
    expect(v.checks.find((c) => c.label === 'Array input')?.detail).toBe('no string connected')
  })

  it('passes a compliant 4S array and reports the output window', () => {
    const v = validatePlacedDcConverter(converter(), group([['a', 'b', 'c', 'd']]), panels4S())
    expect(v.status).toBe('ok')
    // Voc 4×44×1.105 = 194.5V, 799.2W in → 759.2/60 = 12.7A out
    expect(v.checks.find((c) => c.label === 'Voc (cold -10°C)')?.detail).toContain('194.5V')
    expect(v.checks.find((c) => c.label === 'Output current')?.detail).toContain('12.7A')
    expect(v.checks.find((c) => c.label === 'Output')?.detail).toBe('55–60V · 50A · η 95%')
  })

  it('fails a 7S array whose cold Voc blows the input window', () => {
    const panels7S = new Map<string, Panel>()
    for (let i = 0; i < 7; i++) panels7S.set(`p${i}`, makePanel(1))
    const v = validatePlacedDcConverter(
      converter(),
      group([['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6']]),
      panels7S
    )
    const voc = v.checks.find((c) => c.label === 'Voc (cold -10°C)')!
    expect(voc.status).toBe('fail')
    expect(voc.issues).toEqual(['Cold Voc 340.3V exceeds the 250V max'])
    expect(v.status).toBe('fail')
  })
})

describe('validatePlacedInverter through converters', () => {
  const lowVInverter = inverter({
    mppt_min_v: 12,
    mppt_max_v: 80,
    max_input_a: 30,
    max_power_w: 1500,
    max_pv_inputs: 1
  })
  const panels = new Map<string, Panel>([
    ['a', makePanel(1)],
    ['b', makePanel(1)],
    ['c', makePanel(1)],
    ['d', makePanel(1)]
  ])

  it('checks the transformed electricals and names the converter', () => {
    const v = validatePlacedInverter(
      lowVInverter,
      new Map([[0, group([['a', 'b', 'c', 'd']])]]),
      panels,
      [],
      new Map([[0, [converter()]]])
    )
    const mppt = v.checks.find((c) => c.label === 'MPPT 1')!
    expect(mppt.status).toBe('ok')
    // 799.2W × 0.95 / 60V = 12.7A — not the raw 5.4A at 148V
    expect(mppt.detail).toContain('Voc 60.0V')
    expect(mppt.detail).toContain('12.7A')
    expect(mppt.detail).toContain('(via Buck-60)')
  })

  it('flags a converter output above the input ceiling', () => {
    const v = validatePlacedInverter(
      inverter({ mppt_min_v: 12, mppt_max_v: 55, max_input_a: 30, max_power_w: 1500, max_pv_inputs: 1 }),
      new Map([[0, group([['a', 'b', 'c', 'd']])]]),
      panels,
      [],
      new Map([[0, [converter()]]])
    )
    const mppt = v.checks.find((c) => c.label === 'MPPT 1')!
    expect(mppt.status).toBe('fail')
    expect(mppt.issues).toContain('Converter output Voc 60.0V exceeds the 55V max')
  })
})

describe('buildInverterInputs', () => {
  const inverterPlaced: PlacedDevice = { id: 'inv1', kind: 'inverter', refId: 1, x: 0, y: 0, width: 140, height: 100 }
  const converterPlaced: PlacedDevice = { id: 'd1', kind: 'dc-converter', refId: 7, x: 0, y: 0, width: 110, height: 70 }

  it('routes a converter-fed MPPT to the upstream group and its catalog row', () => {
    const devices = [
      inverterPlaced,
      converterPlaced,
      panelDevice('p1', 1),
      panelDevice('p2', 1)
    ]
    const connections = [
      { id: 'c1', fromDeviceId: 'p1', fromTerminal: '-', toDeviceId: 'p2', toTerminal: '+' },
      { id: 'c2', fromDeviceId: 'p1', fromTerminal: '+', toDeviceId: 'd1', toTerminal: 'in+' },
      { id: 'c3', fromDeviceId: 'p2', fromTerminal: '-', toDeviceId: 'd1', toTerminal: 'in-' },
      { id: 'c4', fromDeviceId: 'd1', fromTerminal: 'out+', toDeviceId: 'inv1', toTerminal: 'pv0+' },
      { id: 'c5', fromDeviceId: 'd1', fromTerminal: 'out-', toDeviceId: 'inv1', toTerminal: 'pv0-' }
    ]
    const groups = findStrings(devices, connections)
    expect(groups).toHaveLength(1)
    expect(groups[0].destination).toEqual({ deviceId: 'd1', input: 0 })

    const { groupsByInput, convertersByInput } = buildInverterInputs(
      inverterPlaced,
      inverter(),
      groups,
      devices,
      connections,
      [converter({ id: 7 })]
    )
    expect(groupsByInput.get(0)?.panelIds.sort()).toEqual(['p1', 'p2'])
    expect(convertersByInput.get(0)).toEqual([converter({ id: 7 })])
  })
})
