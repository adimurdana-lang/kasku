export type TimeZonePref = 'auto' | 'WIB' | 'WITA' | 'WIT'
export type ResolvedTimeZone = 'WIB' | 'WITA' | 'WIT'

export type FuelRegionId =
  | 'jawa_bali'
  | 'sumatera_utara'
  | 'sumatera_tengah'
  | 'ftz_batam'
  | 'kalimantan_sulawesi'
  | 'maluku_papua'

export interface TimeZoneOption {
  id: TimeZonePref
  labelId: string
  labelEn: string
  iana?: string
  offsetLabel: string
  coverageId: string
  coverageEn: string
}

export const TIMEZONE_OPTIONS: TimeZoneOption[] = [
  {
    id: 'auto',
    labelId: 'Otomatis (Perangkat)',
    labelEn: 'Auto (Device)',
    offsetLabel: 'Auto',
    coverageId: 'Mengikuti zona waktu perangkatmu',
    coverageEn: 'Follows your device timezone',
  },
  {
    id: 'WIB',
    labelId: 'WIB (Waktu Indonesia Barat)',
    labelEn: 'WIB (Western Indonesia)',
    iana: 'Asia/Jakarta',
    offsetLabel: 'UTC+7',
    coverageId: 'Sumatera, Jawa, Kalbar, Kalteng',
    coverageEn: 'Sumatra, Java, West & Central Kalimantan',
  },
  {
    id: 'WITA',
    labelId: 'WITA (Waktu Indonesia Tengah)',
    labelEn: 'WITA (Central Indonesia)',
    iana: 'Asia/Makassar',
    offsetLabel: 'UTC+8',
    coverageId: 'Bali, NTB, NTT, Kalsel, Kaltim, Kaltara, Sulawesi',
    coverageEn: 'Bali, NTB, NTT, South/East/North Kalimantan, Sulawesi',
  },
  {
    id: 'WIT',
    labelId: 'WIT (Waktu Indonesia Timur)',
    labelEn: 'WIT (Eastern Indonesia)',
    iana: 'Asia/Jayapura',
    offsetLabel: 'UTC+9',
    coverageId: 'Maluku, Maluku Utara, Papua',
    coverageEn: 'Maluku, North Maluku, Papua',
  },
]

export interface BaliFuelPreset {
  id: 'pertalite' | 'pertamax' | 'pertamax_turbo' | 'dexlite' | 'pertamina_dex' | 'biosolar'
  label: string
  shortLabel: string
  defaultPriceIdr: number
}

export interface FuelRegionPreset {
  id: FuelRegionId
  label: string
  shortLabel: string
  provinces: string
  zones: ResolvedTimeZone[]
  prices: Record<BaliFuelPreset['id'], number>
}

export const FUEL_REGIONS: FuelRegionPreset[] = [
  {
    id: 'jawa_bali',
    label: 'Jawa, Bali & NTB',
    shortLabel: 'Jawa-Bali',
    provinces: 'DKI Jakarta, Banten, Jabar, Jateng, DIY, Jatim, Bali, NTB',
    zones: ['WIB', 'WITA'],
    prices: {
      pertalite: 10_000,
      pertamax: 15_950,
      pertamax_turbo: 19_600,
      dexlite: 23_700,
      pertamina_dex: 25_200,
      biosolar: 6_800,
    },
  },
  {
    id: 'sumatera_utara',
    label: 'Aceh & Sumatera Utara',
    shortLabel: 'Aceh-Sumut',
    provinces: 'Aceh, Sumatera Utara',
    zones: ['WIB'],
    prices: {
      pertalite: 10_000,
      pertamax: 16_300,
      pertamax_turbo: 20_000,
      dexlite: 24_200,
      pertamina_dex: 25_750,
      biosolar: 6_800,
    },
  },
  {
    id: 'sumatera_tengah',
    label: 'Sumatera Barat, Riau & Kepri',
    shortLabel: 'Sumbar-Riau',
    provinces: 'Sumatera Barat, Riau, Kepulauan Riau',
    zones: ['WIB'],
    prices: {
      pertalite: 10_000,
      pertamax: 16_650,
      pertamax_turbo: 20_450,
      dexlite: 24_750,
      pertamina_dex: 26_300,
      biosolar: 6_800,
    },
  },
  {
    id: 'ftz_batam',
    label: 'FTZ Batam',
    shortLabel: 'Batam FTZ',
    provinces: 'Kawasan Bebas Batam',
    zones: ['WIB'],
    prices: {
      pertalite: 10_000,
      pertamax: 15_150,
      pertamax_turbo: 18_600,
      dexlite: 22_150,
      pertamina_dex: 23_600,
      biosolar: 6_800,
    },
  },
  {
    id: 'kalimantan_sulawesi',
    label: 'Kalimantan & Sulawesi',
    shortLabel: 'Kal-Sul',
    provinces: 'Kalbar, Kalteng, Kalsel, Kaltim, Kaltara, Sulawesi, NTT',
    zones: ['WIB', 'WITA'],
    prices: {
      pertalite: 10_000,
      pertamax: 16_300,
      pertamax_turbo: 20_000,
      dexlite: 24_200,
      pertamina_dex: 25_750,
      biosolar: 6_800,
    },
  },
  {
    id: 'maluku_papua',
    label: 'Maluku & Papua',
    shortLabel: 'Maluku-Papua',
    provinces: 'Maluku, Maluku Utara, Papua',
    zones: ['WIT'],
    prices: {
      pertalite: 10_000,
      pertamax: 16_300,
      pertamax_turbo: 20_000,
      dexlite: 24_200,
      pertamina_dex: 25_750,
      biosolar: 6_800,
    },
  },
]

