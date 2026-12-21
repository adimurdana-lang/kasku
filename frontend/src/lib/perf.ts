/**
 * Lightweight hardware heuristic for automatic low-end animation throttling.
 * Falls back safely to 'normal' when browser APIs are unavailable.
 */
export function detectLowEndDevice(): boolean {
  if (typeof navigator === 'undefined') return false
  try {
    const cores = navigator.hardwareConcurrency
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
    if (conn?.saveData === true) return true
    if (typeof cores === 'number' && cores > 0 && cores <= 4) return true
    if (typeof mem === 'number' && mem > 0 && mem <= 4) return true
  } catch {
    /* ignore */
  }
  return false
}

export function initPerfMode(): void {
  if (typeof document === 'undefined') return
  document.documentElement.setAttribute('data-perf', detectLowEndDevice() ? 'low' : 'normal')
}
