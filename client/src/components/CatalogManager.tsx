import { useEffect, useState } from 'react'
import { Modal } from './Modal'
import { ManufacturerOptions } from './ManufacturerOptions'
import { useManufacturerStore } from '../store/manufacturers'
import { usePanelStore } from '../store/panels'
import { useInverterStore } from '../store/inverters'
import { useBatteryStore } from '../store/batteries'
import { useChargeControllerStore } from '../store/chargeControllers'
import { useDcConverterStore } from '../store/dcConverters'
import { PanelCatalog } from './Panels/PanelCatalog'
import { InverterCatalog } from './Inverter/InverterCatalog'
import { ChargeControllerCatalog } from './Controllers/ChargeControllerCatalog'
import { DcConverterCatalog } from './Converters/DcConverterCatalog'
import { BatteryCatalog } from './Battery/BatteryCatalog'

type Tab = 'panels' | 'inverters' | 'controllers' | 'converters' | 'batteries'

export function CatalogManager() {
  const { panels } = usePanelStore()
  const { inverters } = useInverterStore()
  const { batteries } = useBatteryStore()
  const { controllers } = useChargeControllerStore()
  const { converters } = useDcConverterStore()
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<Tab>('panels')
  const fetchManufacturers = useManufacturerStore((s) => s.fetchManufacturers)

  // Refresh the manufacturer vocabulary each time the catalog opens so editors
  // see names added elsewhere (and dropped names disappear).
  useEffect(() => {
    if (open) void fetchManufacturers()
  }, [open, fetchManufacturers])

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: 'panels', label: 'Panels', count: panels.length },
    { id: 'inverters', label: 'Inverters', count: inverters.length },
    { id: 'controllers', label: 'Controllers', count: controllers.length },
    { id: 'converters', label: 'DC-DC', count: converters.length },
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
        <Modal title="Device Catalog" onClose={() => setOpen(false)}>
          <ManufacturerOptions />
          <div className="flex gap-1 mb-4 border-b">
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
          {tab === 'panels' && <PanelCatalog />}
          {tab === 'inverters' && <InverterCatalog />}
          {tab === 'controllers' && <ChargeControllerCatalog />}
          {tab === 'converters' && <DcConverterCatalog />}
          {tab === 'batteries' && <BatteryCatalog />}
        </Modal>
      )}
    </>
  )
}
