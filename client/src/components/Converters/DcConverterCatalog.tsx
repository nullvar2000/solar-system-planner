import { useState } from 'react'
import { useDcConverterStore } from '../../store/dcConverters'
import { DcConverterEditor } from './DcConverterEditor'
import { DcConverter } from '@solar/core'

export function DcConverterCatalog() {
  const { converters, loading, deleteConverter } = useDcConverterStore()
  const [editing, setEditing] = useState<DcConverter | null>(null)
  const [showEditor, setShowEditor] = useState(false)

  const handleDelete = async (id: number) => {
    if (confirm('Delete this DC-DC converter?')) {
      await deleteConverter(id)
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs text-gray-400">{converters.length} model{converters.length === 1 ? '' : 's'}</span>
        <button
          onClick={() => { setEditing(null); setShowEditor(true) }}
          className="text-xs bg-blue-600 text-white px-2 py-1 rounded hover:bg-blue-700"
        >
          + Add
        </button>
      </div>

      {loading && <p className="text-xs text-gray-400">Loading...</p>}

      {!loading && converters.length === 0 && (
        <p className="text-xs text-gray-400">No DC-DC converters yet — add one to get started</p>
      )}

      <ul className="space-y-1">
        {converters.map((converter) => (
          <li
            key={converter.id}
            className="flex items-center justify-between bg-gray-50 rounded px-3 py-2 text-sm hover:bg-gray-100"
          >
            <div className="flex-1 min-w-0">
              <p className="font-medium text-gray-900 truncate">
                {converter.manufacturer} {converter.model}
              </p>
              <p className="text-xs text-gray-500">
                {converter.max_power_w}W &middot; in {converter.min_input_v}&ndash;{converter.max_input_v}V &middot; out {converter.output_min_v}&ndash;{converter.output_max_v}V/{converter.max_output_a}A
              </p>
            </div>
            <div className="flex gap-1 ml-2">
              <button
                onClick={() => { setEditing(converter); setShowEditor(true) }}
                className="text-xs text-blue-600 hover:text-blue-800"
              >
                Edit
              </button>
              <button
                onClick={() => handleDelete(converter.id)}
                className="text-xs text-red-600 hover:text-red-800"
              >
                Del
              </button>
            </div>
          </li>
        ))}
      </ul>

      {showEditor && (
        <DcConverterEditor
          converter={editing}
          onClose={() => setShowEditor(false)}
        />
      )}
    </div>
  )
}
