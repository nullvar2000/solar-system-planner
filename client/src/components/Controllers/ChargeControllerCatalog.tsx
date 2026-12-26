import { useState } from 'react'
import { useChargeControllerStore } from '../../store/chargeControllers'
import { ChargeControllerEditor } from './ChargeControllerEditor'
import { ChargeController } from '../../types'

export function ChargeControllerCatalog() {
  const { controllers, loading, deleteController } = useChargeControllerStore()
  const [editing, setEditing] = useState<ChargeController | null>(null)
  const [showEditor, setShowEditor] = useState(false)

  const handleDelete = async (id: number) => {
    if (confirm('Delete this charge controller?')) {
      await deleteController(id)
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs text-gray-400">{controllers.length} model{controllers.length === 1 ? '' : 's'}</span>
        <button
          onClick={() => { setEditing(null); setShowEditor(true) }}
          className="text-xs bg-blue-600 text-white px-2 py-1 rounded hover:bg-blue-700"
        >
          + Add
        </button>
      </div>

      {loading && <p className="text-xs text-gray-400">Loading...</p>}

      {!loading && controllers.length === 0 && (
        <p className="text-xs text-gray-400">No charge controllers yet — add one to get started</p>
      )}

      <ul className="space-y-1">
        {controllers.map((controller) => (
          <li
            key={controller.id}
            className="flex items-center justify-between bg-gray-50 rounded px-3 py-2 text-sm hover:bg-gray-100"
          >
            <div className="flex-1 min-w-0">
              <p className="font-medium text-gray-900 truncate">
                {controller.manufacturer} {controller.model}
              </p>
              <p className="text-xs text-gray-500">
                {controller.type.toUpperCase()} &middot; {controller.max_charge_a}A &middot; max {controller.max_pv_v}V PV
              </p>
            </div>
            <div className="flex gap-1 ml-2">
              <button
                onClick={() => { setEditing(controller); setShowEditor(true) }}
                className="text-xs text-blue-600 hover:text-blue-800"
              >
                Edit
              </button>
              <button
                onClick={() => handleDelete(controller.id)}
                className="text-xs text-red-600 hover:text-red-800"
              >
                Del
              </button>
            </div>
          </li>
        ))}
      </ul>

      {showEditor && (
        <ChargeControllerEditor
          controller={editing}
          onClose={() => setShowEditor(false)}
        />
      )}
    </div>
  )
}
