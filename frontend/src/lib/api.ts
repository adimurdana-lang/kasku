export class ApiError extends Error {
  status: number
  code?: string
  data?: Record<string, unknown>
  constructor(status: number, message: string, code?: string, data?: Record<string, unknown>) {
    super(message)
    this.status = status
    this.code = code
    this.data = data
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'kasku',
    ...(init?.headers as Record<string, string>),
  }
  if (init?.body && !(init.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json'
  }
  let res: Response
  try {
    res = await fetch(path, {
      credentials: 'include',
      ...init,
      headers,
    })
  } catch {
    throw new ApiError(
      0,
      'Koneksi ke server KasKu terputus. Periksa jaringan internet lalu coba lagi.',
    )
  }
  const text = await res.text()
  let data: any = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = null
  }
  if (!res.ok) {
    throw new ApiError(
      res.status,
      data?.error || `HTTP ${res.status}`,
      typeof data?.code === 'string' ? data.code : undefined,
      data && typeof data === 'object' ? (data as Record<string, unknown>) : undefined,
    )
  }
  return data as T
}
