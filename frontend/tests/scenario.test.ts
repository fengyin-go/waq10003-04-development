import { beforeEach, describe, expect, it } from 'vitest'

import { listEntries } from '@/api/local-service'
import { resetRows } from '@/data/local-store'
import {
  SHARED_SKETCH_NAME,
  resolveSketchRef,
} from '@/scenario/catalog'
import {
  activateSketchVersion,
  addOrderReview,
  completeOrder,
  createSupplement,
  deliverLateRequest,
  resetScenario,
  retrieveOpinionsByOriginal,
  scenario,
} from '@/scenario/scenario-store'

// 场景业务规则：同名草图按登记号+版本受理、版本更正不多开单、意见按原件查回。
describe('西台/北岭同名草图与补测台账', () => {
  beforeEach(() => {
    resetRows('sketchbook')
    resetRows('qacheck')
    resetScenario()
  })

  it('按测区查西台只定位 SK-W62，且资源指向第三版', () => {
    const result = resolveSketchRef({ area: '西台' })
    expect(result.spec.regNo).toBe('SK-W62')
    expect(result.version.code).toBe('v3')
    expect(result.resource).toBe('profiles/profile-SK-W62-v3.json')

    const byReg = resolveSketchRef({ regNo: 'SK-W62', version: '第三版' })
    expect(byReg.spec.area).toBe('西台测区')
  })

  it('同名草图不能按名称或错误测区顶替', () => {
    expect(() => resolveSketchRef({ name: SHARED_SKETCH_NAME })).toThrow(/多个测区存在同名草图/)
    expect(() => resolveSketchRef({ regNo: 'SK-W62', area: '北岭' })).toThrow(/不能顶替/)
    expect(() => resolveSketchRef({ regNo: 'SK-B101', area: '西台' })).toThrow(/不能顶替/)
  })

  it('北岭已领用原单带有第三版意见，可按 SK-B101 原件查回', () => {
    const opinions = retrieveOpinionsByOriginal('SK-B101')
    expect(opinions).toHaveLength(1)
    expect(opinions[0].versionLabel).toBe('第三版')
    expect(opinions[0].profileResource).toBe('profiles/profile-SK-B101-v3.json')

    const bl = scenario.supplements.find((o) => o.id === 'BC-BL-2026-014')
    expect(bl?.status).toBe('已领用')
    expect(bl?.versionCode).toBe('v3')
    expect(bl?.reviewIds).toContain('RV-BL-0001')
  })

  it('西台补测受理后回写质量检查台账并关联原单，重复受理不多开单', () => {
    const input = {
      regNo: 'SK-W62',
      version: 'v3',
      opinion: '西台四段高程核对一致',
      profileResource: 'profiles/profile-SK-W62-v3.json',
    }
    const first = createSupplement(input)
    expect(first.created).toBe(true)
    expect(first.order.id).toMatch(/^BC-XT-/)
    expect(first.order.usedProfiles).toEqual(['profiles/profile-SK-W62-v3.json'])
    expect(first.ledgerWrite?.originalQaNo).toBe('QACH-XT-2026-062')

    const qaRows = listEntries('qacheck').items
    const writeBack = qaRows.find((r) => String(r['登记编号']).startsWith('QACH-XT-2026-062-HX'))
    expect(writeBack).toBeDefined()
    expect(String(writeBack?.['附注'])).toContain(first.order.id)
    const original = qaRows.find((r) => r['登记编号'] === 'QACH-XT-2026-062')
    expect(String(original?.['检查结论'])).toContain(first.order.id)

    // 再次提交同一原测区补测：命中原单，不新增订单、不新增回写
    const second = createSupplement(input)
    expect(second.created).toBe(false)
    expect(second.order.id).toBe(first.order.id)
    expect(scenario.supplements.filter((o) => o.sketchRegNo === 'SK-W62')).toHaveLength(1)
    expect(scenario.ledgerWrites).toHaveLength(1)
  })

  it('第四版生效只登记缺复核，不新开补测单；补登后可办结且只保留实际剖面', () => {
    const before = scenario.supplements.length
    const activated = activateSketchVersion('SK-B101', 'v4')
    expect(activated.changed).toBe(true)

    // 工作台草图记录的生效版本同步为第四版
    const sketchRow = listEntries('sketchbook').items.find((r) => r['登记编号'] === 'SK-B101')
    expect(sketchRow?.['生效版本']).toBe('第四版')

    const bl = scenario.supplements.find((o) => o.id === 'BC-BL-2026-014')!
    expect(bl.versionCode).toBe('v3') // 实际核对版本不被改写
    expect(bl.missingReviews.some((m) => m.versionCode === 'v4')).toBe(true)
    expect(scenario.supplements).toHaveLength(before) // 没有多开一笔

    // 第三版意见仍按原件查回，且仍只有一条
    expect(retrieveOpinionsByOriginal('SK-B101')).toHaveLength(1)

    // 补登第四版复核后缺口清除
    const v4Review = addOrderReview(bl.id, { version: 'v4', opinion: '第四版修正值已复核' })
    expect(v4Review.versionCode).toBe('v4')
    expect(bl.missingReviews).toHaveLength(0)
    expect(retrieveOpinionsByOriginal('SK-B101').map((r) => r.versionCode).sort()).toEqual(['v3', 'v4'])

    const done = completeOrder(bl.id)
    expect(done.status).toBe('已办结')
    // 补测受理时实际用过的剖面仍只有第三版那一份
    expect(done.usedProfiles).toEqual(['profiles/profile-SK-B101-v3.json'])
  })

  it('北岭旧请求迟到只归档到原北岭单，不影响西台新单独立保留', () => {
    const xt = createSupplement({ regNo: 'SK-W62', opinion: '西台补测意见' }).order
    const bl = scenario.supplements.find((o) => o.id === 'BC-BL-2026-014')!

    deliverLateRequest(bl.id)
    expect(bl.lateRequests).toHaveLength(1)
    expect(bl.lateRequests[0].resource).toBe('profiles/profile-SK-B101-v3.json')

    // 两张订单独立存在
    const regs = scenario.supplements.map((o) => o.sketchRegNo).sort()
    expect(regs).toEqual(['SK-B101', 'SK-W62'])
    expect(xt.id).not.toBe(bl.id)
    expect(scenario.supplements.filter((o) => o.id === bl.id)).toHaveLength(1)
  })
})
