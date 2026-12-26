import { useState, useMemo } from 'react'
import { useCanvasStore } from '../../store/canvas'
import { usePanelStore } from '../../store/panels'
import { useInverterStore } from '../../store/inverters'
import { useBatteryStore } from '../../store/batteries'
import { findStrings, deviceShortLabel } from '../../lib/topology'
import {
  calculateWireGauge,
  computeArrayElectricals,
  panelMap
} from '../../lib/electrical'
import {
  bezierLengthFt,
  effectiveLengthFt,
  hasManualLength,
  wireContext
} from '../../lib/wireGeometry'
import type { Battery } from '../../types'

export function WireGaugePanel() {
  const { devices, connections, selectedConnectionId, pxPerFt, setConnectionLength, setPxPerFt } =
    useCanvasStore()
  const { panels } = usePanelStore()
  const { inverters } = useInverterStore()
  const { batteries } = useBatteryStore()

  const groups = useMemo(
    () => findStrings(devices, connections),
    [devices, connections]
  )
  const panelByPlacedId = useMemo(
    () => panelMap(devices, panels),
    [devices, panels]
  )
  const batteryByPlacedId = useMemo(() => {
    const byId = new Map(batteries.map((b) => [b.id, b]))
    const map = new Map<string, Battery>()
    for (const placed of devices) {
      if (placed.kind !== 'battery' || placed.refId === null) continue
      const b = byId.get(placed.refId)
      if (b) map.set(placed.id, b)
    }
    return map
  }, [devices, batteries])

  const array = useMemo(
    () => computeArrayElectricals(groups, panelByPlacedId),
    [groups, panelByPlacedId]
  )

  const selected = connections.find((c) => c.id === selectedConnectionId) ?? null
  const deviceById = useMemo(() => new Map(devices.map((d) => [d.id, d])), [devices])

  const autoFt = selected ? bezierLengthFt(selected, devices, inverters, pxPerFt) : null
  const effFt = selected ? effectiveLengthFt(selected, devices, inverters, pxPerFt) : null
  const context = selected
    ? wireContext(selected, devices, groups, panelByPlacedId, batteryByPlacedId)
    : null
  const suggestion =
    selected && effFt !== null && context?.voltageV && context.currentA
      ? calculateWireGauge(context.currentA, effFt, context.voltageV)
      : null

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

  const endpointLabel = (deviceId: string, terminal: string) => {
    const device = deviceById.get(deviceId)
    return device ? `${deviceShortLabel(device)} ${terminal}` : '?'
  }

  return (
    <div>
      <h2 className="text-sm font-semibold text-gray-500 uppercase mb-3">Wire Gauge</h2>

      {selected ? (
        <div className="bg-blue-50 rounded p-3 mb-4">
          <div className="flex items-center justify-between mb-1">
            <p className="text-xs font-semibold text-blue-900">
              {endpointLabel(selected.fromDeviceId, selected.fromTerminal)} →{' '}
              {endpointLabel(selected.toDeviceId, selected.toTerminal)}
            </p>
            <span
              className={`text-[10px] px-1.5 py-0.5 rounded uppercase font-semibold ${
                hasManualLength(selected)
                  ? 'bg-amber-200 text-amber-900'
                  : 'bg-blue-200 text-blue-900'
              }`}
            >
              {hasManualLength(selected) ? 'manual' : 'auto'}
            </span>
          </div>

          <div className="flex items-end gap-2 mb-1">
            <div className="flex-1">
              <label className="block text-xs text-blue-800 mb-1">Length (ft)</label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={hasManualLength(selected) ? String(selected.lengthFt) : ''}
                placeholder={autoFt !== null ? autoFt.toFixed(1) : '—'}
                onChange={(e) => {
                  const value = parseFloat(e.target.value)
                  setConnectionLength(selected.id, Number.isFinite(value) && value > 0 ? value : null)
                }}
                className="w-full border rounded px-2 py-1.5 text-sm bg-white"
              />
            </div>
            <button
              type="button"
              onClick={() => setConnectionLength(selected.id, null)}
              className="border rounded px-2 py-1.5 text-xs text-blue-800 hover:bg-blue-100"
            >
              auto
            </button>
          </div>
          <p className="text-xs text-blue-700 mb-2">
            {hasManualLength(selected)
              ? `Override: ${effFt?.toFixed(1) ?? '?'} ft (curve: ${autoFt !== null ? `${autoFt.toFixed(1)} ft` : '?'})`
              : `From drawn curve: ${autoFt !== null ? `${autoFt.toFixed(1)} ft` : 'position devices first'}`}
          </p>

          {context?.kind === 'pv' && context.voltageV !== null && context.currentA !== null ? (
            <p className="text-xs font-mono text-blue-800 mb-2">
              carries {context.voltageV.toFixed(1)}V · {context.currentA.toFixed(1)}A
            </p>
          ) : context?.kind === 'battery' ? (
            <p className="text-xs font-mono text-blue-800 mb-2">
              battery lead · {context.voltageV !== null ? `${context.voltageV.toFixed(1)}V bank` : 'model missing'} (current n/a)
            </p>
          ) : (
            <p className="text-xs text-blue-700 mb-2">No voltage/current context for this wire</p>
          )}

          {suggestion ? (
            <div className={`rounded p-2 ${suggestion.gauge ? 'bg-green-100' : 'bg-red-100'}`}>
              {suggestion.gauge ? (
                <>
                  <p className="text-sm font-semibold text-green-900">Suggested: {suggestion.gauge}</p>
                  <p className="text-xs font-mono text-green-800">
                    {suggestion.dropV.toFixed(2)}V drop ({suggestion.dropPct.toFixed(1)}%)
                  </p>
                </>
              ) : (
                <p className="text-sm font-semibold text-red-800">
                  No gauge ≤ 500 kcmil fits: {suggestion.dropV.toFixed(1)}V drop
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-gray-500">
              {context?.kind === 'battery'
                ? 'Set current manually in the calculator below'
                : 'Suggestion needs a resolved string on this wire'}
            </p>
          )}
        </div>
      ) : (
        <p className="text-sm text-gray-400 mb-4">
          Click a wire on the canvas for its length and suggested gauge
        </p>
      )}

      <div className="mb-3">
        <label className="block text-xs text-gray-500 mb-1">Canvas scale (px per ft)</label>
        <input
          type="number"
          step="1"
          min="1"
          value={pxPerFt}
          onChange={(e) => setPxPerFt(Math.max(1, parseFloat(e.target.value) || 10))}
          className="w-full border rounded px-2 py-1.5 text-sm"
        />
      </div>

      <h3 className="text-xs font-semibold text-gray-500 uppercase mb-2">Manual calculator</h3>
      <div className="grid grid-cols-2 gap-2 mb-3">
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
      <p className="text-xs text-gray-400 mb-2">
        Blank current/voltage uses array values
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
