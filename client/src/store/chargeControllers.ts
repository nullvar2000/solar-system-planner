import { create } from 'zustand'
import { api } from '../lib/api'
import { ChargeController } from '@solar/core'

interface ChargeControllerStore {
  controllers: ChargeController[]
  loading: boolean
  error: string | null
  fetchControllers: () => Promise<void>
  addController: (data: Omit<ChargeController, 'id'>) => Promise<void>
  updateController: (id: number, data: Omit<ChargeController, 'id'>) => Promise<void>
  deleteController: (id: number) => Promise<void>
}

export const useChargeControllerStore = create<ChargeControllerStore>((set) => ({
  controllers: [],
  loading: false,
  error: null,

  fetchControllers: async () => {
    set({ loading: true, error: null })
    try {
      const controllers = await api.chargeControllers.list()
      set({ controllers, loading: false })
    } catch (e: any) {
      set({ error: e.message, loading: false })
    }
  },

  addController: async (data) => {
    const controller = await api.chargeControllers.create(data)
    set((s) => ({ controllers: [...s.controllers, controller] }))
  },

  updateController: async (id, data) => {
    const controller = await api.chargeControllers.update(id, data)
    set((s) => ({ controllers: s.controllers.map((c) => (c.id === id ? controller : c)) }))
  },

  deleteController: async (id) => {
    await api.chargeControllers.delete(id)
    set((s) => ({ controllers: s.controllers.filter((c) => c.id !== id) }))
  }
}))
