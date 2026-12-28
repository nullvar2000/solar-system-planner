// Dev talks to the local server; a built SPA served by the deployed image
// defaults to same-origin /api. VITE_API_BASE overrides the origin, and
// VITE_API_TOKEN embeds a bearer token when the deployment enables auth
// (homelab tradeoff: the token ships inside the bundle).
const BASE_URL =
  (import.meta.env.VITE_API_BASE as string | undefined) ??
  (import.meta.env.PROD ? '/api' : 'http://localhost:3001/api')
const AUTH_TOKEN = import.meta.env.VITE_API_TOKEN as string | undefined

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(AUTH_TOKEN ? { Authorization: `Bearer ${AUTH_TOKEN}` } : {}),
      ...options?.headers
    }
  })
  if (!res.ok) {
    const err = await res.json()
    throw new Error(err.error || `Request failed: ${res.status}`)
  }
  return res.json()
}

export const api = {
  panels: {
    list: () => request<any[]>('/panels'),
    get: (id: number) => request<any>(`/panels/${id}`),
    create: (data: any) => request<any>('/panels', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: number, data: any) => request<any>(`/panels/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id: number) => request<any>(`/panels/${id}`, { method: 'DELETE' })
  },
  inverters: {
    list: () => request<any[]>('/inverters'),
    get: (id: number) => request<any>(`/inverters/${id}`),
    create: (data: any) => request<any>('/inverters', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: number, data: any) => request<any>(`/inverters/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id: number) => request<any>(`/inverters/${id}`, { method: 'DELETE' })
  },
  batteries: {
    list: () => request<any[]>('/batteries'),
    get: (id: number) => request<any>(`/batteries/${id}`),
    create: (data: any) => request<any>('/batteries', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: number, data: any) => request<any>(`/batteries/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id: number) => request<any>(`/batteries/${id}`, { method: 'DELETE' })
  },
  chargeControllers: {
    list: () => request<any[]>('/charge-controllers'),
    get: (id: number) => request<any>(`/charge-controllers/${id}`),
    create: (data: any) => request<any>('/charge-controllers', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: number, data: any) => request<any>(`/charge-controllers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id: number) => request<any>(`/charge-controllers/${id}`, { method: 'DELETE' })
  },
  dcConverters: {
    list: () => request<any[]>('/dc-converters'),
    get: (id: number) => request<any>(`/dc-converters/${id}`),
    create: (data: any) => request<any>('/dc-converters', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: number, data: any) => request<any>(`/dc-converters/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id: number) => request<any>(`/dc-converters/${id}`, { method: 'DELETE' })
  },
  manufacturers: {
    list: () => request<any[]>('/manufacturers')
  },
  projects: {
    list: () => request<any[]>('/projects'),
    get: (id: number) => request<any>(`/projects/${id}`),
    create: (data: any) => request<any>('/projects', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: number, data: any) => request<any>(`/projects/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id: number) => request<any>(`/projects/${id}`, { method: 'DELETE' })
  }
}
