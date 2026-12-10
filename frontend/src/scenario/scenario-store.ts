import { reactive } from 'vue'

import { createEntry, findEntryByField, updateEntry } from '@/api/local-service'
import {
  SKETCH_CATALOG,
  findSketch,
  normalizeVersion,
  resolveSketchRef,
  type SketchSpec,
  type VersionCode,
} from './catalog'

// 剖面复核意见：始终绑定实际查阅的草图登记号 + 当时生效版本 + 实际加载的剖面资源。
export interface ProfileReview {
  id: string
  sketchRegNo: string
  sketchName: string
  area: string
  versionCode: VersionCode
  versionLabel: string
  profileResource: string
  reviewer: string
  opinion: string
  createdAt: string
  source: 'seed' | 'viewer' | 'ledger'
  orderId?: string
}

export interface MissingReview {
  versionCode: VersionCode
  versionLabel: string
  reason: string
}

export interface LateRequestRecord {
  at: string
  resource: string
  note: string
}

// 补测单：北岭原单与西台新单独立保留；版本更正只追加复核要求，绝不另开补测单。
export interface SupplementOrder {
  id: string
  title: string
  area: string
  sketchRegNo: string
  sketchName: string
  /** 受理时实际核对的生效版本（固定为当时版本，不随后续版本生效而改写） */
  versionCode: VersionCode
  versionLabel: string
  status: '已领用' | '办理中' | '待复核' | '已办结' | '已撤回'
  claimant: string
  claimedAt: string
  /** 质量检查台账原单登记编号 */
  originalQaNo: string
  /** 回写/关联的 qacheck 记录 id（原单） */
  originalQaRowId?: number
  /** 首次回写生成的台账记录 id */
  ledgerRowId?: number
  reviewIds: string[]
  /** 完成补测时实际用过的剖面资源（只保留成功打开并用于核对的那一份） */
  usedProfiles: string[]
  missingReviews: MissingReview[]
  /** 版本更正次数：只驱动补复核，不驱动新单 */
  correctionCount: number
  createdAt: string
  completedAt: string | null
  lateRequests: LateRequestRecord[]
}

export interface ScenarioEvent {
  id: string
  at: string
  kind: 'review' | 'claim' | 'version' | 'supplement' | 'ledger' | 'late' | 'complete'
  text: string
  ref?: string
}

export interface LedgerWrite {
  id: string
  at: string
  orderId: string
  originalQaNo: string
  originalQaRowId?: number
  ledgerQaNo: string
  ledgerRowId: number
  sketchRegNo: string
  versionLabel: string
  profileResource: string
  opinion: string
}

export interface ScenarioState {
  seedVersion: number
  /** 运行期生效版本覆盖（绘图员确认新版本生效后写入） */
  runtimeVersions: Record<string, VersionCode>
  reviews: ProfileReview[]
  supplements: SupplementOrder[]
  events: ScenarioEvent[]
  ledgerWrites: LedgerWrite[]
}

const STORE_KEY = 'survey-station:scenario-v1'
const SCENARIO_SEED_VERSION = 1

function nowIso(): string {
  return new Date().toISOString()
}

function uid(prefix: string): string {
  const rand = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10)
  return `${prefix}-${Date.now().toString(36)}-${rand}`
}

