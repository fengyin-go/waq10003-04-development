// 外业草图场景目录：西台 SK-W62 与北岭 SK-B101 是同名草图，
// 受理补测时必须按「登记编号 + 测区 + 生效版本」锁定原件，
// 同名的另一测区草图不能顶替。

export type VersionCode = 'v1' | 'v2' | 'v3' | 'v4'

export interface ProfileVersion {
  code: VersionCode
  label: string
  /** 生效时间（场景固定时钟） */
  effectiveAt: string
  /** public/profiles 下的资源文件名 */
  file: string
  note?: string
  /** 该版本在种子时刻尚未生效（等待绘图员确认） */
  pending?: boolean
}

export interface SketchSpec {
  regNo: string
  /** 与另一测区草图完全同名 */
  name: string
  area: string
  /** 按测区检索时使用的关键字 */
  areaKeyword: string
  owner: string
  drawnAt: string
  /** 质量检查台账中的原单登记编号 */
  originalQaNo: string
  /** 种子时刻的生效版本 */
  seedVersion: VersionCode
  versions: ProfileVersion[]
  /** 同名的另一测区原件 */
  sameNameOther: { regNo: string; area: string }
}

/** 北岭、西台两张草图共用的草图名称（同名碰撞点） */
export const SHARED_SKETCH_NAME = '沿线剖面核对草图'

export const SKETCH_CATALOG: SketchSpec[] = [
  {
    regNo: 'SK-W62',
    name: SHARED_SKETCH_NAME,
    area: '西台测区',
    areaKeyword: '西台',
    owner: '陈默（绘图员）',
    drawnAt: '2026-11-18',
    originalQaNo: 'QACH-XT-2026-062',
    seedVersion: 'v3',
    versions: [
      { code: 'v1', label: '第一版', effectiveAt: '2026-10-12T09:00:00+08:00', file: 'profile-SK-W62-v1.json' },
      { code: 'v2', label: '第二版', effectiveAt: '2026-10-28T10:00:00+08:00', file: 'profile-SK-W62-v2.json' },
      { code: 'v3', label: '第三版', effectiveAt: '2026-11-20T08:30:00+08:00', file: 'profile-SK-W62-v3.json' },
    ],
    sameNameOther: { regNo: 'SK-B101', area: '北岭测区' },
  },
  {
    regNo: 'SK-B101',
    name: SHARED_SKETCH_NAME,
    area: '北岭测区',
    areaKeyword: '北岭',
    owner: '陈默（绘图员）',
    drawnAt: '2026-11-12',
    originalQaNo: 'QACH-BL-2026-031',
    seedVersion: 'v3',
    versions: [
      { code: 'v1', label: '第一版', effectiveAt: '2026-10-14T09:30:00+08:00', file: 'profile-SK-B101-v1.json' },
      { code: 'v2', label: '第二版', effectiveAt: '2026-10-30T11:00:00+08:00', file: 'profile-SK-B101-v2.json' },
      { code: 'v3', label: '第三版', effectiveAt: '2026-11-22T14:00:00+08:00', file: 'profile-SK-B101-v3.json' },
      {
        code: 'v4',
        label: '第四版',
        effectiveAt: '2026-12-10T09:12:00+08:00',
        file: 'profile-SK-B101-v4.json',
        note: '绘图员确认后生效，修正山脊、东谷高程',
        pending: true,
      },
    ],
    sameNameOther: { regNo: 'SK-W62', area: '西台测区' },
  },
]

export const SKETCH_BY_REG: Map<string, SketchSpec> = new Map(
  SKETCH_CATALOG.map((spec) => [spec.regNo, spec]),
)

export function findSketch(regNo: string): SketchSpec | undefined {
  return SKETCH_BY_REG.get(regNo.trim().toUpperCase()) ?? SKETCH_BY_REG.get(regNo.trim())
}

export function versionByCode(spec: SketchSpec, code: string): ProfileVersion | undefined {
  const normalized = normalizeVersion(code)
  return spec.versions.find((item) => item.code === normalized)
}

/** 兼容 v3 / 3 / 第三版 / 第三 等写法 */
export function normalizeVersion(input: string | undefined | null): VersionCode | undefined {
  if (!input) return undefined
  const text = String(input).trim().toLowerCase()
  const byCode = ['v1', 'v2', 'v3', 'v4'].find((code) => text === code || text === code.slice(1))
  if (byCode) return byCode as VersionCode
  const labelMap: Record<string, VersionCode> = {
    一: 'v1', 二: 'v2', 三: 'v3', 四: 'v4',
    第一版: 'v1', 第二版: 'v2', 第三版: 'v3', 第四版: 'v4',
  }
  for (const [key, code] of Object.entries(labelMap)) {
    if (text.includes(key)) return code
  }
  return undefined
}

