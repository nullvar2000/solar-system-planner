import { useManufacturerStore } from '../store/manufacturers'

// Shared vocabulary for the manufacturer inputs in every catalog editor.
// Pair with <input list={MANUFACTURER_DATALIST_ID} ... />: browsers show an
// autocomplete dropdown of known brands while still allowing a new one.
export const MANUFACTURER_DATALIST_ID = 'manufacturer-options'

export function ManufacturerOptions() {
  const manufacturers = useManufacturerStore((s) => s.manufacturers)
  return (
    <datalist id={MANUFACTURER_DATALIST_ID}>
      {manufacturers.map((name) => (
        <option key={name} value={name} />
      ))}
    </datalist>
  )
}
