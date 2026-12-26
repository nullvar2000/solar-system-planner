import { useState } from 'react'
import { usePanelStore } from '../store/panels'
import { useInverterStore } from '../store/inverters'
import { useBatteryStore } from '../store/batteries'
import { PanelCatalog } from './Panels/PanelCatalog'
import { InverterCatalog } from './Inverter/InverterCatalog'
import { BatteryCatalog } from './Battery/BatteryCatalog'

type Tab = 'panels' | 'inverters' | 'batteries'

export function CatalogManager() {
  const { panels } = usePanelStore()
  const { inverters } = useInverterStore()
  const { batteries } = useBatteryStore()
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<Tab>('panels')

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: 'panels', label: 'Panels', count: panels.length },
    { id: 'inverters', label: 'Inverters', count: inverters.length },
    { id: 'batteries', label: 'Batteries', count: batteries.length }
  ]

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="px-3 py-1 text-xs bg-gray-700 rounded hover:bg-gray-600 shrink-0"
      >
        Catalog
      </button>

      {open && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false)
          }}
        >
          <div className="bg-white rounded-lg shadow-xl w-full max-w-xl max-h-[85vh] flex flex-col m-4">
            <div className="flex items-center justify-between px-6 py-4 border-b">
              <h3 className="text-lg font-semibold">Device Catalog</h3>
              <button
                onClick={() => setOpen(false)}
                className="text-gray-400 hover:text-gray-600 text-xl leading-none"
                aria-label="Close catalog"
              >
                ×
              </button>
            </div>

            <div className="flex gap-1 px-4 pt-3 border-b">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`px-3 py-1.5 text-sm rounded-t border border-b-0 ${
                    tab === t.id
                      ? 'font-semibold text-blue-700 border-gray-200 bg-white -mb-px'
                      : 'text-gray-500 border-transparent hover:text-gray-700'
                  }`}
                >
                  {t.label} ({t.count})
                </button>
              ))}
            </div>

            <div className="overflow-y-auto p-4">
              {tab === 'panels' && <PanelCatalog />}
              {tab === 'inverters' && <InverterCatalog />}
              {tab === 'batteries' && <BatteryCatalog />}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
