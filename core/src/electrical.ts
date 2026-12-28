import { ChargeController, Connection, DcConverter, Inverter, Panel, PlacedDevice } from './types'
import { GroupInfo, convertersFeedingTerminal } from './topology'

export const STC_TEMP_C = 25
export const COLD_TEMP_C = -10

export interface Electricals {
  v: number
  a: number
  w: number
  voc: number
  vocCold: number
}

export function panelMap(devices: PlacedDevice[], catalog: Panel[]): Map<string, Panel> {
  const byId = new Map(catalog.map((p) => [p.id, p]))
  const map = new Map<string, Panel>()
  for (const placed of devices) {
    if (placed.kind !== 'panel' || placed.refId === null) continue
    const p = byId.get(placed.refId)
    if (p) map.set(placed.id, p)
  }
  return map
}

export function computeStringElectricals(
  placedIds: string[],
  panels: Map<string, Panel>
): Electricals {
  let v = 0
  let a = Infinity
  let voc = 0
  let vocCold = 0
  const coldFactor = (p: Panel) => 1 + p.temp_coeff_v * (COLD_TEMP_C - STC_TEMP_C)
  for (const id of placedIds) {
    const p = panels.get(id)
    if (!p) continue
    v += p.vmp
    a = Math.min(a, p.imp)
    voc += p.voc
    vocCold += p.voc * coldFactor(p)
  }
  if (!Number.isFinite(a)) a = 0
  return { v, a, w: v * a, voc, vocCold }
}

export function computeGroupElectricals(
  group: GroupInfo,
  panels: Map<string, Panel>
): Electricals {
  const strings = group.seriesStrings.map((run) => computeStringElectricals(run, panels))
  const max = (pick: (s: Electricals) => number) =>
    strings.length ? Math.max(...strings.map(pick)) : 0
  const v = max((s) => s.v)
  const voc = max((s) => s.voc)
  const vocCold = max((s) => s.vocCold)
  const a = strings.reduce((sum, s) => sum + s.a, 0)
  const w = strings.reduce((sum, s) => sum + s.w, 0)
  return { v, a, w, voc, vocCold }
}

export function computeArrayElectricals(
  groups: GroupInfo[],
  panels: Map<string, Panel>
): Electricals {
  if (groups.length === 0) return { v: 0, a: 0, w: 0, voc: 0, vocCold: 0 }
  const electricals = groups.map((g) => computeGroupElectricals(g, panels))
  const max = (pick: (s: Electricals) => number) => Math.max(...electricals.map(pick))
  const v = max((s) => s.v)
  const voc = max((s) => s.voc)
  const vocCold = max((s) => s.vocCold)
  const a = electricals.reduce((sum, s) => sum + s.a, 0)
  const w = electricals.reduce((sum, s) => sum + s.w, 0)
  return { v, a, w, voc, vocCold }
}

export type CheckStatus = 'ok' | 'warn' | 'fail'

export interface MpptCheck {
  label: string
  status: CheckStatus
  detail: string
  // Human-readable reason(s) why this check is warn/fail (which limit was
  // hit, measured vs rated). Rendered as a hover popup in SystemStatus.
  issues?: string[]
}

export interface InverterValidation {
  status: CheckStatus
  checks: MpptCheck[]
}

// Battery bank nominal voltage vs an expected DC system voltage (inverter
// battery_voltage or controller battery_v). A target of 0 means no storage /
// auto-detect, so no check applies.
export function bankVoltageCheck(targetV: number, bankVoltages: number[]): MpptCheck | null {
  if (targetV <= 0 || bankVoltages.length === 0) return null
  const target = targetV
  const v = Math.max(...bankVoltages)
  const deviation = Math.abs(v - target) / target
  const status: CheckStatus = deviation > 0.1 ? 'fail' : deviation > 0.05 ? 'warn' : 'ok'
  const pct = (deviation * 100).toFixed(0)
  const issues =
    status === 'fail'
      ? [`Battery bank ${v.toFixed(1)}V deviates ${pct}% from the ${target}V rating — ±10% allowed`]
      : status === 'warn'
        ? [`Battery bank ${v.toFixed(1)}V is ${pct}% off the ${target}V rating — nearing the ±10% limit`]
        : undefined
  return {
    label: 'Battery bank',
    status,
    detail: `${v.toFixed(1)}V bank vs ${target}V inverter (±10%)`,
    ...(issues ? { issues } : {})
  }
}

