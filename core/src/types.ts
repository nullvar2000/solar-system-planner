export interface Panel {
  id: number
  manufacturer: string
  model: string
  vmp: number
  imp: number
  voc: number
  isc: number
  pmax: number
  temp_coeff_v: number
  temp_coeff_i: number
  width: number
  height: number
  price: number
}

// Optional per-MPPT-input rating override, index-aligned with the inputs
// (a null/absent entry inherits the global mppt_min_v/mppt_max_v/max_input_a).
// Needed for units with asymmetric PV inputs — e.g. Bluetti Apex 200:
// MC4 60–280 V/16 A/2,000 W plus XT60 12–60 V/25 A/1,000 W.
export interface MpptInputRating {
  name?: string
  min_v: number
  max_v: number
  max_a: number
  max_w?: number
}

export interface Inverter {
  id: number
  manufacturer: string
  model: string
  mppt_min_v: number
  mppt_max_v: number
  max_input_a: number
  max_power_w: number
  max_pv_inputs: number
  battery_voltage: number
  price: number
  mppt_inputs?: (MpptInputRating | null)[] | null
}

export interface ChargeController {
  id: number
  manufacturer: string
  model: string
  type: 'mppt' | 'pwm'
  max_pv_v: number
  max_charge_a: number
  battery_v: number
  price: number
}

export interface Battery {
  id: number
  manufacturer: string
  model: string
  chemistry: string
  nominal_v: number
  capacity_ah: number
  price: number
}

export type DeviceKind =
  | 'panel'
  | 'inverter'
  | 'charge-controller'
  | 'battery'
  | 'busbar'
  | 'combiner'
  | 'breaker'

export interface PlacedDevice {
  id: string
  kind: DeviceKind
  refId: number | null
  x: number
  y: number
  width: number
  height: number
  batterySeries?: number
  batteryParallel?: number
  combinerInputs?: number
}

export interface Connection {
  id: string
  fromDeviceId: string
  fromTerminal: string
  toDeviceId: string
  toTerminal: string
  lengthFt?: number | null
}

export interface Load {
  id: string
  name: string
  dailyKwh: number
}

export interface ProjectConfig {
  version: 2
  devices: PlacedDevice[]
  connections: Connection[]
  loads: Load[]
  pxPerFt: number
}
