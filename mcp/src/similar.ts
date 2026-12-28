import type { Kind } from './kinds'
import type { Row } from './api'

export interface SimilarQuery {
  manufacturer?: string
  model?: string
  pmax?: number
  max_power_w?: number
  nominal_v?: number
  capacity_ah?: number
  max_charge_a?: number
  type?: string
}

export interface SimilarMatch {
  row: Row
  reasons: string[]
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '')

// within tol of the larger value: pmax 200 vs 205 is close, 200 vs 400 is not
const close = (a: number, b: number, tol: number) =>
  Math.abs(a - b) <= tol * Math.max(Math.abs(a), Math.abs(b))

const num = (row: Row, key: string) => {
  const v = row[key]
  return typeof v === 'number' ? v : undefined
}
const str = (row: Row, key: string) => {
  const v = row[key]
  return typeof v === 'string' ? v : undefined
}

// Dedup guard for catalog.add: rows that plausibly describe the same product.
// A row matches on EITHER a kind-specific electrical anchor (rating within
// tolerance) OR both manufacturer and model text agreeing. Reason strings
// explain every signal that fired so the agent can judge borderline cases.
export function findSimilar(kind: Kind, query: SimilarQuery, rows: Row[]): SimilarMatch[] {
  const matches: SimilarMatch[] = []

  for (const row of rows) {
    const reasons: string[] = []
    let anchor = false

    if (kind === 'panel' && query.pmax !== undefined) {
      const pmax = num(row, 'pmax')
      if (pmax !== undefined && close(pmax, query.pmax, 0.1)) {
        anchor = true
        reasons.push(`pmax ${pmax}W within 10% of ${query.pmax}W`)
      }
    }
    if (kind === 'inverter' && query.max_power_w !== undefined) {
      const w = num(row, 'max_power_w')
      if (w !== undefined && close(w, query.max_power_w, 0.1)) {
        anchor = true
        reasons.push(`max_power_w ${w}W within 10% of ${query.max_power_w}W`)
      }
    }
    if (kind === 'battery' && query.nominal_v !== undefined && query.capacity_ah !== undefined) {
      const v = num(row, 'nominal_v')
      const ah = num(row, 'capacity_ah')
      if (v !== undefined && ah !== undefined && v === query.nominal_v && close(ah, query.capacity_ah, 0.1)) {
        anchor = true
        reasons.push(`bank ${v}V/${ah}Ah within 10% of ${query.nominal_v}V/${query.capacity_ah}Ah`)
      }
    }
    if (kind === 'charge-controller') {
      const a = num(row, 'max_charge_a')
      const typeMatches = query.type === undefined || row.type === query.type
      if (query.max_charge_a !== undefined && a !== undefined && close(a, query.max_charge_a, 0.1) && typeMatches) {
        anchor = true
        reasons.push(`max_charge_a ${a}A within 10% of ${query.max_charge_a}A (type ${row.type})`)
      }
    }
    if (kind === 'dc-converter' && query.max_power_w !== undefined) {
      const w = num(row, 'max_power_w')
      if (w !== undefined && close(w, query.max_power_w, 0.1)) {
        anchor = true
        reasons.push(`max_power_w ${w}W within 10% of ${query.max_power_w}W`)
      }
    }

    let textSignals = 0
    const qm = query.manufacturer ? norm(query.manufacturer) : undefined
    const rm = norm(str(row, 'manufacturer') ?? '')
    if (qm && rm && rm === qm) {
      textSignals++
      reasons.push(`manufacturer "${str(row, 'manufacturer')}"`)
    }
    const qd = query.model ? norm(query.model) : undefined
    const rd = norm(str(row, 'model') ?? '')
    if (qd && rd && (rd === qd || (qd.length > 2 && (rd.includes(qd) || qd.includes(rd))))) {
      textSignals++
      reasons.push(`model "${str(row, 'model')}"`)
    }

    if (anchor || textSignals >= 2) matches.push({ row, reasons })
  }

  return matches
}
