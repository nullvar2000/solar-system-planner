import { useState, useEffect } from 'react'
import { Inverter, MpptInputRating } from '@solar/core'
import { useInverterStore } from '../../store/inverters'
import { useManufacturerStore } from '../../store/manufacturers'
import { MANUFACTURER_DATALIST_ID } from '../ManufacturerOptions'

interface Props {
  inverter: Inverter | null
  onClose: () => void
}

const emptyForm = {
  manufacturer: '',
  model: '',
  mppt_min_v: '',
  mppt_max_v: '',
  max_input_a: '',
  max_power_w: '',
  max_pv_inputs: '1',
  battery_voltage: '0',
  price: ''
}

// Per-input override row kept as raw strings; a row with no numeric values
// inherits the global MPPT limits.
interface MpptRowStrings {
  name: string
  min_v: string
  max_v: string
  max_a: string
  max_w: string
}
const blankRow: MpptRowStrings = { name: '', min_v: '', max_v: '', max_a: '', max_w: '' }

export function InverterEditor({ inverter, onClose }: Props) {
  const { addInverter, updateInverter } = useInverterStore()
  const [form, setForm] = useState(emptyForm)
  const [rows, setRows] = useState<MpptRowStrings[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (inverter) {
      setForm({
        manufacturer: inverter.manufacturer,
        model: inverter.model,
        mppt_min_v: String(inverter.mppt_min_v),
        mppt_max_v: String(inverter.mppt_max_v),
        max_input_a: String(inverter.max_input_a),
        max_power_w: String(inverter.max_power_w),
        max_pv_inputs: String(inverter.max_pv_inputs),
        battery_voltage: String(inverter.battery_voltage),
        price: String(inverter.price)
      })
      setRows(
        (inverter.mppt_inputs ?? []).map((r) =>
          r
            ? {
                name: r.name ?? '',
                min_v: String(r.min_v),
                max_v: String(r.max_v),
                max_a: String(r.max_a),
                max_w: r.max_w != null ? String(r.max_w) : ''
              }
            : { ...blankRow }
        )
      )
    }
  }, [inverter])

  const set = (field: string, value: string) => setForm((f) => ({ ...f, [field]: value }))
  const setRow = (i: number, field: keyof MpptRowStrings, value: string) =>
    setRows((rs) => {
      const next = [...rs]
      next[i] = { ...(next[i] ?? blankRow), [field]: value }
      return next
    })
  const pvInputs = Math.max(0, parseInt(form.max_pv_inputs, 10) || 0)
  const hasPv = pvInputs > 0

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError('')

    const inputs = Math.max(0, parseInt(form.max_pv_inputs, 10) || 0)
    let mppt_inputs: (MpptInputRating | null)[] | null = null
    if (inputs > 0) {
      const parsed = Array.from({ length: inputs }, (_, i) => {
        const r = rows[i] ?? blankRow
        if (!r.min_v && !r.max_v && !r.max_a && !r.max_w) return null
        return {
          ...(r.name.trim() ? { name: r.name.trim() } : {}),
          min_v: parseFloat(r.min_v) || 0,
          max_v: parseFloat(r.max_v) || 0,
          max_a: parseFloat(r.max_a) || 0,
          ...(r.max_w ? { max_w: parseFloat(r.max_w) } : {})
        }
      })
      if (parsed.some((r) => r !== null)) mppt_inputs = parsed
    }
    const data = {
      manufacturer: form.manufacturer,
      model: form.model,
      mppt_min_v: inputs > 0 ? parseFloat(form.mppt_min_v) : 0,
      mppt_max_v: inputs > 0 ? parseFloat(form.mppt_max_v) : 0,
      max_input_a: inputs > 0 ? parseFloat(form.max_input_a) : 0,
      max_power_w: parseFloat(form.max_power_w),
      max_pv_inputs: inputs,
      battery_voltage: parseFloat(form.battery_voltage) || 0,
      price: parseFloat(form.price) || 0,
      mppt_inputs
    }

    try {
      if (inverter) {
        await updateInverter(inverter.id, data)
      } else {
        await addInverter(data)
      }
      useManufacturerStore.getState().remember(form.manufacturer)
      onClose()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <h3 className="text-lg font-semibold">
            {inverter ? `Edit ${inverter.model}` : 'Add Inverter'}
          </h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl">&times;</button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Manufacturer</label>
              <input
                type="text"
                list={MANUFACTURER_DATALIST_ID}
                value={form.manufacturer}
                onChange={(e) => set('manufacturer', e.target.value)}
                className="w-full border rounded px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Model</label>
              <input
                type="text"
                value={form.model}
                onChange={(e) => set('model', e.target.value)}
                className="w-full border rounded px-3 py-2 text-sm"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">PV Inputs</label>
              <input
                type="number"
                step="1"
                min="0"
                value={form.max_pv_inputs}
                onChange={(e) => set('max_pv_inputs', e.target.value)}
                className="w-full border rounded px-3 py-2 text-sm"
                required
              />
              <p className="mt-1 text-xs text-gray-400">0 = battery-only (external charge controller)</p>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Price ($)</label>
              <input type="number" step="1" value={form.price} onChange={(e) => set('price', e.target.value)} className="w-full border rounded px-3 py-2 text-sm" />
            </div>
          </div>

          {hasPv && (
            <>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">MPPT Min (V)</label>
                  <input type="number" step="0.1" value={form.mppt_min_v} onChange={(e) => set('mppt_min_v', e.target.value)} className="w-full border rounded px-3 py-2 text-sm" required />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">MPPT Max (V)</label>
                  <input type="number" step="0.1" value={form.mppt_max_v} onChange={(e) => set('mppt_max_v', e.target.value)} className="w-full border rounded px-3 py-2 text-sm" required />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Max Input (A)</label>
                <input type="number" step="0.1" value={form.max_input_a} onChange={(e) => set('max_input_a', e.target.value)} className="w-full border rounded px-3 py-2 text-sm" required />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Per-input ratings (optional)</label>
                <p className="text-xs text-gray-400 mb-2">
                  Leave a row blank to use the global MPPT values above; fill only inputs with
                  different limits (e.g. separate MC4 / XT60 windows).
                </p>
                <div className="space-y-2">
                  {Array.from({ length: pvInputs }).map((_, i) => {
                    const r = rows[i] ?? blankRow
                    return (
                      <div key={i} className="grid grid-cols-12 gap-2 items-center">
                        <span className="col-span-2 text-xs font-medium text-gray-500">Input {i + 1}</span>
                        <input type="text" placeholder="name (MC4)" value={r.name} onChange={(e) => setRow(i, 'name', e.target.value)} className="col-span-3 border rounded px-2 py-1.5 text-sm" />
                        <input type="number" step="0.1" placeholder="min V" value={r.min_v} onChange={(e) => setRow(i, 'min_v', e.target.value)} className="col-span-2 border rounded px-2 py-1.5 text-sm" />
                        <input type="number" step="0.1" placeholder="max V" value={r.max_v} onChange={(e) => setRow(i, 'max_v', e.target.value)} className="col-span-2 border rounded px-2 py-1.5 text-sm" />
                        <input type="number" step="0.1" placeholder="max A" value={r.max_a} onChange={(e) => setRow(i, 'max_a', e.target.value)} className="col-span-2 border rounded px-2 py-1.5 text-sm" />
                        <input type="number" step="1" placeholder="max W" value={r.max_w} onChange={(e) => setRow(i, 'max_w', e.target.value)} className="col-span-1 border rounded px-2 py-1.5 text-sm" />
                      </div>
                    )
                  })}
                </div>
              </div>
            </>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Max {hasPv ? 'PV' : 'AC'} Power (W)
              </label>
              <input type="number" step="1" value={form.max_power_w} onChange={(e) => set('max_power_w', e.target.value)} className="w-full border rounded px-3 py-2 text-sm" required />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Battery Voltage (V, 0 = no storage)</label>
              <input type="number" step="0.1" min="0" value={form.battery_voltage} onChange={(e) => set('battery_voltage', e.target.value)} className="w-full border rounded px-3 py-2 text-sm" />
            </div>
          </div>

          {!hasPv && (
            <div className="rounded bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Battery-only inverter: no built-in charge controller. Wire a charge controller from the
              PV array to the battery bank instead.
            </div>
          )}

          {error && <p className="text-sm text-red-600">{error}</p>}

          <div className="flex justify-end gap-3 pt-4">
            <button type="button" onClick={onClose} className="px-4 py-2 text-sm border rounded hover:bg-gray-50">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : inverter ? 'Save Changes' : 'Add Inverter'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
