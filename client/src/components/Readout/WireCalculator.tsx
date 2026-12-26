import { useState, useMemo } from 'react'
import { useCanvasStore } from '../../store/canvas'
import { usePanelStore } from '../../store/panels'
import { findStrings } from '../../lib/topology'
import { calculateWireGauge, computeArrayElectricals, panelMap } from '../../lib/electrical'

// Standalone calculator for arbitrary A / ft / V inputs. The selected-wire
// panel (click a wire) shows length + suggested gauge automatically.
export function WireCalculator() {
  const { devices, connections } = useCanvasStore()
  const { panels } = usePanelStore()

  const groups = useMemo(
    () => findStrings(devices, connections),
    [devices, connections]
  )
  const panelByPlacedId = useMemo(
    () => panelMap(devices, panels),
    [devices, panels]
  )
  const array = useMemo(
    () => computeArrayElectricals(groups, panelByPlacedId),
    [groups, panelByPlacedId]
  )

  const [current, setCurrent] = useState('')
  const [distance, setDistance] = useState('50')
  const [voltage, setVoltage] = useState('')
  const [maxDrop, setMaxDrop] = useState('3')

  const effCurrent = current === '' ? array.a : parseFloat(current)
  const effVoltage = voltage === '' ? array.v : parseFloat(voltage)
  const effDistance = parseFloat(distance)
  const effMaxDrop = parseFloat(maxDrop)

  const valid =
    effCurrent > 0 && effVoltage > 0 && effDistance > 0 && effMaxDrop > 0

  const result = valid
    ? calculateWireGauge(effCurrent, effDistance, effVoltage, effMaxDrop)
    : null

  return (
    <div>
      <div className="grid grid-cols-2 gap-3 mb-3">
        <div>
          <label className="block text-xs text-gray-500 mb-1">Current (A)</label>
          <input
            type="number"
            step="0.1"
            value={current}
            placeholder={array.a > 0 ? array.a.toFixed(1) : '0'}
            onChange={(e) => setCurrent(e.target.value)}
            className="w-full border rounded px-2 py-1.5 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">Voltage (V)</label>
          <input
            type="number"
            step="0.1"
            value={voltage}
            placeholder={array.v > 0 ? array.v.toFixed(1) : '0'}
            onChange={(e) => setVoltage(e.target.value)}
            className="w-full border rounded px-2 py-1.5 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">Distance (ft, one way)</label>
          <input
            type="number"
            step="1"
            value={distance}
            onChange={(e) => setDistance(e.target.value)}
            className="w-full border rounded px-2 py-1.5 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">Max drop (%)</label>
          <input
            type="number"
            step="0.5"
            value={maxDrop}
            onChange={(e) => setMaxDrop(e.target.value)}
            className="w-full border rounded px-2 py-1.5 text-sm"
          />
        </div>
      </div>
      <p className="text-xs text-gray-400 mb-3">
        Blank current/voltage uses array totals
      </p>

      {result ? (
        <div className={`rounded p-3 ${result.gauge ? 'bg-green-50' : 'bg-red-50'}`}>
          {result.gauge ? (
            <>
              <p className="text-sm font-semibold text-green-800">{result.gauge}</p>
              <p className="text-xs font-mono text-green-700">
                {result.dropV.toFixed(2)}V drop ({result.dropPct.toFixed(1)}%)
              </p>
            </>
          ) : (
            <p className="text-sm font-semibold text-red-700">
              Exceeds 500 kcmil: {result.dropV.toFixed(1)}V drop ({result.dropPct.toFixed(0)}%)
            </p>
          )}
        </div>
      ) : (
        <p className="text-sm text-gray-400">Enter valid values to calculate</p>
      )}
    </div>
  )
}