function seedState(): ScenarioState {
  return {
    seedVersion: SCENARIO_SEED_VERSION,
    runtimeVersions: { 'SK-W62': 'v3', 'SK-B101': 'v3' },
    reviews: [
      {
        id: 'RV-BL-0001',
        sketchRegNo: 'SK-B101',
        sketchName: '沿线剖面核对草图',
        area: '北岭测区',
        versionCode: 'v3',
        versionLabel: '第三版',
        profileResource: 'profiles/profile-SK-B101-v3.json',
        reviewer: '林岚（复核员）',
        opinion:
          '已核对当时生效的第三版：北坡 116 至 238 米、山脊 238 至 351 米、东谷 351 至 127 米，三段高程与北岭步道现场路线及 SK-B101 第三版原件一致，同意按该登记号、该版本受理北岭补测。',
        createdAt: '2026-12-09T16:42:00+08:00',
        source: 'seed',
        orderId: 'BC-BL-2026-014',
      },
    ],
    supplements: [
      {
        id: 'BC-BL-2026-014',
        title: '北岭测区补测单',
        area: '北岭测区',
        sketchRegNo: 'SK-B101',
        sketchName: '沿线剖面核对草图',
        versionCode: 'v3',
        versionLabel: '第三版',
        status: '已领用',
        claimant: '周屹（经办人）',
        claimedAt: '2026-12-09T17:05:00+08:00',
        originalQaNo: 'QACH-BL-2026-031',
        originalQaRowId: 5,
        reviewIds: ['RV-BL-0001'],
        usedProfiles: ['profiles/profile-SK-B101-v3.json'],
        missingReviews: [],
        correctionCount: 0,
        createdAt: '2026-12-09T17:05:00+08:00',
        completedAt: null,
        lateRequests: [],
      },
    ],
    events: [
      {
        id: 'EV-BL-001',
        at: '2026-12-09T16:42:00+08:00',
        kind: 'review',
        text: '复核员核对 SK-B101 当时生效的第三版剖面，写下意见 RV-BL-0001',
        ref: 'RV-BL-0001',
      },
      {
        id: 'EV-BL-002',
        at: '2026-12-09T17:05:00+08:00',
        kind: 'claim',
        text: '经办人周屹领用北岭补测单 BC-BL-2026-014，关联质量检查原单 QACH-BL-2026-031',
        ref: 'BC-BL-2026-014',
      },
    ],
    ledgerWrites: [],
  }
}

function loadState(): ScenarioState {
  const fallback = seedState()
  if (typeof window === 'undefined' || !window.localStorage) return fallback
  try {
    const raw = window.localStorage.getItem(STORE_KEY)
    if (!raw) {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(fallback))
      return fallback
    }
    const parsed = JSON.parse(raw) as Partial<ScenarioState>
    return {
      ...fallback,
      ...parsed,
      runtimeVersions: { ...fallback.runtimeVersions, ...(parsed.runtimeVersions ?? {}) },
      reviews: parsed.reviews ?? fallback.reviews,
      supplements: parsed.supplements ?? fallback.supplements,
      events: parsed.events ?? fallback.events,
      ledgerWrites: parsed.ledgerWrites ?? [],
    }
  } catch {
    return fallback
  }
}

// 共享的响应式场景状态（Vue 组件直接引用；window API 也暴露同一实例）。
export const scenario = reactive<ScenarioState>(loadState())

export function persistScenario(): void {
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(scenario))
  } catch {
    // 配额等异常不阻断界面操作
  }
}

export function resetScenario(): ScenarioState {
  const fresh = seedState()
  Object.assign(scenario, fresh)
  persistScenario()
  return scenario
}

export function effectiveVersionCode(regNo: string): VersionCode {
  return scenario.runtimeVersions[regNo] ?? findSketch(regNo)?.seedVersion ?? 'v3'
}

export function specOf(regNo: string): SketchSpec {
  const spec = findSketch(regNo)
  if (!spec) throw new Error(`未知草图登记号：${regNo}`)
  return spec
}

export function versionLabelOf(regNo: string, code: VersionCode): string {
  return specOf(regNo).versions.find((item) => item.code === code)?.label ?? code
}

function addEvent(kind: ScenarioEvent['kind'], text: string, ref?: string, at?: string): ScenarioEvent {
  const event: ScenarioEvent = { id: uid('EV'), at: at ?? nowIso(), kind, text, ref }
  scenario.events.unshift(event)
  return event
}

