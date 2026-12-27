export const KINDS = ['panel', 'inverter', 'battery', 'charge-controller'] as const
export type Kind = (typeof KINDS)[number]

export const KIND_PATH: Record<Kind, string> = {
  panel: '/panels',
  inverter: '/inverters',
  battery: '/batteries',
  'charge-controller': '/charge-controllers'
}