const WARN_MARGIN = 0.9

function upperLimitCheck(
  label: string,
  value: number,
  limit: number,
  unit: string,
  valueName = label
): MpptCheck {
  const status: CheckStatus = value > limit ? 'fail' : value > WARN_MARGIN * limit ? 'warn' : 'ok'
  const issues =
    status === 'fail'
      ? [`${valueName} ${value.toFixed(1)}${unit} exceeds the ${limit}${unit} max`]
      : status === 'warn'
        ? [`${valueName} ${value.toFixed(1)}${unit} is within 10% of the ${limit}${unit} max`]
        : undefined
  return { label, status, detail: `${value.toFixed(1)}${unit} / max ${limit}${unit}`, ...(issues ? { issues } : {}) }
}

function lowerLimitCheck(
  label: string,
  value: number,
  limit: number,
  unit: string,
  valueName = label
): MpptCheck {
  const status: CheckStatus = value < limit ? 'fail' : value < limit / WARN_MARGIN ? 'warn' : 'ok'
  const issues =
    status === 'fail'
      ? [`${valueName} ${value.toFixed(1)}${unit} is below the ${limit}${unit} min`]
      : status === 'warn'
        ? [`${valueName} ${value.toFixed(1)}${unit} is within 10% of the ${limit}${unit} min`]
        : undefined
  return { label, status, detail: `${value.toFixed(1)}${unit} / min ${limit}${unit}`, ...(issues ? { issues } : {}) }
}

// Copper DC resistance at 20°C, ohms per 1000 ft, thinnest to thickest.
export const WIRE_GAUGES: { label: string; ohmPer1000ft: number }[] = [
  { label: '14 AWG', ohmPer1000ft: 2.52 },
  { label: '12 AWG', ohmPer1000ft: 1.98 },
  { label: '10 AWG', ohmPer1000ft: 1.538 },
  { label: '8 AWG', ohmPer1000ft: 1.212 },
  { label: '6 AWG', ohmPer1000ft: 0.961 },
  { label: '4 AWG', ohmPer1000ft: 0.765 },
  { label: '2 AWG', ohmPer1000ft: 0.606 },
  { label: '1 AWG', ohmPer1000ft: 0.483 },
  { label: '0 AWG', ohmPer1000ft: 0.386 },
  { label: '2/0 AWG', ohmPer1000ft: 0.307 },
  { label: '3/0 AWG', ohmPer1000ft: 0.243 },
  { label: '4/0 AWG', ohmPer1000ft: 0.193 },
  { label: '250 kcmil', ohmPer1000ft: 0.155 },
  { label: '350 kcmil', ohmPer1000ft: 0.11 },
  { label: '500 kcmil', ohmPer1000ft: 0.078 }
]

export interface WireGaugeResult {
  gauge: string | null
  dropV: number
  dropPct: number
}

export function calculateWireGauge(
  currentA: number,
  oneWayFt: number,
  voltageV: number,
  maxDropPct = 3
): WireGaugeResult {
  let last: WireGaugeResult = { gauge: null, dropV: 0, dropPct: 0 }
  for (const g of WIRE_GAUGES) {
    const dropV = 2 * oneWayFt * (g.ohmPer1000ft / 1000) * currentA
    const dropPct = voltageV > 0 ? (dropV / voltageV) * 100 : Infinity
    last = { gauge: g.label, dropV, dropPct }
    if (dropPct <= maxDropPct) return last
  }
  return { gauge: null, dropV: last.dropV, dropPct: last.dropPct }
}

