export type Row = Record<string, unknown>

// Minimal seam over the solar REST API so tool logic is testable without a
// live server (see tools.test.ts's fake client).
export interface ApiClient {
  get<T = Row[] | Row>(path: string): Promise<T>
  send<T = Row>(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown): Promise<T>
}

export function httpApiClient(base: string): ApiClient {
  // Bearer auth (SOLAR_AUTH_TOKEN) is opt-in: unset means the API is open, as
  // in local dev. Deployments set it on both this client and the server.
  const token = process.env.SOLAR_AUTH_TOKEN
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`

  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${base}${path}`, {
      headers,
      ...init
    })
    const data = (await res.json().catch(() => null)) as T | null
    // Prefer the API's { error } body (used on 200s and the 409 conflict).
    if (data && typeof data === 'object' && !Array.isArray(data) && 'error' in data) {
      throw new Error(String((data as { error: unknown }).error))
    }
    if (!res.ok) throw new Error(`API ${res.status}: ${await res.text().catch(() => '')}`)
    return data as T
  }

  return {
    get: <T>(path: string) => request<T>(path),
    send: <T>(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown) =>
      request<T>(path, {
        method,
        body: body === undefined ? undefined : JSON.stringify(body)
      })
  }
}
