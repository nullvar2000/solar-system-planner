import { useState, useEffect } from 'react'
import { ChargeController } from '@solar/core'
import { useChargeControllerStore } from '../../store/chargeControllers'
import { useManufacturerStore } from '../../store/manufacturers'
import { MANUFACTURER_DATALIST_ID } from '../ManufacturerOptions'

interface Props {
  controller: ChargeController | null
  onClose: () => void
}

const emptyForm = {
  manufacturer: '',
  model: '',
  type: 'mppt',
  max_pv_v: '',
  max_charge_a: '',
  battery_v: '0',
  price: ''
}

export function ChargeControllerEditor({ controller, onClose }: Props) {
  const { addController, updateController } = useChargeControllerStore()
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (controller) {
      setForm({
        manufacturer: controller.manufacturer,
        model: controller.model,
        type: controller.type,
        max_pv_v: String(controller.max_pv_v),
        max_charge_a: String(controller.max_charge_a),
        battery_v: String(controller.battery_v),
        price: String(controller.price)
      })
    }
  }, [controller])

  const set = (field: string, value: string) => setForm((f) => ({ ...f, [field]: value }))

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError('')

    const data = {
      manufacturer: form.manufacturer,
      model: form.model,
      type: form.type as ChargeController['type'],
      max_pv_v: parseFloat(form.max_pv_v),
      max_charge_a: parseFloat(form.max_charge_a),
      battery_v: parseFloat(form.battery_v) || 0,
      price: parseFloat(form.price) || 0
    }

    try {
      if (controller) {
        await updateController(controller.id, data)
      } else {
        await addController(data)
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
            {controller ? `Edit ${controller.model}` : 'Add Charge Controller'}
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
            <label className="block text-sm font-medium text-gray-700 mb-1">Type</label>
            <select
              value={form.type}
              onChange={(e) => set('type', e.target.value)}
              className="w-full border rounded px-3 py-2 text-sm bg-white"
            >
              <option value="mppt">MPPT</option>
              <option value="pwm">PWM</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Max PV Voltage (V)</label>
              <input type="number" step="0.1" value={form.max_pv_v} onChange={(e) => set('max_pv_v', e.target.value)} className="w-full border rounded px-3 py-2 text-sm" required />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Max Charge Current (A)</label>
              <input type="number" step="0.1" value={form.max_charge_a} onChange={(e) => set('max_charge_a', e.target.value)} className="w-full border rounded px-3 py-2 text-sm" required />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Battery Voltage (V, 0 = auto)</label>
              <input type="number" step="0.1" min="0" value={form.battery_v} onChange={(e) => set('battery_v', e.target.value)} className="w-full border rounded px-3 py-2 text-sm" />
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
              {saving ? 'Saving...' : controller ? 'Save Changes' : 'Add Charge Controller'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
