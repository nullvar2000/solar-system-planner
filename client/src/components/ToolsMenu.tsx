import { useState } from 'react'
import { Modal } from './Modal'
import { BomPanel } from './Readout/BomPanel'
import { ProductionPanel } from './Readout/ProductionPanel'
import { LoadProfilePanel } from './Battery/LoadProfilePanel'
import { WireCalculator } from './Readout/WireCalculator'

type Tool = 'bom' | 'production' | 'loads' | 'wire-calc'

const TOOLS: { id: Tool; label: string; title: string; wide?: boolean }[] = [
  { id: 'bom', label: 'Bill of Materials', title: 'Bill of Materials', wide: true },
  { id: 'production', label: 'Production estimate', title: 'Production Estimate' },
  { id: 'loads', label: 'Load profile', title: 'Load Profile' },
  { id: 'wire-calc', label: 'Wire calculator', title: 'Wire Gauge Calculator' }
]

export function ToolsMenu() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [openTool, setOpenTool] = useState<Tool | null>(null)

  const tool = TOOLS.find((t) => t.id === openTool)

  return (
    <>
      <div className="relative shrink-0">
        <button
          onClick={() => setMenuOpen((v) => !v)}
          className="px-3 py-1 text-xs bg-gray-700 rounded hover:bg-gray-600"
        >
          Tools ▾
        </button>
        {menuOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
            <div className="absolute right-0 top-full mt-1 bg-white rounded shadow-lg border border-gray-200 py-1 z-50 min-w-48">
              {TOOLS.map((t) => (
                <button
                  key={t.id}
                  onClick={() => {
                    setMenuOpen(false)
                    setOpenTool(t.id)
                  }}
                  className="block w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
                >
                  {t.label}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {tool && (
        <Modal title={tool.title} wide={tool.wide} onClose={() => setOpenTool(null)}>
          {tool.id === 'bom' && <BomPanel />}
          {tool.id === 'production' && <ProductionPanel />}
          {tool.id === 'loads' && <LoadProfilePanel />}
          {tool.id === 'wire-calc' && <WireCalculator />}
        </Modal>
      )}
    </>
  )
}