/** 按草图原件（登记号）查回全部已写入意见，跨版本保留、不被新版本覆盖。 */
export function retrieveOpinionsByOriginal(regNo: string): ProfileReview[] {
  const target = regNo.trim().toUpperCase()
  return scenario.reviews
    .filter((review) => review.sketchRegNo.toUpperCase() === target)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

export function findOrder(id: string): SupplementOrder | undefined {
  return scenario.supplements.find((order) => order.id === id)
}

export function activeOrderForSketch(regNo: string): SupplementOrder | undefined {
  return scenario.supplements.find(
    (order) =>
      order.sketchRegNo === regNo &&
      order.status !== '已办结' &&
      order.status !== '已撤回',
  )
}

export interface CreateSupplementInput {
  regNo: string
  /** 可选：指定受理版本；缺省取当前生效版本 */
  version?: string
  area?: string
  reviewer?: string
  claimant?: string
  opinion: string
  /** 实际成功加载的剖面资源；缺省按登记号+版本推导 */
  profileResource?: string
  originalQaNo?: string
}

export interface CreateSupplementResult {
  order: SupplementOrder
  created: boolean
  review?: ProfileReview
  ledgerWrite?: LedgerWrite
  message: string
}

/**
 * 受理补测并把剖面复核结果回写质量检查台账、与原单关联。
 * 幂等：同一草图 + 同一原单若已有未办结补测单，直接继续原单，
 * 版本更正/重复提交都不会多开一笔补测。
 */
export function createSupplement(input: CreateSupplementInput): CreateSupplementResult {
  const resolved = resolveSketchRef(
    { regNo: input.regNo, area: input.area, version: input.version },
    scenario.runtimeVersions,
  )
  const { spec, version, resource } = resolved
  const profileResource = input.profileResource?.trim() || resource
  const originalQaNo = input.originalQaNo?.trim() || spec.originalQaNo
  const reviewer = input.reviewer?.trim() || '林岚（复核员）'
  const claimant = input.claimant?.trim() || '周屹（经办人）'
  const opinionText = input.opinion.trim()

  // 1) 幂等命中：从原单继续，绝不多开补测单
  const existing = scenario.supplements.find(
    (order) =>
      order.sketchRegNo === spec.regNo &&
      order.originalQaNo === originalQaNo &&
      order.status !== '已办结' &&
      order.status !== '已撤回',
  )
  if (existing) {
    addEvent(
      'supplement',
      `重复受理被拦截：${spec.regNo} 关联原单 ${originalQaNo} 已有补测单 ${existing.id}，继续原单办理，未新开补测`,
      existing.id,
    )
    persistScenario()
    return { order: existing, created: false, message: `已从原补测单 ${existing.id} 继续办理，未重复开单` }
  }

  // 2) 新建补测单（西台新单 / 北岭后续新测区单各自独立）
  const areaCode = spec.areaKeyword === '西台' ? 'XT' : 'BL'
  const year = new Date().getFullYear()
  const seq = String(scenario.supplements.filter((o) => o.id.startsWith(`BC-${areaCode}-`)).length + 1).padStart(3, '0')
  const orderId = `BC-${areaCode}-${year}-${seq}`
  const originalRow = findEntryByField('qacheck', '登记编号', originalQaNo)
  const at = nowIso()

  const order: SupplementOrder = {
    id: orderId,
    title: `${spec.area}补测单`,
    area: spec.area,
    sketchRegNo: spec.regNo,
    sketchName: spec.name,
    versionCode: version.code,
    versionLabel: version.label,
    status: '办理中',
    claimant,
    claimedAt: at,
    originalQaNo,
    originalQaRowId: originalRow ? Number(originalRow.id) : undefined,
    reviewIds: [],
    usedProfiles: [profileResource],
    missingReviews: [],
    correctionCount: 0,
    createdAt: at,
    completedAt: null,
    lateRequests: [],
  }

  // 3) 剖面复核意见按原件留痕
  let review: ProfileReview | undefined
  if (opinionText) {
    review = {
      id: uid('RV'),
      sketchRegNo: spec.regNo,
      sketchName: spec.name,
      area: spec.area,
      versionCode: version.code,
      versionLabel: version.label,
      profileResource,
      reviewer,
      opinion: opinionText,
      createdAt: at,
      source: 'ledger',
      orderId,
    }
    scenario.reviews.unshift(review)
    order.reviewIds.push(review.id)
  }

  // 4) 回写质量检查台账：更新原单结论/附注并新增一条复核回写记录
  let ledgerWrite: LedgerWrite | undefined
  const summary = opinionText || `已核对 ${spec.regNo} ${version.label} 沿线剖面（${profileResource}）高程`
  if (originalRow) {
    updateEntry('qacheck', Number(originalRow.id), {
      检查结论: `【剖面复核回写·${orderId}】${summary}`,
      附注: `${String(originalRow['附注'] ?? '')} | 回写 ${at}：补测单 ${orderId}；草图 ${spec.regNo}（${spec.area}，同名件不得顶替）；受理版本 ${version.label}；实际剖面 ${profileResource}`,
    })
  }
  const ledgerNo = `${originalQaNo}-HX${scenario.ledgerWrites.length + 1}`
  const created = createEntry('qacheck', {
    检查项: `${spec.area}补测剖面复核回写（${spec.regNo}·${version.label}）`,
    检查结论: summary,
    检查日期: at.slice(0, 10),
    登记编号: ledgerNo,
    负责人: reviewer,
    生效版本: version.label,
    附注: `关联原单 ${originalQaNo}；关联补测单 ${orderId}；草图登记号 ${spec.regNo}；版本 ${version.label}；实际使用剖面 ${profileResource}`,
  })
  if (created.ok && created.id) {
    order.ledgerRowId = created.id
    ledgerWrite = {
      id: uid('LW'),
      at,
      orderId,
      originalQaNo,
      originalQaRowId: order.originalQaRowId,
      ledgerQaNo: ledgerNo,
      ledgerRowId: created.id,
      sketchRegNo: spec.regNo,
      versionLabel: version.label,
      profileResource,
      opinion: summary,
    }
    scenario.ledgerWrites.unshift(ledgerWrite)
  }

  scenario.supplements.unshift(order)
  addEvent('supplement', `受理${spec.area}补测单 ${orderId}：按 ${spec.regNo} ${version.label} 原件受理，实际剖面 ${profileResource}`, orderId, at)
  addEvent('ledger', `剖面复核结果回写质量检查台账 ${ledgerNo}，与原单 ${originalQaNo} 关联`, ledgerNo, at)
  if (review) addEvent('review', `${review.reviewer} 写入 ${spec.regNo} ${version.label} 复核意见 ${review.id}`, review.id, at)
  persistScenario()
  return {
    order,
    created: true,
    review,
    ledgerWrite,
    message: `补测单 ${orderId} 已受理，剖面复核结果已回写质量检查台账并关联原单 ${originalQaNo}`,
  }
}

/** 为已有补测单追加一条复核意见（例如第四版生效后的补复核）。 */
export function addOrderReview(
  orderId: string,
  input: { version?: string; opinion: string; reviewer?: string; profileResource?: string },
): ProfileReview {
  const order = findOrder(orderId)
  if (!order) throw new Error(`补测单不存在：${orderId}`)
  const code = normalizeVersion(input.version) ?? order.versionCode
  const label = versionLabelOf(order.sketchRegNo, code)
  const resource =
    input.profileResource?.trim() ||
    `profiles/profile-${order.sketchRegNo}-${code}.json`
  const review: ProfileReview = {
    id: uid('RV'),
    sketchRegNo: order.sketchRegNo,
    sketchName: order.sketchName,
    area: order.area,
    versionCode: code,
    versionLabel: label,
    profileResource: resource,
    reviewer: input.reviewer?.trim() || '林岚（复核员）',
    opinion: input.opinion.trim(),
    createdAt: nowIso(),
    source: 'ledger',
    orderId: order.id,
  }
  scenario.reviews.unshift(review)
  if (!order.reviewIds.includes(review.id)) order.reviewIds.push(review.id)
  // 登记了缺版复核后，清除对应缺复核标记
  order.missingReviews = order.missingReviews.filter((item) => item.versionCode !== code)
  if (order.status === '已领用') order.status = '办理中'
  addEvent('review', `${review.reviewer} 为 ${order.id} 补登 ${order.sketchRegNo} ${label} 复核意见 ${review.id}`, review.id)
  persistScenario()
  return review
}

/**
 * 绘图员确认某草图新版本生效。
 * 只更新生效版本并为在办补测单登记「尚缺该版复核」，不创建新补测单。
 */
export function activateSketchVersion(regNo: string, version: string, actor = '陈默（绘图员）'): { changed: boolean; code: VersionCode } {
  const spec = specOf(regNo)
  const code = normalizeVersion(version)
  if (!code) throw new Error(`无法识别版本：${version}`)
  const pv = spec.versions.find((item) => item.code === code)
  if (!pv) throw new Error(`${spec.regNo} 没有 ${version} 版本档案`)
  const current = effectiveVersionCode(regNo)
  if (current === code) return { changed: false, code }

  scenario.runtimeVersions[regNo] = code
  const label = pv.label
  addEvent('version', `${actor} 确认 ${spec.regNo} ${label} 生效（此前生效版本为 ${versionLabelOf(regNo, current)}）`, regNo)

  // 同步工作台草图记录的「生效版本」字段
  const row = findEntryByField('sketchbook', '登记编号', regNo)
  if (row) updateEntry('sketchbook', Number(row.id), { 生效版本: label })

  // 在办原单：实际核对版本保持不变，追加缺复核要求
  for (const order of scenario.supplements) {
    if (order.sketchRegNo !== regNo) continue
    if (order.status === '已办结' || order.status === '已撤回') continue
    order.correctionCount += 1
    if (!order.missingReviews.some((item) => item.versionCode === code)) {
      order.missingReviews.push({
        versionCode: code,
        versionLabel: label,
        reason: `${label}已生效，原单实际核对的是 ${order.versionLabel}，尚缺${label}剖面复核`,
      })
    }
    addEvent(
      'version',
      `${regNo} ${label} 生效：原补测单 ${order.id} 仍按实际核对的 ${order.versionLabel} 保留，登记缺${label}复核，未新开补测单`,
      order.id,
    )
  }
  persistScenario()
  return { changed: true, code }
}

/**
 * 北岭旧请求迟到：经办人此时已在西台另开页面准备下一笔。
 * 迟到回执只归档到原北岭单，不切换上下文、不覆盖西台、不新开单。
 */
export function deliverLateRequest(orderId: string, note?: string): LateRequestRecord {
  const order = findOrder(orderId)
  if (!order) throw new Error(`补测单不存在：${orderId}`)
  const record: LateRequestRecord = {
    at: nowIso(),
    resource: order.usedProfiles[0] ?? `profiles/profile-${order.sketchRegNo}-${order.versionCode}.json`,
    note: note ?? `迟到的 ${order.sketchRegNo} ${order.versionLabel} 剖面加载回执到达，按原北岭单归档`,
  }
  order.lateRequests.push(record)
  addEvent(
    'late',
    `北岭旧请求迟到：${record.note}；经办人已另行打开西台准备下一笔，本条仍归属 ${order.id}，西台新单不受影响`,
    order.id,
  )
  persistScenario()
  return record
}

/** 从原单继续办结：不新建订单，固化实际使用剖面，保留缺复核痕迹。 */
export function completeOrder(orderId: string): SupplementOrder {
  const order = findOrder(orderId)
  if (!order) throw new Error(`补测单不存在：${orderId}`)
  if (order.status === '已办结') return order
  order.status = '已办结'
  order.completedAt = nowIso()
  addEvent(
    'complete',
    `补测单 ${order.id} 办结：实际核对版本 ${order.versionLabel}；使用剖面 ${order.usedProfiles.join('、')}；` +
      (order.missingReviews.length
        ? `仍保留缺复核记录：${order.missingReviews.map((item) => item.versionLabel).join('、')}`
        : '各生效版本复核齐全'),
    order.id,
  )
  if (order.ledgerRowId) {
    updateEntry('qacheck', order.ledgerRowId, {
      检查结论: `【补测办结·${order.id}】${order.area} ${order.sketchRegNo} ${order.versionLabel} 补测完成，实际使用剖面 ${order.usedProfiles.join('、')}`,
    })
  }
  persistScenario()
  return order
}

/** 场景目录的只读视图（供 UI / window API 使用） */
export function scenarioCatalog(): SketchSpec[] {
  return SKETCH_CATALOG
}

/** 安装到 window，便于验收脚本以页面上下文断言/驱动场景 */
export function installScenarioApi(): void {
  if (typeof window === 'undefined') return
  const api = {
    getState: () => JSON.parse(JSON.stringify(scenario)) as ScenarioState,
    catalog: SKETCH_CATALOG,
    resolveSketchRef,
    retrieveOpinionsByOriginal,
    createSupplement,
    addOrderReview,
    activateSketchVersion,
    deliverLateRequest,
    completeOrder,
    resetScenario,
    effectiveVersionCode,
  }
  ;(window as unknown as { SurveyScenario: typeof api }).SurveyScenario = api
}
