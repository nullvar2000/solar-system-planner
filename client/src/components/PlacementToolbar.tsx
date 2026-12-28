import { useEffect, useRef } from 'react'
import { useCanvasStore } from '../store/canvas'
import { usePanelStore } from '../store/panels'
import { useInverterStore } from '../store/inverters'
import { useBatteryStore } from '../store/batteries'
import { useChargeControllerStore } from '../store/chargeControllers'
import { useDcConverterStore } from '../store/dcConverters'
import { Battery, ChargeController, DcConverter, DeviceKind, Inverter, Panel } from '@solar/core'

const modelLabel = (m: Panel | Inverter | Battery | ChargeController | DcConverter) =>
  'pmax' in m
    ? ` (${m.pmax}W)`
    : 'max_power_w' in m
      ? ` (${m.max_power_w}W)`
      : 'max_charge_a' in m
        ? ` (${m.type.toUpperCase()} ${m.max_charge_a}A)`
        : ` (${m.nominal_v}V ${m.capacity_ah}Ah)`

const KINDS: { kind: DeviceKind; label: string; icon: string }[] = [
  { kind: 'panel', label: 'Panel', icon: '▦' },
  { kind: 'inverter', label: 'Inverter', icon: '⚡' },
  { kind: 'charge-controller', label: 'Charge controller', icon: '⇌' },
  { kind: 'dc-converter', label: 'DC-DC', icon: '↧' },
  { kind: 'battery', label: 'Battery', icon: '▮' },
  { kind: 'busbar', label: 'Busbar', icon: '▬' },
  { kind: 'combiner', label: 'Combiner box', icon: '⊞' },
  { kind: 'breaker', label: 'DC breaker', icon: '⌁' }
]

const MODEL_KINDS: DeviceKind[] = ['panel', 'inverter', 'charge-controller', 'dc-converter', 'battery']

export function PlacementToolbar() {
  const { panels } = usePanelStore()
  const { inverters } = useInverterStore()
  const { batteries } = useBatteryStore()
  const { controllers } = useChargeControllerStore()
  const { converters } = useDcConverterStore()
  const { activePlacement, setActivePlacement } = useCanvasStore()

  // Remember the last used model per kind so re-arming keeps your choice.
  const lastRef = useRef<Partial<Record<DeviceKind, number>>>({})

  const optionsFor = (kind: DeviceKind) =>
    kind === 'panel'
      ? panels
      : kind === 'inverter'
        ? inverters
        : kind === 'charge-controller'
          ? controllers
          : kind === 'dc-converter'
            ? converters
            : kind === 'battery'
              ? batteries
              : []
  const needsModel = (kind: DeviceKind) => MODEL_KINDS.includes(kind)

  const arm = (kind: DeviceKind) => {
    if (activePlacement?.kind === kind) {
      setActivePlacement(null)
      return
    }
    if (!needsModel(kind)) {
      setActivePlacement({ kind, refId: null })
      return
    }
    const options = optionsFor(kind)
    const remembered = lastRef.current[kind]
    const refId = (remembered !== undefined && options.some((m) => m.id === remembered)
      ? remembered
      : options[0]?.id) ?? null
    if (refId === null) return
    lastRef.current[kind] = refId
    setActivePlacement({ kind, refId })
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') {
        return
      }
      const index = Number(e.key) - 1
      if (Number.isInteger(index) && index >= 0 && index < KINDS.length) {
        arm(KINDS[index].kind)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePlacement, panels, inverters, batteries, controllers, converters])

  const activeKind = activePlacement?.kind ?? null
  const modelOptions = activeKind ? optionsFor(activeKind) : []
  const emptyKind = (kind: DeviceKind) => needsModel(kind) && optionsFor(kind).length === 0

  return (
    <div className="flex items-center gap-1.5 flex-wrap bg-white border-b border-gray-200 px-3 py-2">
      {KINDS.map((k, i) => {
        const active = activeKind === k.kind
        const disabled = emptyKind(k.kind)
        return (
          <button
            key={k.kind}
            onClick={() => arm(k.kind)}
            disabled={disabled}
            title={
              disabled
                ? `No ${k.label.toLowerCase()} models — add one in Catalog`
                : `Place ${k.label} (shortcut ${i + 1})`
            }
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded text-sm border ${
              active
                ? 'bg-blue-600 text-white border-blue-700'
                : disabled
                  ? 'text-gray-300 border-gray-200 cursor-not-allowed'
                  : 'text-gray-700 border-gray-200 hover:bg-gray-100'
            }`}
          >
            <span className="text-base leading-none" aria-hidden>
              {k.icon}
            </span>
            {k.label}
          </button>
        )
      })}

      {activeKind && needsModel(activeKind) && (
        <select
          value={activePlacement?.refId ?? ''}
          onChange={(e) => {
            const refId = Number(e.target.value)
            lastRef.current[activeKind] = refId
            setActivePlacement({ kind: activeKind, refId })
          }}
          className="border rounded px-2 py-1.5 text-sm bg-white"
        >
          {modelOptions.map((m) => (
            <option key={m.id} value={m.id}>
              {m.manufacturer} {m.model}
              {modelLabel(m)}
            </option>
          ))}
        </select>
      )}

      {activePlacement && (
        <span className="text-xs text-green-600">
          Click canvas to place — Esc to cancel
        </span>
      )}
      {activePlacement && (
        <button
          onClick={() => setActivePlacement(null)}
          className="ml-auto text-xs text-gray-500 border rounded px-2 py-1 hover:bg-gray-100"
        >
          Done placing
        </button>
      )}
    </div>
  )
}
