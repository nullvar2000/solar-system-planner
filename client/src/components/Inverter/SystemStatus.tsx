import { useMemo } from 'react'
import { useCanvasStore } from '../../store/canvas'
import { usePanelStore } from '../../store/panels'
import { useInverterStore } from '../../store/inverters'
import { useBatteryStore } from '../../store/batteries'
import { useChargeControllerStore } from '../../store/chargeControllers'
import { useDcConverterStore } from '../../store/dcConverters'
import { findStrings, batteriesForInverter, deviceShortLabel } from '@solar/core'
import {
  panelMap,
  buildInverterInputs,
  validatePlacedInverter,
  validatePlacedController,
  validatePlacedDcConverter,
  COLD_TEMP_C,
  type CheckStatus
} from '@solar/core'
import { bankElectricals } from '@solar/core'

const STATUS_STYLES: Record<CheckStatus, { dot: string; text: string; label: string }> = {
  ok: { dot: 'bg-green-500', text: 'text-green-700', label: 'OK' },
  warn: { dot: 'bg-yellow-500', text: 'text-yellow-700', label: 'Warning' },
  fail: { dot: 'bg-red-500', text: 'text-red-700', label: 'Limit exceeded' }
}

const worstStatus = (statuses: CheckStatus[]): CheckStatus =>
  statuses.includes('fail') ? 'fail' : statuses.includes('warn') ? 'warn' : 'ok'

export function SystemStatus() {
  const { devices, connections, selectDevice } = useCanvasStore()
  const { panels } = usePanelStore()
  const { inverters } = useInverterStore()
  const { batteries } = useBatteryStore()
  const { controllers } = useChargeControllerStore()
  const { converters } = useDcConverterStore()

  const placedInverters = devices.filter((d) => d.kind === 'inverter')
  const placedControllers = devices.filter((d) => d.kind === 'charge-controller')
  const placedConverters = devices.filter((d) => d.kind === 'dc-converter')
  const groups = useMemo(
    () => findStrings(devices, connections),
    [devices, connections]
  )
  const panelByPlacedId = useMemo(
    () => panelMap(devices, panels),
    [devices, panels]
  )

  if (placedInverters.length === 0 && placedControllers.length === 0 && placedConverters.length === 0) {
    return (
      <div>
        <h2 className="text-sm font-semibold text-gray-500 uppercase mb-3">System Status</h2>
        <p className="text-sm text-gray-400">Place an inverter on the canvas to validate MPPT limits</p>
      </div>
    )
  }

  const bankVoltagesFor = (deviceId: string) =>
    batteriesForInverter(deviceId, devices, connections)
      .map((bat) => {
        const model = bat.refId !== null ? batteries.find((b) => b.id === bat.refId) ?? null : null
        if (!model) return null
        return bankElectricals(model, bat.batterySeries ?? 1, bat.batteryParallel ?? 1).totalV
      })
      .filter((v): v is number => v !== null)

  const validations = placedInverters.map((placed) => {
    const inverter =
      placed.refId !== null ? inverters.find((i) => i.id === placed.refId) ?? null : null
    if (!inverter) return { placed, validation: null }
    const { groupsByInput, convertersByInput } = buildInverterInputs(
      placed,
      inverter,
      groups,
      devices,
      connections,
      converters
    )
    return {
      placed,
      validation: validatePlacedInverter(
        inverter,
        groupsByInput,
        panelByPlacedId,
        bankVoltagesFor(placed.id),
        convertersByInput
      )
    }
  })

  const controllerValidations = placedControllers.map((placed) => {
    const controller =
      placed.refId !== null ? controllers.find((c) => c.id === placed.refId) ?? null : null
    if (!controller) return { placed, validation: null }
    const group = groups.find((g) => g.destination?.deviceId === placed.id) ?? null
    return {
      placed,
      validation: validatePlacedController(
        controller,
        group,
        panelByPlacedId,
        bankVoltagesFor(placed.id)
      )
    }
  })

  const converterValidations = placedConverters.map((placed) => {
    const converter =
      placed.refId !== null ? converters.find((c) => c.id === placed.refId) ?? null : null
    if (!converter) return { placed, validation: null }
    const group = groups.find((g) => g.destination?.deviceId === placed.id) ?? null
    return {
      placed,
      validation: validatePlacedDcConverter(converter, group, panelByPlacedId)
    }
  })

  const allValidations = [...validations, ...controllerValidations, ...converterValidations]

  const overall = worstStatus(
    allValidations.map((v) => v.validation).filter((v) => v !== null).map((v) => v.status)
  )

  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <h2 className="text-sm font-semibold text-gray-500 uppercase">System Status</h2>
        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${STATUS_STYLES[overall].dot}`} />
      </div>
      <div className="space-y-3">
        {allValidations.map(({ placed, validation }) => {
          const catalogModel =
            placed.refId !== null
              ? placed.kind === 'inverter'
                ? inverters.find((i) => i.id === placed.refId) ?? null
                : placed.kind === 'charge-controller'
                  ? controllers.find((c) => c.id === placed.refId) ?? null
                  : placed.kind === 'dc-converter'
                    ? converters.find((c) => c.id === placed.refId) ?? null
                    : null
              : null
          if (!validation || !catalogModel) {
            return (
              <div key={placed.id} className="bg-gray-50 rounded p-2">
                <p className="text-sm text-gray-400">
                  {deviceShortLabel(placed)} — model not found in catalog
                </p>
              </div>
            )
          }
          return (
            <div key={placed.id} className="bg-gray-50 rounded p-2">
              <div
                className="flex items-center gap-2 mb-1 cursor-pointer"
                onClick={() => selectDevice(placed.id)}
              >
                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${STATUS_STYLES[validation.status].dot}`} />
                <p className="text-sm font-semibold text-gray-800 truncate">
                  {catalogModel.manufacturer} {catalogModel.model}
                </p>
                <span className="text-xs text-gray-400 shrink-0">{deviceShortLabel(placed)}</span>
              </div>
              <ul className="space-y-1">
                {validation.checks.map((c) => (
                  <li
                    key={c.label}
                    className={`relative group flex items-center gap-2 bg-white rounded px-2 py-1 ${
                      c.status !== 'ok' ? 'cursor-help' : ''
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full shrink-0 ${STATUS_STYLES[c.status].dot}`} />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-gray-700">{c.label}</p>
                      <p className="text-xs font-mono text-gray-500">{c.detail}</p>
                    </div>
                    {c.status !== 'ok' && (
                      <div
                        role="tooltip"
                        className="pointer-events-none absolute left-2 right-2 top-full z-30 mt-1 hidden rounded bg-gray-900 px-2.5 py-1.5 text-xs leading-snug text-white shadow-lg group-hover:block"
                      >
                        <ul className="list-disc space-y-1 pl-4">
                          {(c.issues ?? [c.detail]).map((msg) => (
                            <li key={msg}>{msg}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>
      <p className="mt-2 text-xs text-gray-400">Voc checked at {COLD_TEMP_C}&deg;C cold condition</p>
    </div>
  )
}
