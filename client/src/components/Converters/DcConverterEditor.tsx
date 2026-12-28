import { useState, useEffect } from 'react'
import { DcConverter } from '@solar/core'
import { useDcConverterStore } from '../../store/dcConverters'
import { useManufacturerStore } from '../../store/manufacturers'
import { MANUFACTURER_DATALIST_ID } from '../ManufacturerOptions'

interface Props {
  converter: DcConverter | null
  onClose: () => void
}

const emptyForm = {
  manufacturer: '',
  model: '',
  min_input_v: '',
  max_input_v: '',
  max_input_a: '',
  output_min_v: '',
  output_max_v: '',
  max_output_a: '',
  max_power_w: '',
  efficiency: '95',
  price: ''
}

export function DcConverterEditor({ converter, onClose }: Props) {
  const { addConverter, updateConverter } = useDcConverterStore()
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (converter) {
      setForm({
        manufacturer: converter.manufacturer,
        model: converter.model,
        min_input_v: String(converter.min_input_v),
        max_input_v: String(converter.max_input_v),
        max_input_a: String(converter.max_input_a),
        output_min_v: String(converter.output_min_v),
        output_max_v: String(converter.output_max_v),
        max_output_a: String(converter.max_output_a),
        max_power_w: String(converter.max_power_w),
        efficiency: String(Math.round(converter.efficiency * 100)),
        price: String(converter.price)
      })
    }
  }, [converter])

  const set = (field: string, value: string) => setForm((f) => ({ ...f, [field]: value }))

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError('')

    const data = {
      manufacturer: form.manufacturer,
      model: form.model,
      min_input_v: parseFloat(form.min_input_v),
      max_input_v: parseFloat(form.max_input_v),
      max_input_a: parseFloat(form.max_input_a),
      output_min_v: parseFloat(form.output_min_v),
      output_max_v: parseFloat(form.output_max_v),
      max_output_a: parseFloat(form.max_output_a),
      max_power_w: parseFloat(form.max_power_w),
      efficiency: (parseFloat(form.efficiency) || 95) / 100,
      price: parseFloat(form.price) || 0
    }

    try {
      if (converter) {
        await updateConverter(converter.id, data)
      } else {
        await addConverter(data)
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
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60]">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <h3 className="text-lg font-semibold">
            {converter ? `Edit ${converter.model}` : 'Add DC-DC Converter'}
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

          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase mb-2">Array (input) side</p>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Min Input (V)</label>
                <input type="number" step="0.1" value={form.min_input_v} onChange={(e) => set('min_input_v', e.target.value)} className="w-full border rounded px-3 py-2 text-sm" required />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Max Input (V)</label>
                <input type="number" step="0.1" value={form.max_input_v} onChange={(e) => set('max_input_v', e.target.value)} className="w-full border rounded px-3 py-2 text-sm" required />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Max Input (A)</label>
                <input type="number" step="0.1" value={form.max_input_a} onChange={(e) => set('max_input_a', e.target.value)} className="w-full border rounded px-3 py-2 text-sm" required />
              </div>
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase mb-2">Regulated output side</p>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Min Output (V)</label>
                <input type="number" step="0.1" value={form.output_min_v} onChange={(e) => set('output_min_v', e.target.value)} className="w-full border rounded px-3 py-2 text-sm" required />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Max Output (V)</label>
                <input type="number" step="0.1" value={form.output_max_v} onChange={(e) => set('output_max_v', e.target.value)} className="w-full border rounded px-3 py-2 text-sm" required />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Max Output (A)</label>
                <input type="number" step="0.1" value={form.max_output_a} onChange={(e) => set('max_output_a', e.target.value)} className="w-full border rounded px-3 py-2 text-sm" required />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Max Power (W)</label>
              <input type="number" step="1" value={form.max_power_w} onChange={(e) => set('max_power_w', e.target.value)} className="w-full border rounded px-3 py-2 text-sm" required />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Efficiency (%)</label>
              <input type="number" step="1" min="50" max="100" value={form.efficiency} onChange={(e) => set('efficiency', e.target.value)} className="w-full border rounded px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Price ($)</label>
              <input type="number" step="1" value={form.price} onChange={(e) => set('price', e.target.value)} className="w-full border rounded px-3 py-2 text-sm" />
            </div>
          </div>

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
              {saving ? 'Saving...' : converter ? 'Save Changes' : 'Add DC-DC Converter'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
