import { SEED_ROWS } from './seed'
import type { EntryRow } from './types'

// 本地持久化：数据放在 localStorage 里，刷新、关掉再打开都还在。
const STORAGE_KEY = 'survey-station:entries'
// 种子结构版本：新增场景种子行时递增，已有浏览器会按登记编号补齐缺失种子行。
const SEED_VERSION = 2
const META_KEY = '__seedMeta'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

type StoredMap = Record<string, EntryRow[]>

function withSeedMeta(rows: StoredMap): StoredMap {
  return { ...rows, [META_KEY]: [{ version: SEED_VERSION }] as unknown as EntryRow[] }
}

/** 旧版本地数据缺少新种子记录时，按 id / 登记编号补齐，不覆盖用户已改状态。 */
function migrateSeed(parsed: StoredMap, fallback: StoredMap): StoredMap {
  const meta = parsed[META_KEY] as unknown as { version?: number } | undefined
  if (meta && typeof meta === 'object' && Number(meta.version) >= SEED_VERSION) {
    return parsed
  }
  const merged: StoredMap = { ...fallback, ...parsed }
  for (const [key, seedRows] of Object.entries(SEED_ROWS)) {
    const existing = Array.isArray(merged[key]) ? merged[key] : []
    const existingIds = new Set(existing.map((row) => Number(row.id)))
    const existingRegs = new Set(existing.map((row) => String(row['登记编号'] ?? '')))
    const additions = seedRows.filter(
      (row) =>
        !existingIds.has(Number(row.id)) &&
        !(row['登记编号'] && existingRegs.has(String(row['登记编号']))),
    )
    merged[key] = [...existing, ...clone(additions)]
  }
  merged[META_KEY] = [{ version: SEED_VERSION }] as unknown as EntryRow[]
  return merged
}

function readStorage(): StoredMap {
  const fallback = clone(SEED_ROWS) as StoredMap
  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback
  }
  const raw = window.localStorage.getItem(STORAGE_KEY)
  if (!raw) {
    const seeded = withSeedMeta(fallback)
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded))
    return seeded
  }
  try {
    const parsed = JSON.parse(raw) as StoredMap
    return migrateSeed(parsed, fallback)
  } catch {
    const seeded = withSeedMeta(fallback)
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded))
    return seeded
  }
}

let cache: StoredMap | null = null

export function allRows(): StoredMap {
  if (cache === null) {
    cache = readStorage()
  }
  return cache
}

export function listRows(key: string): EntryRow[] {
  return allRows()[key] ?? []
}

export function saveRows(key: string, rows: EntryRow[]): void {
  const next: StoredMap = { ...allRows(), [key]: rows }
  cache = next
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    window.dispatchEvent(new CustomEvent('survey-station:changed', { detail: { key } }))
  }
}

export function resetRows(key: string): EntryRow[] {
  const rows = clone(SEED_ROWS[key] ?? [])
  saveRows(key, rows)
  return rows
}

export function storageKey(): string {
  return STORAGE_KEY
}