export const CELL_TEMP_DELTA_C = 30

export function cellTemp(ambientC: number): number {
  return ambientC + CELL_TEMP_DELTA_C
}

export function deratingFactor(tempCoeffV: number, cellTempC: number): number {
  return 1 + tempCoeffV * (cellTempC - STC_TEMP_C)
}

export interface ProductionEstimate {
  cellTempC: number
  derating: number
  deratedW: number
  dailyKwh: number
  monthlyKwh: number
  annualKwh: number
}

export function estimateProduction(
  devices: PlacedDevice[],
  catalog: Panel[],
  peakSunHours: number,
  ambientC: number
): ProductionEstimate {
  const tCell = cellTemp(ambientC)
  const byId = new Map(catalog.map((p) => [p.id, p]))
  let pmax = 0
  let weighted = 0
  for (const placed of devices) {
    if (placed.kind !== 'panel' || placed.refId === null) continue
    const p = byId.get(placed.refId)
    if (!p) continue
    pmax += p.pmax
    weighted += p.pmax * deratingFactor(p.temp_coeff_v, tCell)
  }
  const derating = pmax > 0 ? weighted / pmax : 0
  const deratedW = pmax * derating
  const dailyKwh = (deratedW * peakSunHours) / 1000
  return {
    cellTempC: tCell,
    derating,
    deratedW,
    dailyKwh,
    monthlyKwh: dailyKwh * 30.44,
    annualKwh: dailyKwh * 365
  }
}

// Resolve the MPPT window/current/watt limits for one input: a per-input
// entry in inverter.mppt_inputs overrides the global mppt_* fields for that
// input only. The label names the physical input when the row has one
// ("MPPT 1 (MC4)"), so UI and MCP reasons point at the real connector.
export interface ResolvedMpptSpec {
  label: string
  minV: number
  maxV: number
  maxA: number
  maxW: number | null
}

export function resolveMpptSpec(inverter: Inverter, index: number): ResolvedMpptSpec {
  const o = inverter.mppt_inputs?.[index]
  return {
    label: `MPPT ${index + 1}${o?.name ? ` (${o.name})` : ''}`,
    minV: o?.min_v ?? inverter.mppt_min_v,
    maxV: o?.max_v ?? inverter.mppt_max_v,
    maxA: o?.max_a ?? inverter.max_input_a,
    maxW: o?.max_w ?? null
  }
}

// Present a group's electricals as what the downstream device actually sees
// through a chain of DC-DC converters: the converter MPPTs the array on its
// input side and regulates its output inside the closest converter's window,
// so Voc/Vmp collapse to output_max_v and current becomes W_out / V_out.
// Efficiency: deduped by catalog row — two parallel boxes of the same model
// (one per string) apply once, chained different models multiply.
export function transformThroughConverters(e: Electricals, converters: DcConverter[]): Electricals {
  if (converters.length === 0) return e
  const unique = [...new Map(converters.map((c) => [c.id, c])).values()]
  const eff = unique.reduce(
    (m, c) => m * (c.efficiency > 0 && c.efficiency <= 1 ? c.efficiency : 1),
    1
  )
  const out = converters[0] // closest to the destination regulates the DC bus
  const v = out.output_max_v
  const w = e.w * eff
  return { v, voc: v, vocCold: v, w, a: v > 0 ? w / v : 0 }
}

