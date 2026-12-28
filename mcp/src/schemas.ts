import { z } from 'zod'

// Mirror the server route defaults exactly (server/src/routes/*):
// temp coeffs -0.003/0.003, price 0, max_pv_inputs 1, battery_v 0, type 'mppt'.
export const panelSchema = z.object({
  manufacturer: z.string().min(1),
  model: z.string().min(1),
  vmp: z.number().positive(),
  imp: z.number().positive(),
  voc: z.number().positive(),
  isc: z.number().positive(),
  pmax: z.number().positive(),
  width: z.number().positive(),
  height: z.number().positive(),
  temp_coeff_v: z.number().default(-0.003),
  temp_coeff_i: z.number().default(0.003),
  price: z.number().min(0).default(0)
})

// Per-input override, index-aligned with MPPT inputs; a null entry inherits
// the global mppt_min_v/mppt_max_v/max_input_a for that input.
export const mpptInputRatingSchema = z.object({
  name: z.string().min(1).optional(),
  min_v: z.number().min(0),
  max_v: z.number().positive(),
  max_a: z.number().positive(),
  max_w: z.number().positive().optional()
})

export const inverterSchema = z.object({
  manufacturer: z.string().min(1),
  model: z.string().min(1),
  mppt_min_v: z.number().min(0),
  mppt_max_v: z.number().min(0),
  max_input_a: z.number().min(0),
  max_power_w: z.number().positive(),
  // 0 = battery-only (no built-in charge controller; pair with an external one)
  max_pv_inputs: z.number().int().min(0).default(1),
  battery_voltage: z.number().min(0).default(0),
  price: z.number().min(0).default(0),
  mppt_inputs: z.array(mpptInputRatingSchema.nullable()).nullable().optional()
})

export const batterySchema = z.object({
  manufacturer: z.string().min(1),
  model: z.string().min(1),
  chemistry: z.string().min(1),
  nominal_v: z.number().positive(),
  capacity_ah: z.number().positive(),
  price: z.number().min(0).default(0)
})

export const controllerSchema = z.object({
  manufacturer: z.string().min(1),
  model: z.string().min(1),
  type: z.enum(['mppt', 'pwm']).default('mppt'),
  max_pv_v: z.number().positive(),
  max_charge_a: z.number().positive(),
  battery_v: z.number().min(0).default(0),
  price: z.number().min(0).default(0)
})

export const dcConverterSchema = z.object({
  manufacturer: z.string().min(1),
  model: z.string().min(1),
  min_input_v: z.number().min(0),
  max_input_v: z.number().positive(),
  max_input_a: z.number().positive(),
  output_min_v: z.number().min(0),
  output_max_v: z.number().positive(),
  max_output_a: z.number().positive(),
  max_power_w: z.number().positive(),
  efficiency: z.number().min(0.5).max(1).default(0.95),
  price: z.number().min(0).default(0)
})

export const specsByKind = {
  panel: panelSchema,
  inverter: inverterSchema,
  battery: batterySchema,
  'charge-controller': controllerSchema,
  'dc-converter': dcConverterSchema
} as const

export const similarQuerySchema = z.object({
  manufacturer: z.string().optional(),
  model: z.string().optional(),
  pmax: z.number().positive().optional(),
  max_power_w: z.number().positive().optional(),
  nominal_v: z.number().positive().optional(),
  capacity_ah: z.number().positive().optional(),
  max_charge_a: z.number().positive().optional(),
  type: z.enum(['mppt', 'pwm']).optional()
})