export const BALI_FUEL_PRESETS: BaliFuelPreset[] = [
  { id: 'pertalite', label: 'Pertalite (RON 90)', shortLabel: 'Pertalite', defaultPriceIdr: 10_000 },
  { id: 'pertamax', label: 'Pertamax (RON 92)', shortLabel: 'Pertamax', defaultPriceIdr: 15_950 },
  { id: 'pertamax_turbo', label: 'Pertamax Turbo (RON 98)', shortLabel: 'Pertamax Turbo', defaultPriceIdr: 19_600 },
  { id: 'dexlite', label: 'Dexlite', shortLabel: 'Dexlite', defaultPriceIdr: 23_700 },
  { id: 'pertamina_dex', label: 'Pertamina Dex', shortLabel: 'Pertamina Dex', defaultPriceIdr: 25_200 },
  { id: 'biosolar', label: 'Biosolar', shortLabel: 'Biosolar', defaultPriceIdr: 6_800 },
]

const STORAGE_KEY = 'kasku_bali_fuel_prices'
const REGIONAL_STORAGE_PREFIX = 'kasku_fuel_prices_'

export function resolveTimeZone(pref: TimeZonePref): { code: ResolvedTimeZone; iana: string } {
  if (pref === 'WIB') return { code: 'WIB', iana: 'Asia/Jakarta' }
  if (pref === 'WITA') return { code: 'WITA', iana: 'Asia/Makassar' }
  if (pref === 'WIT') return { code: 'WIT', iana: 'Asia/Jayapura' }
  const offsetMin = -new Date().getTimezoneOffset()
  if (offsetMin === 480) return { code: 'WITA', iana: 'Asia/Makassar' }
  if (offsetMin === 540) return { code: 'WIT', iana: 'Asia/Jayapura' }
  return { code: 'WIB', iana: 'Asia/Jakarta' }
}

export function getDefaultRegionForTz(tz: ResolvedTimeZone): FuelRegionId {
  if (tz === 'WIT') return 'maluku_papua'
  return 'jawa_bali'
}

export function getFuelRegion(id: FuelRegionId): FuelRegionPreset {
  return FUEL_REGIONS.find((r) => r.id === id) || FUEL_REGIONS[0]
}

export function loadRegionalFuelPrices(regionId: FuelRegionId): Record<string, number> {
  const region = getFuelRegion(regionId)
  const out: Record<string, number> = { ...region.prices }
  try {
    const raw =
      localStorage.getItem(`${REGIONAL_STORAGE_PREFIX}${region.id}`) ||
      (region.id === 'jawa_bali' ? localStorage.getItem(STORAGE_KEY) : null)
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

export function saveRegionalFuelPrice(
  regionId: FuelRegionId,
  id: BaliFuelPreset['id'],
  priceIdr: number,
): void {
  if (!Number.isFinite(priceIdr) || priceIdr < 1_000 || priceIdr > 100_000) return
  try {
    const current = loadRegionalFuelPrices(regionId)
    current[id] = Math.round(priceIdr)
    localStorage.setItem(`${REGIONAL_STORAGE_PREFIX}${regionId}`, JSON.stringify(current))
    if (regionId === 'jawa_bali') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(current))
    }
  } catch {
    /* ignore */
  }
}

export function loadBaliFuelPrices(): Record<string, number> {
  return loadRegionalFuelPrices('jawa_bali')
}

export function saveBaliFuelPrice(id: BaliFuelPreset['id'], priceIdr: number): void {
  saveRegionalFuelPrice('jawa_bali', id, priceIdr)
}

export function isFuelLike(name?: string | null, categoryName?: string | null): boolean {
  const hay = `${name ?? ''} ${categoryName ?? ''}`
  return /\b(bensin|bbm|fuel|pertalite|pertamax|dexlite|biosolar|spbu|solar)\b/i.test(hay)
}

export function formatFuelNote(
  fuelShortLabel: string,
  liters: number,
  pricePerLiter: number,
  regionShortLabel = 'Bali',
): string {
  const literStr = liters.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const priceStr = Math.round(pricePerLiter).toLocaleString('id-ID')
  return `Isi ${fuelShortLabel} ${literStr} L @ Rp${priceStr}/L (${regionShortLabel})`
}
