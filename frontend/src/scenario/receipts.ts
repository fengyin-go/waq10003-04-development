// 剖面加载回执：desk.html 原生页面与 Vue 剖面查看器共用同一 localStorage 形状，
// 用于证明补测时实际使用的是哪一份剖面资源（中断的失败尝试不留档为附件）。

export interface ProfileReceipt {
  regNo: string
  versionCode: string
  resource: string
  ok: boolean
  /** 含中断后重试在内的尝试次数 */
  attempts: number
  error?: string | null
  at: string
}

const RECEIPT_KEY = 'survey-station:profile-receipts'
const PENDING_QA_KEY = 'survey-station:pending-qa'

export interface PendingQaContext {
  sketchRegNo: string
  versionCode: string
  versionLabel: string
  profileResource: string
  attempts: number
  loadedAt: string
  source: 'atlas-desk' | 'vue-viewer'
}

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function readReceipts(): ProfileReceipt[] {
  if (typeof window === 'undefined' || !window.localStorage) return []
  return safeParse<ProfileReceipt[]>(window.localStorage.getItem(RECEIPT_KEY), [])
}

export function recordReceipt(receipt: ProfileReceipt): void {
  if (typeof window === 'undefined' || !window.localStorage) return
  const list = readReceipts()
  list.push(receipt)
  try {
    window.localStorage.setItem(RECEIPT_KEY, JSON.stringify(list.slice(-100)))
  } catch {
    // 存储不可用时不阻断查看
  }
}

export function lastSuccessfulReceipt(regNo: string, versionCode?: string): ProfileReceipt | undefined {
  const ok = readReceipts().filter((item) => item.ok && item.regNo === regNo && (!versionCode || item.versionCode === versionCode))
  return ok[ok.length - 1]
}

export function writePendingQa(context: PendingQaContext): void {
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    window.localStorage.setItem(PENDING_QA_KEY, JSON.stringify(context))
  } catch {
    // ignore
  }
}

export function readPendingQa(): PendingQaContext | null {
  if (typeof window === 'undefined' || !window.localStorage) return null
  return safeParse<PendingQaContext | null>(window.localStorage.getItem(PENDING_QA_KEY), null)
}

export function clearPendingQa(): void {
  if (typeof window === 'undefined' || !window.localStorage) return
  window.localStorage.removeItem(PENDING_QA_KEY)
}
