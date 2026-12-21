export interface BaliFuelPreset {
  id: 'pertalite' | 'pertamax' | 'pertamax_turbo' | 'dexlite' | 'pertamina_dex' | 'biosolar'
  label: string
  shortLabel: string
  defaultPriceIdr: number
}

export const BALI_FUEL_PRESETS: BaliFuelPreset[] = [
  { id: 'pertalite', label: 'Pertalite (RON 90)', shortLabel: 'Pertalite', defaultPriceIdr: 10_000 },
  { id: 'pertamax', label: 'Pertamax (RON 92)', shortLabel: 'Pertamax', defaultPriceIdr: 15_950 },
  { id: 'pertamax_turbo', label: 'Pertamax Turbo (RON 98)', shortLabel: 'Pertamax Turbo', defaultPriceIdr: 19_600 },
  { id: 'dexlite', label: 'Dexlite', shortLabel: 'Dexlite', defaultPriceIdr: 23_700 },
  { id: 'pertamina_dex', label: 'Pertamina Dex', shortLabel: 'Pertamina Dex', defaultPriceIdr: 25_200 },
  { id: 'biosolar', label: 'Biosolar', shortLabel: 'Biosolar', defaultPriceIdr: 6_800 },
]

const STORAGE_KEY = 'kasku_bali_fuel_prices'

export function loadBaliFuelPrices(): Record<string, number> {
  const out: Record<string, number> = {}
  for (const p of BALI_FUEL_PRESETS) out[p.id] = p.defaultPriceIdr
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>
      for (const p of BALI_FUEL_PRESETS) {
        const v = Number(parsed[p.id])
        if (Number.isFinite(v) && v >= 1_000 && v <= 100_000) {
          out[p.id] = Math.round(v)
        }
      }
    }
  } catch {
    /* ignore */
  }
  return out
}

export function saveBaliFuelPrice(id: BaliFuelPreset['id'], priceIdr: number): void {
  if (!Number.isFinite(priceIdr) || priceIdr < 1_000 || priceIdr > 100_000) return
  try {
    const current = loadBaliFuelPrices()
    current[id] = Math.round(priceIdr)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current))
  } catch {
    /* ignore */
  }
}

export function isFuelLike(name?: string | null, categoryName?: string | null): boolean {
  const hay = `${name ?? ''} ${categoryName ?? ''}`
  return /\b(bensin|bbm|fuel|pertalite|pertamax|dexlite|biosolar|spbu|solar)\b/i.test(hay)
}

export function formatFuelNote(fuelShortLabel: string, liters: number, pricePerLiter: number): string {
  const literStr = liters.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const priceStr = Math.round(pricePerLiter).toLocaleString('id-ID')
  return `Isi ${fuelShortLabel} ${literStr} L @ Rp${priceStr}/L (Bali)`
}
