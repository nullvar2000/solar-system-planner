import { useMemo } from 'react'
import { useCanvasStore } from '../../store/canvas'
import { usePanelStore } from '../../store/panels'
import { useInverterStore } from '../../store/inverters'
import { useBatteryStore } from '../../store/batteries'
import { useDcConverterStore } from '../../store/dcConverters'
import { findStrings, deviceShortLabel } from '@solar/core'
import { panelMap, calculateWireGauge } from '@solar/core'
import {
  bezierLengthFt,
  effectiveLengthFt,
  hasManualLength,
  wireContext
} from '@solar/core'
import type { Battery, DcConverter } from '@solar/core'

// Contextual: shown only while a wire is selected. The arbitrary-input
// calculator lives under Tools → Wire Gauge Calculator.
export function WireGaugePanel() {
  const { devices, connections, selectedConnectionId, pxPerFt, setConnectionLength, setPxPerFt } =
    useCanvasStore()
  const { panels } = usePanelStore()
  const { inverters } = useInverterStore()
  const { batteries } = useBatteryStore()
  const { converters } = useDcConverterStore()

  const selected = connections.find((c) => c.id === selectedConnectionId) ?? null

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
  const converterByPlacedId = useMemo(() => {
    const byId = new Map(converters.map((c) => [c.id, c]))
    const map = new Map<string, DcConverter>()
    for (const placed of devices) {
      if (placed.kind !== 'dc-converter' || placed.refId === null) continue
      const c = byId.get(placed.refId)
      if (c) map.set(placed.id, c)
    }
    return map
  }, [devices, converters])
  const deviceById = useMemo(() => new Map(devices.map((d) => [d.id, d])), [devices])

  if (!selected) return null

  const autoFt = bezierLengthFt(selected, devices, inverters, pxPerFt)
  const effFt = effectiveLengthFt(selected, devices, inverters, pxPerFt)
  const context = wireContext(
    selected,
    devices,
    connections,
    groups,
    panelByPlacedId,
    batteryByPlacedId,
    converterByPlacedId
  )
  const suggestion =
    effFt !== null && context.voltageV && context.currentA
      ? calculateWireGauge(context.currentA, effFt, context.voltageV)
      : null

  const endpointLabel = (deviceId: string, terminal: string) => {
    const device = deviceById.get(deviceId)
    return device ? `${deviceShortLabel(device)} ${terminal}` : '?'
  }

  return (
    <div>
      <h2 className="text-sm font-semibold text-gray-500 uppercase mb-3">Wire</h2>

      <div className="bg-blue-50 rounded p-3">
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

        {context.kind === 'pv' && context.voltageV !== null && context.currentA !== null ? (
          <p className="text-xs font-mono text-blue-800 mb-2">
            carries {context.voltageV.toFixed(1)}V · {context.currentA.toFixed(1)}A
          </p>
        ) : context.kind === 'battery' ? (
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
            Try Tools → Wire Gauge Calculator for arbitrary values
          </p>
        )}
      </div>

      <div className="mt-2">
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
    </div>
  )
}