// Resolve one placed inverter's per-input feeding: the direct groups plus,
// for inputs reached through converter(s), the upstream group and the
// catalog rows of every converter in the path. Shared by the client status
// panel and the MCP design summary so both validate identically.
export function buildInverterInputs(
  placed: PlacedDevice,
  inverter: Inverter,
  groups: GroupInfo[],
  devices: PlacedDevice[],
  connections: Connection[],
  converterCatalog: DcConverter[]
): { groupsByInput: Map<number, GroupInfo>; convertersByInput: Map<number, DcConverter[]> } {
  const groupsByInput = new Map<number, GroupInfo>()
  const convertersByInput = new Map<number, DcConverter[]>()
  for (const g of groups) {
    if (g.destination?.deviceId === placed.id) groupsByInput.set(g.destination.input, g)
  }
  for (let i = 0; i < inverter.max_pv_inputs; i++) {
    const chain = convertersFeedingTerminal({ deviceId: placed.id, terminal: `pv${i}+` }, devices, connections)
    if (chain.length === 0) continue
    const rows = chain
      .map((c) => converterCatalog.find((x) => x.id === c.refId))
      .filter((x): x is DcConverter => Boolean(x))
    if (rows.length === 0) continue
    convertersByInput.set(i, rows)
    if (!groupsByInput.has(i)) {
      // the string group terminating at the farthest (upstream) converter
      const far = chain[chain.length - 1]
      const g = groups.find((gg) => gg.destination?.deviceId === far.id)
      if (g) groupsByInput.set(i, g)
    }
  }
  return { groupsByInput, convertersByInput }
}

export function validatePlacedInverter(
  inverter: Inverter,
  groupsByInput: Map<number, GroupInfo>,
  panels: Map<string, Panel>,
  batteryBankVoltages: number[] = [],
  convertersByInput: Map<number, DcConverter[]> = new Map()
): InverterValidation {
  const n = inverter.max_pv_inputs
  const checks: MpptCheck[] = []
  let totalW = 0

  for (let i = 0; i < n; i++) {
    const group = groupsByInput.get(i)
    if (!group) continue
    const raw = computeGroupElectricals(group, panels)
    const converters = convertersByInput.get(i) ?? []
    const e = transformThroughConverters(raw, converters)
    totalW += e.w
    const spec = resolveMpptSpec(inverter, i)
    const via = converters.length
      ? ` (via ${converters.map((c) => c.model).join(' + ')})`
      : ''
    const voc = converters.length
      ? upperLimitCheck('Voc', e.vocCold, spec.maxV, 'V', 'Converter output Voc')
      : upperLimitCheck(`Voc (cold ${COLD_TEMP_C}°C)`, e.vocCold, spec.maxV, 'V', 'Cold Voc')
    const vmp = lowerLimitCheck('Vmp', e.v, spec.minV, 'V')
    const amp = upperLimitCheck(
      'Current',
      e.a,
      spec.maxA,
      'A',
      converters.length ? 'Converter output current' : 'Array current'
    )
    const sub = [voc, vmp, amp]
    if (spec.maxW !== null) sub.push(upperLimitCheck('Power', e.w, spec.maxW, 'W', 'String power'))
    const statuses = sub.map((c) => c.status)
    const inputStatus: CheckStatus = statuses.includes('fail')
      ? 'fail'
      : statuses.includes('warn')
        ? 'warn'
        : 'ok'
    const issues = sub.flatMap((c) => c.issues ?? [])
    checks.push({
      label: spec.label,
      status: inputStatus,
      detail: `Voc ${e.vocCold.toFixed(1)}V · Vmp ${e.v.toFixed(1)}V · ${e.a.toFixed(1)}A${via}`,
      ...(issues.length ? { issues } : {})
    })
  }

  // Battery-only inverters (no built-in charge controller): max_power_w is
  // the AC output rating, not a PV limit, so the PV-side checks are skipped.
  if (n > 0) {
    checks.push(upperLimitCheck('Power', totalW, inverter.max_power_w, 'W', 'Total array power'))
    checks.push({
      label: 'PV inputs',
      status: 'ok',
      detail: `${groupsByInput.size} / ${n} in use`
    })
  }
  const bankCheck = bankVoltageCheck(inverter.battery_voltage, batteryBankVoltages)
  if (bankCheck) checks.push(bankCheck)

  const status: CheckStatus = checks.some((c) => c.status === 'fail')
    ? 'fail'
    : checks.some((c) => c.status === 'warn')
      ? 'warn'
      : 'ok'

  return { status, checks }
}

