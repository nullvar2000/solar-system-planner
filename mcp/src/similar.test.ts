import { describe, expect, it } from 'vitest'
import { findSimilar, type SimilarQuery } from './similar'
import type { Row } from './api'

const row = (over: Row): Row => ({ manufacturer: 'Renogy', model: 'Nexus 100W', ...over })

describe('findSimilar', () => {
  const panels: Row[] = [
    row({ pmax: 100 }),
    row({ model: '100W Rhino', pmax: 105 }),
    row({ manufacturer: 'Zenith', model: 'Z100', pmax: 105 }),
    row({ manufacturer: 'Zenith', model: 'Z300', pmax: 300 })
  ]

  it('matches a panel on the pmax anchor alone', () => {
    const q: SimilarQuery = { pmax: 95 }
    const m = findSimilar('panel', q, panels)
    expect(m.map((x) => x.row.model)).toEqual(['Nexus 100W', '100W Rhino', 'Z100'])
    expect(m[0].reasons[0]).toContain('within 10%')
  })

  it('rejects panels outside the pmax tolerance', () => {
    expect(findSimilar('panel', { pmax: 400 }, panels)).toHaveLength(0)
  })

  it('matches on fuzzy brand+model text without an anchor', () => {
    const m = findSimilar('panel', { manufacturer: 'renogy', model: 'nexus-100w' }, panels)
    expect(m).toHaveLength(1)
    expect(m[0].reasons).toContain('model "Nexus 100W"')
  })

  it('needs both brand and model for a text-only match', () => {
    expect(findSimilar('panel', { manufacturer: 'Zenith' }, panels)).toHaveLength(0)
  })

  it('matches batteries on voltage equality plus capacity tolerance', () => {
    const bats: Row[] = [row({ model: 'B100', nominal_v: 12, capacity_ah: 100 })]
    expect(findSimilar('battery', { nominal_v: 12, capacity_ah: 105 }, bats)).toHaveLength(1)
    expect(findSimilar('battery', { nominal_v: 24, capacity_ah: 100 }, bats)).toHaveLength(0)
  })

  it('keeps charge-controller matches type-aware', () => {
    const ccs: Row[] = [row({ model: 'CC60', type: 'mppt', max_charge_a: 60 })]
    expect(findSimilar('charge-controller', { max_charge_a: 58, type: 'mppt' }, ccs)).toHaveLength(1)
    expect(findSimilar('charge-controller', { max_charge_a: 58, type: 'pwm' }, ccs)).toHaveLength(0)
  })
})