/** 剖面资源在站点上的相对路径（同时作为台账里「实际用过的剖面」标识） */
export function artifactResource(regNo: string, code: VersionCode): string {
  return `profiles/profile-${regNo}-${code}.json`
}

/** 可直接 fetch 的站点 URL（兼容 base 配置） */
export function profileFetchUrl(resource: string): string {
  const base = import.meta.env.BASE_URL || '/'
  const prefix = base.endsWith('/') ? base : `${base}/`
  return `${prefix}${resource.replace(/^\//, '')}`
}

export interface SketchRefInput {
  regNo?: string | null
  area?: string | null
  name?: string | null
  version?: string | null
}

export interface ResolvedSketchRef {
  spec: SketchSpec
  version: ProfileVersion
  resource: string
}

/**
 * 严格解析实际查阅/核对的草图原件。
 * - 登记号命中后，若同时给了测区/名称，必须一致；
 * - 只给同名草图名称时，若跨测区存在多件，直接拒绝（不允许同名顶替）；
 * - 版本缺省取种子生效版本（运行期生效版本由 scenario-store 覆盖后再传入）。
 */
export function resolveSketchRef(input: SketchRefInput, currentVersion?: Record<string, string>): ResolvedSketchRef {
  const reg = input.regNo?.trim()
  const area = input.area?.trim()
  const name = input.name?.trim()

  let spec: SketchSpec | undefined
  if (reg) {
    spec = findSketch(reg)
    if (!spec) {
      throw new Error(`图册中没有登记编号为 ${reg} 的草图原件`)
    }
    if (area && !spec.area.includes(area.replace(/测区$/, '')) && !area.includes(spec.areaKeyword)) {
      throw new Error(
        `同名草图不能顶替：登记号 ${spec.regNo} 属于${spec.area}，与指定测区「${area}」不一致`,
      )
    }
    if (name && name !== spec.name) {
      throw new Error(`登记号 ${spec.regNo} 的草图名称是「${spec.name}」，与「${name}」不符`)
    }
  } else if (name) {
    const matches = SKETCH_CATALOG.filter((item) => item.name === name)
    const areaMatches = area ? matches.filter((item) => item.area.includes(area.replace(/测区$/, '')) || item.areaKeyword === area) : matches
    if (areaMatches.length === 1) {
      spec = areaMatches[0]
    } else if (areaMatches.length > 1) {
      throw new Error(
        `「${name}」在多个测区存在同名草图：${areaMatches.map((item) => `${item.regNo}（${item.area}）`).join('、')}，请按登记编号受理`,
      )
    } else if (matches.length > 1) {
      throw new Error(
        `「${name}」为同名草图，涉及 ${matches.map((item) => `${item.regNo}（${item.area}）`).join('、')}，必须指定登记编号`,
      )
    } else {
      throw new Error(`没有名称为「${name}」的登记草图`)
    }
  } else if (area) {
    const matches = SKETCH_CATALOG.filter(
      (item) => item.area.includes(area.replace(/测区$/, '')) || item.areaKeyword === area,
    )
    if (matches.length === 1) spec = matches[0]
    else if (matches.length > 1) {
      throw new Error(`测区「${area}」下有多件草图，请按登记编号选择`)
    } else {
      throw new Error(`测区「${area}」下没有登记草图`)
    }
  } else {
    throw new Error('缺少草图登记编号或测区，无法定位草图原件')
  }

  const runtimeCode = currentVersion?.[spec.regNo]
  const wanted = normalizeVersion(input.version) ?? (runtimeCode as VersionCode | undefined) ?? spec.seedVersion
  const version = versionByCode(spec, wanted) ?? spec.versions[spec.versions.length - 1]
  return { spec, version, resource: artifactResource(spec.regNo, version.code) }
}

/** 剖面 JSON 的渲染类型（与 public/profiles/*.json 对应） */
export interface ProfileSegment {
  name: string
  start: number
  finish: number
  unit?: string
  chainageFrom?: number
  chainageTo?: number
  elevFrom?: number
  elevTo?: number
  note?: string
}

export interface ProfileArtifact {
  resourceId: string
  sketchRegNo: string
  sketchName: string
  surveyArea: string
  versionCode: VersionCode
  versionLabel: string
  effectiveAt?: string
  title?: string
  datum?: string
  segments: ProfileSegment[]
  checkpoints?: { id: string; elev: number; note?: string }[]
  reviewChecks?: string[]
  revisionNote?: string
}