// Charge-controller validation: one PV input pair, one battery output pair.
// Cold Voc must stay under max_pv_v, and the PV array current should fit the
// rated charge current. Controllers with battery_v = 0 auto-detect the bank.
export function validatePlacedController(
  controller: ChargeController,
  group: GroupInfo | null,
  panels: Map<string, Panel>,
  batteryBankVoltages: number[] = []
): InverterValidation {
  const checks: MpptCheck[] = []

  if (!group) {
    checks.push({ label: 'PV input', status: 'warn', detail: 'no string connected' })
  } else {
    const e = computeGroupElectricals(group, panels)
    checks.push({
      label: 'PV input',
      status: 'ok',
      detail: `Voc ${e.vocCold.toFixed(1)}V · Vmp ${e.v.toFixed(1)}V · ${e.a.toFixed(1)}A`
    })
    checks.push(upperLimitCheck(`Voc (cold ${COLD_TEMP_C}°C)`, e.vocCold, controller.max_pv_v, 'V', 'Cold Voc'))
    checks.push(upperLimitCheck('Charge current', e.a, controller.max_charge_a, 'A', 'Array current'))
  }

  if (controller.battery_v > 0) {
    const bankCheck = bankVoltageCheck(controller.battery_v, batteryBankVoltages)
    if (bankCheck) checks.push(bankCheck)
  }

  const status: CheckStatus = checks.some((c) => c.status === 'fail')
    ? 'fail'
    : checks.some((c) => c.status === 'warn')
      ? 'warn'
      : 'ok'

  return { status, checks }
}

// DC-DC converter validation: the upstream array must live inside the
// converter's input window and power rating; its regulated output current
// (W_out ÷ output_max_v at the given efficiency) must fit max_output_a.
export function validatePlacedDcConverter(
  converter: DcConverter,
  group: GroupInfo | null,
  panels: Map<string, Panel>
): InverterValidation {
  const checks: MpptCheck[] = []

  if (!group) {
    checks.push({ label: 'Array input', status: 'warn', detail: 'no string connected' })
  } else {
    const e = computeGroupElectricals(group, panels)
    checks.push({
      label: 'Array input',
      status: 'ok',
      detail: `Voc ${e.vocCold.toFixed(1)}V · Vmp ${e.v.toFixed(1)}V · ${e.a.toFixed(1)}A`
    })
    checks.push(upperLimitCheck(`Voc (cold ${COLD_TEMP_C}°C)`, e.vocCold, converter.max_input_v, 'V', 'Cold Voc'))
    checks.push(lowerLimitCheck('Vmp', e.v, converter.min_input_v, 'V'))
    checks.push(upperLimitCheck('Input current', e.a, converter.max_input_a, 'A', 'Array current'))
    checks.push(upperLimitCheck('Input power', e.w, converter.max_power_w, 'W', 'Input power'))
    const eff = converter.efficiency > 0 && converter.efficiency <= 1 ? converter.efficiency : 1
    const outA = converter.output_max_v > 0 ? (e.w * eff) / converter.output_max_v : 0
    checks.push(upperLimitCheck('Output current', outA, converter.max_output_a, 'A', 'Converter output current'))
  }

  checks.push({
    label: 'Output',
    status: 'ok',
    detail: `${converter.output_min_v}–${converter.output_max_v}V · ${converter.max_output_a}A · η ${Math.round(converter.efficiency * 100)}%`
  })

  const status: CheckStatus = checks.some((c) => c.status === 'fail')
    ? 'fail'
    : checks.some((c) => c.status === 'warn')
      ? 'warn'
      : 'ok'

  return { status, checks }
}
