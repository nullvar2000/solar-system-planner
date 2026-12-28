import { create } from 'zustand'
import { api } from '../lib/api'
import { DcConverter } from '@solar/core'

interface DcConverterStore {
  converters: DcConverter[]
  loading: boolean
  error: string | null
  fetchConverters: () => Promise<void>
  addConverter: (data: Omit<DcConverter, 'id'>) => Promise<void>
  updateConverter: (id: number, data: Omit<DcConverter, 'id'>) => Promise<void>
  deleteConverter: (id: number) => Promise<void>
}

export const useDcConverterStore = create<DcConverterStore>((set) => ({
  converters: [],
  loading: false,
  error: null,

  fetchConverters: async () => {
    set({ loading: true, error: null })
    try {
      const converters = await api.dcConverters.list()
      set({ converters, loading: false })
    } catch (e: any) {
      set({ error: e.message, loading: false })
    }
  },

  addConverter: async (data) => {
    const converter = await api.dcConverters.create(data)
    set((s) => ({ converters: [...s.converters, converter] }))
  },

  updateConverter: async (id, data) => {
    const converter = await api.dcConverters.update(id, data)
    set((s) => ({ converters: s.converters.map((c) => (c.id === id ? converter : c)) }))
  },

  deleteConverter: async (id) => {
    await api.dcConverters.delete(id)
    set((s) => ({ converters: s.converters.filter((c) => c.id !== id) }))
  }
}))
