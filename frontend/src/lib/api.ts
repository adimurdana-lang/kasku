export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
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
    throw new ApiError(res.status, data?.error || `HTTP ${res.status}`)
  }
  return data as T
}
