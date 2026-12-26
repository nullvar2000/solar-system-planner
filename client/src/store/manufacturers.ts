import { create } from 'zustand'
import { api } from '../lib/api'

interface ManufacturerStore {
  manufacturers: string[]
  fetchManufacturers: () => Promise<void>
  // Optimistically register a newly typed name so it appears in the dropdown
  // without a refetch; the server list is derived from catalog rows anyway.
  remember: (name: string) => void
}

const norm = (names: string[]) => [...new Set(names)].sort((a, b) => a.localeCompare(b))

export const useManufacturerStore = create<ManufacturerStore>((set) => ({
  manufacturers: [],

  fetchManufacturers: async () => {
    try {
      const rows = await api.manufacturers.list()
      set((s) => ({ manufacturers: norm([...s.manufacturers, ...rows.map((r: { name: string }) => r.name)]) }))
    } catch {
      // vocabulary is a convenience; a failed fetch just leaves the list as-is
    }
  },

  remember: (name) => {
    const trimmed = name.trim()
    if (!trimmed) return
    set((s) =>
      s.manufacturers.includes(trimmed) ? s : { manufacturers: norm([...s.manufacturers, trimmed]) }
    )
  }
}))
